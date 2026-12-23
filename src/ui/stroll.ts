import type { UiSound } from '../audio/sound';
import { ZOOM_MAX } from '../render/camera';
import { hidden, vantage, type Regard } from '../render/lookout';
import type { Renderer } from '../render/renderer';
import { relation, type RelationKind } from '../sim/bonds';
import { activity, momentOf, type Moment } from '../sim/daily';
import { CRAFTS, DREAMS } from '../sim/people';
import { formatPop, population, rankDef } from '../sim/ranks';
import { DAY_LENGTH, SEASONS, seasonOf } from '../sim/seasons';
import { ADULT_AGE, dayNumber, litFire } from '../sim/sim';
import type { Act, GameEvent, GameState, Settler } from '../sim/types';
import { ageOf, capitalize } from './person';
import { portraitOf } from './icons';
import './stroll.css';

/**
 * « Flâner »: the interface steps aside and the eye wanders through the
 * village by itself, from a quarrel to a flute being carved to the evening
 * fire, with a line to say who this is and what they are at. Made to be left
 * on for hours. It never touches the world: what it shows would have happened
 * all the same, and the chance it uses is its own.
 */

export interface Shot {
  kind: 'village' | 'fire' | 'people';
  /** Whom it is about; the eye stays with the first. */
  who: number[];
  /** What is going on: two shots of the same thing in a row are one too many. */
  act: string;
  weight: number;
  zoom: number;
  /** The side it is best seen from; none for someone on their way. */
  side?: Regard['side'];
}

/** How much one would like to see each thing they do. */
const ACTS: Record<Act, number> = { gift: 9, care: 8, chat: 4, walk: 7, visit: 6, craft: 5.5, make: 8, study: 5, play: 6, watch: 5, muse: 2.5, tend: 3.5, vigil: 3 };
const TALKS: Record<string, number> = { quarrel: 10, makeup: 10, tender: 8, couple: 5.5, think: 5 };

/** How many are around the fire. */
const circle = (state: GameState): number => state.settlers.filter((s) => s.task.kind === 'life' && s.task.act === 'vigil' && s.task.phase === 'do').length;

/** Everything there is to see right now. */
export function shotsOf(state: GameState): Shot[] {
  const out: Shot[] = [{ kind: 'village', who: [], act: 'village', weight: 1, zoom: 1.25 }];
  const vigil = state.vigil;
  // Only a tale and a song are someone's: the rest of the evening belongs to everyone.
  if (vigil && litFire(state) && circle(state) > 1) out.push({ kind: 'fire', who: vigil.kind === 'tale' || vigil.kind === 'song' ? [vigil.who] : [], act: `fire:${vigil.kind}`, weight: vigil.kind === 'hush' ? 6 : 14, zoom: 2.6 });
  for (const s of state.settlers) {
    const t = s.task;
    const people = (act: string, weight: number, other?: number, busy = true): void => {
      const with_ = other !== undefined && state.settlers.some((o) => o.id === other) ? [other] : [];
      const side = !busy ? undefined : act === 'walk' || act === 'watch' ? 'back' : with_.length ? 'profile' : 'front';
      out.push({ kind: 'people', who: [s.id, ...with_], act, weight, zoom: !busy ? 2.8 : side === 'back' ? 3 : with_.length ? 3.5 : 3.7, side });
    };
    if (t.kind === 'life') {
      const here = t.phase === 'do';
      if (t.act === 'vigil' && here) continue; // seen all together, around the fire
      if (t.act === 'chat') {
        // A conversation has two sides and is one scene.
        if (here && t.other !== undefined && t.other < s.id && state.settlers.some((o) => o.id === t.other && o.task.kind === 'life' && o.task.act === 'chat' && o.task.other === s.id)) continue;
        people(`chat:${t.mood ?? ''}`, here ? (TALKS[t.mood ?? ''] ?? ACTS.chat) : 1, here ? t.other : undefined, here);
      } else people(t.act, here ? ACTS[t.act] : t.act === 'gift' || t.act === 'care' ? 4 : 1, here && t.act !== 'craft' ? t.other : undefined, here);
    } else if (t.kind === 'gather') people(`gather:${t.source}`, t.phase === 'work' ? 2.6 : 1, undefined, t.phase === 'work');
    else if (t.kind === 'build') people('build', t.phase === 'go' ? 1 : 3.6, undefined, t.phase !== 'go');
    else if (t.kind === 'eat') people('eat', t.phase === 'go' ? 0.4 : 1.4, undefined, t.phase !== 'go');
    // Behind closed shutters there is nothing to see but a house, which is enough for the night.
    else if (t.kind === 'sleep') out.push({ kind: 'people', who: [s.id], act: 'sleep', weight: 0.3, zoom: 2.2 });
    else people('rest', 0.5, undefined, false);
  }
  return out;
}

