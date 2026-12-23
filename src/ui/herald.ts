import { EFFECT_LABELS, TOOLS, type ToolId } from '../sim/catalog';
import { CALAMITIES, CAUSES } from '../sim/doom';
import { formatPop, population, rankDef } from '../sim/ranks';
import { MONUMENTS } from '../sim/history';
import { pictureFor } from '../sim/pictures';
import { HAPPENINGS } from '../sim/seasons';
import { wayIn } from '../sim/towns';
import { skillLook } from '../sim/trails';
import { headline, type Gazette } from '../sim/gazette';
import type { GameEvent, GameState, WorkshopKind } from '../sim/types';
import { WORKSHOPS, isWorkshop } from '../sim/workshops';
import { likenessOf, portraitOf, type Likeness } from './icons';
import './herald.css';

/**
 * The great moments, said once in the middle of the screen: what they learn or
 * make, a rank climbed, a village founded, and what strikes them. Whoever it is
 * about shows their face. The journal keeps everything; this only makes sure the
 * turning points are not missed.
 */

export interface News {
  emoji: string;
  title: string;
  text: string;
  tone: 'find' | 'joy' | 'grief';
  /** When several come at once, the heavier ones are said. */
  weight: number;
  /** Whom it is about, two at most: their portraits stand in the picture's place, which is pinned to them. */
  faces?: Likeness[];
  /** What a click opens: the card of a discovery, by its name, someone's card, the gazette since a given moment, the page of a place or a tool, or the world map. */
  opens?: { topic: string } | { person: number } | { since: number } | { work: WorkshopKind | ToolId } | 'map';
  /** Milliseconds it stays, when it is not for its tone to say. */
  stay?: number;
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Those of the village who bear these names, for their faces, and the first one's card behind them. */
function about(state: GameState, ...names: string[]): Pick<News, 'faces' | 'opens'> {
  const faces = names.flatMap((name) => state.settlers.filter((s) => s.name === name).slice(-1));
  return faces.length === names.length && faces[0] ? { faces, opens: { person: faces[0].id } } : {};
}

/** What is worth telling of what just happened. Several deaths at once are told together. */
export function newsOf(state: GameState, events: readonly GameEvent[]): News[] {
  const out: News[] = [];
  const deaths = events.flatMap((e) => (e.type === 'death' ? [e] : []));
  for (const e of events) {
    if (e.type === 'learn') {
      const look = skillLook(state, e.skill);
      out.push({ emoji: look.emoji, title: `Nouveau savoir : ${look.name}`, text: look.desc, tone: 'find', weight: 2, opens: { topic: look.name } });
    } else if (e.type === 'invent') {
      const named = (o: { name: string }): boolean => o.name === e.name;
      const custom = state.customs.find(named);
      const work = state.works.find(named);
      const made = custom ?? work ?? state.inventions.find(named);
      // A direction may also lead away: a village to found, still a wish until the pioneers set off.
      const [emoji, said] = custom
        ? [pictureFor(custom, '🌿'), 'Une coutume est née']
        : work
          ? [MONUMENTS[work.shape].emoji, 'Les plans sont prêts, reste à bâtir']
          : made
            ? [pictureFor(made), 'Leur propre invention']
            : ['🎒', 'Des pionniers se préparent à le fonder'];
      out.push({ emoji, title: e.name, text: `${said}${made ? ` : ${EFFECT_LABELS[made.effect]}` : ''}.`, tone: 'find', weight: 1, ...(made ? { opens: { topic: e.name } } : {}) });
    } else if (e.type === 'made') {
      const { emoji, name, one } = TOOLS[e.tool];
      const maker = state.settlers.filter((s) => s.name === e.by).slice(-1);
      out.push({ emoji, title: `Nouvel outil : ${name}`, text: `${e.by} vient de faire ${one} : le village n’en avait jamais vu.`, tone: 'find', weight: 1, faces: maker, opens: { work: e.tool } });
    } else if (e.type === 'built' && isWorkshop(e.kind)) {
      const { emoji, name, keeps } = WORKSHOPS[e.kind];
      const kind = e.kind;
      const keeper = state.settlers.filter((s) => s.id === state.buildings.find((b) => b.kind === kind)?.keeper);
      out.push({ emoji, title: `${capital(name)} : c’est prêt !`, text: keeper[0] ? `${keeper[0].name} s’en occupe : ${keeps.charAt(0).toLowerCase()}${keeps.slice(1)}.` : 'Tout le village vient voir.', tone: 'find', weight: 2, faces: keeper, opens: { work: kind } });
    } else if (e.type === 'birth') {
      out.push({ emoji: '👶', title: `${e.name} est né·e`, text: 'Ce soir, on danse autour du feu.', tone: 'joy', weight: 3, ...about(state, e.name) });
    } else if (e.type === 'arrival') {
      out.push({ emoji: '👋', title: `${e.name} arrive ${wayIn(state)}`, text: 'Quelqu’un a vu la fumée de loin, et demande à rester.', tone: 'joy', weight: 3, ...about(state, e.name) });
    } else if (e.type === 'union') {
      out.push({ emoji: '❤', title: e.names.join(' et '), text: 'Ils ne font plus qu’un foyer.', tone: 'joy', weight: 4, ...about(state, ...e.names) });
    } else if (e.type === 'rank') {
      const rank = rankDef(e.rank);
      out.push({ emoji: rank.emoji, title: `${capital(rank.a)} !`, text: `${state.people?.name ?? 'Ton village'} compte ${formatPop(population(state))} habitants.`, tone: 'joy', weight: 5 });
    } else if (e.type === 'colony') {
      out.push({ emoji: '🏘️', title: e.name, text: 'Des pionniers ont fondé un nouveau village.', tone: 'joy', weight: 3, opens: 'map' });
    } else if (e.type === 'merge') {
      out.push({ emoji: '🏘️', title: e.name, text: 'Le hameau et le village ne font plus qu’un.', tone: 'joy', weight: 3 });
    } else if (e.type === 'calamity') {
      const def = CALAMITIES[e.kind];
      out.push({ emoji: def.emoji, title: def.name, text: def.hint, tone: 'grief', weight: 5 });
    } else if (e.type === 'happening') {
      const def = HAPPENINGS[e.kind];
      out.push({ emoji: def.emoji, title: def.name, text: def.hardship ? def.hint : 'Un cadeau du ciel.', tone: def.hardship ? 'grief' : 'joy', weight: def.hardship ? 3 : 1 });
    }
  }
  const [one] = deaths;
  const stone = one && state.ancestors.filter((a) => a.name === one.name).pop();
  const face = stone && likenessOf(stone);
  if (one && deaths.length === 1) out.push({ emoji: CAUSES[one.cause].emoji, title: one.name, text: `${capital(CAUSES[one.cause].died)}.`, tone: 'grief', weight: 4, ...(face ? { faces: [face] } : {}) });
  else if (one) out.push({ emoji: '🕯️', title: `${deaths.length} des leurs ne sont plus`, text: deaths.map((d) => d.name).join(', '), tone: 'grief', weight: 4 });
  return out;
}

/** For whoever comes back to a village that went on without them: it leaves time to sit down again. */
export function returnOf(g: Gazette): News {
  return { emoji: '🗞️', title: 'Pendant ton absence', text: headline(g), tone: 'joy', weight: 6, opens: { since: g.since }, stay: 30_000 };
}

/** Said one at a time; no more than this wait their turn. */
const WAITING = 3;
/** Puts what just happened behind what waits; when that is too much, the lightest (then the oldest) are left to the journal. */
export function queued<T extends Pick<News, 'weight'>>(waiting: readonly T[], fresh: readonly T[]): T[] {
  const all = [...waiting, ...fresh];
  while (all.length > WAITING) {
    let least = 0;
    all.forEach((n, i) => {
      if (n.weight < all[least]!.weight) least = i;
    });
    all.splice(least, 1);
  }
  return all;
}

/** Long enough to be noticed, read, and looked at once more. */
const STAY = { find: 9000, joy: 11_000, grief: 14_000 } as const;
/** Under the pointer it stays; this long after the pointer has left. */
const AFTER = 3000;
/** What waited longer than this behind a dialog is no longer news. */
const STALE = 45_000;

export class Herald {
  private waiting: Array<News & { at: number }> = [];
  private busy = false;
  private readonly card = document.createElement('button');

