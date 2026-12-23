import { TOOLS, TOOL_IDS, type SkillId, type ToolId } from '../sim/catalog';
import { CHORES } from '../sim/chores';
import { activity } from '../sim/daily';
import { WISH_COST } from '../sim/keepers';
import { DAY_LENGTH } from '../sim/seasons';
import { missingFor, skillStatus } from '../sim/sim';
import { PLACE_SOURCES, TOOL_SOURCES, type Source } from '../sim/sources';
import { ownTree, skillName } from '../sim/trails';
import type { Building, GameState, Settler, WorkshopKind } from '../sim/types';
import { WORKSHOPS, WORKSHOP_KINDS, enoughFor, gainText, inside, isWorkshop, lacking, placeOf, wished, type Gain } from '../sim/workshops';
import type { UiSound } from '../audio/sound';
import { escapeHtml } from './chat';
import { headOf, leaveBeside } from './dialog';
import { sourceAnchor } from './facts';
import { plateOf, platedAlready, portraitOf } from './icons';
import { capitalize } from './person';
import './works.css';

/**
 * Everything they have built and everything they hold in their hands, on two
 * walls of pictures: what is there, who looks after it, what they could have
 * next, and the shadows of what they cannot think of yet. Whatever one picks
 * is told beside the wall: who is at it right now, what it brings, and what is
 * known of the real ones. The creator may whisper the idea of a place, or give
 * a tool before anyone makes it.
 */

export interface WorksActions {
  /** Whispers the idea of a place to the builders. */
  wish(kind: WorkshopKind): void;
  gift(id: ToolId): void;
  /** Goes and sees someone. */
  look(id: number): void;
  /** Goes and sees a corner of the village, from close by. */
  visit(x: number, y: number, close: boolean): void;
  ui(kind: UiSound): void;
}

export type Wall = 'places' | 'tools';
/** Theirs; being built; within reach; one discovery away; still a mystery. */
export type Stand = 'there' | 'going' | 'open' | 'next' | 'far';

export interface Work {
  id: WorkshopKind | ToolId;
  name: string;
  stand: Stand;
  /** One line under the name: whose it is, how far it has come, or what it waits for. */
  about: string;
}

const dayOf = (time: number): number => Math.floor(time / DAY_LENGTH) + 1;

function reach(state: GameState, requires: readonly SkillId[]): Extract<Stand, 'open' | 'next' | 'far'> {
  const missing = missingFor(state, requires);
  return !missing.length ? 'open' : missing.every((m) => skillStatus(state, m) === 'available') ? 'next' : 'far';
}

/** What still has to be found. A people that grows its own tree finds things under names nobody knows yet. */
function after(state: GameState, requires: readonly SkillId[]): string {
  const missing = missingFor(state, requires);
  if (!missing.length) return '';
  return ownTree(state) ? `après ${missing.length > 1 ? `${missing.length} découvertes` : 'une découverte'}` : `après ${missing.map((m) => skillName(state, m).toLowerCase()).join(' et ')}`;
}

/** A small hamlet lives on the places of the village next to it. */
const leansOn = (state: GameState): boolean => !!state.town?.plan;

/** The places of a village, one by one, in the order they come to mind. */
export function placesOf(state: GameState): Work[] {
  return WORKSHOP_KINDS.map((id): Work => {
    const { name } = WORKSHOPS[id];
    const b = state.buildings.find((o) => o.kind === id);
    if (b && b.progress >= 1) return { id, name, stand: 'there', about: state.settlers.some((s) => s.id === b.keeper) ? (b.keeperName ?? '') : 'à tout le monde' };
    if (b) return { id, name, stand: 'going', about: `en chantier, ${Math.floor(b.progress * 100)} %` };
    const { skills, people, other } = lacking(state, id);
    let stand = reach(state, WORKSHOPS[id].requires);
    if (leansOn(state)) stand = 'far';
    if (stand === 'open' && other) return { id, name, stand: 'next', about: 'pas encore le moment' };
    if (stand === 'open' && !enoughFor(state, id)) return { id, name, stand: 'next', about: `il faudrait être ${WORKSHOPS[id].pop}` };
    if (stand === 'open') return { id, name, stand, about: state.wish === id ? 'ils y pensent' : people ? `encore ${people} personne${people > 1 ? 's' : ''}` : 'ils savent le faire' };
    return { id, name, stand, about: after(state, skills) };
  });
}