/** What was shown lately: how many shots ago each person was, and each kind of scene. */
export interface Memory {
  people: ReadonlyMap<number, number>;
  acts: readonly string[];
}

const head = (act: string): string => act.split(':')[0]!;

/** Weighs what there is to see against what was just seen: another face, another gesture, and the village as a whole now and then. */
export function freshness(shot: Shot, memory: Memory): number {
  const since = memory.acts.length - 1 - memory.acts.lastIndexOf(shot.act);
  if (shot.kind === 'village') {
    const last = memory.acts.lastIndexOf('village');
    return last < 0 ? 3 : Math.min(3, ((memory.acts.length - 1 - last) / 4) ** 2);
  }
  if (shot.kind === 'fire') return memory.acts.at(-1) === shot.act ? 0.25 : 1;
  const faces = shot.who.map((id) => {
    const seen = memory.people.get(id);
    return seen === undefined ? 1.4 : Math.min(1, 0.06 + seen / 9);
  });
  const face = faces.reduce((a, b) => a + b, 0) / faces.length;
  const last = memory.acts.at(-1);
  const act = last !== undefined && head(last) === head(shot.act) ? 0.3 : memory.acts.includes(shot.act) ? Math.min(1, 0.4 + since * 0.15) : 1;
  return face * act;
}

export function choose(shots: readonly Shot[], memory: Memory, chance: () => number): Shot | null {
  const weights = shots.map((s) => s.weight * freshness(s, memory));
  let at = chance() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < shots.length; i++) if ((at -= weights[i]!) < 0) return shots[i]!;
  return shots[0] ?? null;
}

const HOURS: Record<Moment, string> = { dawn: 'le jour se lève', morning: 'le matin', noon: 'midi', afternoon: 'l’après-midi', dusk: 'le soir tombe', vigil: 'la veillée', night: 'la nuit' };

export interface Caption {
  title: string;
  text: string;
  /** Something about them one may not know yet. */
  aside: string;
}

const dayOf = (time: number): number => Math.floor(time / DAY_LENGTH) + 1;

/** Who this is, what they are at, and a little more; `turn` changes what is told of someone from one time to the next. */
export function captionOf(state: GameState, shot: Shot, turn: number): Caption {
  const season = SEASONS[seasonOf(state)].name;
  const when = `${season}, jour ${dayNumber(state)}`;
  const [a, b] = shot.who.map((id) => state.settlers.find((s) => s.id === id));
  if (shot.kind === 'village' || (shot.kind === 'people' && !a)) {
    return { title: state.people?.name ?? 'Petit Peuple', text: `${when}, ${HOURS[momentOf(state)]}`, aside: `${capitalize(rankDef(state.rank).name)} de ${formatPop(population(state))} habitants` };
  }
  if (shot.kind === 'fire') {
    const kind = state.vigil?.kind;
    const text =
      kind === 'dance' ? 'Tout le monde danse autour du feu'
      : kind === 'tale' && a ? `${a.name} raconte ${state.vigil!.about}`
      : kind === 'song' && a ? `${a.name} chante, les autres fredonnent`
      : kind === 'talk' ? 'On bavarde entre voisins'
      : 'Le bois crépite, personne ne dit rien';
    return { title: 'La veillée', text, aside: `${when} · ${circle(state)} autour du feu` };
  }
  const s = a as Settler;
  const text = shot.act === 'news:birth' ? 'Ouvre les yeux sur le monde' : shot.act === 'news:arrival' ? 'Vient d’arriver, en suivant une fumée' : capitalize(activity(state, s).text);
  if (b) {
    const r = relation(state, s, b);
    const last = r?.tale.at(-1);
    const both = shot.act === 'news:union' ? 'Ne font plus qu’un foyer' : TOGETHER.find(([one]) => text === `${one} avec ${b.name}`)?.[1];
    return {
      title: both ? `${s.name} et ${b.name}` : s.name,
      text: both ?? text,
      aside: last ? `Jour ${dayOf(last.time)} : ${last.text}` : r ? (TIES[r.kind] ?? capitalize(r.label)) : 'Leur toute première conversation',
    };
  }
  const great = s.diary.filter((m) => m.big);
  const portrait = [s.age < ADULT_AGE || s.elder ? capitalize(ageOf(s)) : s.craft ? CRAFTS[s.craft].title : '', DREAMS[s.dream].label].filter(Boolean).join(' · ');
  const told = great.length && turn % 2 ? great[Math.floor(turn / 2) % great.length]! : null;
  return { title: s.name, text, aside: told ? `Jour ${dayOf(told.time)} : ${told.text}` : portrait };
}
/** What two people are to each other, said of both. */
const TIES: Partial<Record<RelationKind, string>> = { couple: 'Partagent leur vie', love: 'Un cœur qui bat plus fort', child: 'Parent et enfant', parent: 'Parent et enfant', sibling: 'De la même fratrie', close: 'Inséparables' };
/** What someone does with someone else, then the same said of both. */
const TOGETHER: ReadonlyArray<readonly [string, string]> = [
  ['Bavarde', 'Bavardent'],
  ['Se dispute', 'Se disputent'],
  ['Fait la paix', 'Font la paix'],
  ['Échange des idées', 'Échangent des idées'],
  ['Regarde la mer', 'Regardent la mer'],
  ['Joue', 'Jouent ensemble'],
];

