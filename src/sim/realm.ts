import { chronicle, harbour, nameTaken, SPECIALITIES, TRADE_BACK, TRADE_LEAVES, TRADE_ARRIVES, TRADE_RETURNS } from './history';
import { of, remember } from './people';
import { BOROUGH, LAST_RANK, POP_MAX, TOWN, VILLAGE, formatPop, missingNeeds, population, rankDef } from './ranks';
import { DAY_LENGTH, seasonOf } from './seasons';
import { ADULT_AGE, dayPhase, pushChat, pushLog, wanderlust } from './sim';
import { homeOf, parseFolk } from './towns';
import type { Emigrant, GameEvent, GameState, IncidentKind, Party, Prayer, Quarter, Realm, Scout, Settlement, Settler, Site, SiteKind, Speciality } from './types';
import { makeNoise, rand } from './world';

/**
 * The realm: the world beyond the home island, the daughter settlements and
 * the pioneers who found them.
 *
 * None of it is a second simulation. The world is a seeded map of well over a
 * hundred sites of closed kinds, on several lands and archipelagos; a
 * settlement is a handful of numbers that grow and climb the same ranks as the
 * home village; pioneers are a group with a size, a destination and an hour of
 * arrival. Daughters send their own pioneers, so the people spread from site
 * to site over hours of play.
 *
 * At first all of it lies under the fog: the people know their island and
 * nothing else. What they know grows around the home island, around each
 * settlement, along the roads of the pioneers, and with the explorers who sail
 * to the edge of the known world and back. Pioneers only go where someone has
 * looked.
 *
 * It keeps the gentle rules of the rest of the game: no pioneer is ever lost
 * on the road, incidents only delay or cheer, nobody sets off in winter, and
 * everything works without an LLM: names come from the game's lists unless a
 * model found one in time, and the creator's words only ever choose among the
 * closed kinds of site. Only the explorers' sea may, now and then, keep a boat.
 *
 * The realm has its own random generator, so that nothing happening far away
 * ever changes the dice of the village itself.
 */

// ------------------------------------------------------------------ the map

export interface SiteDef {
  label: string;
  /** « vers la côte » */
  toward: string;
  emoji: string;
  /** Words the creator may use for it, without accents, for a game without an LLM. */
  words: readonly string[];
  /** What people tend to live on there. */
  speciality: Speciality;
  /** Index of the highest rank a place of this kind can reach. */
  capacity: number;
  fertility: number;
  /** What the pioneers say of it when the land is hard; null when it is kind. */
  hard: string | null;
}

export const SITES: Record<SiteKind, SiteDef> = {
  coast: { label: 'côte', toward: 'vers la côte', emoji: '🏖️', words: ['cote', 'rivage', 'plage', 'mer', 'littoral', 'baie', 'port'], speciality: 'fishers', capacity: 8, fertility: 1, hard: null },
  river: { label: 'vallée du fleuve', toward: 'vers la vallée du fleuve', emoji: '🏞️', words: ['fleuve', 'riviere', 'vallee', 'eau douce', 'gue', 'delta'], speciality: 'farmers', capacity: 8, fertility: 1.1, hard: null },
  plain: { label: 'plaine', toward: 'vers la plaine', emoji: '🌾', words: ['plaine', 'prairie', 'champs', 'steppe', 'terres', 'plat'], speciality: 'farmers', capacity: 7, fertility: 1, hard: null },
  forest: { label: 'forêt', toward: 'vers la forêt', emoji: '🌲', words: ['foret', 'bois', 'arbres', 'clairiere', 'sous-bois'], speciality: 'woodcutters', capacity: 6, fertility: 0.85, hard: 'La forêt est épaisse ici, chaque champ se gagne à la hache…' },
  hills: { label: 'collines', toward: 'vers les collines', emoji: '⛰️', words: ['colline', 'collines', 'montagne', 'montagnes', 'hauteur', 'hauteurs', 'rocher', 'rochers', 'carriere', 'mont'], speciality: 'quarriers', capacity: 6, fertility: 0.8, hard: 'La terre est dure ici, pleine de cailloux…' },
  island: { label: 'île', toward: 'vers une île', emoji: '🏝️', words: ['ile', 'iles', 'archipel', 'large', 'outre-mer', 'ilot'], speciality: 'fishers', capacity: 5, fertility: 0.9, hard: 'L’île est petite et le vent n’y cesse jamais…' },
};

export const SITE_KINDS = Object.keys(SITES) as SiteKind[];
export const isSiteKind = (v: unknown): v is SiteKind => typeof v === 'string' && v in SITES;

/**
 * The world is immense: the home island and the mainland facing it (the whole
 * map of earlier versions) are only one region of it, `REGION.s` of its width,
 * a little off its centre. Around lie other lands and archipelagos. A game
 * begun on the old map finds it again exactly where it was, the same sites
 * under the same numbers, with the rest of the world beyond its edges.
 */
const REGION = { x: 0.3, y: 0.3, s: 0.4 } as const;
/** Where the home island lay on the old map, in that map's own 0..1. */
const HOME_OLD = { x: 0.2, y: 0.72 } as const;
/** Where the home island lies in the world: in the open sea, off the south-west of the nearest mainland. */
export const HOME_AT = { x: 0.38, y: 0.588 } as const;
/** How much of the world's width the home region takes: distances that were tuned on the old map are divided by it. */
export const HOME_SCALE = REGION.s;
/** Height above which the map is land. */
export const LAND = 0.5;
/** Sites of the home region, as ever; and the most the whole world holds. */
const HOME_SITES = 27;
const SITE_COUNT = 150;
const HOME_SPACING = 0.105;
const FAR_SPACING = 0.042;
/** Other lands beyond the home region, and the archipelagos between them. */
const FAR_LANDS = 7;
const ARCHIPELAGOS = 5;

let reliefSeed: number | null = null;
let reliefFn: (x: number, y: number) => number = () => 0;
let moistFn: (x: number, y: number) => number = () => 0;
/** The old map's own height and moisture, in its own 0..1: the home region's sites are still chosen from them. */
let oldRelief: (u: number, v: number) => number = () => 0;
let oldMoist: (u: number, v: number) => number = () => 0;

/**
 * The height of the world map at (x, y), both in 0..1: the home region as it
 * always was (a mainland with a ragged coast, open sea around the home
 * island), and beyond it other lands in a wide ocean. It only depends on the
 * seed, so it is never saved: the map view draws from it too.
 */
export function relief(seed: number): (x: number, y: number) => number {
  if (reliefSeed === seed) return reliefFn;
  const rng = { rng: (seed ^ 0x51ed270b) | 0 };
  const broad = makeNoise(rng, 4);
  const fine = makeNoise(rng, 10);
  oldMoist = makeNoise(rng, 6);
  const cx = 0.6 + (rand(rng) - 0.5) * 0.08;
  const cy = 0.42 + (rand(rng) - 0.5) * 0.08;
  // Beyond its edges the old map only sinks deeper: the noise holds its last value there.
  oldRelief = (x, y) => {
    const d = Math.hypot((x - cx) / 0.56, (y - cy) / 0.5);
    let e = broad(x, y) * 0.5 + fine(x, y) * 0.16 + (1 - d) * 0.62 + 0.12;
    const h = Math.hypot(x - HOME_OLD.x, y - HOME_OLD.y);
    if (h < 0.17) e -= (0.17 - h) * 5;
    const edge = Math.min(x, y, 1 - x, 1 - y);
    if (edge < 0.05) e -= (0.05 - edge) * 10;
    return e;
  };
  // The far lands have dice of their own, so that the home region stays what it was for this seed.
  const far = { rng: (seed ^ 0x1b873593) | 0 };
  const broad2 = makeNoise(far, 10);
  const fine2 = makeNoise(far, 25);
  const moist2 = makeNoise(far, 15);
  // One land at most in each outer cell of a four-by-four grid, the cells drawn at random: lands all around, never twice the same world.
  const cells: Array<[number, number]> = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (i === 0 || j === 0 || i === 3 || j === 3) cells.push([i, j]);
  const lands: Array<{ x: number; y: number; rx: number; ry: number }> = [];
  for (let n = 0; n < FAR_LANDS; n++) {
    const [i, j] = cells.splice(Math.floor(rand(far) * cells.length), 1)[0] as [number, number];
    lands.push({ x: (i + 0.5) / 4 + (rand(far) - 0.5) * 0.09, y: (j + 0.5) / 4 + (rand(far) - 0.5) * 0.09, rx: 0.1 + rand(far) * 0.07, ry: 0.09 + rand(far) * 0.065 });
  }
  const x0 = REGION.x;
  const y0 = REGION.y;
  const x1 = REGION.x + REGION.s;
  const y1 = REGION.y + REGION.s;
  const ragged = makeNoise(far, 28);
  reliefFn = (x, y) => {
    const u = (x - x0) / REGION.s;
    const v = (y - y0) / REGION.s;
    const rag = ragged(x, y);
    let home = oldRelief(u, v);
    // The old map was cut straight at its edges. Seen from the wider world, its shores are ragged instead:
    // the sea begins a little further out here and there. Land is only ever added, so no site of the old map drowns.
    const rim = Math.min(u, v, 1 - u, 1 - v);
    if (rim < 0.05) home += (Math.min(0.05, rim + rag * 0.07) - rim) * 10;
    let e = -0.6;
    for (const l of lands) e = Math.max(e, (1 - Math.hypot((x - l.x) / l.rx, (y - l.y) / l.ry)) * 0.62 + 0.12);
    e += broad2(x, y) * 0.5 + fine2(x, y) * 0.16;
    // The world ends in open sea, along a shore that is no straight line either.
    const edge = Math.min(x, y, 1 - x, 1 - y);
    const brink = 0.025 + rag * 0.05;
    if (edge < brink) e -= (1 - edge / brink) * 1.3;
    // No far land reaches into the home region: a sound lies between them.
    const out = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));
    const sound = 0.05 + (1 - rag) * 0.045;
    if (out < sound) e -= (1 - out / sound) * 1.5;
    return Math.max(home, e);
  };
  moistFn = (x, y) => (x >= x0 && x <= x1 && y >= y0 && y <= y1 ? oldMoist((x - x0) / REGION.s, (y - y0) / REGION.s) : moist2(x, y));
  reliefSeed = seed;
  return reliefFn;
}