/** What they hold in their hands, in the order it was thought of. */
export function toolsOf(state: GameState): Work[] {
  return TOOL_IDS.map((id): Work => {
    const { name, at, requires } = TOOLS[id];
    if (state.tools.includes(id)) return { id, name, stand: 'there', about: state.makers[id]?.by ?? 'offert par toi' };
    const stand = reach(state, requires);
    return { id, name, stand, about: stand === 'open' ? (placeOf(state, at) ? 'bientôt' : `il manque ${WORKSHOPS[at].the}`) : after(state, requires) };
  });
}

const SHELVES: Record<Wall, ReadonlyArray<readonly [title: string, stands: readonly Stand[]]>> = {
  places: [['Au village', ['there']], ['À leur portée', ['going', 'open']], ['Plus tard', ['next']]],
  tools: [['Entre leurs mains', ['there']], ['À leur portée', ['open']], ['Plus tard', ['next']]],
};

const plate = (id: string): string => `<img data-plate="${id}" alt="">`;

function tile(w: Work, chosen: boolean): string {
  return `<button type="button" class="work ${w.stand}" data-work="${w.id}" aria-pressed="${chosen}"><span class="work-view">${plate(w.id)}</span><strong>${escapeHtml(capitalize(w.name))}</strong><small>${escapeHtml(w.about)}</small></button>`;
}

/** One wall of pictures: every text is escaped. */
export function wallHtml(state: GameState, wall: Wall, chosen: string | null): string {
  const works = wall === 'places' ? placesOf(state) : toolsOf(state);
  const shelves = SHELVES[wall].flatMap(([title, stands]) => {
    const here = works.filter((w) => stands.includes(w.stand)).sort((a, b) => stands.indexOf(a.stand) - stands.indexOf(b.stand));
    return here.length ? [`<h2>${title} <b>${here.length}</b></h2><div class="work-shelf">${here.map((w) => tile(w, w.id === chosen)).join('')}</div>`] : [];
  });
  const far = works.filter((w) => w.stand === 'far');
  // What nobody can think of yet: how many shadows are left, and nothing of what they are.
  if (far.length && !leansOn(state)) shelves.push(`<div class="work-far"><p>Et ${far.length} autre${far.length > 1 ? 's' : ''} que personne n’imagine encore.</p><div aria-hidden="true">${far.map((w) => `<span>${plate(w.id)}</span>`).join('')}</div></div>`);
  if (!shelves.length || (wall === 'places' && !works.some((w) => w.stand !== 'far'))) shelves.unshift(`<p class="empty">${leansOn(state) ? 'Un hameau, quelques toits, des champs : pour le four et le puits, on va chez les voisins.' : 'Rien encore. Il leur faut d’abord apprendre une chose ou deux.'}</p>`);
  return shelves.join('');
}

/** What is going on, in a line above the wall. */
export function leadOf(state: GameState, wall: Wall): string {
  if (wall === 'tools') return 'Un outil naît dans un de leurs ateliers, quand quelqu’un a le savoir et le temps. Tu peux aussi le leur offrir.';
  if (leansOn(state)) return 'Ce hameau est trop petit pour avoir ses propres ateliers.';
  const going = state.buildings.find((b) => isWorkshop(b.kind) && b.progress < 1);
  if (going) return `En ce moment, ils bâtissent ${WORKSHOPS[going.kind as WorkshopKind].the}.`;
  const wish = wished(state);
  if (wish) return `${capitalize(WORKSHOPS[wish].the)} : tu leur en as soufflé l’idée, ils s’y mettent dès que possible.`;
  return 'Ils les bâtissent à leur idée, l’un après l’autre. Tu peux leur souffler le prochain.';
}

/** Whoever is at it this very moment. */
function busyAt(state: GameState, id: WorkshopKind | ToolId): Settler | undefined {
  const tool = !isWorkshop(id);
  return state.settlers.find((s) => {
    const { task } = s;
    if (task.kind !== 'life' || task.phase !== 'do') return false;
    if (tool) return task.chore === `use:${id}` || (task.act === 'make' && task.tool === id);
    return (!!task.chore && CHORES[task.chore].place === id) || (task.act === 'make' && !!task.tool && TOOLS[task.tool].at === id);
  });
}

