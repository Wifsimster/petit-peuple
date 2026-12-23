import { affinity, backfillBonds, bestFriend, fallInLove, fallOut, makeUp, mayLove, sweetheart, tickBonds, tie, unite, warm, warmth, TENDER, UNITED } from './bonds';
import { CHORES, choreDone, choresFor } from './chores';
import { CRAFTS, SOURCE_WORK, childrenOf, countWork, milestone, of, parentsOf, partnerOf, related, remember, siblingsOf, traitFactor } from './people';
import { questPicture } from './pictures';
import { BEDTIME, DAY_LENGTH, DUSK, HAPPENINGS, MIDDAY, NIGHT_START, SUPPER, seasonOf } from './seasons';
import {
  ADULT_AGE,
  BUILDINGS,
  addIdeas,
  averageMood,
  dayNumber,
  dayPhase,
  isNight,
  knows,
  litFire,
  pushLog,
  sanctuary,
  say,
  voiceLevel,
  voiced,
  walk,
} from './sim';
import { DANCING, LISTENING, OWN_STUDY, STUDIES, dialogue, eveningTale, musing, type Mood, type Place, type Study } from './talk';
import { THINGS, keep, makeable } from './things';
import { TOOLS } from './catalog';
import { appoint, backfillKeepers, toolFor, toolMade } from './keepers';
import { WORKSHOPS, isWorkshop, placeOf } from './workshops';
import { wayIn } from './towns';
import { skillLook } from './trails';
import type { Act, GameEvent, GameState, Settler, Task, ThingId, WorkKind } from './types';
import { findPath, idx, isShore, pathTo, pick, rand, randInt, tileAt, walkable } from './world';

/**
 * Their days, besides work: who goes and sees whom, what they think about,
 * what they make with their hands, the games of the children, the evening by
 * the fire. The simulation asks for something to do (`spendTime`, `turnIn`),
 * then lets it be lived second by second (`live`).
 *
 * Nothing here is needed to survive, and nothing here is decoration either:
 * studying is how they find things out, bonds are how families are born, and
 * all of it can be read on the journal, on everyone's card and in their notebook.
 */

type Life = Extract<Task, { kind: 'life' }>;

export type Moment = 'dawn' | 'morning' | 'noon' | 'afternoon' | 'dusk' | 'vigil' | 'night';

export function momentOf(state: GameState): Moment {
  const p = dayPhase(state);
  if (p >= BEDTIME) return 'night';
  if (p >= NIGHT_START) return 'vigil';
  if (p >= DUSK) return 'dusk';
  if (p >= MIDDAY[1]) return 'afternoon';
  if (p >= MIDDAY[0]) return 'noon';
  return p < 0.05 ? 'dawn' : 'morning';
}

/** The hours they eat together, hungry or not quite yet. */
export function mealtime(state: GameState): boolean {
  const p = dayPhase(state);
  return (p >= MIDDAY[0] && p < MIDDAY[1]) || (p >= SUPPER && p < NIGHT_START);
}

/** How much of each moment is theirs, when nothing is lacking. */
const FREE: Record<Moment, number> = { dawn: 0.25, morning: 0.25, noon: 0.6, afternoon: 0.45, dusk: 0.85, vigil: 0, night: 0 };

/** Ideas a second of study brings, before anything they know makes them quicker. */
const STUDY_IDEAS = 0.22;
/** How far one goes to see someone, or to find the right place to think. */
const REACH = 14;