const round = (v: number, digits: number): number => Math.round(v * 10 ** digits) / 10 ** digits;

/** True when water (or land, with `land`) lies within `reach` of (x, y). */
function touches(height: (x: number, y: number) => number, x: number, y: number, reach: number, land: boolean): boolean {
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    if (height(x + Math.cos(a) * reach, y + Math.sin(a) * reach) >= LAND === land) return true;
  }
  return false;
}

/** What a piece of land is like, from its height, its shore and its rain. */
function landKind(height: number, shore: boolean, moist: number): SiteKind {
  if (shore) return 'coast';
  if (height > 0.98) return 'hills';
  if (moist > 0.6) return 'forest';
  if (moist < 0.42) return 'plain';
  return 'river';
}

/**
 * The sites of the home region, chosen on the old map exactly as they always
 * were (same dice, same order), then put where that map lies in the world:
 * the numbers an older save holds still point to the same places.
 */
function homeSites(seed: number): Site[] {
  relief(seed);
  const height = oldRelief;
  const moist = oldMoist;
  const rng = { rng: (seed ^ 0x2f6e2b1) | 0 };
  const sites: Array<{ kind: SiteKind; x: number; y: number }> = [{ kind: 'island', x: HOME_OLD.x, y: HOME_OLD.y }];
  const add = (kind: SiteKind, x: number, y: number): void => void sites.push({ kind, x: round(x, 3), y: round(y, 3) });
  const clear = (x: number, y: number, gap: number): boolean => sites.every((s) => Math.hypot(s.x - x, s.y - y) >= gap);
  let islands = 0;
  for (let tries = 0; tries < 4000 && sites.length < HOME_SITES; tries++) {
    const x = 0.07 + rand(rng) * 0.86;
    const y = 0.08 + rand(rng) * 0.84;
    if (!clear(x, y, HOME_SPACING) || Math.hypot(x - HOME_OLD.x, y - HOME_OLD.y) < 0.14) continue;
    const e = height(x, y);
    if (e < LAND) {
      // A few islets in the open sea, never right against the mainland.
      if (islands < 4 && e < LAND - 0.08 && !touches(height, x, y, 0.06, true)) {
        add('island', x, y);
        islands++;
      }
      continue;
    }
    add(landKind(e, touches(height, x, y, 0.05, false), moist(x, y)), x, y);
  }
  // Whatever the seed, the creator can point to any kind of place: each exists at least twice (once for islands).
  const count = (kind: SiteKind): number => sites.filter((s, i) => i > 0 && s.kind === kind).length;
  const most = (): SiteKind => (['coast', 'river', 'plain', 'forest', 'hills'] as const).reduce((a, b) => (count(b) > count(a) ? b : a));
  for (const kind of ['river', 'plain', 'forest', 'hills', 'coast'] as const) {
    while (count(kind) < 2) {
      const from = most();
      const donor = sites.filter((s, i) => i > 0 && s.kind === from).pop();
      if (!donor || count(from) <= 2) break;
      donor.kind = kind;
    }
  }
  if (count('island') === 0) {
    // The sea west and south of the home island is always open.
    add('island', 0.07 + rand(rng) * 0.03, 0.44 + rand(rng) * 0.08);
  }
  return sites.map((s, id) => ({
    id,
    kind: s.kind,
    x: id === 0 ? HOME_AT.x : round(REGION.x + s.x * REGION.s, 4),
    y: id === 0 ? HOME_AT.y : round(REGION.y + s.y * REGION.s, 4),
    known: id === 0,
    capacity: id === 0 ? LAST_RANK : SITES[s.kind].capacity,
    fertility: id === 0 ? 1 : SITES[s.kind].fertility,
  }));
}

/** Every site of the world: those of the home region first, then archipelagos in the open sea and the far lands. */
function makeSites(seed: number): Site[] {
  const sites = homeSites(seed);
  const height = relief(seed);
  const moist = moistFn;
  const rng = { rng: (seed ^ 0x6a09e667) | 0 };
  const pad = 0.02;
  const inRegion = (x: number, y: number): boolean => x > REGION.x - pad && x < REGION.x + REGION.s + pad && y > REGION.y - pad && y < REGION.y + REGION.s + pad;
  const clear = (x: number, y: number): boolean => x > 0.035 && y > 0.035 && x < 0.965 && y < 0.965 && !inRegion(x, y) && sites.every((s) => Math.hypot(s.x - x, s.y - y) >= FAR_SPACING);
  const add = (kind: SiteKind, x: number, y: number): void => {
    const def = SITES[kind];
    sites.push({ id: sites.length, kind, x: round(x, 4), y: round(y, 4), known: false, capacity: def.capacity, fertility: def.fertility });
  };
  const openSea = (x: number, y: number): boolean => height(x, y) < LAND - 0.08 && !touches(height, x, y, 0.03, true);
  // Archipelagos: a few islets close together, far from any shore.
  for (let n = 0, tries = 0; n < ARCHIPELAGOS && tries < 400; tries++) {
    const cx = 0.06 + rand(rng) * 0.88;
    const cy = 0.06 + rand(rng) * 0.88;
    if (!clear(cx, cy) || !openSea(cx, cy)) continue;
    add('island', cx, cy);
    n++;
    const islets = 2 + Math.floor(rand(rng) * 3);
    for (let k = 0, more = 0; more < islets && k < 30; k++) {
      const a = rand(rng) * Math.PI * 2;
      const d = FAR_SPACING + rand(rng) * 0.04;
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      if (!clear(x, y) || !openSea(x, y)) continue;
      add('island', x, y);
      more++;
    }
  }
  for (let tries = 0; tries < 12000 && sites.length < SITE_COUNT; tries++) {
    const x = 0.035 + rand(rng) * 0.93;
    const y = 0.035 + rand(rng) * 0.93;
    if (!clear(x, y)) continue;
    const e = height(x, y);
    if (e >= LAND) add(landKind(e, touches(height, x, y, 0.02, false), moist(x, y)), x, y);
  }
  return sites;
}

// ------------------------------------------------------------- the unknown

/** Side of the grid of the fog, in cells: the whole world is CHART × CHART. */
export const CHART = 40;
/** How far they see from the home island once they know it; a pier lets them look further out. */
export const HOME_SIGHT = 0.1;
export const HARBOUR_SIGHT = 0.03;
/** What a settlement knows of its surroundings, what pioneers see from the road, what explorers see from their boat. */
export const SETTLEMENT_SIGHT = 0.085;
export const PARTY_SIGHT = 0.04;
export const SCOUT_SIGHT = 0.06;

const cell = (v: number): number => Math.max(0, Math.min(CHART - 1, Math.floor(v * CHART)));
const cellOf = (x: number, y: number): number => cell(y) * CHART + cell(x);

/** True when someone has looked at this point of the world. */
export const charted = (state: GameState, x: number, y: number): boolean => !!state.realm.charted[cellOf(x, y)];

/** Share of the world they know, 0..1. */
export function knownShare(state: GameState): number {
  let n = 0;
  for (const c of state.realm.charted) if (c) n++;
  return n / (CHART * CHART);
}

/** The sites they know of that nobody lives on, the home island aside. */
export const knownSites = (state: GameState): Site[] => state.realm.sites.filter((s) => s.known && s.id !== state.realm.home);

function lift(realm: Realm, x: number, y: number, r: number): number[] {
  const reach = r + 0.5 / CHART;
  let fresh = false;
  for (let j = cell(y - reach); j <= cell(y + reach); j++) {
    for (let i = cell(x - reach); i <= cell(x + reach); i++) {
      if (realm.charted[j * CHART + i] || Math.hypot((i + 0.5) / CHART - x, (j + 0.5) / CHART - y) > reach) continue;
      realm.charted[j * CHART + i] = 1;
      fresh = true;
    }
  }
  const found: number[] = [];
  if (!fresh) return found;
  for (const s of realm.sites) {
    if (s.known || !realm.charted[cellOf(s.x, s.y)]) continue;
    s.known = true;
    found.push(s.id);
  }
  return found;
}

/** Lifts the fog within `r` of a point of the world. Returns the sites seen for the first time. */
export function reveal(state: GameState, x: number, y: number, r: number): number[] {
  return lift(state.realm, x, y, r);
}