/** « Zoé sort le pain du four », while someone does. */
export function nowHtml(state: GameState, id: WorkshopKind | ToolId): string {
  const who = busyAt(state, id);
  if (!who) return '';
  const { emoji, text } = activity(state, who);
  return `<button type="button" class="link" data-person="${who.id}" title="Aller voir ${escapeHtml(who.name)}">${emoji}<span>En ce moment, <b>${escapeHtml(who.name)}</b> ${escapeHtml(text)}</span></button>`;
}

/** Whoever something belongs to, or comes from: a face when they are still there, their name when they are not. */
function hands(state: GameState, name: string, id: number | undefined, title: string, text: string): string {
  const who = state.settlers.find((s) => (id === undefined ? s.name === name : s.id === id));
  const words = `<span class="tie-words"><strong>${escapeHtml(name)}</strong> <em>${escapeHtml(title)}</em><small>${escapeHtml(text)}</small></span>`;
  if (!who) return `<div class="tie gone"><span class="portrait">🕯️</span>${words}</div>`;
  const face = portraitOf(who);
  return `<button type="button" class="tie" data-person="${who.id}" title="Aller voir ${escapeHtml(who.name)}"><span class="portrait">${face ? `<img src="${face}" alt="">` : ''}</span>${words}</button>`;
}

