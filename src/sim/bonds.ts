import { childrenOf, milestone, partnerOf, related, remember } from './people';
import { DAY_LENGTH } from './seasons';
import { ADULT_AGE, pushLog } from './sim';
import type { Bond, GameEvent, GameState, Settler } from './types';

/**
 * What there is between two people. Nobody is assigned a friend: a bond grows
 * out of the hours they really spend together (a chat, a gift, an evening by
 * the fire), sours when they quarrel, mends when they make up, and now and
 * then turns into love. Each one keeps a few lines of its own story, so that
 * the creator can read why these two are what they are to each other.
 */

/** Warmth from which two people are friends, then inseparable; and the cold from which they avoid each other. */
export const FRIENDS = 35;
export const CLOSE = 70;
export const COLD = -25;
/** Warmth needed before a heart may beat faster, and before the two become a couple. */
export const TENDER = 45;
export const UNITED = 72;
/** A couple has some time to itself before its first child. */
const BETROTHAL = 1.5 * DAY_LENGTH;
/** Lines a bond keeps of its own story. */
const TALE_SIZE = 5;

/** Two people get along, or not, from the start: −1 (like cat and dog) to 1 (as if they had always known each other). */
export function affinity(state: { seed: number }, a: Settler, b: Settler): number {
  const [lo, hi] = a.id < b.id ? [a, b] : [b, a];
  let h = (Math.imul(state.seed | 0, 0x9e3779b1) ^ Math.imul(lo.id, 0x85ebca6b) ^ Math.imul(hi.id, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x27d4eb2f) >>> 0;
  h ^= h >>> 13;
  // The first two woke up side by side: there was nobody else in the world, and they were glad of it.
  if (lo.id === 1 && hi.id === 2) return 0.75;
  let v = 0.25 + ((h >>> 0) / 0xffffffff - 0.5) * 1.5;
  if (a.dream === b.dream) v += 0.25;
  for (const s of [a, b]) v += s.trait === 'cuddly' ? 0.15 : s.trait === 'joker' || s.trait === 'chatty' ? 0.1 : s.trait === 'stubborn' ? -0.15 : 0;
  if (a.trait === 'stubborn' && b.trait === 'stubborn') v -= 0.3;
  if (a.trait === b.trait && a.trait !== 'stubborn') v += 0.1;
  return Math.max(-1, Math.min(1, v));
}

export function bondOf(state: GameState, a: number, b: number): Bond | null {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return state.bonds.find((x) => x.a === lo && x.b === hi) ?? null;
}

/** Family is loved before a word is said. */
function startingWarmth(a: Settler, b: Settler): number {
  if (a.partner === b.id) return UNITED + 8;
  if (a.parents?.includes(b.id) || b.parents?.includes(a.id)) return 60;
  return related(a, b) ? 42 : 0;
}

/** The bond between two people, tied on the spot if they had none. */
export function tie(state: GameState, a: Settler, b: Settler): Bond {
  const found = bondOf(state, a.id, b.id);
  if (found) return found;
  const bond: Bond = { a: Math.min(a.id, b.id), b: Math.max(a.id, b.id), warmth: startingWarmth(a, b), met: 0, since: state.time, last: state.time, tale: [] };
  state.bonds.push(bond);
  return bond;
}

/** Adds a line to what happened between two people. */
export function recount(state: GameState, bond: Bond, text: string): void {
  if (bond.tale[bond.tale.length - 1]?.text === text) bond.tale.pop();
  bond.tale.push({ time: state.time, text });
  if (bond.tale.length > TALE_SIZE) bond.tale.splice(0, bond.tale.length - TALE_SIZE);
}

/** How warm things are between two people, whether they ever talked or not. */
export function warmth(state: GameState, a: Settler, b: Settler): number {
  return bondOf(state, a.id, b.id)?.warmth ?? startingWarmth(a, b);
}

/** Nobody shares their life yet: no partner, or one who is no longer there. */
export const unattached = (state: GameState, s: Settler): boolean => partnerOf(state, s) === null;

/** Whether these two could love each other: grown up, both free, not of the same family, and glad of each other's company. */
export function mayLove(state: GameState, a: Settler, b: Settler): boolean {
  if (a.age < ADULT_AGE || b.age < ADULT_AGE || a.elder !== b.elder || related(a, b)) return false;
  return unattached(state, a) && unattached(state, b) && affinity(state, a, b) > 0.05;
}

/** The one a heart beats for, if any. */
export function sweetheart(state: GameState, s: Settler): Settler | null {
  const bond = state.bonds.find((x) => x.love && (x.a === s.id || x.b === s.id));
  if (!bond) return null;
  return state.settlers.find((o) => o.id === (bond.a === s.id ? bond.b : bond.a)) ?? null;
}

/**
 * Makes two people warmer (or colder) to each other. The day they become
 * friends, or inseparable, they know it and so does the village.
 */
export function warm(state: GameState, a: Settler, b: Settler, amount: number): Bond {
  const bond = tie(state, a, b);
  bond.warmth = Math.max(-100, Math.min(100, bond.warmth + amount));
  bond.last = state.time;
  const family = related(a, b) || a.partner === b.id;
  if (!family && !bond.love && bond.warmth >= CLOSE && bond.told !== 'close' && !state.bonds.some((o) => o.told === 'close' && [o.a, o.b].some((id) => id === a.id || id === b.id))) {
    bond.told = 'close';
    pushLog(state, 'bond', `🤝 ${a.name} et ${b.name} ne se quittent plus : qui cherche ${a.name} trouve ${b.name}.`, { what: 'friend', who: [a.id, b.id] });
    recount(state, bond, 'Ne se quittent plus');
    milestone(state, a, `Ne quitte plus ${b.name}`);
    milestone(state, b, `Ne quitte plus ${a.name}`);
  } else if (!family && !bond.love && bond.warmth >= FRIENDS && !bond.told) {
    bond.told = 'friend';
    pushLog(state, 'bond', `🤝 Une amitié est née entre ${a.name} et ${b.name}.`, { what: 'friend', who: [a.id, b.id] });
    recount(state, bond, 'Une amitié est née');
    milestone(state, a, `S’est lié·e d’amitié avec ${b.name}`);
    milestone(state, b, `S’est lié·e d’amitié avec ${a.name}`);
  }
  return bond;
}

/** They part in anger, and will not speak for a while. */
export function fallOut(state: GameState, a: Settler, b: Settler, about: string): void {
  const bond = tie(state, a, b);
  bond.warmth = Math.max(-100, bond.warmth - 18);
  bond.feud = true;
  bond.last = state.time;
  for (const s of [a, b]) s.mood = Math.max(0, s.mood - 10);
  pushLog(state, 'bond', `💢 ${a.name} et ${b.name} se disputent ${about}. Chacun repart de son côté.`, { what: 'quarrel', who: [a.id, b.id] });
  recount(state, bond, `Une dispute ${about}`);
  remember(state, a, `S’est disputé·e avec ${b.name} ${about}`);
  remember(state, b, `S’est disputé·e avec ${a.name} ${about}`);
}

/** The first of the two to hold out a hand: they are friends again, a little more than before. */
export function makeUp(state: GameState, a: Settler, b: Settler): void {
  const bond = tie(state, a, b);
  delete bond.feud;
  bond.warmth = Math.min(100, Math.max(12, bond.warmth + 24));
  bond.last = state.time;
  for (const s of [a, b]) s.mood = Math.min(100, s.mood + 12);
  pushLog(state, 'bond', `🤗 ${a.name} fait le premier pas : ${a.name} et ${b.name} se réconcilient.`, { what: 'peace', who: [a.id, b.id] });
  recount(state, bond, 'La paix est faite');
  remember(state, a, `A fait la paix avec ${b.name}`);
  remember(state, b, `A fait la paix avec ${a.name}`);
}

/** A heart beats faster. */
export function fallInLove(state: GameState, a: Settler, b: Settler): void {
  const bond = tie(state, a, b);
  if (bond.love) return;
  bond.love = true;
  bond.last = state.time;
  pushLog(state, 'bond', `💞 ${a.name} et ${b.name} se cherchent du regard, et rougissent quand ils se trouvent.`, { what: 'love', who: [a.id, b.id] });
  recount(state, bond, 'Ont senti leur cœur battre plus vite');
  milestone(state, a, `Pense à ${b.name} toute la journée`);
  milestone(state, b, `Pense à ${a.name} toute la journée`);
}

/** From now on they share their life. */
export function unite(state: GameState, a: Settler, b: Settler, events: GameEvent[]): void {
  const bond = tie(state, a, b);
  delete bond.love;
  delete bond.feud;
  bond.warmth = Math.max(bond.warmth, UNITED + 8);
  bond.last = state.time;
  a.partner = b.id;
  b.partner = a.id;
  bond.united = state.time;
  // Whoever else hoped for one of them turns the page.
  for (const other of state.bonds) if (other !== bond && other.love && [other.a, other.b].some((id) => id === a.id || id === b.id)) delete other.love;
  for (const s of [a, b]) s.mood = Math.min(100, s.mood + 20);
  pushLog(state, 'bond', `❤ ${a.name} et ${b.name} ne font plus qu’un foyer. Ce soir, on danse !`, { what: 'union', who: [a.id, b.id] });
  recount(state, bond, 'Ont uni leurs vies');
  milestone(state, a, `Partage sa vie avec ${b.name}`);
  milestone(state, b, `Partage sa vie avec ${a.name}`);
  events.push({ type: 'union', names: [a.name, b.name] });
  events.push({ type: 'heart', x: a.x, y: a.y });
  events.push({ type: 'heart', x: b.x, y: b.y });
}

export type RelationKind = 'couple' | 'love' | 'parent' | 'child' | 'sibling' | 'close' | 'friend' | 'feud' | 'cold' | 'known';

export interface Relation {
  other: Settler;
  kind: RelationKind;
  /** What the other is to them, in words. */
  label: string;
  warmth: number;
  tale: Bond['tale'];
}

/** What `other` is to `s`. Null when they hardly know each other. */
export function relation(state: GameState, s: Settler, other: Settler): Relation | null {
  const bond = bondOf(state, s.id, other.id);
  const w = bond?.warmth ?? startingWarmth(s, other);
  const make = (kind: RelationKind, label: string): Relation => ({ other, kind, label, warmth: w, tale: bond?.tale ?? [] });
  const sour = bond?.feud ? ', en froid' : '';
  if (s.partner === other.id && other.partner === s.id) return make('couple', `partage sa vie${sour}`);
  if (s.parents?.includes(other.id)) return make('parent', `son parent${sour}`);
  if (other.parents?.includes(s.id)) return make('child', `son enfant${sour}`);
  if (related(s, other)) return make('sibling', `de sa fratrie${sour}`);
  if (bond?.feud) return make('feud', 'en froid depuis une dispute');
  if (bond?.love) return make('love', 'fait battre son cœur');
  if (w >= CLOSE) return make('close', 'inséparable');
  if (w >= FRIENDS) return make('friend', 'bonne entente');
  if (w <= COLD) return make('cold', 's’évitent');
  return bond && bond.met > 0 ? make('known', w >= FRIENDS / 2 ? 's’apprécient' : 'se connaissent un peu') : null;
}

const WEIGHT: Record<RelationKind, number> = { couple: 9, love: 8, child: 7, parent: 6, close: 5, sibling: 4, feud: 3.5, friend: 3, cold: 2, known: 1 };

/** Everyone who counts for someone, dearest first. */
export function relations(state: GameState, s: Settler): Relation[] {
  const out: Relation[] = [];
  for (const other of state.settlers) {
    if (other === s) continue;
    const r = relation(state, s, other);
    if (r) out.push(r);
  }
  return out.sort((x, y) => WEIGHT[y.kind] - WEIGHT[x.kind] || y.warmth - x.warmth);
}

/** The best friend someone has, outside their home. */
export function bestFriend(state: GameState, s: Settler): Settler | null {
  let best: Settler | null = null;
  let top = FRIENDS - 1;
  for (const b of state.bonds) {
    if (b.feud || b.love || (b.a !== s.id && b.b !== s.id) || b.warmth <= top) continue;
    const other = state.settlers.find((o) => o.id === (b.a === s.id ? b.b : b.a));
    if (!other || other.id === s.partner || related(s, other)) continue;
    best = other;
    top = b.warmth;
  }
  return best;
}

/** Once a day: what is not kept alive fades a little, grudges as well as friendships; and bonds with those who left are let go. */
export function tickBonds(state: GameState): void {
  const here = new Map(state.settlers.map((s) => [s.id, s]));
  state.bonds = state.bonds.filter((b) => here.has(b.a) && here.has(b.b));
  for (const bond of state.bonds) {
    if (state.time - bond.last < 2 * DAY_LENGTH) continue;
    const a = here.get(bond.a) as Settler;
    const b = here.get(bond.b) as Settler;
    const rest = startingWarmth(a, b);
    if (bond.warmth > rest) bond.warmth = Math.max(rest, bond.warmth - 1);
    else if (bond.warmth < rest) bond.warmth = Math.min(rest, bond.warmth + 1.5);
    // Nobody remembers why they were angry.
    if (bond.feud && state.time - bond.last > 8 * DAY_LENGTH) delete bond.feud;
  }
}

/** Couples whose family is still small, whose last child is no longer a baby. */
export function readyCouples(state: GameState, size: number, spacing: number): Array<[Settler, Settler]> {
  const out: Array<[Settler, Settler]> = [];
  for (const a of state.settlers) {
    const b = partnerOf(state, a);
    if (!b || a.id > b.id || b.partner !== a.id) continue;
    const bond = bondOf(state, a.id, b.id);
    if (a.age < ADULT_AGE || b.age < ADULT_AGE || a.elder || b.elder || bond?.feud || state.time - (bond?.united ?? 0) < BETROTHAL) continue;
    const children = childrenOf(state, a).filter((c) => c.parents?.includes(b.id));
    if (children.length < size && children.every((c) => c.age >= spacing)) out.push([a, b]);
  }
  return out;
}

/** Keeps from a file only what is a bond between two people who are there. */
export function backfillBonds(state: GameState): void {
  const ids = new Set(state.settlers.map((s) => s.id));
  const raw = (state as { bonds?: unknown }).bonds;
  const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
  state.bonds = (Array.isArray(raw) ? (raw as Array<Bond | null>) : []).filter((b): b is Bond => !!b && ids.has(b.a) && ids.has(b.b) && b.a < b.b);
  // Mended where they stand, so that a sound file is read back exactly as it was written.
  for (const b of state.bonds) {
    b.warmth = Math.max(-100, Math.min(100, num(b.warmth, 0)));
    b.met = Math.max(0, num(b.met, 0));
    b.since = num(b.since, state.time);
    b.last = num(b.last, state.time);
    b.tale = Array.isArray(b.tale) ? b.tale.filter((l) => l && typeof l.text === 'string' && Number.isFinite(l.time)).slice(-TALE_SIZE) : [];
    if (!(num(b.given, 0) > 0)) delete b.given;
    if (!(num(b.united, 0) > 0)) delete b.united;
    if (b.love !== true) delete b.love;
    if (b.feud !== true) delete b.feud;
    if (b.told !== 'friend' && b.told !== 'close') delete b.told;
  }
}