export function makeRealm(seed: number): Realm {
  const realm: Realm = {
    rng: (seed ^ 0x7ea1d00d) | 0,
    sites: makeSites(seed),
    home: 0,
    settlements: [],
    quarters: [],
    parties: [],
    scouts: [],
    charted: new Array<number>(CHART * CHART).fill(0),
    sight: 0,
    lastScout: -1e9,
    nextId: 1,
    wish: null,
    lastDeparture: -1e9,
    tradeDay: 0,
    tradeToday: 0,
    rankWait: 0,
  };
  // At first they know their own island, and nothing else.
  lift(realm, HOME_AT.x, HOME_AT.y, 0.02);
  return realm;
}

// ------------------------------------------------------------------ queries

export const siteOf = (state: GameState, id: number): Site => (state.realm.sites[id] ?? state.realm.sites[0]) as Site;
export const settlementById = (state: GameState, id: number): Settlement | null => state.realm.settlements.find((d) => d.id === id) ?? null;
/** The daughter that stands on the home island itself, where it can be seen from the village. */
export const localDaughter = (state: GameState): Settlement | null => (state.town ? null : (state.realm.settlements.find((d) => !!d.local) ?? null));
export const homeParty = (state: GameState): Party | null => state.realm.parties.find((p) => p.from === 0) ?? null;

/** Everyone, everywhere: the home settlement, its daughters, and those on the road. */
export function realmPopulation(state: GameState): number {
  let n = population(homeOf(state));
  for (const d of state.realm.settlements) n += Math.floor(d.pop);
  for (const p of state.realm.parties) n += p.size;
  return n;
}

/** Where a settlement is on the map; 0 is the home village. */
export function placeOf(state: GameState, settlementId: number): { x: number; y: number } {
  if (settlementId === 0) return siteOf(state, state.realm.home);
  const d = settlementById(state, settlementId);
  if (!d) return siteOf(state, state.realm.home);
  const site = siteOf(state, d.site);
  // The hamlet of the home island is drawn beside the village, not on top of it.
  return d.local ? { x: site.x + 0.035 * HOME_SCALE, y: site.y - 0.03 * HOME_SCALE } : site;
}

/** True when boats can leave from there: the home village needs its pier, a daughter needs to live by the sea. */
function hasHarbour(state: GameState, from: number): boolean {
  if (from === 0) return !!harbour(state);
  const d = settlementById(state, from);
  if (!d || d.local) return false;
  const kind = siteOf(state, d.site).kind;
  return kind === 'coast' || kind === 'island';
}

const taken = (state: GameState, site: number): boolean =>
  site === state.realm.home || state.realm.settlements.some((d) => d.site === site && !d.local) || state.realm.parties.some((p) => p.to === site && p.join === null);

export interface Target {
  site: number;
  /** The settlement to strengthen, or null to found a new one. */
  join: number | null;
  bySea: boolean;
}

/** A daughter this small is still fragile: newcomers are welcome. */
export const REINFORCE_BELOW = 10;

/**
 * Where pioneers leaving `from` would go. A free site is preferred, among
 * those the people know of: near enough, fertile, and of the kind the creator
 * wished for if there is one. A young daughter that is still tiny gets help
 * first; with no free site in sight, the smallest settlement is strengthened.
 * Islands are for those who have boats. Null when there is nowhere to go.
 */