const rows = (list: ReadonlyArray<readonly [string, string]>): string => (list.length ? `<dl>${list.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : '');
const brings = (gain: Gain): Array<readonly [string, string]> => (Object.keys(gain).length ? [['Apporte', escapeHtml(gainText(gain))]] : []);
const factOf = (fact: string, source: Source): string => `<div class="work-fact"><strong>Dans notre histoire</strong><p>${escapeHtml(fact)}</p>${sourceAnchor(source)}</div>`;

/** A button that costs inspiration, and what it says when it cannot be pressed. */
function buy(state: GameState, act: string, verb: string, cost: number, held = ''): string {
  const short = Math.ceil(cost - state.inspiration - 1e-9);
  const why = held || (short > 0 ? `Il te manque ${short} ✨ d’inspiration.` : '');
  return `<button type="button" class="primary buy" ${act}${why ? ' disabled' : ''}>${verb}<span class="price">${cost} ✨</span></button>${why ? `<p class="note">${why}</p>` : ''}`;
}

function placeCard(state: GameState, id: WorkshopKind): string {
  const def = WORKSHOPS[id];
  const w = placesOf(state).find((o) => o.id === id) as Work;
  const b = state.buildings.find((o) => o.kind === id) as Building;
  const made = TOOL_IDS.filter((t) => TOOLS[t].at === id);
  const born = made.filter((t) => state.tools.includes(t));
  const waits = made.filter((t) => !state.tools.includes(t) && reach(state, TOOLS[t].requires) === 'open');
  const parts: string[] = [];
  const goods: Array<readonly [string, string]> = [...brings(def.gain)];
  const chips = [...born, ...waits].map((t) => `<button type="button" class="chip-tool${born.includes(t) ? '' : ' waits'}" data-tool="${t}" data-tip="${escapeHtml(born.includes(t) ? `Né ici${state.makers[t] ? `, des mains de ${state.makers[t].by}` : ''}.` : 'Quelqu’un finira par en avoir l’idée.')}" data-tip-name="${escapeHtml(TOOLS[t].name)}" aria-label="${escapeHtml(TOOLS[t].name)}">${plate(t)}</button>`);
  if (w.stand === 'there') {
    if (b.keeperName !== undefined) parts.push(hands(state, b.keeperName, b.keeper, 's’en occupe', def.keeps));
    parts.push('<div id="works-now"></div>');
    if (chips.length) goods.push(['On y fait', `<span class="chips">${chips.join('')}</span>`]);
    parts.push(rows(goods), `<button type="button" class="primary" data-visit="${b.x},${b.y}">👣 Aller voir</button>`);
  } else {
    goods.push(['Demande', [def.wood ? `${def.wood} 🪵` : '', def.stone ? `${def.stone} 🪨` : '', def.shore ? 'un bord d’eau' : ''].filter(Boolean).join(' · ')]);
    parts.push(rows(goods));
    if (w.stand === 'going') parts.push(`<div class="bar"><i style="width:${Math.floor(b.progress * 100)}%"></i></div>`, `<button type="button" class="primary" data-visit="${b.x},${b.y}">👣 Voir le chantier</button>`);
    else if (w.stand === 'open') {
      const wish = wished(state);
      const other = wish && wish !== id ? `${capitalize(WORKSHOPS[wish].the)} d’abord : une idée à la fois.` : '';
      if (wish === id) parts.push('<p class="note">Ils ont l’idée en tête. Il leur faut des bras, du bois et une place.</p>');
      else parts.push(buy(state, `data-wish="${id}"`, 'Souffler l’idée', WISH_COST, other), other ? '' : `<p class="note">${lacking(state, id).people ? 'Seuls, ils attendraient d’être plus nombreux ; avec toi, c’est le prochain.' : 'Ils y viendraient d’eux-mêmes ; avec toi, c’est le prochain.'}</p>`);
    }
  }
  const { people } = lacking(state, id);
  const tag = w.stand === 'there' ? (b.since ? `Depuis le jour ${dayOf(b.since)}` : 'Au village') : w.stand === 'open' && people ? `Il faudrait être ${WORKSHOPS[id].pop}` : capitalize(w.about);
  return cardHtml(id, def.name, w.stand, tag, def.desc, parts, factOf(def.fact, PLACE_SOURCES[id]));
}

function toolCard(state: GameState, id: ToolId): string {
  const def = TOOLS[id];
  const w = toolsOf(state).find((o) => o.id === id) as Work;
  const place = placeOf(state, def.at);
  const maker = state.makers[id];
  const parts: string[] = [];
  const at = place ? `<button type="button" class="link" data-place="${def.at}">${escapeHtml(inside(WORKSHOPS[def.at].the))}</button>` : escapeHtml(inside(WORKSHOPS[def.at].the));
  if (w.stand === 'there') {
    if (maker) parts.push(hands(state, maker.by, undefined, 'a fait le premier', `${capitalize(def.one)}, au jour ${dayOf(maker.time)}`));
    else parts.push('<p class="note">Un cadeau de toi. Depuis, ils en font d’autres sur le même modèle.</p>');
    parts.push('<div id="works-now"></div>', rows([...brings(def.gain), ['Se fait', at]]));
  } else {
    parts.push(rows([...brings(def.gain), ['Se fait', at]]));
    if (w.stand === 'open') parts.push(buy(state, `data-gift="${id}"`, 'Offrir', def.inspirationCost), `<p class="note">${place ? `Quelqu’un finira par en faire un, ${escapeHtml(inside(WORKSHOPS[def.at].the))}.` : `Ils n’en feront pas eux-mêmes avant d’avoir bâti ${escapeHtml(WORKSHOPS[def.at].the)}.`}</p>`);
  }
  const tag = w.stand === 'there' ? (maker ? 'Fait de leurs mains' : 'Offert par toi') : w.stand === 'open' ? 'À leur portée' : capitalize(w.about);
  return cardHtml(id, def.name, w.stand, tag, def.desc, parts, factOf(def.fact, TOOL_SOURCES[id]));
}

function cardHtml(id: string, name: string, stand: Stand, tag: string, desc: string, parts: readonly string[], fact: string): string {
  return `<div class="work-plate ${stand}">${plate(id)}</div><header><h2>${escapeHtml(capitalize(name))}</h2><span class="tag${stand === 'there' ? '' : ' free'}">${escapeHtml(tag)}</span></header><p class="desc">${escapeHtml(desc)}</p>${parts.join('')}${fact}`;
}

export const cardOf = (state: GameState, id: WorkshopKind | ToolId): string => (isWorkshop(id) ? placeCard(state, id) : toolCard(state, id));

/** The card shown when the pointer is on one of the places of the village. */
export function placeTip(state: GameState, b: Building): string | null {
  if (!isWorkshop(b.kind)) return null;
  const { emoji, name, gain, keeps } = WORKSHOPS[b.kind];
  const gains = gainText(gain);
  const under = b.progress >= 1 ? gains : b.damaged ? 'en réparation après l’orage' : `en chantier, ${Math.floor(b.progress * 100)} %`;
  const who = busyAt(state, b.kind);
  const lines = b.progress < 1 ? '' : `${b.keeperName ? `<p><b>${escapeHtml(b.keeperName)}</b> s’en occupe. ${escapeHtml(keeps)}.</p>` : ''}${who ? `<p>En ce moment, ${escapeHtml(who.name)} ${escapeHtml(activity(state, who).text)}.</p>` : ''}`;
  return `<strong>${emoji} ${escapeHtml(capitalize(name))}</strong><small>${escapeHtml(under)}</small>${lines}`;
}

export class Works {
  private readonly dialog = document.createElement('dialog');
  private readonly wall: HTMLElement;
  private readonly card: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly lead: HTMLElement;
  private readonly opener = document.getElementById('to-works') as HTMLButtonElement;
  private on: Wall = 'places';
  private chosen: Record<Wall, WorkshopKind | ToolId | null> = { places: null, tools: null };
  private state: GameState | null = null;
  private readonly said = new WeakMap<Element, string>();
  /** Pictures still to be taken, the ones in sight first. */
  private film: string[] = [];
  private filming = 0;

  constructor(private readonly actions: WorksActions) {
    const { dialog } = this;
    dialog.id = 'works';
    dialog.dataset.key = 'b';
    const back = Object.assign(document.createElement('button'), { type: 'button' as const, id: 'works-back', innerHTML: '<span aria-hidden="true">←</span> Tout voir' });
    dialog.append(headOf(dialog, { title: '🏗️ Bâtiments et outils', tools: [back], leave: 'Revenir au village (Échap ou B)' }));
    const rest = document.createElement('div');
    rest.id = 'works-rest';
    rest.innerHTML = [
      '<div id="works-side"><div id="works-tabs" class="tabs" role="tablist" aria-label="Ce qu’ils ont">',
      '<button type="button" role="tab" data-wall="places" aria-controls="works-wall">Bâtiments <b></b></button><button type="button" role="tab" data-wall="tools" aria-controls="works-wall">Outils <b></b></button></div>',
      '<p id="works-lead" class="note"></p><div id="works-wall" role="tabpanel"></div></div><aside id="works-card" aria-live="polite"></aside>',
    ].join('');
    dialog.append(rest);
    document.body.append(dialog);
    const find = (id: string): HTMLElement => dialog.querySelector<HTMLElement>(`#${id}`)!;
    [this.wall, this.card, this.tabs, this.lead] = [find('works-wall'), find('works-card'), find('works-tabs'), find('works-lead')];
    leaveBeside(dialog);
    dialog.addEventListener('click', (e) => this.press(e.target as Element));
    dialog.addEventListener('close', () => {
      this.opener.setAttribute('aria-expanded', 'false');
      cancelAnimationFrame(this.filming);
      this.filming = 0;
    });
    back.addEventListener('click', () => {
      dialog.classList.remove('reading');
      this.wall.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    });
    this.opener.addEventListener('click', () => this.open());
  }

  get opened(): boolean {
    return this.dialog.open;
  }

  /** Opens it on something, or on what was last looked at. */
  open(what?: WorkshopKind | ToolId): void {
    if (!this.state || document.querySelector('dialog[open], #tour')) return;
    this.actions.ui('open');
    this.dialog.classList.toggle('reading', what !== undefined);
    if (what !== undefined) this.pick(what);
    this.print();
    this.opener.setAttribute('aria-expanded', 'true');
    this.dialog.showModal();
    this.wall.scrollTop = 0;
    this.card.scrollTop = 0;
    this.wall.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
    this.develop();
  }

  private pick(what: WorkshopKind | ToolId): void {
    this.on = isWorkshop(what) ? 'places' : 'tools';
    this.chosen[this.on] = what;
  }

  private press(on: Element): void {
    const { state } = this;
    const data = on.closest<HTMLElement>('button')?.dataset;
    if (!data || !state) return;
    const { wall, work, person, visit, wish, gift, tool, place } = data;
    if (wall) {
      this.on = wall as Wall;
      this.dialog.classList.remove('reading');
      this.wall.scrollTop = 0;
      this.actions.ui('click');
    } else if (work || tool || place) {
      this.pick((work ?? tool ?? place) as WorkshopKind | ToolId);
      this.dialog.classList.add('reading');
      this.card.scrollTop = 0;
      this.actions.ui('click');
    } else if (wish) this.actions.wish(wish as WorkshopKind);
    else if (gift) this.actions.gift(gift as ToolId);
    else if (person) {
      this.dialog.close();
      return this.actions.look(Number(person));
    } else if (visit) {
      this.dialog.close();
      const [x, y] = visit.split(',').map(Number);
      return this.actions.visit(x!, y!, true);
    } else return;
    this.print();
    if (tool || place) this.wall.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
    this.develop();
  }

  update(state: GameState): void {
    if (this.state !== state) this.chosen = { places: null, tools: null };
    this.state = state;
    const n = String(state.buildings.filter((b) => isWorkshop(b.kind) && b.progress >= 1).length + state.tools.length);
    const badge = this.opener.querySelector('.badge')!;
    if (badge.textContent !== n) badge.textContent = n;
    if (!this.dialog.open) return;
    this.print();
    this.develop();
  }

  /** Writes only what changed; the pictures already taken stay, and the keyboard keeps its place. */
  private set(node: Element, html: string): void {
    if (this.said.get(node) === html) return;
    this.said.set(node, html);
    const held = node.contains(document.activeElement) ? Object.entries((document.activeElement as HTMLElement).dataset)[0] : undefined;
    node.innerHTML = html;
    if (held) node.querySelector<HTMLElement>(`[data-${held[0].replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${held[1]}"]`)?.focus({ preventScroll: true });
  }

  private print(): void {
    const state = this.state as GameState;
    const works = this.on === 'places' ? placesOf(state) : toolsOf(state);
    // Something is always told: what they are building, or what came last.
    let chosen = this.chosen[this.on];
    if (!chosen || !works.some((w) => w.id === chosen && w.stand !== 'far')) {
      const latest = [...works.filter((w) => w.stand === 'there')].sort((a, b) => bornAt(state, b.id) - bornAt(state, a.id))[0];
      chosen = this.chosen[this.on] = (works.find((w) => w.stand === 'going') ?? latest ?? works.find((w) => w.stand === 'open') ?? works.find((w) => w.stand === 'next'))?.id ?? null;
    }
    for (const tab of this.tabs.children) {
      const { wall } = (tab as HTMLElement).dataset;
      tab.setAttribute('aria-selected', String(wall === this.on));
      const have = (wall === 'places' ? placesOf(state) : toolsOf(state)).filter((w) => w.stand === 'there').length;
      this.set(tab.querySelector('b')!, `${have}/${wall === 'places' ? WORKSHOP_KINDS.length : TOOL_IDS.length}`);
    }
    this.set(this.lead, leadOf(state, this.on));
    this.set(this.wall, wallHtml(state, this.on, chosen));
    // What changes by the second is written apart: the rest of the card can be read in peace.
    this.set(this.card, chosen ? cardOf(state, chosen) : '<p class="empty">Leur premier ouvrage viendra bientôt.</p>');
    const now = this.card.querySelector('#works-now');
    if (now && chosen) this.set(now, nowHtml(state, chosen));
  }

  /** Hangs the pictures already taken, and takes the others one frame at a time. */
  private develop(): void {
    this.film = [];
    for (const img of this.dialog.querySelectorAll<HTMLImageElement>('img[data-plate]:not([src])')) {
      const id = img.dataset.plate!;
      const url = platedAlready(id);
      if (url) img.src = url;
      else if (url === undefined && !this.film.includes(id)) this.film.push(id);
    }
    if (this.film.length && !this.filming) this.filming = requestAnimationFrame(() => this.expose());
  }

  private expose(): void {
    this.filming = 0;
    const id = this.film.shift();
    if (!id) return;
    const url = plateOf(id as WorkshopKind | ToolId);
    if (url) for (const img of this.dialog.querySelectorAll<HTMLImageElement>(`img[data-plate="${id}"]`)) img.src = url;
    if (this.film.length && this.dialog.open) this.filming = requestAnimationFrame(() => this.expose());
  }
}

/** When something came to the village: what was given has no date, and comes first. */
function bornAt(state: GameState, id: WorkshopKind | ToolId): number {
  return isWorkshop(id) ? (placeOf(state, id)?.since ?? 0) : (state.makers[id]?.time ?? 0);
}