const isChild = (s: Settler): boolean => s.age < ADULT_AGE;
const byId = (state: GameState, id: number | undefined): Settler | undefined => state.settlers.find((s) => s.id === id);
const far = (a: Settler, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

function rest(state: GameState, s: Settler, seconds: number): void {
  s.path = [];
  s.task = { kind: 'idle', until: state.time + seconds };
}

function begin(s: Settler, act: Act, path: number[], at: { x: number; y: number }, timer: number, more: Partial<Life> = {}): true {
  s.path = path;
  s.task = { kind: 'life', act, phase: 'go', timer, x: at.x, y: at.y, ...more };
  return true;
}

/** The way to someone's side: next to them, not on their toes. */
function beside(state: GameState, s: Settler, at: { x: number; y: number }): number[] | null {
  const x = Math.round(at.x);
  const y = Math.round(at.y);
  if (Math.hypot(s.x - x, s.y - y) <= 1.1) return [];
  return findPath(state, s.x, s.y, (i, j) => Math.abs(i - x) + Math.abs(j - y) === 1);
}

/** The nearest place of a kind, within reach. */
function placeFor(state: GameState, s: Settler, place: Place): { path: number[]; x: number; y: number } | null {
  // There is only one of each of those, and everybody knows the way.
  if (isWorkshop(place)) {
    const b = placeOf(state, place);
    const path = b && pathTo(state, s.x, s.y, b.x, b.y);
    return b && path ? { path, x: b.x, y: b.y } : null;
  }
  const kind = (id: number | null): string | undefined => (id === null ? undefined : state.buildings.find((b) => b.id === id && b.progress >= 1)?.kind);
  const path = findPath(state, s.x, s.y, (x, y, tile) => {
    if (!state.seen[idx(state, x, y)]) return false;
    switch (place) {
      case 'tree':
      case 'rock':
      case 'bush':
        return tile.node?.kind === place;
      case 'shore':
        return !tile.node && tile.building === null && isShore(state, x, y);
      case 'fire':
        return kind(tile.building) === 'campfire';
      case 'field':
        return kind(tile.building) === 'farm';
      case 'shrine':
        return kind(tile.building) === 'shrine';
      case 'store':
        return kind(tile.building) === 'granary';
      case 'home': {
        const k = kind(tile.building);
        return k === 'hut' || k === 'house';
      }
      case 'camp':
        return false;
    }
  });
  if (path && path.length <= REACH) {
    const last = path.length ? (path[path.length - 1] as number) : idx(state, Math.round(s.x), Math.round(s.y));
    return { path, x: last % state.w, y: Math.floor(last / state.w) };
  }
  // Nothing of the kind nearby: somewhere quiet around the camp will do.
  for (let tries = 0; tries < 6; tries++) {
    const x = state.camp.x + randInt(state, 7) - 3;
    const y = state.camp.y + randInt(state, 7) - 3;
    const tile = tileAt(state, x, y);
    if (!tile || !walkable(tile) || tile.building !== null || tile.node) continue;
    const way = pathTo(state, s.x, s.y, x, y);
    if (way) return { path: way, x, y };
  }
  return null;
}

// ------------------------------------------------------------ thinking

/** What they are all looking for at the moment: its name, and what looking for it looks like. */
export function subject(state: GameState): { name: string; emoji: string; study: Study } | null {
  const id = state.research.id;
  if (id) return { ...skillLook(state, id), study: STUDIES[id] };
  // The second of its kind is still « la tour » to those who dream of it, not « tour (2) ».
  if (state.quest) return { name: state.quest.name.replace(/ \(\d+\)$/, ''), emoji: questPicture(state.quest), study: OWN_STUDY };
  return null;
}

/** Whoever thought longest about what was just found; they are the one who found it. */
export function finder(state: GameState): Settler | null {
  let best: Settler | null = null;
  let top = 0;
  for (const s of state.settlers) {
    const n = state.minds[s.id] ?? 0;
    if (n > top) {
      top = n;
      best = s;
    }
  }
  return best;
}

// ------------------------------------------------------------- choosing

/** People one can walk up to: those with nothing better to do, or whose hands are busy but not their tongue. */
function approachable(o: Settler): boolean {
  if (o.sick > 0) return false;
  const t = o.task;
  return t.kind === 'idle' || t.kind === 'wander' || (t.kind === 'life' && t.phase === 'do' && (t.act === 'craft' || t.act === 'study' || t.act === 'muse' || t.act === 'tend'));
}

/** Draws one of `list` in proportion to its weight; null when nothing weighs anything. */
function draw<T>(state: GameState, list: readonly T[], weight: (t: T) => number): T | null {
  const weights = list.map(weight);
  const total = weights.reduce((n, w) => n + w, 0);
  if (total <= 0) return null;
  let roll = rand(state) * total;
  for (let i = 0; i < list.length; i++) if ((roll -= weights[i] as number) < 0) return list[i] as T;
  return list[list.length - 1] ?? null;
}

function someoneToSee(state: GameState, s: Settler): Settler | null {
  const love = sweetheart(state, s);
  return draw(state, state.settlers, (o) => {
    if (o === s || !approachable(o) || far(s, o) > REACH) return 0;
    const w = warmth(state, s, o);
    let score = (1 + Math.max(0, w) / 25) / (1 + far(s, o) / 5);
    if (o === love) score *= 4;
    if (o.id === s.partner) score *= 1.5;
    if (isChild(o) && isChild(s)) score *= 2;
    if (state.bonds.some((b) => b.feud && (b.a === s.id ? b.b === o.id : b.b === s.id && b.a === o.id))) score *= 0.35;
    else if (w < 0) score *= 0.4;
    return score;
  });
}

const goChat = (state: GameState, s: Settler): boolean => {
  const o = someoneToSee(state, s);
  const path = o && beside(state, s, o);
  if (!o || !path) return false;
  // Whoever is coming has been seen: the other waits for them.
  if (o.task.kind === 'idle' || o.task.kind === 'wander') {
    o.path = [];
    o.task = { kind: 'idle', until: state.time + 2 + path.length };
  }
  return begin(s, 'chat', path, o, 0, { other: o.id });
};

const goStudy = (state: GameState, s: Settler): boolean => {
  const topic = subject(state);
  if (!topic) return false;
  // Everyone at once would leave nobody to light the fire.
  const busy = state.settlers.filter((o) => o.task.kind === 'life' && o.task.act === 'study').length;
  if (busy >= Math.max(1, Math.ceil(state.settlers.length / 5))) return false;
  const at = placeFor(state, s, topic.study.place);
  return !!at && begin(s, 'study', at.path, at, 22 + rand(state) * 16);
};

/** Who a thing is made for: whoever one thinks about while making it. */
function recipient(state: GameState, s: Settler): Settler | null {
  const love = sweetheart(state, s);
  if (love) return love;
  const partner = partnerOf(state, s);
  const small = childrenOf(state, s).filter(isChild);
  const sick = state.settlers.find((o) => o !== s && o.sick > 0 && warmth(state, s, o) > 20);
  const cross = state.bonds.find((b) => b.feud && (b.a === s.id || b.b === s.id));
  const angry = cross && byId(state, cross.a === s.id ? cross.b : cross.a);
  const list: Array<[Settler | null | undefined, number]> = [[partner, 2], [small.length ? pick(state, small) : null, 3], [bestFriend(state, s), 2], [sick, 4], [angry, 0.6]];
  const found = draw(state, list, ([o, w]) => (o ? w : 0));
  return found?.[0] ?? null;
}

const goCraft = (state: GameState, s: Settler): boolean => {
  const other = rand(state) < (sweetheart(state, s) ? 0.8 : 0.45) ? recipient(state, s) : null;
  const options = makeable(state, !!other && isChild(other));
  if (!options.length) return false;
  // Something nobody has ever made here is always tempting.
  const thing = draw(state, options, (id) => (state.firsts[id] ? 1 : 2.5) * ((other ?? s).things.some((t) => t.id === id) ? 0.15 : 1)) as ThingId;
  const at = placeFor(state, s, THINGS[thing].place);
  return !!at && begin(s, 'craft', at.path, at, THINGS[thing].time * (0.85 + rand(state) * 0.4), { thing, ...(other ? { other: other.id } : {}) });
};

/** A walk for two, to look at the sea side by side. */
const goWalk = (state: GameState, s: Settler): boolean => {
  const o = partnerOf(state, s) ?? sweetheart(state, s);
  if (!o || !approachable(o) || far(s, o) > REACH) return false;
  if (state.bonds.some((b) => b.feud && ((b.a === s.id && b.b === o.id) || (b.b === s.id && b.a === o.id)))) return false;
  const at = placeFor(state, s, seasonOf(state) === 'winter' ? 'tree' : 'shore');
  if (!at) return false;
  const path = pathTo(state, o.x, o.y, at.x, at.y);
  if (!path) return false;
  begin(o, 'walk', path, at, 30, { other: s.id });
  return begin(s, 'walk', at.path, at, 30, { other: o.id });
};

const goCare = (state: GameState, s: Settler): boolean => {
  const o = draw(state, state.settlers, (x) => (x !== s && x.sick > 0 && far(s, x) < REACH && !state.settlers.some((y) => y.task.kind === 'life' && y.task.act === 'care' && y.task.other === x.id) ? 5 + warmth(state, s, x) : 0));
  const path = o && beside(state, s, o);
  return !!o && !!path && begin(s, 'care', path, o, 0, { other: o.id });
};

const goVisit = (state: GameState, s: Settler): boolean => {
  const place = state.ancestors.length ? sanctuary(state) : null;
  const path = place && beside(state, s, place);
  return !!place && !!path && begin(s, 'visit', path, place, 9 + rand(state) * 6);
};

const goMuse = (state: GameState, s: Settler): boolean => {
  const at = placeFor(state, s, rand(state) < 0.6 ? 'shore' : 'tree');
  return !!at && begin(s, 'muse', at.path, at, 12 + rand(state) * 14);
};

const goPlay = (state: GameState, s: Settler): boolean => {
  const o = draw(state, state.settlers, (x) => {
    if (x === s || !approachable(x) || x.elder || far(s, x) > REACH) return 0;
    if (isChild(x)) return 4;
    // A grown-up joins in now and then: a parent, or whoever never quite grew up.
    return s.parents?.includes(x.id) || x.trait === 'joker' ? 1 : 0;
  });
  const timer = 18 + rand(state) * 14;
  const at = { x: Math.round(s.x), y: Math.round(s.y) };
  if (o) {
    const path = beside(state, o, s);
    if (path) begin(o, 'play', path, at, timer, { other: s.id });
  }
  return begin(s, 'play', [], at, timer, o ? { other: o.id } : {});
};

/** What a grown-up is at that a child could learn by looking on; null when there is nothing to see. */
function lesson(o: Settler): Exclude<WorkKind, 'shrine'> | null {
  if (o.task.kind === 'build') return 'build';
  if (o.task.kind === 'gather' && o.task.phase !== 'return') return SOURCE_WORK[o.task.source];
  return null;
}

const goWatch = (state: GameState, s: Settler): boolean => {
  const o = draw(state, state.settlers, (x) => (isChild(x) || !lesson(x) || far(s, x) > REACH ? 0 : s.parents?.includes(x.id) ? 5 : 1 + Math.max(0, warmth(state, s, x)) / 40));
  const path = o && beside(state, s, o);
  return !!o && !!path && begin(s, 'watch', path, o, 26 + rand(state) * 14, { other: o.id });
};

/** One of the small tasks of the day. False when everything is done, or someone is already at it. */
export function tend(state: GameState, s: Settler): boolean {
  const chore = draw(state, choresFor(state, s), ([, w]) => w)?.[0];
  if (!chore) return false;
  const at = placeFor(state, s, CHORES[chore].place);
  return !!at && begin(s, 'tend', at.path, at, CHORES[chore].time * (0.85 + rand(state) * 0.4), { chore });
}

/** An idea has been going round their head for days: today they sit down and make the thing. */
function goMake(state: GameState, s: Settler): boolean {
  const tool = toolFor(state, s);
  const at = tool && placeFor(state, s, TOOLS[tool].at);
  return !!tool && !!at && begin(s, 'make', at.path, at, MAKING * (0.85 + rand(state) * 0.4), { tool });
}
/** Seconds of patient work the first of its kind takes. */
const MAKING = 60;

const STARTS: Record<Exclude<Act, 'gift' | 'vigil' | 'tend' | 'make'>, (state: GameState, s: Settler) => boolean> = {
  chat: goChat,
  study: goStudy,
  craft: goCraft,
  walk: goWalk,
  care: goCare,
  visit: goVisit,
  muse: goMuse,
  play: goPlay,
  watch: goWatch,
};
type Pastime = keyof typeof STARTS;

/** What someone would like to do with an hour of their own: their age, their character and their dream decide. */
function wishes(state: GameState, s: Settler): Array<[Pastime, number]> {
  const like = (yes: boolean, factor: number): number => (yes ? factor : 1);
  const grieving = state.mourning > state.time;
  const sick = state.settlers.some((o) => o !== s && o.sick > 0);
  if (isChild(s)) {
    return [
      ['play', 3],
      ['watch', isNight(state) ? 0 : 2.4],
      ['chat', 1.4 * like(s.trait === 'chatty', 1.6)],
      ['craft', s.age > ADULT_AGE / 2 ? 0.4 : 0],
      ['study', s.trait === 'curious' && s.age > ADULT_AGE / 2 ? 0.8 : 0],
      ['muse', like(s.trait === 'dreamer', 3) * 0.2],
    ];
  }
  const loving = !!partnerOf(state, s) || !!sweetheart(state, s);
  return [
    ['study', 2.2 * like(s.trait === 'curious', 1.6) * like(s.dream === 'sage', 1.5) * like(s.elder, 1.3)],
    ['craft', 1.4 * like(s.dream === 'builder', 1.3) * like(s.trait === 'stubborn', 1.2) * like(!!sweetheart(state, s), 1.6)],
    ['chat', 2.4 * like(s.trait === 'chatty', 1.6) * like(s.trait === 'cuddly', 1.2) * like(s.dream === 'friend', 1.3) * like(!!sweetheart(state, s), 1.5)],
    ['walk', loving ? 0.9 : 0],
    ['care', sick ? 4 * like(s.trait === 'cuddly', 1.5) : 0],
    ['visit', state.ancestors.length ? (grieving ? 2 : 0.15) : 0],
    ['muse', 0.4 * like(s.trait === 'dreamer', 2.5) * like(s.dream === 'singer', 1.4) * like(s.elder, 1.6)],
    ['play', childrenOf(state, s).some(isChild) && !s.elder ? 0.5 * like(s.trait === 'joker', 2) : 0],
  ];
}

/**
 * An hour of one's own, if the moment allows it. `need` says how badly the
 * village lacks hands, from 0 to 1: in hard times nobody stops to chat.
 * Returns false when there is work to do, or nothing to do.
 */
export function spendTime(state: GameState, s: Settler, need: number): boolean {
  if (rand(state) >= FREE[momentOf(state)] * (1 - 0.9 * Math.min(1, Math.max(0, need)))) return false;
  return goMake(state, s) || pastime(state, s);
}

/** Something to do that is not work, whatever the moment. */
export function pastime(state: GameState, s: Settler): boolean {
  const list = wishes(state, s);
  while (list.length) {
    const wish = draw(state, list, ([, w]) => w);
    if (!wish) return false;
    if (STARTS[wish[0]](state, s)) return true;
    list.splice(list.indexOf(wish), 1);
  }
  return false;
}

/** Night has fallen: those who can sit by the fire for a while before they go to bed. False when it is time to sleep. */
export function turnIn(state: GameState, s: Settler): boolean {
  const fire = litFire(state);
  const late = isChild(s) ? BEDTIME - 0.04 : BEDTIME;
  if (!fire || s.sick > 0 || dayPhase(state) < NIGHT_START || dayPhase(state) >= late) return false;
  const path = far(s, fire) <= 1.6 ? [] : findPath(state, s.x, s.y, (x, y, tile) => Math.max(Math.abs(x - fire.x), Math.abs(y - fire.y)) === 1 && tile.building === null);
  return !!path && begin(s, 'vigil', path, fire, 0);
}

// --------------------------------------------------------------- living

/** Lines to be said in turn: each waits for the one before to be read. Returns how long it all takes. */
function perform(state: GameState, lines: ReadonlyArray<{ who: number; text: string }>, pause = 0.6): number {
  let at = 0.3;
  for (const line of lines) {
    state.script.push({ at: state.time + at, who: line.who, text: line.text });
    at += pause + 1.5 + line.text.length * 0.05;
  }
  return at;
}

/** Two people start talking: what it will be about depends on what they are to each other, and on how they feel. */
function strikeUp(state: GameState, a: Settler, b: Settler, task: Life): void {
  const bond = tie(state, a, b);
  bond.met += 1;
  const like = affinity(state, a, b);
  const family = related(a, b);
  const grown = !isChild(a) && !isChild(b);
  const sulky = (a.mood < 45 ? 0.05 : 0) + (b.mood < 45 ? 0.05 : 0);
  let mood: Mood = 'chat';
  if (bond.feud) {
    // One of them has to hold out a hand; the longer it has lasted, the easier it gets.
    const ready = 0.25 + Math.min(0.5, (state.time - bond.last) / (4 * DAY_LENGTH));
    if (rand(state) < ready) mood = 'makeup';
    else {
      say(a, voiced(state, [['Hmpf.'], ['Pas parler.'], ['Je n’ai rien à te dire.', 'Ah. C’est toi.']]), 2.5);
      say(b, voiced(state, [['Hmpf !'], ['Pfff.'], ['Moi non plus.', '…']]), 2.5);
      return rest(state, a, 2.5);
    }
  } else if (state.time >= state.nextQuarrel && Math.min(a.age, b.age) > ADULT_AGE / 3 && rand(state) < Math.max(0.01, 0.07 - 0.1 * like + sulky) * (family ? 0.5 : 1) * (a.partner === b.id ? 0.4 : 1)) mood = 'quarrel';
  else if (grown && (bond.love || (bond.warmth >= TENDER && mayLove(state, a, b)))) mood = 'tender';
  else if (a.partner === b.id && rand(state) < 0.5) mood = 'couple';
  else if (grown && subject(state) && rand(state) < 0.25) mood = 'think';
  const { lines, about } = dialogue(state, a, b, mood, subject(state)?.name.toLowerCase());
  const time = perform(state, lines.map((text, i) => ({ who: i % 2 ? b.id : a.id, text })));
  task.phase = 'do';
  task.mood = mood;
  task.about = about;
  task.timer = time;
  if (b.task.kind === 'idle' || b.task.kind === 'wander') {
    b.path = [];
    b.task = { kind: 'life', act: 'chat', phase: 'do', timer: time, x: a.x, y: a.y, other: a.id, mood };
  }
}

/** What a conversation leaves behind. */
function part(state: GameState, a: Settler, b: Settler, task: Life, events: GameEvent[]): void {
  const hearts = (): void => void events.push({ type: 'heart', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const cheer = (n: number): void => {
    a.mood = Math.min(100, a.mood + n * traitFactor(b, 'cheer'));
    b.mood = Math.min(100, b.mood + n * traitFactor(a, 'cheer'));
  };
  const bond = tie(state, a, b);
  switch (task.mood) {
    case 'quarrel':
      state.nextQuarrel = state.time + QUARREL_GAP;
      return fallOut(state, a, b, task.about || 'pour un rien');
    case 'makeup':
      makeUp(state, a, b);
      return hearts();
    case 'tender':
      warm(state, a, b, 5);
      cheer(5);
      hearts();
      if (!bond.love) {
        if (rand(state) < 0.5 && mayLove(state, a, b)) fallInLove(state, a, b);
      } else if (bond.warmth >= UNITED && rand(state) < 0.6) {
        unite(state, a, b, events);
        celebrate(state, `l’union ${of(a.name)} et ${of(b.name)}`);
      }
      return;
    case 'think':
      warm(state, a, b, 2);
      addIdeas(state, 2 * traitFactor(a, 'ideasWork'), events);
      return;
    case 'couple':
      cheer(4);
      warm(state, a, b, 2);
      return hearts();
    default: {
      cheer(3);
      warm(state, a, b, 1.5 + 5 * affinity(state, a, b));
      if (rand(state) < 0.3) hearts();
    }
  }
}

/** At most one quarrel at a time in the village: half a day goes by before the next. */
const QUARREL_GAP = DAY_LENGTH * 0.6;

/** A thing is finished: the first of its kind is an event, and it may be for someone. */
function finish(state: GameState, s: Settler, task: Life, events: GameEvent[]): void {
  const id = task.thing as ThingId;
  const def = THINGS[id];
  if (!state.firsts[id]) {
    state.firsts[id] = { by: s.name, time: state.time };
    pushLog(state, 'craft', `${def.emoji} Une première au village : ${s.name} ${def.first}`, { what: 'first', who: [s.id] });
    milestone(state, s, `A fait ${def.name}, le jamais-vu du village`);
    addIdeas(state, 4, events);
  } else if (rand(state) < 0.5) remember(state, s, `A fait ${def.name} de ses mains`);
  s.mood = Math.min(100, s.mood + 4);
  events.push({ type: 'sparkle', x: s.x, y: s.y });
  const other = byId(state, task.other);
  const path = other && other.task.kind !== 'sleep' ? beside(state, s, other) : null;
  if (!other || !path) {
    keep(state, s, id, s.name);
    return rest(state, s, 1);
  }
  begin(s, 'gift', path, other, 0, { other: other.id, thing: id });
}

/** From hand to hand. */
function offer(state: GameState, s: Settler, o: Settler, task: Life, events: GameEvent[]): void {
  const id = task.thing as ThingId;
  const def = THINGS[id];
  keep(state, o, id, s.name, s.name);
  const bond = tie(state, s, o);
  o.mood = Math.min(100, o.mood + 8);
  s.mood = Math.min(100, s.mood + 5);
  events.push({ type: 'heart', x: o.x, y: o.y });
  if (bond.feud) return makeUp(state, s, o);
  warm(state, s, o, 8);
  bond.tale.push({ time: state.time, text: `${s.name} a offert à ${o.name} ${def.name}` });
  if (bond.tale.length > 5) bond.tale.shift();
  remember(state, o, `${s.name} lui a offert ${def.name}`);
  remember(state, s, `A offert ${def.name} à ${o.name}`);
  bond.given = (bond.given ?? 0) + 1;
  // The first present between two people is news; what a couple gives each other every other day is their own business.
  if (bond.given === 1 || rand(state) < 0.2) pushLog(state, 'bond', `${def.emoji} ${s.name} offre ${def.name} à ${o.name}.`, { what: 'gift', who: [s.id, o.id] });
}

/** Whom one is with, and still there, or nobody: the scene then ends. */
function company(state: GameState, s: Settler, task: Life, reach: number): Settler | null {
  const o = byId(state, task.other);
  return o && far(s, o) <= reach && o.task.kind !== 'sleep' ? o : null;
}

/** One step of whatever they are at. */
export function live(state: GameState, s: Settler, dt: number, events: GameEvent[]): void {
  const task = s.task as Life;
  if (task.phase === 'go') {
    // What was planned for the day waits for tomorrow.
    if (isNight(state) && task.act !== 'vigil' && task.act !== 'gift') return rest(state, s, 0);
    if (!walk(state, s, dt)) return;
    return arrive(state, s, task);
  }
  task.timer -= dt;
  switch (task.act) {
    case 'vigil':
      if (!isNight(state) || !turnInLate(state, s)) rest(state, s, 0);
      return;
    case 'study':
      state.minds[s.id] = (state.minds[s.id] ?? 0) + dt;
      addIdeas(state, STUDY_IDEAS * dt * traitFactor(s, 'ideasWork') * (isChild(s) ? 0.5 : 1), events);
      break;
    case 'play':
      if (walk(state, s, dt * 1.5)) dash(state, s, task);
      break;
    case 'watch': {
      const o = company(state, s, task, 6);
      if (!o || !lesson(o)) {
        if (o) learnt(state, s, o, task);
        return rest(state, s, 0.5);
      }
      task.x = o.x;
      task.y = o.y;
      if (walk(state, s, dt) && far(s, o) > 1.8) s.path = beside(state, s, o) ?? [];
      break;
    }
    default:
  }
  if (task.timer > 0) return;
  leave(state, s, task, events);
}

/** Still up: until bedtime, which comes sooner for the little ones, and as long as the fire burns. */
function turnInLate(state: GameState, s: Settler): boolean {
  return !!litFire(state) && dayPhase(state) < (isChild(s) ? BEDTIME - 0.04 : BEDTIME) && s.hunger >= 15;
}

function arrive(state: GameState, s: Settler, task: Life): void {
  switch (task.act) {
    case 'chat': {
      const o = company(state, s, task, 2.6);
      return o && approachable(o) ? strikeUp(state, s, o, task) : rest(state, s, 0.4);
    }
    case 'gift':
    case 'care': {
      const o = company(state, s, task, 2.6);
      if (!o) {
        // They moved meanwhile: once more, then the thing stays in the pocket.
        const again = byId(state, task.other);
        const path = again && !task.tried && again.task.kind !== 'sleep' ? beside(state, s, again) : null;
        if (path) {
          s.path = path;
          task.tried = true;
          return;
        }
        if (task.thing) keep(state, s, task.thing, s.name);
        return rest(state, s, 0.4);
      }
      const { lines } = dialogue(state, s, o, task.act);
      task.phase = 'do';
      task.x = o.x;
      task.y = o.y;
      task.timer = perform(state, lines.map((text, i) => ({ who: i % 2 ? o.id : s.id, text })));
      if (o.task.kind === 'idle' || o.task.kind === 'wander') {
        o.path = [];
        o.task = { kind: 'idle', until: state.time + task.timer };
      }
      return;
    }
    case 'walk': {
      const o = byId(state, task.other);
      task.phase = 'do';
      // The first to arrive looks at the view until the other is there too.
      if (o?.task.kind === 'life' && o.task.act === 'walk' && o.task.phase === 'do') {
        const tender = partnerOf(state, s) === o ? 'couple' : 'tender';
        const { lines } = dialogue(state, s, o, tender);
        const time = 5 + perform(state, lines.map((text, i) => ({ who: i % 2 ? o.id : s.id, text })), 1.6);
        task.mood = tender;
        task.timer = o.task.timer = time;
      }
      return;
    }
    case 'study': {
      const topic = subject(state);
      if (topic && !s.say && rand(state) < 0.7) say(s, musing(state, s, topic.study), 4);
      task.phase = 'do';
      return;
    }
    case 'muse':
      if (!s.say && rand(state) < 0.35) say(s, s.dream === 'singer' ? 'La la la… ♪' : voiced(state, [['Oooh…'], ['Joli…', 'Calme…'], ['C’est beau, quand même.', 'On est bien, là.', '…']]), 3.5);
      task.phase = 'do';
      return;
    case 'visit': {
      if (!s.say) say(s, voiced(state, [['… *pose une fleur*'], ['Dormir… bien.'], ['On pense à vous.', 'Tu aurais aimé voir ça.', '… *pose une fleur*']]), 4);
      task.phase = 'do';
      return;
    }
    case 'tend': {
      // Alone with their work, they talk to it.
      const kind = task.chore;
      if (kind && isWorkshop(kind) && !s.say && rand(state) < 0.35) say(s, voiced(state, [['Mmh…', 'Hop !', '*siffle tout bas*'], ['Bien… bien.', 'Encore un.', 'Voilà !'], WORKSHOPS[kind].says]), 4.5);
      task.phase = 'do';
      return;
    }
    default:
      task.phase = 'do';
  }
}

function leave(state: GameState, s: Settler, task: Life, events: GameEvent[]): void {
  const o = byId(state, task.other);
  switch (task.act) {
    case 'chat':
      // Whoever came settles what it leaves behind; the other one was only listening.
      if (task.about !== undefined && o) part(state, s, o, task, events);
      break;
    case 'craft':
      return finish(state, s, task, events);
    case 'make':
      if (task.tool) toolMade(state, s, task.tool, events);
      break;
    case 'gift':
      if (o) offer(state, s, o, task, events);
      break;
    case 'care':
      if (o) {
        o.sick = Math.max(0, o.sick - CARE_CURE);
        o.mood = Math.min(100, o.mood + 8);
        warm(state, s, o, 7);
        remember(state, o, `${s.name} a veillé sur sa fièvre`);
        events.push({ type: 'heart', x: o.x, y: o.y });
      }
      break;
    case 'walk':
      if (task.mood && o) part(state, s, o, task, events);
      break;
    case 'play':
      s.mood = Math.min(100, s.mood + 4);
      if (o && s.id < o.id) {
        warm(state, s, o, 4 + 2 * affinity(state, s, o));
        events.push({ type: 'heart', x: (s.x + o.x) / 2, y: (s.y + o.y) / 2 });
      }
      break;
    case 'watch':
      if (o) learnt(state, s, o, task);
      break;
    case 'visit': {
      const kin = state.ancestors[state.ancestors.length - 1];
      if (kin && rand(state) < 0.4) remember(state, s, `S’est recueilli·e près de la pierre ${of(kin.name)}`);
      s.mood = Math.min(100, s.mood + 3);
      break;
    }
    case 'tend':
      if (task.chore) choreDone(state, task.chore, s);
      s.mood = Math.min(100, s.mood + 2);
      break;
    case 'muse':
      addIdeas(state, 0.8 * traitFactor(s, 'ideasIdle'), events);
      s.mood = Math.min(100, s.mood + 3);
      break;
    default:
  }
  // A little pause before the next thing.
  if (s.task === task) rest(state, s, 0.6 + rand(state) * 1.6);
}

/** What a warm drink and a hand on the forehead take off a fever, in seconds. */
const CARE_CURE = DAY_LENGTH / 4;

/** Children run: here, then there, then back again. */
function dash(state: GameState, s: Settler, task: Life): void {
  const o = byId(state, task.other);
  // One chases, the other flees; alone, one hops from here to there.
  const chasing = !!o && s.id > o.id && rand(state) < 0.7;
  const x = chasing ? Math.round(o.x) : task.x + randInt(state, 7) - 3;
  const y = chasing ? Math.round(o.y) : task.y + randInt(state, 7) - 3;
  const tile = tileAt(state, x, y);
  if (!tile || !walkable(tile) || tile.building !== null || tile.node) return;
  s.path = pathTo(state, s.x, s.y, x, y) ?? [];
  if (s.path.length > 7) s.path = [];
  if (!s.say && rand(state) < 0.12) say(s, voiced(state, [['Hi hi hi !', 'Bouh !'], ['Attrape !', 'Moi, vite !'], ['Tu ne m’auras pas !', 'Attrapé !', 'C’est toi le loup !', 'Encore !']]), 2);
}

/** A child looked on while someone worked: a little of it stays in their hands. */
function learnt(state: GameState, s: Settler, o: Settler, task: Life): void {
  const kind = lesson(o);
  if (!kind || task.timer > 14) return;
  const first = s.work[kind] === 0;
  countWork(s, kind, 0.5);
  // No craft before they are grown: the counts wait for them.
  s.craft = null;
  warm(state, s, o, 3);
  if (first) remember(state, s, `A regardé ${o.name} travailler : ${CRAFTS[kind].title.toLowerCase()}`);
}

// ------------------------------------------------------------- feasts

/** Tonight, they dance around the fire. */
export function celebrate(state: GameState, why: string): void {
  // Too late for tonight once the fire has burnt low: it will be tomorrow.
  const day = dayNumber(state) + (dayPhase(state) > BEDTIME - 0.05 ? 1 : 0);
  if (!state.feast || state.feast.day < day) state.feast = { why, day, begun: false };
}

/** The evening by the fire: a story, a song, a dance, a chat between neighbours, or only the crackling of the wood. */
function tickVigil(state: GameState, events: GameEvent[]): void {
  const night = isNight(state);
  if (!night || !litFire(state)) {
    state.vigil = null;
    return;
  }
  if (state.vigil && state.time < state.vigil.until) {
    const { kind, who } = state.vigil;
    if ((kind === 'tale' || kind === 'dance') && rand(state) < 0.13) {
      const o = pick(state, state.settlers);
      if (o.id !== who && !o.say && o.task.kind === 'life' && o.task.act === 'vigil' && o.task.phase === 'do') say(o, pick(state, (kind === 'tale' ? LISTENING : DANCING)[voiceLevel(state)]), 2.4);
    }
    return;
  }
  const round = state.settlers.filter((s) => s.task.kind === 'life' && s.task.act === 'vigil' && s.task.phase === 'do');
  if (round.length < 2) {
    state.vigil = null;
    return;
  }
  const grown = round.filter((s) => !isChild(s));
  const teller = draw(state, grown.length ? grown : round, (s) => (s.elder ? 3 : 1) * (s.trait === 'chatty' ? 2 : 1) * (s.dream === 'singer' ? 2 : 1) * (s.id === state.lastTeller ? 0.3 : 1)) as Settler;
  const feast = state.feast?.day === dayNumber(state) && state.time < state.feast.day * DAY_LENGTH ? state.feast : null;
  if (feast && !feast.begun && round.length >= Math.min(3, state.settlers.length)) {
    feast.begun = true;
    pushLog(state, 'bond', `🎶 Ce soir, on danse autour du feu pour ${feast.why}.`);
    for (const s of state.settlers) s.mood = Math.min(100, s.mood + 6);
    events.push({ type: 'feast' });
  }
  const merry = averageMood(state) > 60 && !(state.mourning > state.time);
  type Kind = NonNullable<GameState['vigil']>['kind'];
  const menu: Array<[Kind, number]> = [
    ['dance', feast ? 5 : merry ? 0.4 : 0],
    ['song', (feast ? 2 : 0) + (teller.dream === 'singer' ? 2 : 1) * (merry ? 1 : 0.4)],
    ['tale', feast ? 0.5 : knows(state, 'storytelling') ? 4 : 2],
    ['talk', feast ? 0.5 : 2.4],
    ['hush', feast ? 0 : 1],
  ];
  const kind = (draw(state, menu, ([, w]) => w) as [Kind, number])[0];
  let time = 9;
  let about = '';
  if (kind === 'tale' || kind === 'song') {
    const tale = eveningTale(state, teller, kind === 'song');
    about = tale.about;
    time = perform(state, tale.lines.map((text) => ({ who: teller.id, text })), 1.8) + 2;
    state.lastTeller = teller.id;
    for (const s of round) {
      if (s === teller) continue;
      s.mood = Math.min(100, s.mood + 2);
      warm(state, teller, s, 0.5);
      if (isChild(s) && rand(state) < 0.12) remember(state, s, `A écouté ${teller.name} raconter ${about}`);
    }
    if (kind === 'tale') {
      if (rand(state) < 0.3) remember(state, teller, `A raconté ${about}, un soir près du feu`);
      addIdeas(state, 0.4 * round.length, events);
    }
  } else if (kind === 'talk') {
    // Two who sit side by side.
    const i = randInt(state, round.length);
    const a = round[i] as Settler;
    const b = round[(i + 1) % round.length] as Settler;
    const { lines } = dialogue(state, a, b, 'chat');
    time = perform(state, lines.map((text, k) => ({ who: k % 2 ? b.id : a.id, text }))) + 1;
    tie(state, a, b).met += 1;
    warm(state, a, b, 1 + 4 * affinity(state, a, b));
  } else if (kind === 'dance') {
    time = 14;
    for (const s of round) s.mood = Math.min(100, s.mood + 3);
    for (let i = 0; i + 1 < round.length; i += 2) warm(state, round[i] as Settler, round[i + 1] as Settler, 2);
  }
  state.vigil = { kind, who: teller.id, until: state.time + time, about };
}

// ----------------------------------------------------------- growing up

/** The day a child is no longer one: everyone notices, except them. */
export function comeOfAge(state: GameState, s: Settler): void {
  // What they saw others do is what their hands know best.
  let kind: WorkKind | null = null;
  for (const k of Object.keys(s.work) as WorkKind[]) if (k !== 'shrine' && s.work[k] >= 1.5 && (!kind || s.work[k] > s.work[kind])) kind = k;
  if (kind) s.craft = kind;
  pushLog(state, 'bond', `🌱 ${s.name} n’est plus un enfant.${kind ? ` À force de regarder les grands : ${CRAFTS[kind].emoji} ${CRAFTS[kind].title.toLowerCase()}.` : ''}`, { what: 'grown', who: [s.id] });
  milestone(state, s, 'A quitté l’enfance');
  for (const p of parentsOf(state, s)) milestone(state, p, `A vu grandir ${s.name}, jusqu’au bout`);
  celebrate(state, `${s.name}, qui a grandi`);
}

// ---------------------------------------------------------------- tick

/** Once a simulated second. */
export function tickDaily(state: GameState, events: GameEvent[]): void {
  // Whoever has a line says it when its time comes, unless they fell asleep meanwhile.
  while (state.script.length) {
    const i = state.script.findIndex((l) => l.at <= state.time);
    if (i < 0) break;
    const line = state.script.splice(i, 1)[0] as GameState['script'][number];
    const s = byId(state, line.who);
    if (s && s.task.kind !== 'sleep' && state.time - line.at < 4) say(s, line.text, 1.9 + line.text.length * 0.05);
  }
  tickVigil(state, events);
}

/** At first light: bonds that are not kept alive fade a little. */
export function dawnDaily(state: GameState): void {
  tickBonds(state);
  appoint(state);
  if (state.feast && state.feast.day < dayNumber(state)) state.feast = null;
}

/** Gives a world from before all this what it lacks, and makes whole what a file may have mangled. */
export function backfillDaily(state: GameState): void {
  const old = !Array.isArray((state as { bonds?: unknown }).bonds);
  backfillBonds(state);
  // Those who have lived side by side for so long are not strangers on the day we start watching them.
  if (old) {
    const grown = state.settlers.filter((s) => !isChild(s));
    for (const a of grown) {
      const b = grown.filter((o) => o.id > a.id && affinity(state, a, o) > 0.35)[0];
      if (b) tie(state, a, b).warmth = Math.max(warmth(state, a, b), 24);
    }
  }
  const record = <T>(raw: unknown): Record<string, T> => (raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, T>) : {});
  state.minds = Object.fromEntries(Object.entries(record<unknown>(state.minds)).filter(([, n]) => typeof n === 'number' && Number.isFinite(n))) as Record<string, number>;
  state.firsts = Object.fromEntries(Object.entries(record<{ by?: unknown; time?: unknown }>(state.firsts)).filter(([id, f]) => id in THINGS && typeof f?.by === 'string' && typeof f.time === 'number')) as GameState['firsts'];
  // An evening goes on where it was left, and so does whatever was about to be said.
  const present = new Set(state.settlers.map((s) => s.id));
  state.script = Array.isArray(state.script) ? state.script.filter((l) => l && Number.isFinite(l.at) && present.has(l.who) && typeof l.text === 'string') : [];
  const vigil = state.vigil as GameState['vigil'] | undefined;
  state.vigil = vigil && EVENINGS.includes(vigil.kind) && present.has(vigil.who) && Number.isFinite(vigil.until) && typeof vigil.about === 'string' ? vigil : null;
  const feast = state.feast as GameState['feast'] | undefined;
  state.feast = feast && typeof feast.why === 'string' && Number.isFinite(feast.day) ? { why: feast.why, day: feast.day, begun: feast.begun === true } : null;
  if (!Number.isFinite(state.lastTeller)) state.lastTeller = 0;
  if (!Number.isFinite(state.nextQuarrel)) state.nextQuarrel = state.time + QUARREL_GAP;
  backfillKeepers(state);
  for (const s of state.settlers) if (s.task.kind === 'life' && !sound(s.task)) rest(state, s, 0.5);
}

const EVENINGS: ReadonlyArray<NonNullable<GameState['vigil']>['kind']> = ['tale', 'song', 'dance', 'talk', 'hush'];
const ACTS: readonly Act[] = ['chat', 'study', 'craft', 'gift', 'care', 'walk', 'visit', 'muse', 'play', 'watch', 'vigil', 'tend', 'make'];

/** A scene read from a file that can be picked up where it was: whoever is missing from it is noticed as it goes. */
function sound(t: Life): boolean {
  if (!ACTS.includes(t.act) || (t.phase !== 'go' && t.phase !== 'do') || ![t.timer, t.x, t.y].every(Number.isFinite)) return false;
  if ((t.act === 'craft' || t.act === 'gift') && !(t.thing && t.thing in THINGS)) return false;
  if (t.act === 'make' && !(t.tool && t.tool in TOOLS)) return false;
  return t.act !== 'tend' || (!!t.chore && t.chore in CHORES);
}

// ------------------------------------------------------- in a few words

export interface Activity {
  emoji: string;
  /** What they are doing, as it follows their name: « rapporte du bois ». */
  text: string;
}

const WORK: Record<'bush' | 'tree' | 'rock' | 'farm' | 'fish', readonly [string, string, string, string]> = {
  bush: ['🍓', 'part cueillir des baies', 'cueille des baies', 'rapporte des baies'],
  tree: ['🪵', 'part chercher du bois', 'fait provision de bois', 'rapporte du bois'],
  rock: ['🪨', 'part chercher de la pierre', 'taille la pierre', 'rapporte de la pierre'],
  farm: ['🌾', 'part aux champs', 'moissonne', 'rapporte la moisson'],
  fish: ['🐟', 'part pêcher', 'pêche, les yeux sur l’eau', 'rapporte du poisson'],
};

/** What someone is doing right now, for the creator, for the list of everyone and for the mind that speaks for them. */
export function activity(state: GameState, s: Settler): Activity {
  const t = s.task;
  const is = (emoji: string, text: string): Activity => ({ emoji, text });
  switch (t.kind) {
    case 'gather': {
      const [emoji, go, work, back] = WORK[t.source];
      return is(emoji, t.phase === 'go' ? go : t.phase === 'work' ? work : back);
    }
    case 'build': {
      const b = state.buildings.find((x) => x.id === t.buildingId);
      const what = b?.monument ? `« ${b.monument.name} »` : b ? BUILDINGS[b.kind].name : 'chantier';
      if (b?.damaged) return is('🔨', `remet debout ce que la tempête a pris (${what})`);
      return is('🔨', t.phase === 'go' ? `part au chantier (${what})` : `bâtit (${what})`);
    }
    case 'eat':
      return t.phase === 'go' ? is('🍲', 'va manger') : is('🍲', 'mange');
    case 'sleep':
      return t.phase === 'go' ? is('🌙', 'va se coucher') : is('🌙', s.cold ? 'dort en grelottant' : 'dort');
    case 'life':
      return pursuit(state, s, t);
    default:
      if (s.sick > 0) return is('🤒', 'se repose, le front brûlant');
      if (state.happening && HAPPENINGS[state.happening.kind].hardship === false) return is('🧡', 'flâne, le nez en l’air');
      return t.kind === 'wander' ? is('🥾', 'se promène') : is('☁', 'souffle un peu');
  }
}

function pursuit(state: GameState, s: Settler, t: Life): Activity {
  const is = (emoji: string, text: string): Activity => ({ emoji, text });
  const o = byId(state, t.other)?.name ?? 'quelqu’un';
  const go = t.phase === 'go';
  switch (t.act) {
    case 'chat':
      if (go) return is('💬', `va voir ${o}`);
      if (t.mood === 'quarrel') return is('💔', `se dispute avec ${o}`);
      if (t.mood === 'makeup') return is('🤗', `fait la paix avec ${o}`);
      if (t.mood === 'tender') return is('❤', `ne quitte pas ${o} des yeux`);
      if (t.mood === 'think') return is('💡', `échange des idées avec ${o}`);
      return is('💬', `bavarde avec ${o}`);
    case 'study': {
      const topic = subject(state);
      if (!topic) return is('💭', 'réfléchit');
      return is('🔍', go ? `cherche un endroit pour réfléchir (${topic.name})` : `étudie (${topic.name}) : ${topic.study.doing}`);
    }
    case 'craft': {
      const def = THINGS[t.thing as ThingId];
      const goal = t.other !== undefined ? ` pour ${o}` : '';
      return go ? is(def.emoji, `cherche de quoi faire ${def.name}${goal}`) : is(def.emoji, `${def.doing}${goal}`);
    }
    case 'tend': {
      const def = CHORES[t.chore ?? 'water'];
      return is(def.emoji, go ? def.going : def.doing);
    }
    case 'make': {
      const def = TOOLS[t.tool ?? 'basket'];
      return is(def.emoji, go ? `a une idée en tête et file vers ${WORKSHOPS[def.at].the}` : def.making);
    }
    case 'gift':
      return is(THINGS[t.thing as ThingId].emoji, `${go ? 'apporte' : 'offre'} ${THINGS[t.thing as ThingId].name} à ${o}`);
    case 'care':
      return is('🍲', go ? `apporte à boire à ${o}` : `veille sur ${o}, que la fièvre tient`);
    case 'walk':
      return is('❤', go ? `part en promenade avec ${o}` : `regarde ${wayIn(state) === 'par la mer' ? 'la mer' : 'l’eau'} avec ${o}`);
    case 'visit':
      return is('🕯', go ? 'va voir les anciens, sous leurs pierres' : 'se recueille près des ancêtres');
    case 'play':
      return is('🧸', t.other !== undefined ? `joue avec ${o}` : 'joue');
    case 'watch':
      return is('👋', `suit ${o} au travail, et regarde tout`);
    case 'muse':
      return is('☁', go ? 'part prendre l’air' : s.dream === 'singer' ? 'chantonne en regardant au loin' : 'rêve en regardant au loin');
    case 'vigil': {
      const v = state.vigil;
      if (go || !v) return is('🔥', go ? 'rejoint les autres près du feu' : 'veille près du feu');
      if (v.kind === 'dance') return is('🎶', 'danse autour du feu');
      if (v.kind === 'tale') return v.who === s.id ? is('📖', `raconte ${v.about}`) : is('🔥', `écoute ${byId(state, v.who)?.name ?? 'une histoire'}, près du feu`);
      if (v.kind === 'song') return v.who === s.id ? is('🎶', 'chante près du feu') : is('🎶', 'fredonne avec les autres');
      return is('🔥', 'veille près du feu');
    }
  }
}

/** The people most dear to someone who are here, for whoever wants to know at a glance: partner, or love, or best friend. */
export function dearest(state: GameState, s: Settler): Settler | null {
  return partnerOf(state, s) ?? sweetheart(state, s) ?? bestFriend(state, s) ?? siblingsOf(state, s)[0] ?? null;
}
