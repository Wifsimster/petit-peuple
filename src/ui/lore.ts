import type { FallenPeople, Lesson, Lore } from '../save/lore';
import { CAUSES, type DeathCause } from '../sim/doom';
import { RANKS, formatPop, rankDef, souls } from '../sim/ranks';
import { compareModels, helpCount, runRecord, type RunRecord } from '../sim/run';
import { dayNumber } from '../sim/sim';
import type { GameState } from '../sim/types';
import { headOf, leaveBeside, sure } from './dialog';
import './lore.css';

/**
 * « Mémoire des mondes »: the album of the peoples that are no more. One page
 * each: how far they went, how it ended, their last words. Then what took
 * them, with the lessons drawn from it, and the minds that led them compared.
 */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n > 1 ? more : one}`;

// --------------------------------------------------------------- what to show

/** The highest rank their number alone allowed, for the peoples that kept no record. */
const likely = (peak: number): number => RANKS.reduce((best, r, i) => (peak >= r.pop ? i : best), 0);

export interface Page {
  people: string;
  /** Picture of the place they made; its name when it is known for sure. */
  emoji: string;
  rank: string | null;
  days: number;
  peak: number;
  /** How long they lasted beside the longest of all, in percent. */
  share: number;
  cause: DeathCause;
  epitaph: string | null;
  /** What they concluded themselves, when a mind led them to the end. */
  lesson: string | null;
  /** Who led them, what they knew and how much they were helped. */
  led: string | null;
}

/** Who led them, how far, how much help: a line for the curious. */
export function ledBy(r: RunRecord): string {
  const others = r.models.length - 1;
  const help = helpCount(r);
  return [
    r.model ? `mené par ${r.model}${others > 0 ? ` et ${many(others, 'autre')}` : ''}` : 'sans esprit pour les mener',
    many(r.known, 'savoir'),
    r.own ? many(r.own, 'œuvre') : '',
    help ? many(help, 'coup de pouce', 'coups de pouce') : 'sans coup de pouce',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The album, the last people first. */
export function album(lore: Lore): Page[] {
  const longest = Math.max(1, lore.best.days, ...lore.falls.map((f) => f.days));
  const own = (f: FallenPeople): Lesson | undefined => lore.lessons.find((l) => l.by === 'llm' && l.people === f.people && l.day === f.days);
  return [...lore.falls].reverse().map((f) => ({
    people: f.people,
    emoji: rankDef(f.record?.rank ?? likely(f.peak)).emoji,
    rank: f.record ? capital(rankDef(f.record.rank).name) : null,
    days: f.days,
    peak: f.peak,
    share: Math.max(3, Math.round((f.days / longest) * 100)),
    cause: f.cause,
    epitaph: f.epitaph ?? null,
    lesson: own(f)?.text ?? null,
    led: f.record ? ledBy(f.record) : null,
  }));
}

export interface Peril {
  cause: DeathCause;
  dead: number;
  /** Their own conclusions first, then the plain facts, the last ones first. */
  lessons: Lesson[];
}

/** What took them, the deadliest first, with what was learnt from each. */
export function perils(lore: Lore): Peril[] {
  return (Object.keys(CAUSES) as DeathCause[])
    .map((cause) => ({
      cause,
      dead: lore.toll[cause] ?? 0,
      lessons: lore.lessons.filter((l) => l.cause === cause).reverse().sort((a, b) => Number(b.by === 'llm') - Number(a.by === 'llm')),
    }))
    .filter((p) => p.dead || p.lessons.length)
    .sort((a, b) => b.dead - a.dead || b.lessons.length - a.lessons.length);
}

const NTH = ['La plus longue', 'La deuxième plus longue', 'La troisième plus longue', 'La quatrième plus longue', 'La cinquième plus longue'];

/** Where a people that has just gone stands, once its page is in the album with the others. */
export function placeAmong(lore: Lore, days: number): string {
  const all = lore.falls.length;
  if (all < 2) return 'Le premier peuple de la Mémoire des mondes.';
  const before = lore.falls.filter((f) => f.days > days).length;
  return `${NTH[before] ?? `La ${before + 1}ᵉ plus longue`} vie des ${all} peuples de la Mémoire des mondes.`;
}

/** Where the people of today stand beside those of before. */
export function standing(day: number, lore: Lore): string {
  const ahead = lore.falls.reduce<FallenPeople | null>((best, f) => (!best || f.days > best.days ? f : best), null);
  if (!ahead) return 'Le premier peuple de cette mémoire : son histoire s’écrit encore.';
  if (day > ahead.days) return 'Aucun peuple n’a vécu aussi longtemps.';
  return `Encore ${many(ahead.days - day + 1, 'jour')} pour vivre plus longtemps que tous les autres (${ahead.people}).`;
}

// ----------------------------------------------------------------- on screen

/** Pages shown at once: beyond that, one asks for the older ones. */
const SHOWN = 6;

const art = (emoji: string): HTMLElement => el('span', { className: 'lore-art', ariaHidden: 'true' }, emoji);
const bar = (share: number): HTMLElement => {
  const fill = el('i');
  fill.style.width = `${share}%`;
  return el('span', { className: 'bar' }, fill);
};

function pageOf(p: Page): HTMLElement {
  const about = [p.rank, souls(p.peak)].filter(Boolean).join(' · ');
  return el(
    'li',
    { className: 'lore-page' },
    el('header', {}, art(p.emoji), el('div', {}, el('strong', {}, p.people), el('span', {}, about))),
    el('div', { className: 'lore-span' }, bar(p.share), el('b', {}, many(p.days, 'jour'))),
    el('p', { className: 'lore-end' }, `${CAUSES[p.cause].emoji} Emporté par ${CAUSES[p.cause].name}`),
    ...(p.epitaph ? [el('blockquote', {}, `« ${p.epitaph} »`)] : []),
    ...(p.lesson ? [el('p', { className: 'lore-lesson' }, '💡 ', p.lesson)] : []),
    ...(p.led ? [el('small', {}, capital(p.led))] : []),
  );
}

function perilOf({ cause, dead, lessons }: Peril): HTMLElement {
  const { emoji, name } = CAUSES[cause];
  const count = [dead ? many(dead, 'mort') : '', lessons.length ? many(lessons.length, 'leçon') : ''].filter(Boolean).join(' · ');
  const line = [el('span', { className: 'lore-art small', ariaHidden: 'true' }, emoji), el('strong', {}, capital(name)), el('span', { className: 'lore-count' }, count)];
  if (!lessons.length) return el('li', {}, el('div', { className: 'lore-peril' }, ...line));
  const told = lessons.map((l) => el('li', { className: l.by === 'llm' ? 'own' : '' }, l.text, el('small', {}, l.by === 'llm' ? `Conclusion de ${l.people}, jour ${l.day}` : `${l.people}, jour ${l.day}`)));
  return el('li', {}, el('details', {}, el('summary', { className: 'lore-peril' }, ...line), el('ul', {}, ...told)));
}

/** Everything the game has learnt from the worlds that ended. */
export function showLore(lore: Lore, forget: () => void, alive?: GameState): void {
  document.getElementById('lore')?.remove();
  const dialog = el('dialog', { id: 'lore' });
  const pages = album(lore);
  const learnt = perils(lore);
  dialog.append(headOf(dialog, { title: '📚 Mémoire des mondes', note: 'Chaque peuple disparu laisse une page ici, et ce qu’il a appris passe au suivant : son esprit relit ces leçons avant chacun de ses choix.' }));

  if (pages.length) {
    const figures: Array<[number, string]> = [
      [lore.worlds, lore.worlds > 1 ? 'mondes commencés' : 'monde commencé'],
      [pages.length, pages.length > 1 ? 'peuples disparus' : 'peuple disparu'],
      [lore.best.days, lore.best.days > 1 ? 'jours, le plus long' : 'jour, le plus long'],
      [lore.best.peak, lore.best.peak >= 1_000_000 ? 'd’âmes, le plus grand' : lore.best.peak > 1 ? 'âmes, le plus grand' : 'âme, le plus grand'],
    ];
    dialog.append(el('ul', { className: 'lore-figures' }, ...figures.filter(([n]) => n).map(([n, what]) => el('li', {}, el('b', {}, formatPop(n)), what))));
  }
  if (alive && !alive.doom.fallen) {
    const r = runRecord(alive);
    const day = dayNumber(alive);
    dialog.append(
      el(
        'section',
        { className: 'lore-now' },
        art(rankDef(r.rank).emoji),
        el(
          'div',
          {},
          el('span', { className: 'tag' }, 'En ce moment'),
          el('strong', {}, alive.people?.name ?? 'Ton peuple'),
          el('p', {}, `${capital(rankDef(r.rank).name)} · jour ${day} · ${souls(alive.doom.best)} au plus`),
          el('p', { className: 'note' }, standing(day, lore)),
        ),
      ),
    );
  }
  if (!pages.length && !learnt.length) {
    dialog.append(el('p', { className: 'lore-blank' }, el('span', { ariaHidden: 'true' }, '🕯️'), 'Aucun peuple ne s’est encore éteint. Quand cela viendra, son nom, ses derniers mots et ce qu’il a appris seront gardés ici.'));
  }
  if (pages.length) {
    const list = el('ul', { className: 'lore-album' }, ...pages.slice(0, SHOWN).map(pageOf));
    dialog.append(el('h2', {}, 'Les peuples disparus'), list);
    const rest = pages.slice(SHOWN);
    if (rest.length) {
      const more = el('button', { type: 'button' as const, className: 'lore-more', textContent: rest.length > 1 ? `Voir les ${rest.length} plus anciens` : 'Voir le plus ancien' });
      more.onclick = () => {
        list.append(...rest.map(pageOf));
        more.remove();
      };
      dialog.append(more);
    }
  }
  if (learnt.length) dialog.append(el('h2', {}, 'Ce qui les a emportés'), el('ul', { className: 'lore-perils' }, ...learnt.map(perilOf)));

  const rows = compareModels(lore.falls);
  if (rows.length) {
    const longest = Math.max(1, ...rows.map((m) => m.medianDays));
    dialog.append(
      el('h2', {}, 'Les esprits comparés'),
      el(
        'ul',
        { className: 'lore-minds' },
        ...rows.map((m) =>
          el(
            'li',
            {},
            el('strong', {}, m.model),
            el('div', { className: 'lore-span' }, bar(Math.max(3, Math.round((m.medianDays / longest) * 100))), el('b', {}, many(Math.round(m.medianDays), 'jour'))),
            el(
              'small',
              {},
              [
                many(m.peoples, 'peuple'),
                m.peoples > 1 ? `record ${many(m.bestDays, 'jour')}` : '',
                `${souls(m.peak)} au plus`,
                rankDef(m.rank).name,
                `${many(Math.round(m.help), 'coup de pouce', 'coups de pouce')} par peuple`,
                `${Math.round(m.reliability * 100)} % de choix valides`,
              ]
                .filter(Boolean)
                .join(' · '),
            ),
          ),
        ),
      ),
      el('p', { className: 'note' }, 'La barre donne la durée de vie médiane de leurs peuples. Un peuple compte pour l’esprit qui l’a mené le plus longtemps ; quand tu l’as beaucoup aidé, il en dit moins sur cet esprit.'),
    );
  }
  // Nothing to forget before something was learnt.
  if (pages.length || learnt.length) {
    const erase = el('button', { type: 'button' as const, className: 'danger', textContent: 'Tout oublier' });
    erase.onclick = async () => {
      if (!(await sure({ emoji: '📚', title: 'Effacer toute la mémoire ?', text: 'Les pages de cet album et leurs leçons disparaissent. Le prochain peuple ne saura plus rien des précédents.', yes: 'Tout oublier', no: 'Garder', grave: true }))) return;
      forget();
      dialog.close();
    };
    dialog.append(el('div', { className: 'dialog-actions' }, erase));
  }
  leaveBeside(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