export function chooseTarget(state: GameState, from: number, wish: SiteKind | null = null): Target | null {
  const realm = state.realm;
  const origin = placeOf(state, from);
  const boats = hasHarbour(state, from);
  const dist = (s: Site): number => Math.hypot(s.x - origin.x, s.y - origin.y);
  const sails = (s: Site): boolean => boats && (s.kind === 'coast' || s.kind === 'island');
  const reachable = (s: Site): boolean => s.kind !== 'island' || boats;
  if (!wish) {
    const frail = realm.settlements
      .filter((d) => d.id !== from && !d.local && d.pop < REINFORCE_BELOW && state.time - d.founded > DAY_LENGTH && reachable(siteOf(state, d.site)))
      .filter((d) => !realm.parties.some((p) => p.join === d.id))
      .sort((a, b) => a.pop - b.pop)[0];
    if (frail) return { site: frail.site, join: frail.id, bySea: sails(siteOf(state, frail.site)) };
  }
  let best: Site | null = null;
  let bestScore = -Infinity;
  for (const s of realm.sites) {
    if (!s.known || taken(state, s.id) || !reachable(s)) continue;
    const score = s.fertility + s.capacity * 0.12 - dist(s) * NEARNESS + (s.kind === wish ? 10 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  if (best) return { site: best.id, join: null, bySea: sails(best) };
  // Only where there is still room: a place that is full for its site and its mother's rank takes nobody in.
  const small = realm.settlements
    .filter((d) => d.id !== from && !d.local && reachable(siteOf(state, d.site)) && d.pop < daughterCap(state, d) * 0.8)
    .sort((a, b) => a.pop - b.pop)[0];
  return small ? { site: small.site, join: small.id, bySea: sails(siteOf(state, small.site)) } : null;
}

// ------------------------------------------------------------------ pioneers

/** At least this long between two departures from the same place. */
export const PIONEER_GAP = 4 * DAY_LENGTH;
/** A daughter is this large before it thinks of sending anyone anywhere. */
export const DAUGHTER_PIONEERS_FROM = 40;
/** Groups on the road at once, everywhere: the map stays readable and the journal quiet. */
export const MAX_PARTIES = 6;
/** Half a day to get going, then about six days to cross the home region on foot (fifteen for the whole world); boats and blessings are faster. */
const TRAVEL_BASE = 0.5 * DAY_LENGTH;
const TRAVEL_PER_UNIT = (6 * DAY_LENGTH) / HOME_SCALE;
/** How much a distant site weighs against a near one, when pioneers choose. */
const NEARNESS = 3.2 / HOME_SCALE;
const SEA_PACE = 0.6;
export const BLESSED_PACE = 0.6;
/** Blessed pioneers settle stronger: half as many again when they arrive. */
export const BLESSED_SIZE = 1.5;
/** What the creator's blessing costs. */
export const BLESS_COST = 40;
/** Chance that the road has a surprise in store, and what each may cost or give: never more than half a day. */
export const INCIDENT_CHANCE = 0.4;
export const INCIDENTS: Record<IncidentKind, { delay: number; text: string }> = {
  storm: { delay: 0.5 * DAY_LENGTH, text: 'Un orage surprend les pionniers en chemin : ils s’abritent une demi-journée, trempés mais tous là.' },
  crossing: { delay: 0.25 * DAY_LENGTH, text: 'Une rivière en crue barre la route des pionniers : ils cherchent un gué, et le trouvent.' },
  omen: { delay: 0, text: 'Un vol de grues passe au-dessus des pionniers, droit vers leur but : un bon présage, ils pressent le pas en chantant.' },
};
export const INCIDENT_KINDS = Object.keys(INCIDENTS) as IncidentKind[];
/** How much of the remaining road a good omen spares them. */
const OMEN_HASTE = 0.2;

export function travelTime(a: { x: number; y: number }, b: { x: number; y: number }, bySea: boolean, blessed: boolean): number {
  const t = TRAVEL_BASE + Math.hypot(a.x - b.x, a.y - b.y) * TRAVEL_PER_UNIT;
  return t * (bySea ? SEA_PACE : 1) * (blessed ? BLESSED_PACE : 1);
}

export interface PartyPlan {
  size: number;
  founders?: string[];
  folk?: Emigrant[];
  blessed?: boolean;
  name?: string;
  desc?: string;
  by?: 'llm' | 'game';
  speciality?: Speciality | null;
}

/** Puts a group on the road from `from` to `target`. The caller has already taken them out of where they lived. */
export function sendParty(state: GameState, from: number, target: Target, plan: PartyPlan): Party {
  const realm = state.realm;
  const a = placeOf(state, from);
  const b = siteOf(state, target.site);
  const blessed = !!plan.blessed;
  const duration = travelTime(a, b, target.bySea, blessed);
  const surprise = rand(realm) < INCIDENT_CHANCE;
  const at = state.time + duration * (0.3 + 0.4 * rand(realm));
  const party: Party = {
    id: realm.nextId++,
    from,
    to: target.site,
    join: target.join,
    size: Math.max(1, Math.round(plan.size)),
    founders: plan.founders ?? [],
    ...(plan.folk?.length ? { folk: plan.folk } : {}),
    left: state.time,
    arrives: state.time + duration,
    bySea: target.bySea,
    blessed,
    name: target.join === null ? (plan.name ?? '') : '',
    desc: plan.desc ?? '',
    by: plan.by ?? 'game',
    speciality: plan.speciality ?? null,
    incident: null,
    incidentAt: surprise ? at : 0,
  };
  realm.parties.push(party);
  // Nobody walks towards a place nobody has seen: whoever sends them knows where it is.
  lift(realm, b.x, b.y, 0.02);
  if (from === 0) realm.lastDeparture = state.time;
  else {
    const d = settlementById(state, from);
    if (d) d.lastDeparture = state.time;
  }
  return party;
}

/** Where a group is on the map right now, and how far along (0..1). */
export function partyAt(state: GameState, party: Party): { x: number; y: number; f: number } {
  const a = placeOf(state, party.from);
  const b = siteOf(state, party.to);
  const f = Math.max(0, Math.min(1, (state.time - party.left) / Math.max(1, party.arrives - party.left)));
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, f };
}

/**
 * Where the caravans and boats of the trade routes are at this hour, as a
 * share of the way from a daughter to the place it trades with; null while
 * they rest (at night, at either end, all winter).
 */
export function convoyPhase(state: GameState): { f: number; back: boolean } | null {
  if (seasonOf(state) === 'winter') return null;
  const phase = dayPhase(state);
  if (phase >= TRADE_LEAVES && phase < TRADE_ARRIVES) return { f: (phase - TRADE_LEAVES) / (TRADE_ARRIVES - TRADE_LEAVES), back: false };
  if (phase >= TRADE_RETURNS && phase < TRADE_BACK) return { f: 1 - (phase - TRADE_RETURNS) / (TRADE_BACK - TRADE_RETURNS), back: true };
  return null;
}

// ------------------------------------------------------------------- names

/** The names pioneers give a place when no LLM finds one, by kind of site. */
export const FALLBACK_PLACES: Record<SiteKind, readonly string[]> = {
  coast: ['Port-Lilas', 'Les Sables-Blonds', 'Baie-des-Mouettes', 'Havre-Doux', 'Pointe-du-Matin', 'Anse-aux-Coquilles', 'Grève-Claire'],
  river: ['Gué-Tranquille', 'Les Deux-Rives', 'Beau-Méandre', 'Pont-des-Saules', 'Eau-Vive', 'Val-des-Roseaux', 'La Confluence'],
  plain: ['Val-Fleuri', 'Grands-Champs', 'Les Blés-d’Or', 'Pré-Joyeux', 'Belle-Plaine', 'Champ-du-Vent', 'Les Coquelicots'],
  forest: ['Bois-Joli', 'Clairière-aux-Biches', 'Les Grands-Chênes', 'Sous-les-Hêtres', 'Mousse-Verte', 'Bois-des-Chouettes', 'La Futaie'],
  hills: ['Haute-Pierre', 'Mont-Paisible', 'Les Trois-Rochers', 'Roc-du-Soir', 'Colline-aux-Thyms', 'Pierre-Levée', 'Belle-Vue'],
  island: ['Île-aux-Goélands', 'L’Îlot-Vert', 'Roche-Marine', 'Île-du-Large', 'Les Écueils-Doux', 'Île-des-Vents'],
};
const PLACE_SUFFIXES = ['', '-le-Neuf', '-la-Jeune', '-d’en-Haut', '-du-Levant'] as const;

/** A name nobody bears yet, from the game's own lists: there is always one. */
export function fallbackPlace(state: GameState, kind: SiteKind): string {
  const list = FALLBACK_PLACES[kind];
  const start = Math.floor(rand(state.realm) * list.length);
  for (const suffix of PLACE_SUFFIXES) {
    for (let i = 0; i < list.length; i++) {
      const name = `${list[(start + i) % list.length] as string}${suffix}`;
      if (!placeTaken(state, name)) return name;
    }
  }
  return `Foyer n° ${state.realm.nextId}`;
}

function placeTaken(state: GameState, name: string): boolean {
  const lower = name.toLowerCase();
  return nameTaken(state, lower) || state.realm.parties.some((p) => p.name.toLowerCase() === lower);
}

export interface PendingPlace {
  /** `expedition`, or `party:<id>`. */
  key: string;
  kind: SiteKind | null;
  speciality: Speciality;
}

/** The places about to be founded that have no name yet: an LLM may name them all in one request while the pioneers travel. */
export function pendingPlaces(state: GameState, max = 6): PendingPlace[] {
  const out: PendingPlace[] = [];
  if (state.expedition && !state.expedition.name) {
    const kind = state.realm.wish;
    out.push({ key: 'expedition', kind, speciality: state.expedition.speciality ?? (kind ? SITES[kind].speciality : 'farmers') });
  }
  for (const p of state.realm.parties) {
    if (p.name || p.join !== null) continue;
    const kind = siteOf(state, p.to).kind;
    out.push({ key: `party:${p.id}`, kind, speciality: p.speciality ?? SITES[kind].speciality });
  }
  return out.slice(0, Math.max(0, max));
}

/** Keeps a name found for a place to come. The words are free (and cleaned here); a name already borne is refused. */
export function namePlace(state: GameState, key: string, name: string, desc = ''): boolean {
  if (typeof name !== 'string' || typeof desc !== 'string') return false;
  const clean = name.replace(/[\u0000-\u001f]/g, ' ').trim().replace(/\s+/g, ' ').replace(/[.!…]+$/, '').slice(0, 32).trim();
  if (clean.length < 2 || placeTaken(state, clean)) return false;
  const about = desc.replace(/[\u0000-\u001f]/g, ' ').trim().replace(/\s+/g, ' ').slice(0, 160);
  if (key === 'expedition') {
    if (!state.expedition || state.expedition.name) return false;
    state.expedition.name = clean;
    state.expedition.by = 'llm';
    if (about) state.expedition.desc = about;
    return true;
  }
  const party = state.realm.parties.find((p) => `party:${p.id}` === key);
  if (!party || party.name || party.join !== null) return false;
  party.name = clean;
  party.by = 'llm';
  if (about) party.desc = about;
  return true;
}

// ------------------------------------------------------- the creator's hand

const plain = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ');

/** The kind of place a sentence points to, by its words alone; null when it names none. What a game without an LLM understands. */
export function steerInstinct(text: string): SiteKind | null {
  const words = ` ${plain(text).replace(/[^a-z0-9 -]/g, ' ')} `;
  let best: SiteKind | null = null;
  let at = Infinity;
  for (const kind of SITE_KINDS) {
    for (const w of SITES[kind].words) {
      const i = words.indexOf(` ${w}`);
      if (i >= 0 && i < at) {
        at = i;
        best = kind;
      }
    }
  }
  return best;
}

/** From this many people on, the village starts thinking of those who will leave. */
export const STEER_MIN_POP = 16;

/** True when the creator's word about where to go would be heard: pioneers are getting ready, or soon will. */
export function steerable(state: GameState): boolean {
  return state.settlers.length >= STEER_MIN_POP || state.realm.settlements.length > 0 || state.realm.parties.length > 0 || !!state.expedition;
}

/**
 * The creator points the next pioneers of the home village to a kind of place:
 * they aim for the best free site of that kind. With `toggle` (the chips of
 * the world map), pointing to the same kind again takes the word back and
 * lets them choose by themselves.
 */
export function steer(state: GameState, kind: SiteKind, toggle = false): boolean {
  if (!isSiteKind(kind) || !steerable(state)) return false;
  const back = toggle && state.realm.wish === kind;
  state.realm.wish = back ? null : kind;
  const text = back ? 'Tu les laisses choisir : les prochains pionniers iront où bon leur semble.' : `Tu leur montres la voie : les prochains pionniers iront ${SITES[kind].toward}.`;
  pushLog(state, 'creator', text);
  pushChat(state, 'system', text);
  return true;
}

export type BlessResult = { ok: true; what: 'expedition' | 'party' | 'settlement' } | { ok: false; reason: 'nothing' } | { ok: false; reason: 'inspiration'; lacking: number };

/** A young settlement can still be blessed for this long after its founding. */
export const BLESS_YOUNG = 2 * DAY_LENGTH;

/** What a blessing would fall on right now: pioneers getting ready, pioneers on the road, or a place they have just founded. */
export function blessable(state: GameState): 'expedition' | 'party' | 'settlement' | null {
  if (state.expedition && !state.expedition.blessed) return 'expedition';
  if (state.realm.parties.some((p) => p.from === 0 && !p.blessed)) return 'party';
  if (state.realm.settlements.some((d) => d.parent === 0 && !d.blessed && state.time - d.founded < BLESS_YOUNG)) return 'settlement';
  return null;
}

/**
 * The creator blesses the pioneers of the home village: those about to leave
 * will travel faster and settle stronger, those on the road hurry on, and a
 * place founded a moment ago takes heart.
 */
export function bless(state: GameState, events: GameEvent[]): BlessResult {
  const what = blessable(state);
  if (!what) return { ok: false, reason: 'nothing' };
  if (state.inspiration + 1e-9 < BLESS_COST) return { ok: false, reason: 'inspiration', lacking: Math.ceil(BLESS_COST - state.inspiration) };
  state.inspiration -= BLESS_COST;
  let text: string;
  if (what === 'expedition' && state.expedition) {
    state.expedition.blessed = true;
    text = 'Tu bénis les pionniers qui se préparent : ils partiront le cœur léger, iront plus vite et s’installeront plus forts.';
  } else if (what === 'party') {
    const party = state.realm.parties.find((p) => p.from === 0 && !p.blessed) as Party;
    party.blessed = true;
    party.arrives = state.time + Math.max(0, party.arrives - state.time) * BLESSED_PACE;
    text = 'Tu bénis les pionniers en chemin : un vent doux les pousse, ils arriveront plus tôt et plus forts.';
  } else {
    const d = state.realm.settlements.find((s) => s.parent === 0 && !s.blessed && state.time - s.founded < BLESS_YOUNG) as Settlement;
    d.blessed = true;
    d.pop = Math.min(POP_MAX, d.pop * BLESSED_SIZE);
    text = `Tu bénis ${d.name} : les premières récoltes y sont belles, et d’autres familles viennent s’y installer.`;
  }
  pushLog(state, 'creator', `✨ ${text}`);
  pushChat(state, 'system', text);
  events.push({ type: 'sparkle', x: state.camp.x, y: state.camp.y });
  return { ok: true, what };
}

/** What pioneers ask of their creator: where to go before they leave, and a little help when the land they found is hard. */
export function pioneerPrayers(state: GameState): Prayer[] {
  const out: Prayer[] = [];
  if (state.expedition && !state.realm.wish) {
    out.push({
      id: 'pioneers_where',
      text: 'Nous partons bientôt… Où devons-nous aller ?',
      hint: `Au sanctuaire ou sur la carte du monde, dis-leur vers où partir (la côte, le fleuve, la plaine, la forêt, les collines, une île) ; tu peux aussi bénir leur départ (${BLESS_COST} ✨). Sinon, ils choisiront seuls.`,
    });
  }
  const young = state.realm.settlements.find((d) => d.parent === 0 && !d.local && !d.blessed && state.time - d.founded < BLESS_YOUNG);
  const hard = young ? SITES[siteOf(state, young.site).kind].hard : null;
  if (young && hard) {
    out.push({ id: 'pioneers_hard', text: hard, hint: `Les pionniers ${of(young.name)} peinent à s’installer. Une bénédiction (${BLESS_COST} ✨) leur donnerait du cœur ; sinon ils s’en sortiront, plus lentement.` });
  }
  return out;
}

// ------------------------------------------------------------- settlements

/** How fast a daughter grows compared with a home village at its best: it has no creator watching over it. */
const DAUGHTER_PACE = 0.5;
const BLESSED_GROWTH = 1.15;
/** The hamlet of the home island has little room: it grows by one head every two and a half days, up to this. */
export const LOCAL_MAX_POP = 16;
/** How far around its hearth the hamlet of the home island builds, in tiles: the village leaves that ground alone. */
export const HAMLET_RADIUS = 3;
const LOCAL_GROWTH = 2.5 * DAY_LENGTH;
/** Share of a daughter that leaves with its pioneers. */
const PIONEER_SHARE = 0.06;
const PIONEER_MAX = 4000;

/** The highest rank a daughter may hold: what its site allows, and always a step behind the mother village (a village at least). */
export function daughterMaxRank(state: GameState, d: Settlement): number {
  return Math.min(siteOf(state, d.site).capacity, Math.max(VILLAGE, state.rank - 1));
}

export function daughterCap(state: GameState, d: Settlement): number {
  if (d.local) return LOCAL_MAX_POP;
  const max = daughterMaxRank(state, d);
  return max >= LAST_RANK ? POP_MAX : rankDef(max + 1).pop - 1;
}

/** Adds a settlement to the realm. The single place where one is born, whoever founded it. */
export function addSettlement(state: GameState, s: Omit<Settlement, 'id' | 'rank' | 'lastTrade' | 'trades' | 'lastDeparture'>): Settlement {
  const d: Settlement = { ...s, id: state.realm.nextId++, rank: 0, lastTrade: Math.floor(state.time / DAY_LENGTH) + 1, trades: 0, lastDeparture: state.time };
  if (!d.blessed) delete d.blessed;
  d.pop = Math.max(1, Math.min(POP_MAX, d.pop));
  d.rank = rankForPop(state, d);
  state.realm.settlements.push(d);
  // Those who settle somewhere soon know the land around them.
  if (!d.local) lift(state.realm, siteOf(state, d.site).x, siteOf(state, d.site).y, SETTLEMENT_SIGHT);
  return d;
}

function rankForPop(state: GameState, d: Settlement): number {
  const max = daughterMaxRank(state, d);
  let rank = d.rank || 0;
  while (rank < max && d.pop >= rankDef(rank + 1).pop) rank++;
  return rank;
}

const listNames = (names: readonly string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : (names[0] ?? ''));

function arrive(state: GameState, party: Party, events: GameEvent[]): void {
  const realm = state.realm;
  const size = Math.round(party.size * (party.blessed ? BLESSED_SIZE : 1));
  const site = siteOf(state, party.to);
  const fromHome = party.from === 0;
  // Someone may have settled there meanwhile: the newcomers then simply join them.
  const there = party.join !== null ? settlementById(state, party.join) : (realm.settlements.find((d) => d.site === party.to && !d.local) ?? null);
  if (there) {
    there.pop = Math.min(POP_MAX, there.pop + size);
    if (party.folk?.length) there.folk = [...(there.folk ?? []), ...party.folk];
    if (fromHome) {
      const text = `📯 Les pionniers ont rejoint ${there.name} : on y est ${formatPop(there.pop)} désormais, et bien contents de ce renfort.`;
      pushLog(state, 'story', text);
      pushChat(state, 'system', text);
    }
    return;
  }
  const def = SITES[site.kind];
  let speciality = party.speciality ?? def.speciality;
  // Now and then a place lives on its hands or its tablets rather than on its land.
  if (!party.speciality) {
    const r = rand(realm);
    if (r < 0.12) speciality = 'artisans';
    else if (r < 0.2) speciality = 'scholars';
  }
  const name = party.name && !nameTaken(state, party.name.toLowerCase()) ? party.name : fallbackPlace(state, site.kind);
  const d = addSettlement(state, {
    site: site.id,
    name,
    desc: party.desc,
    by: party.name === name ? party.by : 'game',
    founded: state.time,
    founders: party.founders,
    ...(party.folk?.length ? { folk: party.folk } : {}),
    parent: party.from,
    pop: size,
    speciality,
    // The home village lies on an island: whoever left it crossed the water, by raft if not by boat.
    overseas: party.bySea || fromHome,
    blessed: party.blessed,
  });
  const mother = fromHome ? null : settlementById(state, party.from);
  const who = party.founders.length ? listNames(party.founders) : mother ? `Des pionniers ${of(mother.name)}` : 'Les pionniers';
  const where = `${def.emoji} ${def.label}`;
  const text = `${who} ${party.founders.length === 1 ? 'a' : 'ont'} fondé ${d.name} (${where}) : un ${SPECIALITIES[speciality].label} de ${formatPop(d.pop)} âmes.`;
  pushLog(state, 'story', `🏘️ ${text}`, { what: 'colony' });
  if (fromHome) pushChat(state, 'system', text);
  chronicle(state, 'colony', `${text} ${d.desc}`.trim());
  events.push({ type: 'colony', name: d.name });
  if (fromHome) for (const s of state.settlers) s.mood = Math.min(100, s.mood + 4);
}

function tickParty(state: GameState, party: Party, events: GameEvent[]): void {
  if (!party.incidentAt || state.time < party.incidentAt || state.time >= party.arrives) return;
  party.incidentAt = 0;
  const kind = INCIDENT_KINDS[Math.floor(rand(state.realm) * INCIDENT_KINDS.length)] as IncidentKind;
  party.incident = kind;
  if (kind === 'omen') party.arrives -= (party.arrives - state.time) * OMEN_HASTE;
  else party.arrives += INCIDENTS[kind].delay;
  // Only the village's own children are followed step by step: the journal stays about people the creator knows.
  if (party.from !== 0) return;
  pushLog(state, 'story', `${kind === 'omen' ? '🕊️' : kind === 'storm' ? '⛈️' : '🌊'} ${INCIDENTS[kind].text}`);
  events.push({ type: 'incident', kind });
}

function tickDaughter(state: GameState, d: Settlement): void {
  const cap = daughterCap(state, d);
  if (d.local) {
    d.pop = Math.min(cap, d.pop + 1 / LOCAL_GROWTH);
  } else if (d.pop < cap) {
    const pace = (rankDef(d.rank).rate / 3600) * siteOf(state, d.site).fertility * DAUGHTER_PACE * (d.blessed ? BLESSED_GROWTH : 1);
    d.pop = Math.min(cap, d.pop + d.pop * pace);
  }
  const rank = rankForPop(state, d);
  if (rank > d.rank) {
    d.rank = rank;
    // A larger place looks further around itself.
    if (!d.local) lift(state.realm, siteOf(state, d.site).x, siteOf(state, d.site).y, SETTLEMENT_SIGHT + 0.008 * rank);
    if (rank >= BOROUGH) {
      const def = rankDef(rank);
      pushLog(state, 'story', `${def.emoji} ${d.name} a bien grandi : c’est désormais ${def.a} de ${formatPop(d.pop)} habitants.`);
      if (rank >= TOWN) chronicle(state, 'rank', `${d.name}, fille du peuple, est devenue ${def.a} de ${formatPop(d.pop)} habitants.`);
    }
  }
}

/** A daughter that feels cramped sends its own pioneers further on: this is how the people spread. */
function daughterPioneers(state: GameState, d: Settlement): void {
  const realm = state.realm;
  if (d.local || d.pop < DAUGHTER_PIONEERS_FROM || seasonOf(state) === 'winter') return;
  if (state.time - d.lastDeparture < PIONEER_GAP * 2 || realm.parties.length >= MAX_PARTIES) return;
  if (realm.parties.some((p) => p.from === d.id)) return;
  const cap = daughterCap(state, d);
  const next = d.rank < LAST_RANK ? rankDef(d.rank + 1).pop : POP_MAX;
  if (d.pop < Math.min(next * 0.5, cap * 0.9)) return;
  const target = chooseTarget(state, d.id);
  if (!target) return;
  const size = Math.max(4, Math.min(PIONEER_MAX, Math.round(d.pop * PIONEER_SHARE)));
  d.pop -= size;
  sendParty(state, d.id, target, { size });
  const goal = target.join !== null ? `prêter main-forte à ${settlementById(state, target.join)?.name ?? 'leurs voisins'}` : `fonder un nouveau foyer ${SITES[siteOf(state, target.site).kind].toward}`;
  pushLog(state, 'story', `🎒 ${formatPop(size)} pionniers quittent ${d.name} pour ${goal}.`);
}

// --------------------------------------------------------------- explorers

/** With one settler longing for horizons, the home village sends explorers this often; each other one shortens the wait. */
export const SCOUT_GAP = 4 * DAY_LENGTH;
/** A daughter sends its own about this often, when something unknown lies near enough. */
export const SCOUT_GAP_DAUGHTER = 16 * DAY_LENGTH;
export const DAUGHTER_SCOUTS_FROM = 12;
const DAUGHTER_SCOUT_RANGE = 0.22;
/** Boats of explorers at sea at once, everywhere; the last place is kept for the home village. */
export const MAX_SCOUTS = 4;
export const SCOUT_SIZE = 3;
/** How far past the edge of the known world they sail before turning back. */
const SCOUT_BEYOND = 0.06;
/** Chance that the sea keeps a boat on the way back. */
export const SCOUT_LOSS = 0.05;
/** What an expedition is worth to the one who dreamt of it, in tiles seen: for coming back, and for each site found. */
export const SCOUT_CREDIT = 10;
export const SCOUT_SITE_CREDIT = 15;

/** The grown-ups of the home village who would rather see what lies beyond. */
export const wanderers = (state: GameState): Settler[] => state.settlers.filter((s) => s.age >= ADULT_AGE && wanderlust(s));

/** How long the home village waits between two expeditions: the more of them long for horizons, the shorter. */
export const scoutGap = (keen: number): number => SCOUT_GAP / (0.5 + 0.5 * Math.min(5, Math.max(0, keen)));

const TOWARDS = ['vers le levant', 'vers le sud-est', 'vers le midi', 'vers le sud-ouest', 'vers le couchant', 'vers le nord-ouest', 'vers le nord', 'vers le nord-est'] as const;
const SEEN: Record<SiteKind, readonly [string, string]> = {
  coast: ['une côte', 'côtes'],
  river: ['la vallée d’un fleuve', 'vallées de fleuve'],
  plain: ['une plaine', 'plaines'],
  forest: ['une forêt', 'forêts'],
  hills: ['des collines', 'massifs de collines'],
  island: ['une île', 'îles'],
};
const COUNTS = ['', '', 'deux', 'trois', 'quatre', 'cinq', 'six'] as const;

/** « une côte, deux forêts et une île » : sites told by kind, from the closed list. */
export function tellSites(state: GameState, ids: readonly number[]): string {
  const parts: string[] = [];
  for (const kind of SITE_KINDS) {
    const n = ids.filter((id) => state.realm.sites[id]?.kind === kind).length;
    if (n === 1) parts.push(SEEN[kind][0]);
    else if (n > 1) parts.push(`${COUNTS[n] ?? n} ${SEEN[kind][1]}`);
  }
  return listNames(parts);
}

/**
 * Where explorers leaving `from` would sail: past the nearest edge of the
 * known world, in the direction that promises the most to see. Null when
 * nothing unknown lies within `range`.
 */
export function scoutGoal(state: GameState, from: number, range = 2): { x: number; y: number } | null {
  const realm = state.realm;
  // A world known from end to end asks for no dice.
  if (!realm.charted.includes(0)) return null;
  const o = placeOf(state, from);
  const step = 0.5 / CHART;
  const start = rand(realm) * Math.PI * 2;
  let best: { x: number; y: number } | null = null;
  let bestScore = -Infinity;
  for (let k = 0; k < 16; k++) {
    const a = start + (k / 16) * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const luck = rand(realm);
    let edge = -1;
    for (let d = step; d <= range; d += step) {
      const x = o.x + cos * d;
      const y = o.y + sin * d;
      if (x < 0.01 || y < 0.01 || x > 0.99 || y > 0.99) break;
      if (!realm.charted[cellOf(x, y)]) {
        edge = d;
        break;
      }
    }
    if (edge < 0) continue;
    const x = Math.max(0.03, Math.min(0.97, o.x + cos * (edge + SCOUT_BEYOND)));
    const y = Math.max(0.03, Math.min(0.97, o.y + sin * (edge + SCOUT_BEYOND)));
    // What they would be the first to see from there.
    let unseen = 0;
    const reach = SCOUT_SIGHT + 0.5 / CHART;
    for (let j = cell(y - reach); j <= cell(y + reach); j++) {
      for (let i = cell(x - reach); i <= cell(x + reach); i++) {
        if (!realm.charted[j * CHART + i] && Math.hypot((i + 0.5) / CHART - x, (j + 0.5) / CHART - y) <= reach) unseen++;
      }
    }
    const score = unseen - edge * 60 + luck * 4;
    if (score > bestScore) {
      bestScore = score;
      best = { x: round(x, 4), y: round(y, 4) };
    }
  }
  return best;
}

/** Puts explorers at sea from `from` towards `goal`; `who` is the settler of the home village whose longing sends them. */
export function sendScouts(state: GameState, from: number, goal: { x: number; y: number }, who: Settler | null = null): Scout {
  const realm = state.realm;
  const out = travelTime(placeOf(state, from), goal, true, false);
  const lost = rand(realm) < SCOUT_LOSS;
  const when = rand(realm);
  const scout: Scout = {
    id: realm.nextId++,
    from,
    x: goal.x,
    y: goal.y,
    left: state.time,
    turns: state.time + out,
    back: state.time + out * 2,
    who: who ? who.id : null,
    name: who ? who.name : '',
    found: [],
    lostAt: lost ? state.time + out * (1.2 + 0.6 * when) : 0,
  };
  realm.scouts.push(scout);
  if (from === 0) realm.lastScout = state.time;
  return scout;
}

/** Where explorers are on the map right now; `f` is how far out they are (0 at home, 1 where they turn back). */
export function scoutAt(state: GameState, scout: Scout): { x: number; y: number; f: number; back: boolean } {
  const o = placeOf(state, scout.from);
  const back = state.time >= scout.turns;
  const f = back
    ? 1 - Math.max(0, Math.min(1, (state.time - scout.turns) / Math.max(1, scout.back - scout.turns)))
    : Math.max(0, Math.min(1, (state.time - scout.left) / Math.max(1, scout.turns - scout.left)));
  return { x: o.x + (scout.x - o.x) * f, y: o.y + (scout.y - o.y) * f, f, back };
}

export const homeScouts = (state: GameState): Scout | null => state.realm.scouts.find((s) => s.from === 0) ?? null;

/** Once the home village looks beyond its island, those who long for horizons send explorers, again and again. */
function homeExplorers(state: GameState): void {
  const realm = state.realm;
  if (!hasHarbour(state, 0) || !realm.sight || seasonOf(state) === 'winter' || homeScouts(state) || realm.scouts.length >= MAX_SCOUTS) return;
  const keen = wanderers(state);
  if (state.time - realm.lastScout < scoutGap(keen.length)) return;
  const goal = scoutGoal(state, 0);
  if (!goal) return;
  // Those whose dream it is, and has not come true yet, are heard first.
  const dreamers = keen.filter((s) => s.dream === 'explorer' && !s.fulfilled);
  const pool = dreamers.length ? dreamers : keen;
  const who = pool.length ? (pool[Math.floor(rand(realm) * pool.length)] as Settler) : null;
  sendScouts(state, 0, goal, who);
  const o = placeOf(state, 0);
  const toward = TOWARDS[((Math.round(Math.atan2(goal.y - o.y, goal.x - o.x) / (Math.PI / 4)) % 8) + 8) % 8] as string;
  pushLog(
    state,
    'story',
    who
      ? `🧭 ${who.name} ne parle plus que de l’horizon : ${COUNTS[SCOUT_SIZE] ?? SCOUT_SIZE} explorateurs prennent la mer ${toward}, pour voir ce qu’il y a au-delà.`
      : `🧭 Quelques curieux prennent la mer ${toward}, pour voir ce qu’il y a au-delà.`,
    { what: 'voyage', who: who ? [who.id] : [] },
  );
}

function daughterExplorers(state: GameState, d: Settlement): void {
  const realm = state.realm;
  if (d.local || d.pop < DAUGHTER_SCOUTS_FROM || seasonOf(state) === 'winter' || !hasHarbour(state, d.id)) return;
  if (realm.scouts.length >= MAX_SCOUTS - 1 || realm.scouts.some((s) => s.from === d.id)) return;
  // Asked twice a minute: on average one departure every SCOUT_GAP_DAUGHTER.
  if (rand(realm) >= 30 / SCOUT_GAP_DAUGHTER) return;
  const goal = scoutGoal(state, d.id, DAUGHTER_SCOUT_RANGE);
  if (goal) sendScouts(state, d.id, goal);
}

/** What the home village sees from its own shore: nothing until they know their island or have a pier, further with a pier. */
function lookOut(state: GameState): void {
  const realm = state.realm;
  const pier = !!harbour(state);
  const want = state.mapped || pier ? HOME_SIGHT + (pier ? HARBOUR_SIGHT : 0) : 0;
  if (want <= realm.sight) return;
  const first = realm.sight === 0;
  realm.sight = want;
  const home = siteOf(state, realm.home);
  const found = lift(realm, home.x, home.y, want);
  if (found.length) {
    const seen = tellSites(state, found);
    pushLog(state, 'story', first ? `🔭 Du rivage, par temps clair, ils devinent ${seen} à l’horizon : le monde est plus grand que leur île.` : `🔭 Du bout du ponton, on voit plus loin : ${seen} à l’horizon.`);
  } else if (first) pushLog(state, 'story', '🔭 Du rivage, ils scrutent l’horizon : rien que la mer. Il faudra aller voir plus loin.');
}

function scoutsReturn(state: GameState, scout: Scout, lost: boolean, events: GameEvent[]): void {
  const seen = tellSites(state, scout.found);
  if (scout.from !== 0) {
    // Far from the home village the journal only keeps what matters: new land, or a boat that did not come back.
    const name = settlementById(state, scout.from)?.name;
    if (!name) return;
    if (lost) pushLog(state, 'story', `🌊 ${name} pleure une barque d’explorateurs que la mer a gardée.`);
    else if (seen) pushLog(state, 'story', `🧭 Des explorateurs partis ${of(name)} reviennent : ils ont vu ${seen}.`);
    return;
  }
  const who = scout.who === null ? undefined : state.settlers.find((s) => s.id === scout.who);
  if (who) who.scouted = (who.scouted ?? 0) + SCOUT_CREDIT + SCOUT_SITE_CREDIT * scout.found.length;
  if (lost) {
    const text = `🌊 Une tempête a pris les explorateurs sur le chemin du retour : une seule barque est rentrée${seen ? `, avec ce qu’ils avaient vu (${seen})` : ''}. On allume un grand feu sur la grève pour les autres.`;
    pushLog(state, 'story', text, { what: 'trouble' });
    pushChat(state, 'system', text);
    for (const s of state.settlers) s.mood = Math.max(0, s.mood - 5);
    if (who) remember(state, who, 'La mer a gardé des explorateurs partis à son appel');
    return;
  }
  pushLog(state, 'story', `🧭 Les explorateurs reviennent : ${seen ? `ils ont vu ${seen}` : 'ils n’ont vu que la mer, à perte de vue'}.${who ? ` ${who.name} les attendait sur la grève, et veut tout savoir.` : ''}`, { what: 'voyage', who: who ? [who.id] : [] });
  if (who) remember(state, who, seen ? `Ses explorateurs ont vu ${seen} au-delà de la mer` : 'Ses explorateurs sont revenus de la mer sans avoir vu de terre');
  if (!seen) return;
  for (const s of state.settlers) s.mood = Math.min(100, s.mood + 2);
  events.push({ type: 'sparkle', x: state.camp.x, y: state.camp.y });
}

function tickScouts(state: GameState, events: GameEvent[]): void {
  const realm = state.realm;
  for (let i = realm.scouts.length - 1; i >= 0; i--) {
    const scout = realm.scouts[i] as Scout;
    const lost = scout.lostAt > 0 && state.time >= scout.lostAt;
    if (!lost && state.time < scout.back) {
      const at = scoutAt(state, scout);
      scout.found.push(...lift(realm, at.x, at.y, SCOUT_SIGHT));
      continue;
    }
    // However long the step, they did reach the point where they turned back.
    scout.found.push(...lift(realm, scout.x, scout.y, SCOUT_SIGHT));
    realm.scouts.splice(i, 1);
    scoutsReturn(state, scout, lost, events);
  }
}

/** True when the home village feels the urge to send pioneers by itself: crowded for its rank, or short of the daughters its next rank asks for. */
export function crowded(state: GameState): boolean {
  if (state.rank >= LAST_RANK) return population(state) >= rankDef(LAST_RANK).pop;
  const next = rankDef(state.rank + 1);
  const pop = population(state);
  if (pop >= next.pop * 0.4) return true;
  return pop >= next.pop * 0.12 && missingNeeds(state).some((need) => 'daughters' in need);
}

/** Once a simulated second: daughters grow and send pioneers, groups on the road move on, explorers push the fog back. */
export function tickRealm(state: GameState, events: GameEvent[]): void {
  const realm = state.realm;
  for (const d of realm.settlements) tickDaughter(state, d);
  // Each daughter thinks of leaving twice a minute, each at its own second: no need to ask all of them all the time.
  const second = Math.floor(state.time);
  if (second % 10 === 5) {
    lookOut(state);
    homeExplorers(state);
  }
  for (const d of realm.settlements) {
    const turn = (second + d.id * 7) % 30;
    if (turn === 0) daughterPioneers(state, d);
    else if (turn === 15) daughterExplorers(state, d);
  }
  for (let i = realm.parties.length - 1; i >= 0; i--) {
    const party = realm.parties[i] as Party;
    tickParty(state, party, events);
    if (state.time < party.arrives) {
      // Those on the road see the land they cross.
      if ((second + party.id) % 4 === 0) {
        const at = partyAt(state, party);
        lift(realm, at.x, at.y, PARTY_SIGHT);
      }
      continue;
    }
    realm.parties.splice(i, 1);
    arrive(state, party, events);
  }
  tickScouts(state, events);
}

/** A line about the wider world, for the LLM that speaks for the people: how much of it they know, and who is out looking. */
export function worldLine(state: GameState): string {
  const realm = state.realm;
  const known = knownSites(state);
  const share = knownShare(state);
  const free = known.filter((s) => !taken(state, s.id)).length;
  const lines: string[] = [];
  if (!known.length) lines.push('Au-delà de leur île, ils ne connaissent rien du monde : tout est sous les nuages.');
  else if (share > 0.995) lines.push(`Ils connaissent le monde entier : ${known.length} terres, dont ${free} encore libres.`);
  else lines.push(`Du vaste monde, ils ne connaissent que ${Math.max(1, Math.round(share * 100))} % : ${known.length} terres repérées, dont ${free} encore libres ; le reste est sous les nuages.`);
  const own = homeScouts(state);
  const keen = wanderers(state).length;
  if (own) lines.push(`Des explorateurs du village sont en mer${own.name ? `, partis à l’appel de ${own.name}` : ''} : on attend leur retour.`);
  else if (realm.scouts.length) lines.push('Des explorateurs partis des villages-filles sont en route.');
  else if (realm.sight > 0 && share <= 0.995 && keen) lines.push(`${keen} d’entre eux ${keen > 1 ? 'voudraient' : 'voudrait'} aller voir plus loin.`);
  return lines.join(' ');
}

/** Two or three lines about the realm, for the LLM that speaks for the people. Empty while there is nothing beyond the village. */
export function realmLines(state: GameState): string[] {
  const realm = state.realm;
  const lines: string[] = [];
  const all = realm.settlements;
  // A single hamlet on the home island is already told in its own line.
  if (all.length > 1 || (all.length === 1 && !all[0]?.local)) {
    const newest = all[all.length - 1] as Settlement;
    const biggest = all.reduce((a, b) => (b.pop > a.pop ? b : a));
    const def = rankDef(newest.rank);
    lines.push(
      `Leur peuple compte ${all.length} ${all.length > 1 ? 'villages-filles' : 'village-fille'} (${formatPop(realmPopulation(state))} âmes en tout). Le plus récent : ${newest.name}, ${def.a} de ${formatPop(newest.pop)} habitants (${SPECIALITIES[newest.speciality].label})${
        newest.founders.length ? `, fondé par ${newest.founders.slice(0, 4).join(', ')}` : ''
      }.${all.length > 1 && biggest !== newest ? ` Le plus grand : ${biggest.name}, ${rankDef(biggest.rank).a} de ${formatPop(biggest.pop)} habitants.` : ''}`,
    );
  }
  const road = realm.parties.filter((p) => p.from === 0);
  const others = realm.parties.length - road.length;
  if (road.length) {
    const p = road[0] as Party;
    const kind = SITES[siteOf(state, p.to).kind];
    lines.push(
      `Des pionniers du village sont en route ${kind.toward}${p.founders.length ? ` (${p.founders.slice(0, 4).join(', ')})` : ''}${
        p.incident ? `, après ${p.incident === 'storm' ? 'un orage' : p.incident === 'crossing' ? 'une rivière en crue' : 'un bon présage'}` : ''
      } : on attend de leurs nouvelles.`,
    );
  } else if (others > 0) lines.push(`${others} ${others > 1 ? 'groupes de pionniers partis des villages-filles sont' : 'groupe de pionniers parti d’un village-fille est'} en route.`);
  return lines;
}

// -------------------------------------------------------------- old saves

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** An older world was a single map, all of it in view: its people know the whole home region, and nothing beyond. */
function chartHomeRegion(realm: Realm): void {
  const pad = 1 / CHART;
  for (let j = 0; j < CHART; j++) {
    for (let i = 0; i < CHART; i++) {
      const x = (i + 0.5) / CHART;
      const y = (j + 0.5) / CHART;
      if (x > REGION.x - pad && x < REGION.x + REGION.s + pad && y > REGION.y - pad && y < REGION.y + REGION.s + pad) realm.charted[j * CHART + i] = 1;
    }
  }
  for (const s of realm.sites) s.known = !!realm.charted[cellOf(s.x, s.y)];
  realm.sight = HOME_SIGHT + HARBOUR_SIGHT;
}

/**
 * Gives a save its realm, or mends the one it has: the map is rebuilt from
 * the seed, and anything that is not from a closed list goes.
 *
 * A save from before the immense world keeps everything it had: its sites
 * are the first of the new world, under the same numbers and at the same
 * places relative to each other, so its settlements and pioneers stand where
 * they stood. That old map was all in view, so the whole home region is known;
 * the lands beyond it wait under the fog for explorers.
 */
export function backfillRealm(state: GameState): void {
  const fresh = makeRealm(state.seed);
  const r = state.realm as Partial<Realm> | undefined;
  if (!r || typeof r !== 'object') {
    chartHomeRegion(fresh);
    state.realm = fresh;
    return;
  }
  const realm: Realm = {
    ...fresh,
    rng: Number.isInteger(r.rng) ? (r.rng as number) : fresh.rng,
    nextId: Number.isInteger(r.nextId) && (r.nextId as number) > 0 ? (r.nextId as number) : 1,
    wish: isSiteKind(r.wish) ? r.wish : null,
    lastDeparture: finite(r.lastDeparture) ? r.lastDeparture : fresh.lastDeparture,
    tradeDay: finite(r.tradeDay) ? r.tradeDay : 0,
    tradeToday: finite(r.tradeToday) ? r.tradeToday : 0,
    rankWait: finite(r.rankWait) ? r.rankWait : 0,
  };
  const sites = realm.sites.length;
  const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
  const names = (v: unknown): string[] => (Array.isArray(v) ? v.filter((n): n is string => typeof n === 'string').slice(0, 8) : []);
  for (const raw of Array.isArray(r.settlements) ? r.settlements : []) {
    const d = raw as Partial<Settlement> | null;
    if (!d || typeof d !== 'object' || typeof d.name !== 'string' || !finite(d.pop) || !finite(d.founded)) continue;
    const local =
      d.local && finite(d.local.x) && finite(d.local.y) && Array.isArray(d.local.route) && d.local.x >= 0 && d.local.y >= 0 && d.local.x < state.w && d.local.y < state.h
        ? { x: d.local.x, y: d.local.y, route: d.local.route.filter((i) => Number.isInteger(i) && i >= 0 && i < state.tiles.length) }
        : undefined;
    const site = local ? realm.home : Number.isInteger(d.site) && (d.site as number) > 0 && (d.site as number) < sites ? (d.site as number) : -1;
    if (site < 0 || (!local && realm.settlements.some((o) => o.site === site)) || (local && realm.settlements.some((o) => o.local))) continue;
    const id = Number.isInteger(d.id) && (d.id as number) > 0 && !realm.settlements.some((o) => o.id === d.id) ? (d.id as number) : realm.nextId++;
    const s: Settlement = {
      id,
      site,
      name: text(d.name, 40) || 'Village sans nom',
      desc: text(d.desc, 200),
      by: d.by === 'llm' ? 'llm' : 'game',
      founded: d.founded,
      founders: names(d.founders),
      parent: Number.isInteger(d.parent) && (d.parent as number) >= 0 ? (d.parent as number) : 0,
      pop: Math.max(1, Math.min(local ? LOCAL_MAX_POP : POP_MAX, d.pop)),
      rank: Number.isInteger(d.rank) ? Math.max(0, Math.min(LAST_RANK, d.rank as number)) : 0,
      speciality: typeof d.speciality === 'string' && d.speciality in SPECIALITIES ? d.speciality : 'farmers',
      overseas: !!d.overseas,
      lastTrade: finite(d.lastTrade) ? d.lastTrade : 0,
      trades: finite(d.trades) ? d.trades : 0,
      lastDeparture: finite(d.lastDeparture) ? d.lastDeparture : d.founded,
    };
    if (local) s.local = local;
    if (local && finite(d.closeSince)) s.closeSince = d.closeSince;
    if (d.blessed) s.blessed = true;
    const kept = parseFolk(d.folk, state.seed);
    if (kept.length) s.folk = kept;
    realm.settlements.push(s);
    realm.nextId = Math.max(realm.nextId, id + 1);
  }
  for (const raw of Array.isArray(r.quarters) ? r.quarters : []) {
    const q = raw as Partial<Quarter> | null;
    if (!q || typeof q !== 'object' || typeof q.name !== 'string' || !finite(q.x) || !finite(q.y) || q.x < 0 || q.y < 0 || q.x >= state.w || q.y >= state.h) continue;
    realm.quarters.push({ name: text(q.name, 40) || 'Quartier sans nom', x: q.x, y: q.y, joined: finite(q.joined) ? q.joined : 0 });
  }
  for (const raw of Array.isArray(r.parties) ? r.parties : []) {
    const p = raw as Partial<Party> | null;
    if (!p || typeof p !== 'object' || !finite(p.size) || !finite(p.left) || !finite(p.arrives)) continue;
    if (!Number.isInteger(p.to) || (p.to as number) <= 0 || (p.to as number) >= sites) continue;
    const from = Number.isInteger(p.from) && (p.from === 0 || realm.settlements.some((d) => d.id === p.from)) ? (p.from as number) : 0;
    const join = Number.isInteger(p.join) && realm.settlements.some((d) => d.id === p.join) ? (p.join as number) : null;
    const id = Number.isInteger(p.id) && (p.id as number) > 0 ? (p.id as number) : realm.nextId++;
    const folk = parseFolk(p.folk, state.seed);
    realm.parties.push({
      id,
      from,
      to: p.to as number,
      join,
      size: Math.max(1, Math.min(POP_MAX, Math.round(p.size))),
      founders: names(p.founders),
      ...(folk.length ? { folk } : {}),
      left: p.left,
      // A road never lasts for ever, whatever the save says.
      arrives: Math.min(p.arrives, p.left + 12 * DAY_LENGTH),
      bySea: !!p.bySea,
      blessed: !!p.blessed,
      name: text(p.name, 32),
      desc: text(p.desc, 160),
      by: p.by === 'llm' ? 'llm' : 'game',
      speciality: typeof p.speciality === 'string' && p.speciality in SPECIALITIES ? p.speciality : null,
      incident: typeof p.incident === 'string' && p.incident in INCIDENTS ? p.incident : null,
      incidentAt: finite(p.incidentAt) ? p.incidentAt : 0,
    });
    realm.nextId = Math.max(realm.nextId, id + 1);
  }
  if (Array.isArray(r.charted) && r.charted.length === CHART * CHART) {
    realm.charted = r.charted.map((c) => (c ? 1 : 0));
    realm.sight = finite(r.sight) && r.sight > 0 ? Math.min(1, r.sight) : 0;
  } else chartHomeRegion(realm);
  realm.lastScout = finite(r.lastScout) ? r.lastScout : fresh.lastScout;
  // Whatever the save says, they know where they live and where they are going.
  const home = realm.sites[realm.home] as Site;
  lift(realm, home.x, home.y, 0.02);
  for (const d of realm.settlements) if (!d.local) lift(realm, (realm.sites[d.site] as Site).x, (realm.sites[d.site] as Site).y, 0.02);
  for (const p of realm.parties) lift(realm, (realm.sites[p.to] as Site).x, (realm.sites[p.to] as Site).y, 0.02);
  for (const s of realm.sites) s.known = !!realm.charted[cellOf(s.x, s.y)];
  for (const raw of Array.isArray(r.scouts) ? r.scouts : []) {
    const s = raw as Partial<Scout> | null;
    if (!s || typeof s !== 'object' || !finite(s.x) || !finite(s.y) || !finite(s.left) || !finite(s.turns) || !finite(s.back)) continue;
    if (s.x < 0 || s.y < 0 || s.x > 1 || s.y > 1 || !(s.turns >= s.left) || !(s.back >= s.turns)) continue;
    const from = Number.isInteger(s.from) && (s.from === 0 || realm.settlements.some((d) => d.id === s.from)) ? (s.from as number) : 0;
    const id = Number.isInteger(s.id) && (s.id as number) > 0 ? (s.id as number) : realm.nextId++;
    // No voyage lasts for ever either.
    const turns = Math.min(s.turns, s.left + 20 * DAY_LENGTH);
    realm.scouts.push({
      id,
      from,
      x: s.x,
      y: s.y,
      left: s.left,
      turns,
      back: Math.min(s.back, turns + 20 * DAY_LENGTH),
      who: Number.isInteger(s.who) ? (s.who as number) : null,
      name: text(s.name, 40),
      found: Array.isArray(s.found) ? s.found.filter((n) => Number.isInteger(n) && n > 0 && n < sites) : [],
      lostAt: finite(s.lostAt) && s.lostAt > 0 ? s.lostAt : 0,
    });
    realm.nextId = Math.max(realm.nextId, id + 1);
  }
  state.realm = realm;
}