  constructor(private readonly open: (what: NonNullable<News['opens']>) => void) {
    this.card.id = 'herald';
    this.card.type = 'button';
    this.card.hidden = true;
    document.body.append(this.card);
    this.card.addEventListener('click', () => {
      const what = this.shown?.opens;
      this.leave();
      if (what) this.open(what);
    });
    this.card.addEventListener('pointerenter', () => clearTimeout(this.timer));
    this.card.addEventListener('pointerleave', () => this.shown && this.wait(AFTER));
  }

  private shown: News | null = null;
  private timer = 0;

  tell(news: readonly News[]): void {
    const at = performance.now();
    this.waiting = queued(this.waiting, news.map((n) => ({ ...n, at })));
    this.next();
  }

  /** Called now and then: news that waited behind a dialog are told once it closes. */
  next(): void {
    if (this.busy || !this.waiting.length || document.querySelector('dialog[open], #tour')) return;
    const now = performance.now();
    this.waiting = this.waiting.filter((n) => now - n.at < STALE);
    const news = this.waiting.shift();
    if (!news) return;
    this.busy = true;
    this.shown = news;
    const faces = (news.faces ?? []).flatMap((s) => portraitOf(s) ?? []).map((src) => Object.assign(document.createElement('img'), { src, alt: '' }));
    const art = Object.assign(document.createElement('span'), { className: 'herald-art', textContent: news.emoji });
    if (faces.length) {
      art.className = 'herald-faces';
      art.replaceChildren(...faces, Object.assign(document.createElement('span'), { textContent: news.emoji }));
    }
    const words = Object.assign(document.createElement('span'), { className: 'herald-words' });
    words.append(Object.assign(document.createElement('strong'), { textContent: news.title }), Object.assign(document.createElement('span'), { textContent: news.text }));
    this.card.replaceChildren(art, words);
    this.card.className = news.tone;
    this.card.title = news.opens === 'map' ? 'Voir sur la carte du monde' : !news.opens ? 'Fermer' : 'since' in news.opens ? 'Ouvrir la gazette' : 'person' in news.opens ? 'Faire connaissance' : 'En savoir plus';
    this.card.hidden = false;
    this.wait(news.stay ?? STAY[news.tone]);
  }

  private wait(ms: number): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.leave(), ms);
  }

  private leave(): void {
    clearTimeout(this.timer);
    if (!this.shown) return;
    this.shown = null;
    this.card.classList.add('leaving');
    // Long enough to be seen going, and for the next one not to push it out.
    window.setTimeout(() => {
      this.card.hidden = true;
      this.busy = false;
      this.next();
    }, 260);
  }

  clear(): void {
    this.waiting = [];
    this.leave();
  }
}