/** True while what the shot is about is still going on. */
export function goesOn(state: GameState, shot: Shot): boolean {
  if (shot.kind === 'village') return true;
  if (shot.kind === 'fire') return !!state.vigil && `fire:${state.vigil.kind}` === shot.act && circle(state) > 1;
  return shotsOf(state).some((s) => s.kind === 'people' && s.act === shot.act && s.who.includes(shot.who[0]!));
}

/** Seconds a shot lasts at most, and at least, were it over at once. */
const MOST = { village: 16, fire: 80, people: 50 } as const;
const LEAST = 8;
/** Seconds the eye lingers once the scene is over. */
const LINGER = 3;
/** Beyond this many tiles one does not walk there: the picture closes, and opens elsewhere. */
const WALK = 8;
/** Seconds without a move of the hand before the pointer and the buttons fade. */
const STILL = 3200;

export interface StrollHooks {
  state(): GameState;
  renderer: Renderer;
  /** Stops wandering at someone's side, with their card. */
  meet(id: number): void;
  /** The interface has just stepped aside, or is back. */
  turned(on: boolean): void;
  ui(kind: UiSound): void;
}

export class Stroll {
  on = false;
  private shot: Shot | null = null;
  private age = 0;
  private gone = 0;
  private look = 0;
  private turn = 0;
  private readonly people = new Map<number, number>();
  private acts: string[] = [];
  private wish: Shot | null = null;
  private slides = 0;
  private veiled = 0;
  private world: GameState | null = null;
  private lock: { release(): Promise<void> } | null = null;
  private quiet = 0;
  private said = '';
  private readonly root = document.createElement('section');
  private readonly card = document.createElement('button');
  private readonly faces = document.createElement('span');
  private readonly title = document.createElement('strong');
  private readonly text = document.createElement('span');
  private readonly aside = document.createElement('small');
  private readonly veil = document.createElement('div');

  constructor(private readonly hooks: StrollHooks) {
    this.root.id = 'stroll';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Flâner dans le village');
    this.veil.id = 'stroll-veil';
    this.card.type = 'button';
    this.card.className = 'stroll-card';
    this.faces.className = 'stroll-faces';
    const words = Object.assign(document.createElement('span'), { className: 'stroll-words' });
    words.append(this.title, this.text, this.aside);
    this.card.append(this.faces, words);
    const ways = Object.assign(document.createElement('div'), { className: 'stroll-ways' });
    const button = (label: string, key: string, run: () => void): void => {
      const b = Object.assign(document.createElement('button'), { type: 'button' as const, textContent: label, onclick: run });
      if (key) b.append(Object.assign(document.createElement('kbd'), { textContent: key }));
      ways.append(b);
    };
    button('Ailleurs', '→', () => this.next());
    button('Quitter', 'F', () => this.stop());
    this.root.append(this.card, ways);
    document.body.append(this.veil, this.root);
    this.card.addEventListener('click', () => {
      const id = this.shot?.kind === 'people' || this.shot?.kind === 'fire' ? this.shot.who[0] : undefined;
      if (id !== undefined && hooks.state().settlers.some((s) => s.id === id)) hooks.meet(id);
    });
    for (const type of ['pointermove', 'pointerdown'] as const) addEventListener(type, () => this.on && this.stir(), { passive: true });
    addEventListener(
      'keydown',
      (e) => {
        if (!this.on || document.querySelector('dialog[open]')) return;
        if (e.key === 'Escape') this.stop();
        else if (e.key === 'ArrowRight') this.next();
        else return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true,
    );
    // The screen may go dark behind another tab; it is asked to stay lit again on the way back.
    document.addEventListener('visibilitychange', () => this.on && !document.hidden && void this.stayLit());
  }

  toggle(): void {
    if (this.on) this.stop();
    else this.start();
  }

  start(): void {
    if (this.on || document.querySelector('dialog[open], #tour')) return;
    this.on = true;
    this.shot = null;
    this.wish = null;
    this.people.clear();
    this.acts = [];
    this.world = this.hooks.state();
    this.slides = this.hooks.renderer.slides;
    document.body.classList.add('stroll');
    this.root.hidden = false;
    this.hooks.turned(true);
    this.hooks.ui('open');
    this.stir();
    void this.stayLit();
    this.show(shotsOf(this.world)[0]!);
  }

  stop(): void {
    if (!this.on) return;
    this.on = false;
    this.shot = null;
    clearTimeout(this.quiet);
    clearTimeout(this.veiled);
    this.veil.classList.remove('on');
    document.body.classList.remove('stroll', 'still');
    this.root.hidden = true;
    const { renderer } = this.hooks;
    renderer.following = null;
    renderer.aim({ haste: 1, tilt: 0, zoom: Math.min(ZOOM_MAX, renderer.eye.zoom) });
    void this.lock?.release().catch(() => {});
    this.lock = null;
    this.hooks.turned(false);
  }

  /** The hand moved: the pointer and the ways out show for a moment. */
  stir(): void {
    document.body.classList.remove('still');
    clearTimeout(this.quiet);
    this.quiet = window.setTimeout(() => this.on && document.body.classList.add('still'), STILL);
  }

  /** What just happened may be worth going to see at once. */
  tell(events: readonly GameEvent[]): void {
    if (!this.on) return;
    const state = this.hooks.state();
    const named = (name: string): number[] => state.settlers.filter((s) => s.name === name).slice(-1).map((s) => s.id);
    for (const e of events) {
      const who = e.type === 'birth' || e.type === 'arrival' ? named(e.name) : e.type === 'union' ? e.names.flatMap(named) : [];
      if (who.length) this.wish = { kind: 'people', who, act: `news:${e.type}`, weight: 1, zoom: 3.4, side: who.length > 1 ? 'profile' : 'front' };
      else if (e.type === 'rank' || e.type === 'calamity') this.wish = { kind: 'village', who: [], act: 'village', weight: 1, zoom: 1.35 };
    }
  }

  next(): void {
    if (!this.on) return;
    const state = this.hooks.state();
    const shots = shotsOf(state).filter((s) => s.act !== this.shot?.act || s.who[0] !== this.shot.who[0]);
    const shot = this.wish ?? choose(shots, { people: this.people, acts: this.acts }, Math.random);
    this.wish = null;
    if (shot) this.show(shot);
    else this.age = 0;
  }

  /** Once a frame. `playing` is false while the world stands still: so does the eye. */
  tick(dt: number, playing: boolean): void {
    if (!this.on) return;
    const state = this.hooks.state();
    // A dialog, another world, a hand that slides the ground: whoever does that is no longer strolling.
    if (state !== this.world || this.hooks.renderer.slides !== this.slides || document.querySelector('dialog[open], #tour')) return this.stop();
    const shot = this.shot;
    if (!shot) return;
    // Once it is over, what was said of it stays until the eye moves on.
    const over = !goesOn(state, shot);
    if (!over) this.caption(state, shot);
    if (!playing || this.veil.classList.contains('on')) return;
    this.age += dt;
    // It sets off slowly, then keeps up with whoever walks.
    this.hooks.renderer.aim({ haste: Math.min(0.5, 0.13 + this.age * 0.07) });
    if (shot.kind !== 'people' || !shot.who[1]) this.hooks.renderer.drift(dt * 0.018);
    if ((this.look -= dt) < 0) this.stepAside(state, shot);
    // What just happened to someone is over by the time it is told: one stays a while all the same.
    this.gone = over && (!shot.act.startsWith('news:') || this.age > 9) ? this.gone + dt : 0;
    if (this.age > LEAST && (this.wish || this.age > (shot.act === 'sleep' ? MOST.village : MOST[shot.kind]) || this.gone > LINGER)) this.next();
  }

  /** Whoever walks may pass behind a house: the eye turns until they are in sight again. */
  private stepAside(state: GameState, shot: Shot): void {
    this.look = 2.5;
    const { renderer } = this.hooks;
    const at = shot.kind === 'people' ? renderer.standing(shot.who[0]!) : null;
    const { eye } = renderer;
    if (at && hidden(state, at.x, at.y, eye.yaw, eye.tilt) > 0.5) renderer.aim(vantage(state, at.x, at.y, eye.yaw, shot.side ? { face: at.face, side: shot.side } : null));
  }

  private show(shot: Shot): void {
    const state = this.hooks.state();
    const { renderer } = this.hooks;
    this.shot = shot;
    this.age = 0;
    this.gone = 0;
    this.look = 2.5;
    this.turn++;
    for (const [id, n] of this.people) this.people.set(id, n + 1);
    for (const id of shot.who) this.people.set(id, 0);
    this.acts = [...this.acts, shot.act].slice(-12);
    this.caption(state, shot);
    const lead = shot.kind === 'people' ? state.settlers.find((s) => s.id === shot.who[0]) : undefined;
    const fire = litFire(state);
    const at = lead && renderer.standing(lead.id);
    const to = at ?? lead ?? (shot.kind === 'fire' && fire ? fire : state.camp);
    const zoom = shot.zoom * Math.min(1, Math.max(0.72, innerWidth / 1100));
    const go = (): void => {
      renderer.following = lead ? lead.id : null;
      if (!lead) renderer.centerOn(to.x, to.y, true);
      const { yaw } = renderer.eye;
      const from = shot.kind === 'village' ? { yaw: yaw + 0.5, tilt: 0 } : vantage(state, to.x, to.y, yaw, at && shot.side ? { face: at.face, side: shot.side } : null);
      renderer.aim({ zoom, haste: 0.13, ...from });
    };
    const { eye } = renderer;
    // Once closed, the picture has to open again, however near.
    if (!this.veil.classList.contains('on') && Math.hypot(eye.x - to.x, eye.y - to.y) < WALK) return go();
    // Too far to walk: the picture closes, and opens over there.
    this.veil.classList.add('on');
    clearTimeout(this.veiled);
    this.veiled = window.setTimeout(() => {
      if (!this.on || this.shot !== shot) return;
      // They may have been done in the meantime: straight on to something else, then.
      if (!shot.act.startsWith('news:') && !goesOn(this.hooks.state(), shot)) return this.next();
      renderer.centerOn(to.x, to.y);
      go();
      renderer.arrive();
      this.veil.classList.remove('on');
    }, 480);
  }

  private caption(state: GameState, shot: Shot): void {
    const { title, text, aside } = captionOf(state, shot, this.turn);
    const faces = shot.kind === 'village' ? [] : shot.who.flatMap((id) => state.settlers.find((s) => s.id === id) ?? []).slice(0, 2).map((s) => portraitOf(s) ?? '');
    const said = [title, text, aside, ...faces].join('|');
    if (said === this.said) return;
    // Another subject: the words come in again; the same one doing something else just changes its line.
    if (this.title.textContent !== title) {
      this.card.classList.remove('fresh');
      void this.card.offsetWidth;
      this.card.classList.add('fresh');
    }
    this.said = said;
    this.title.textContent = title;
    this.text.textContent = text;
    this.aside.textContent = aside;
    this.faces.replaceChildren(...faces.filter(Boolean).map((src) => Object.assign(document.createElement('img'), { src, alt: '' })));
    this.card.title = faces.length ? 'S’arrêter là, et ouvrir sa fiche' : '';
    this.card.disabled = !faces.length;
  }

  /** The screen stays on while nobody touches anything, where the browser allows it. */
  private async stayLit(): Promise<void> {
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (!lock) return;
      if (this.on) this.lock = lock;
      else await lock.release();
    } catch {
      // On battery, or not allowed: the screen will go dark as it always does.
    }
  }
}
