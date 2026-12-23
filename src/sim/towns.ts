import { CLOSE, FRIENDS, affinity, backfillBonds, bondOf, mayLove, readyCouples, tickBonds, unite, warm } from './bonds';
import { backfillDaily, comeOfAge } from './daily';
import { emptyDoom } from './doom';
import { FALLBACK_WORKS, MONUMENTS, SPECIALITIES, hamletPlots, inaugurate, monumentSite } from './history';
import { ELDER_AGE, PASSING_AGE, passOn, promoteElders } from './life';
import { CRAFTS, CRAFT_AFTER, WORK_KINDS, backfillSettler, dreamCameTrue, fulfil, keeper, milestone, of, parentsOf, partnerOf, related } from './people';
import { BOROUGH, CITY, LAST_RANK, TOWN, VILLAGE, population, rankDef } from './ranks';
import { SITES, settlementById, siteOf } from './realm';
import { fastForward } from './save';
import { DAY_LENGTH, seasonOf } from './seasons';
import { ADULT_AGE, BUILDINGS, MAX_POP, SHEAVES, birth, completeBuilding, computePrayers, dayNumber, knows, planBuildings, pushLog, sanctuary, say, spawnSettler, stockCap, voiced } from './sim';
import { THINGS, keep, makeable } from './things';
import { skillLook } from './trails';
import type { Building, BuildingKind, Emigrant, GameEvent, GameState, Monument, MonumentShape, Settlement, Settler, SiteKind, Speciality, Tile, TownMark, WorkKind } from './types';
import { findPath, generateWorld, idx, isShore, makeNoise, pick, rand, randInt, scatter } from './world';

/**
 * Daughter villages one can walk into.
 *
 * In the realm a settlement stays a handful of numbers, and that is all it
 * costs while nobody looks. The day the creator goes there, it becomes a world
 * like the first one: its own ground, its roofs, people with a name, a family
 * and a past, living their days under the very rules of the home village. What
 * the numbers said still holds: as many people, the same rank, the same trade.
 *
 * A daughter village is a `GameState` marked `town`. What belongs to the whole
 * people (what they know, their tools, their beliefs, the creator's
 * inspiration, the realm itself) is not copied: the town reads and writes the
 * home village's own. So something taught there is known everywhere, and
 * nothing can be earned twice.
 *
 * It costs nothing to the game's balance: a town does not think for the people
 * nor inspire its creator, no calamity strikes there and nobody starves. It is
 * a place to watch, and people to know.
 */

/** Faces a daughter village shows: beyond that many, the others are its crowd. */
export const TOWN_FACES = 30;
/** Daughter villages kept as they were left; the one not seen for longest is then drawn anew the day it is visited again. */
export const TOWNS_KEPT = 32;
/** Ids handed out by each town start far from those of any other. */
const ID_SPAN = 1_000_000;
/** Seconds really lived before anyone looks, so that everybody is busy with something. */
const SETTLING = 120;

/** What the whole people share: read from the home village, and written there. */
const SHARED = [
  'known', 'tools', 'makers', 'nextTool', 'research', 'researchWait', 'led', 'trails', 'run', 'ideas', 'inspiration', 'inventions', 'quest', 'questWait',
  'customs', 'belief', 'beliefWait', 'chronicle', 'civ', 'era', 'hardWinter', 'realm',
] as const satisfies ReadonlyArray<keyof GameState>;

/** The home village of each daughter that lives in memory. */
const HOMES = new WeakMap<object, GameState>();
/** The home of the people: the world itself, unless it is a daughter village. */
export const homeOf = (state: GameState): GameState => HOMES.get(state) ?? state;
export const homeName = (state: GameState): string => homeOf(state).people?.name ?? 'le premier village';

function link(home: GameState, town: GameState): GameState {
  HOMES.set(town, home);
  const shared = home as unknown as Record<string, unknown>;
  for (const key of SHARED) {
    // Not enumerable: what belongs to everyone is never written twice in a save.
    Object.defineProperty(town, key, { get: () => shared[key], set: (v: unknown) => void (shared[key] = v), enumerable: false, configurable: true });
  }
  Object.defineProperty(town, 'toJSON', { value: () => packTown(town), enumerable: false, configurable: true });
  return town;
}

/** Whether a stored town is one that lives in memory, rather than what a file says of it. */
const isAlive = (town: object | undefined): town is GameState => !!town && HOMES.has(town);

function mix(seed: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b)) | 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 13)) | 0;
}

/** How many of them are seen. */
const facesOf = (d: Settlement): number => Math.max(1, Math.min(TOWN_FACES, Math.floor(d.pop)));

/** The most people a world shows: a daughter village never shows more than it counts. */
export const visibleMost = (state: GameState): number => (state.town ? Math.min(TOWN_FACES, population(state)) : MAX_POP);

// ------------------------------------------------------------------ the land

/** How dense trees, bushes and rocks are on each kind of land: noise above which woods grow, share of trees in them, bushes, rocks. */
const COVER: Record<SiteKind, readonly [number, number, number, number]> = {
  coast: [0.6, 0.32, 0.05, 0.02],
  river: [0.56, 0.32, 0.055, 0.015],
  plain: [0.7, 0.28, 0.065, 0.012],
  forest: [0.34, 0.52, 0.045, 0.012],
  hills: [0.58, 0.3, 0.035, 0.075],
  island: [0.56, 0.34, 0.045, 0.02],
};

/** The ground of a site: the sea on one side of a coast, a river winding past, a pond in the plain. The middle is always a clearing. */
function landOf(rng: { rng: number }, kind: SiteKind, w: number, h: number): Tile[] {
  if (kind === 'island') return generateWorld(rng, w, h);
  const swell = makeNoise(rng, 6);
  const forest = makeNoise(rng, 7);
  const turn = rand(rng) * Math.PI * 2;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const phase = rand(rng) * 6;
  const pond = 2.2 + rand(rng) * 1.4;
  const [woods, trees, bushes, rocks] = COVER[kind];
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  const tiles: Tile[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const camp = Math.hypot(x - cx, y - cy);
      // Across towards the water, and along it.
      const u = (x - cx) * cos + (y - cy) * sin;
      const v = (y - cy) * cos - (x - cx) * sin;
      const rough = swell(x / w, y / h) - 0.5;
      // Tiles into the water; negative on dry land.
      let wet = -9;
      if (kind === 'coast') wet = u - 9 + rough * 9 + Math.sin(v * 0.22 + phase) * 1.6;
      else if (kind === 'river') wet = 1.75 - Math.abs(u - 9 - Math.sin(v * 0.2 + phase) * 2.6) + rough * 1.2;
      else if (kind === 'plain') wet = pond - Math.hypot(u - 10.5, v * 0.8) + rough * 2;
      let terrain: Tile['terrain'] = wet > 0 ? 'water' : kind === 'coast' && wet > -1.7 ? 'sand' : 'grass';
      if (camp < 6) terrain = 'grass';
      const tile: Tile = { terrain, node: null, building: null };
      if (terrain === 'grass' && camp > 3.5) {
        const f = forest(x / w, y / h);
        const r = rand(rng);
        // Room is left around the first fire, even in the deepest forest.
        const thick = trees * Math.min(1, 0.35 + Math.max(0, camp - 5) / 9);
        if (f > woods && r < thick) tile.node = { kind: 'tree', amount: 6, regrow: 0 };
        else if (r > 1 - bushes) tile.node = { kind: 'bush', amount: 4, regrow: 0 };
        else if (r > 1 - bushes - rocks) tile.node = { kind: 'rock', amount: 1, regrow: 0 };
      }
      tiles.push(tile);
    }
  }
  scatter(rng, tiles, w, h);
  return tiles;
}

/** What is seen around a town: a ragged round of country, the rest of the world under the clouds. */
function clearing(town: GameState, radius: number): void {
  const edge = makeNoise({ rng: town.seed ^ 0x3c6ef35f }, 7);
  const { w, h, camp } = town;
  // Nothing hides the open sea.
  const sea = town.town?.kind === 'coast' || town.town?.kind === 'island';
  town.seen = town.tiles.map((tile, i) => {
    const x = i % w;
    const y = (i - x) / w;
    if (sea && tile.terrain === 'water') return 1;
    return Math.hypot(x - camp.x, y - camp.y) < radius + (edge(x / w, y / h) - 0.5) * 5 ? 1 : 0;
  });
  town.fog = town.tiles.reduce((n, t, i) => n + (t.terrain !== 'water' && !town.seen[i] ? 1 : 0), 0);
}

/** The hamlet of the home island stands on the very ground of the home village: the same tiles, seen from over there. */
function islandOf(home: GameState, town: GameState, d: Settlement): void {
  const at = d.local!;
  town.camp = { x: at.x, y: at.y };
  town.tiles = home.tiles.map((t) => ({ terrain: t.terrain, node: t.node && t.building === null ? { ...t.node } : null, building: null }));
  town.town!.plan = hamletPlots(home, { ...d, pop: MAX_POP });
  const roofs = home.buildings;
  const near = (x: number, y: number): boolean => roofs.some((b) => Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) <= 2);
  // As far as it takes to find wood and berries; never so far as to see the home village, which is not drawn from here.
  for (let r = 7; r <= 13; r++) {
    clearing(town, r);
    town.seen = town.seen.map((s, i) => (s && !near(i % town.w, Math.floor(i / town.w)) ? 1 : 0));
    const count = (kind: string): number => town.tiles.reduce((n, t, i) => n + (town.seen[i] && t.node?.kind === kind ? 1 : 0), 0);
    if (count('tree') >= 5 && count('bush') >= 3) break;
  }
}

/** What the hamlet of the home island builds next, where the home village sees it stand; null when all is there. */
export function hamletWants(state: GameState): { kind: BuildingKind; at?: { x: number; y: number } } | null {
  const plan = state.town?.plan;
  if (!plan) return null;
  if (knows(state, 'fire') && !state.buildings.some((b) => b.kind === 'campfire')) return { kind: 'campfire' };
  const pop = population(state);
  const free = (p: { x: number; y: number }): boolean => state.tiles[idx(state, p.x, p.y)]?.building === null;
  const home = knows(state, 'shelter') && plan.homes.slice(0, 2 + Math.floor(pop / 3.5)).find(free);
  if (home) return { kind: knows(state, 'masonry') ? 'house' : 'hut', at: home };
  const field = knows(state, 'farming') && plan.fields.slice(0, 1 + Math.floor(pop / 4)).find(free);
  return field ? { kind: 'farm', at: field } : null;
}

// ---------------------------------------------------------------- the people

/** What hands turn to first in a place that lives on this. */
const HANDS: Record<Speciality, Partial<Record<WorkKind, number>>> = {
  fishers: { fish: 6, forage: 2, wood: 1.5, build: 1.5, farm: 1 },
  farmers: { farm: 6, forage: 2, wood: 1.5, build: 1.5, fish: 1 },
  woodcutters: { wood: 6, build: 2, forage: 1.5, farm: 1, stone: 1 },
  quarriers: { stone: 6, build: 2, wood: 1.5, forage: 1, farm: 1 },
  artisans: { build: 6, wood: 2, stone: 2, forage: 1, farm: 1 },
  scholars: { forage: 2, farm: 2, build: 2, wood: 1.5, stone: 1.5, fish: 1 },
};

/** Whoever settles somewhere soon finds what they are good at. */
function takeUp(town: GameState, d: Settlement, s: Settler): void {
  if (s.craft || s.age < ADULT_AGE) return;
  const shore = town.town?.kind !== 'forest' && town.town?.kind !== 'hills';
  const able: Partial<Record<WorkKind, boolean>> = { forage: knows(town, 'forage'), wood: knows(town, 'gather_wood'), stone: knows(town, 'gather_stone'), farm: knows(town, 'farming'), fish: knows(town, 'fishing') && shore, build: knows(town, 'shelter') };
  const kinds = WORK_KINDS.filter((k) => able[k] && HANDS[d.speciality][k]);
  let roll = rand(town) * kinds.reduce((n, k) => n + (HANDS[d.speciality][k] ?? 0), 0);
  const kind = kinds.find((k) => (roll -= HANDS[d.speciality][k] ?? 0) < 0);
  if (!kind) return;
  s.work[kind] = Math.max(s.work[kind], CRAFT_AFTER + 1 + randInt(town, 12));
  s.craft = kind;
  milestone(town, s, `A trouvé sa place : ${CRAFTS[kind].emoji} ${CRAFTS[kind].title.toLowerCase()}`);
}

/** How one gets to this village, as it is told of whoever arrives. */
export function wayIn(state: GameState): string {
  const kind = state.town?.kind ?? 'island';
  return kind === 'coast' || kind === 'island' ? 'par la mer' : kind === 'river' ? 'par la vallée' : 'par le chemin';
}

/** Someone comes to stay, by the way one comes to such a place. Always possible: there is a road, or a shore. */
export function newcomer(town: GameState, events: GameEvent[]): boolean {
  const mark = town.town as TownMark;
  const sea = mark.kind === 'coast' || mark.kind === 'island';
  const spots: number[] = [];
  findPath(town, town.camp.x, town.camp.y, (x, y, tile) => {
    const i = idx(town, x, y);
    if (town.seen[i] && tile.building === null && !tile.node && Math.hypot(x - town.camp.x, y - town.camp.y) > (sea ? 6 : 12) && (!sea || isShore(town, x, y))) spots.push(i);
    return spots.length >= 12;
  });
  const from = spots.length ? pick(town, spots) : idx(town, town.camp.x, town.camp.y);
  const s = spawnSettler(town, from % town.w, Math.floor(from / town.w), ADULT_AGE + rand(town) * 9 * DAY_LENGTH);
  s.hunger = 50;
  s.path = findPath(town, s.x, s.y, (x, y) => x === town.camp.x && y === town.camp.y) ?? [];
  s.task = { kind: 'wander' };
  const way = wayIn(town);
  milestone(town, s, `Est arrivé·e ${way}, en suivant une fumée`);
  pushLog(town, 'birth', `👣 ${s.name} arrive ${way}, un baluchon sur l’épaule, et demande à rester. On lui fait une place près du feu.`, { what: 'arrival', who: [s.id] });
  say(s, voiced(town, [['Hou… hou ?'], ['Ami. Fatigue. Feu ?'], ['On m’a parlé de votre village… Il y aurait de la place pour quelqu’un ?', 'J’ai marché longtemps. Je peux rester un peu ?']]), 6);
  events.push({ type: 'arrival', name: s.name });
  return true;
}

/** Leaving home for good: what they carry is who they are. */
export function emigrant(state: GameState, s: Settler): Emigrant {
  milestone(state, s, `A quitté ${state.people?.name ?? 'le village'}, un matin, pour fonder un nouveau foyer`);
  return { who: { ...s, path: [], task: { kind: 'idle', until: 0 }, carrying: null, say: null, diary: abridged(s, 16) }, since: state.time };
}

/** Those who left the home village and whom nobody has seen since are introduced to their own village. */
function unpackFolk(town: GameState, d: Settlement, founding: boolean): Settler[] {
  const out: Settler[] = [];
  for (const { who, since } of d.folk ?? []) {
    if (town.settlers.some((s) => s.id === who.id)) continue;
    const s: Settler = { ...who, age: who.age + Math.max(0, town.time - since), x: town.camp.x, y: town.camp.y, task: { kind: 'idle', until: town.time } };
    milestone(town, s, founding ? `A fondé ${d.name}, avec ceux du voyage` : `A rejoint ${d.name}`);
    town.settlers.push(s);
    out.push(s);
  }
  delete d.folk;
  return out;
}

/** The first evening: those who came with the journey, by their names when they are known. */
function founders(town: GameState, d: Settlement): void {
  const known = unpackFolk(town, d, true);
  const names = d.founders.filter((n) => !known.some((s) => s.name === n));
  const count = Math.min(facesOf(d), Math.max(2, d.founders.length || 4));
  while (town.settlers.length < count) {
    const s = spawnSettler(town, town.camp.x, town.camp.y, ADULT_AGE + (1 + rand(town) * 10) * DAY_LENGTH);
    s.name = names.shift() ?? s.name;
    milestone(town, s, `A fondé ${d.name}, avec ceux du voyage`);
  }
  for (const s of town.settlers) takeUp(town, d, s);
}

const adultsOf = (town: GameState): Settler[] => town.settlers.filter((s) => s.age >= ADULT_AGE && !s.elder);

/** One day of what hearts do: some unite, others become friends. */
function hearts(town: GameState, events: GameEvent[]): void {
  const grown = adultsOf(town);
  for (const a of grown) {
    if (a.partner !== null || rand(town) >= 0.3) continue;
    const others = grown.filter((b) => b !== a && mayLove(town, a, b));
    if (!others.length) continue;
    unite(town, a, pick(town, others), events);
    break;
  }
  if (grown.length < 3 || rand(town) >= 0.35) return;
  const a = pick(town, grown);
  const b = pick(town, grown);
  if (a === b || related(a, b) || a.partner === b.id || affinity(town, a, b) < 0.15 || (bondOf(town, a.id, b.id)?.warmth ?? 0) >= FRIENDS) return;
  warm(town, a, b, FRIENDS + 1 + rand(town) * (CLOSE - FRIENDS - 6)).met = 6 + randInt(town, 20);
}

/** Long lives end, over the years nobody was looking: never all at once, and never in a place hardly anyone lives in. */
function farewells(town: GameState, events: GameEvent[]): void {
  if (!(sanctuary(town) || town.town?.plan) || town.time - town.lastPassing < 2 * DAY_LENGTH || town.settlers.length < 4) return;
  const old = town.settlers.filter((s) => s.age >= PASSING_AGE).sort((a, b) => b.age - a.age)[0];
  if (old && rand(town) < 0.6) passOn(town, old, events);
}

/** The buildings a place of this rank and this trade is proud of, most wanted first. */
function wishes(town: GameState, d: Settlement): Monument[] {
  if (!knows(town, 'shelter') || town.town?.plan) return [];
  const trade: Record<Speciality, MonumentShape> = { fishers: 'pier', farmers: 'well', woodcutters: 'hall', quarriers: 'statue', artisans: 'forge', scholars: 'library' };
  const shapes: MonumentShape[] = [];
  const want = (rank: number, ...more: MonumentShape[]): void => void (d.rank >= rank && shapes.push(...more));
  want(VILLAGE, trade[d.speciality] === 'pier' && !monumentSite(town, 'pier') ? 'well' : trade[d.speciality]);
  want(BOROUGH, 'market');
  want(TOWN, 'well', 'statue');
  want(CITY, 'hall');
  want(CITY + 1, 'library', 'tower');
  want(LAST_RANK, 'garden', 'forge');
  const there = new Set([...town.buildings.map((b) => b.monument?.shape), ...town.works.map((w) => w.shape)]);
  return [...new Set(shapes)].filter((s) => !there.has(s)).map((shape) => {
    const model = FALLBACK_WORKS.find((w) => w.shape === shape)!;
    const own = OWN_WORKS[shape];
    const [name, desc] = own ? own[Math.abs(mix(town.seed, shapes.indexOf(shape))) % own.length]! : [model.name, model.desc];
    return { name, desc, effect: model.effect, shape, by: 'game' };
  });
}

/** What people far from the first village call the buildings they raise. */
const OWN_WORKS: Partial<Record<MonumentShape, ReadonlyArray<readonly [string, string]>>> = {
  well: [['Le puits commun', 'On s’y retrouve matin et soir, un seau à la main et des nouvelles plein la bouche.'], ['La fontaine aux moineaux', 'L’eau y chante toute l’année, et les oiseaux le savent.'], ['L’eau du matin', 'Creusé à la force des bras par ceux qui en avaient assez de marcher jusqu’à la rive.']],
  market: [['Les étals du passage', 'Ceux de la route y posent leur sac et repartent plus légers, ou plus riches.'], ['Le marché aux paniers', 'On vient de loin pour ses paniers, et l’on reste pour les histoires.'], ['La place aux échanges', 'Un poisson contre un pot, un pot contre une chanson.']],
  statue: [['La pierre des pionniers', 'Les noms de ceux qui sont arrivés les premiers y sont gravés.'], ['Les marcheurs', 'Des silhouettes de pierre, le visage tourné vers le chemin par où l’on est venu.'], ['La pierre du premier soir', 'Dressée là où l’on a allumé le premier feu.']],
  pier: [['Le ponton du large', 'Les barques y rentrent le soir, une à une, et l’on compte les voiles.'], ['L’embarcadère', 'Il sent le sel et le bois mouillé : tout ce qui arrive ici arrive par là.']],
  hall: [['La halle aux poutres', 'Un seul arbre par poutre, et tout le village dessous quand il pleut.'], ['La grande maison', 'On y décide, on y danse, on y dort les soirs de tempête.']],
  forge: [['L’atelier du bout du chemin', 'On l’entend avant de le voir : ça tape, ça siffle, et ça chante.'], ['Le four des potiers', 'Jamais tout à fait froid, même au cœur de l’hiver.']],
  library: [['La maison des signes', 'Chacun y laisse une tablette : une recette, un nom, une idée.'], ['L’école du soir', 'Les plus vieux y posent des questions, et les plus jeunes y répondent.']],
  tower: [['La tour du guet', 'De là-haut, on voit venir les amis et la pluie.'], ['La tour aux oiseaux', 'Trop haute pour servir à grand-chose, et tout le monde l’aime.']],
  garden: [['Le jardin clos', 'Un peu de silence au milieu de la ville, et des bancs pour deux.'], ['Le verger des enfants', 'Chaque naissance y plante son arbre.']],
};

/** Everything a village of this size would have built by now goes up at once, where the sim itself would have put it. */
function raise(town: GameState): void {
  const { stock } = town;
  town.stock = { food: 0, wood: 1e6, stone: 1e6 };
  for (let i = 0; i < 160; i++) {
    planBuildings(town);
    const site = town.buildings.find((b) => b.progress < 1);
    if (!site) break;
    delete site.damaged;
    completeBuilding(town, site);
    if (site.monument) inaugurate(town, site, pick(town, adultsOf(town).length ? adultsOf(town) : town.settlers));
    if (site.kind === 'farm') site.growth = rand(town) * 0.95;
  }
  town.stock = stock;
}

/**
 * Days nobody saw go by, told in broad strokes: children grow up, some unite,
 * babies come, a few elders close their eyes, roofs go up. Each of them really
 * happens, through the same rules, so everyone has a past and the journal its
 * dates.
 */
function passDays(town: GameState, d: Settlement, until: number): void {
  const from = town.time;
  const span = until - from;
  if (span <= 0) return;
  const quiet: GameEvent[] = [];
  const begun = town.settlers.length;
  const goal = Math.max(facesOf(d), Math.min(begun, 6));
  // The last to come are babies: a village one walks into has children running about.
  const young = Math.max(0, Math.min(Math.round(goal * 0.18), goal - begun));
  const rank = town.rank;
  const works = wishes(town, d);
  const planned = works.length;
  const days = Math.max(1, Math.round(span / DAY_LENGTH));
  town.happening = null;
  for (let k = 1; k <= days; k++) {
    const f = k / days;
    town.time = from + span * f;
    for (const s of [...town.settlers]) {
      const child = s.age < ADULT_AGE;
      s.age += span / days;
      s.mood = Math.max(s.mood, 60);
      if (child && s.age >= ADULT_AGE) {
        comeOfAge(town, s);
        takeUp(town, d, s);
      }
    }
    promoteElders(town);
    // White hair does not wait for its turn as long as that.
    for (const s of town.settlers) if (!s.elder && s.age > ELDER_AGE + 12 * DAY_LENGTH) s.elder = true;
    farewells(town, quiet);
    hearts(town, quiet);
    const glad = town.settlers.find((s) => s.age >= ADULT_AGE && !s.fulfilled && dreamCameTrue(town, s));
    if (glad) fulfil(town, glad);
    const room = Math.round(begun + (goal - young - begun) * f + (until - town.time < ADULT_AGE * 0.8 ? young : 0));
    for (let n = 0; n < 8 && town.settlers.length < room; n++) {
      const couples = readyCouples(town, 3, 1.5 * DAY_LENGTH);
      const small = town.settlers.reduce((c, s) => c + (s.age < ADULT_AGE ? 1 : 0), 0);
      if (couples.length && small < town.settlers.length * 0.4 && rand(town) < 0.8) birth(town, pick(town, couples), quiet);
      else {
        newcomer(town, quiet);
        takeUp(town, d, town.settlers[town.settlers.length - 1]!);
      }
    }
    // The last stones were laid a while ago: nobody walks in on the very day of everything.
    const grown = Math.min(1, f / 0.85);
    town.rank = Math.max(rank, Math.min(d.rank, Math.floor(d.rank * grown + 1e-6)));
    while (works.length && planned - works.length < Math.floor(planned * grown + 1e-6)) town.works.push(works.shift()!);
    raise(town);
    quiet.length = 0;
  }
  town.rank = d.rank;
  town.time = until;
  if (sanctuary(town) && !keeper(town)) {
    // Someone has long been the one who listens there.
    const voice = [...adultsOf(town)].sort((a, b) => b.age - a.age)[0];
    if (voice) {
      voice.work.shrine = 5;
      voice.craft = 'shrine';
    }
  }
}

/** Everyone where they might be at this hour, rested and fed, with nothing left over from another day. */
function compose(town: GameState): void {
  const roofs = town.buildings.filter((b) => b.progress >= 1 && b.kind !== 'campfire' && b.monument?.shape !== 'pier');
  for (const s of town.settlers) {
    const at = roofs.length ? pick(town, roofs) : town.camp;
    Object.assign(s, { x: at.x, y: at.y, path: [], task: { kind: 'idle', until: town.time + rand(town) * 3 }, carrying: null, say: null, sick: 0, cold: false, health: 100 });
    s.hunger = 50 + rand(town) * 40;
    s.mood = Math.max(s.mood, 62 + rand(town) * 18);
  }
  const cap = stockCap(town);
  const enough = (n: number): number => Math.round(Math.min(cap * 0.9, n));
  town.stock = { food: enough(town.settlers.length * 8 + 6), wood: enough(16 + randInt(town, 14)), stone: enough(8 + randInt(town, 10)) };
  const winter = seasonOf(town) === 'winter';
  for (const tile of town.tiles) if (tile.node?.kind === 'bush') tile.node.amount = winter ? 0 : Math.max(tile.node.amount, 2);
  for (const b of town.buildings) {
    if (b.kind === 'campfire') b.fuel = 50;
    if (b.kind === 'farm' && b.growth >= 1) b.sheaves = SHEAVES;
  }
  town.script = [];
  town.vigil = null;
  town.growth = Math.min(town.growth, 0.9);
  town.dayMark = dayNumber(town);
  if (town.feast && town.feast.day < town.dayMark) town.feast = null;
  if (town.time >= town.mourning) town.mourning = 0;
  town.nextHappening = Math.max(town.nextHappening, town.time + (0.5 + rand(town) * 3) * DAY_LENGTH);
  town.nextQuarrel = Math.max(town.nextQuarrel, town.time + rand(town) * DAY_LENGTH);
  town.slow = 0;
  tickBonds(town);
}

// ------------------------------------------------------------------ the town

/** A village with nobody in it yet, on the evening its founders arrive. */
function blank(home: GameState, d: Settlement): GameState {
  const site = siteOf(home, d.site);
  const kind = d.local ? 'island' : site.kind;
  const seed = d.local ? home.seed : mix(home.seed, d.site + 1);
  const own = {
    version: 1,
    seed,
    rng: mix(home.seed, d.id * 31 + d.site),
    time: d.founded,
    w: home.w,
    h: home.h,
    tiles: [],
    camp: { x: Math.floor(home.w / 2), y: Math.floor(home.h / 2) },
    buildings: [],
    settlers: [],
    nextId: d.id * ID_SPAN + 1,
    stock: { food: 0, wood: 0, stone: 0 },
    growth: 0,
    bonds: [],
    minds: {},
    firsts: {},
    script: [],
    vigil: null,
    feast: null,
    lastTeller: 0,
    nextQuarrel: 0,
    plan: { wood: 0, stone: 0 },
    notion: null,
    people: { name: d.name, rank: 99, by: d.by },
    formerNames: [],
    nameWait: 0,
    chat: [],
    prayers: [],
    log: [],
    happening: null,
    nextHappening: 0,
    lastHardship: null,
    dayMark: 1,
    ancestors: [],
    mourning: 0,
    lastPassing: 0,
    away: false,
    works: [],
    expedition: null,
    crowd: 0,
    rank: 0,
    doom: emptyDoom(),
    seen: [],
    fog: 0,
    // An island is seen whole, with the sea around it; anywhere else the country goes on under the clouds.
    mapped: kind === 'island' && !d.local,
    seasonMark: 0,
    passingMark: 0,
    slow: 0,
    savedAt: 0,
    town: { id: d.id, kind, heard: home.known.length, left: 0 } satisfies TownMark,
  };
  return link(home, own as unknown as GameState);
}

/** The village as it has become since its founding, lived through from the first evening. */
function found(home: GameState, d: Settlement): GameState {
  const town = blank(home, d);
  if (d.local) islandOf(home, town, d);
  else {
    town.tiles = landOf({ rng: town.seed }, town.town!.kind, town.w, town.h);
    if (town.mapped) town.seen = town.tiles.map(() => 1);
    else clearing(town, 17.5);
  }
  founders(town, d);
  const who = d.founders.length ? listed(d.founders) : 'Quelques pionniers';
  pushLog(town, 'story', `🏘️ ${who} ${d.founders.length === 1 ? 'pose son sac' : 'posent leurs sacs'} ici, ${SITES[town.town!.kind].emoji} et ${d.founders.length === 1 ? 'allume' : 'allument'} un premier feu : ce sera ${d.name}, un ${SPECIALITIES[d.speciality].label}.`, { what: 'colony' });
  return town;
}

const listed = (names: readonly string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : (names[0] ?? ''));

/** Brings a town to the present: long absences in broad strokes, the last hours for real. */
function wake(town: GameState, d: Settlement, now: number): void {
  const fresh = !town.buildings.length;
  if (fresh || now - town.time > DAY_LENGTH) {
    passDays(town, d, Math.max(town.time, now - SETTLING));
    unpackFolk(town, d, false).forEach((s) => takeUp(town, d, s));
    raise(town);
    compose(town);
    if (fresh) settleIn(town, d);
  } else unpackFolk(town, d, false).forEach((s) => takeUp(town, d, s));
  count(town, d);
  if (now > town.time) fastForward(town, now - town.time);
  town.time = now;
  town.prayers = computePrayers(town);
}

/** A place that has a few seasons behind it has made its first basket and its first flute long ago, and everyone keeps something from someone. */
function settleIn(town: GameState, d: Settlement): void {
  const mark = town.town as TownMark;
  mark.heard = town.known.length;
  const age = town.time - d.founded;
  const makers = [...town.settlers.filter((s) => s.age >= ADULT_AGE), ...town.ancestors].map((s) => s.name);
  const made = [...makeable(town, false), ...makeable(town, true)].filter(() => makers.length > 0 && rand(town) < age / (10 * DAY_LENGTH));
  for (const id of made) town.firsts[id] = { by: pick(town, makers), time: d.founded + rand(town) * age };
  for (const s of town.settlers) {
    const own = made.filter((id) => !!THINGS[id].toy === s.age < ADULT_AGE);
    if (!own.length || rand(town) >= 0.7) continue;
    const from = partnerOf(town, s) ?? parentsOf(town, s)[0];
    const thing = keep(town, s, pick(town, own), from?.name ?? s.name, from?.name);
    thing.time -= rand(town) * Math.min(age, s.age, 8 * DAY_LENGTH);
  }
}

/** Those nobody sees: what the realm counts, less the faces. */
function count(town: GameState, d: Settlement): void {
  town.crowd = Math.max(0, Math.floor(d.pop) - town.settlers.length);
}

/**
 * Walks into a daughter village: as it was left if it was visited before, with
 * what happened there since; as it has become since its founding otherwise.
 * Null when there is no such settlement.
 */
export function enterTown(home: GameState, id: number): GameState | null {
  const d = settlementById(home, id);
  if (!d) return null;
  const towns = (home.towns ??= {});
  const kept = towns[id];
  const town = (isAlive(kept) ? kept : kept ? reviveTown(home, d, kept) : null) ?? found(home, d);
  wake(town, d, home.time);
  // Kept in the order of the visits: the first of them is the one not seen for longest.
  delete towns[id];
  towns[id] = town;
  const ids = Object.values(towns).sort((a, b) => leftAt(a) - leftAt(b)).filter((t) => t !== town);
  for (const old of ids.slice(0, Math.max(0, ids.length + 1 - TOWNS_KEPT))) for (const key of Object.keys(towns)) if (towns[key] === old) delete towns[key];
  return town;
}

const leftAt = (town: object): number => (town as Partial<GameState>).town?.left ?? 0;

/** The creator goes: the place is kept as it is, in a few letters, for the next time. */
export function leaveTown(home: GameState, town: GameState): void {
  if (!town.town) return;
  town.town.left = town.time;
  if (home.towns?.[town.town.id] === town) home.towns[town.town.id] = packTown(town);
}

/** Once a simulated second, while the creator is there: the town follows what the realm says of it. */
export function tickTown(town: GameState, events: GameEvent[]): void {
  const mark = town.town as TownMark;
  const d = settlementById(town, mark.id);
  if (!d) return;
  count(town, d);
  if (d.rank > town.rank) {
    town.rank = d.rank;
    const def = rankDef(d.rank);
    pushLog(town, 'story', `${def.emoji} ${d.name} a bien grandi : c’est désormais ${def.a} !`, { what: 'rank' });
    events.push({ type: 'rank', rank: d.rank, name: def.name });
    events.push({ type: 'sparkle', x: town.camp.x, y: town.camp.y });
    for (const s of town.settlers) s.mood = Math.min(100, s.mood + 8);
    town.works.push(...wishes(town, d));
  }
  // What the people discover is soon known everywhere: the news arrives with whoever comes by.
  if (mark.heard > town.known.length) mark.heard = town.known.length;
  if (mark.heard < town.known.length) {
    const look = skillLook(town, town.known[mark.heard++]!);
    pushLog(town, 'learn', `Une nouvelle arrive ${of(homeName(town))} : ${look.emoji} ${look.name}. Le soir même, on essaie ici aussi.`, { what: 'find' });
    for (const s of town.settlers) s.mood = Math.min(100, s.mood + 3);
  }
}

/** Where this village stands among those of its people, for the LLM that speaks for its inhabitants. */
export function townLine(town: GameState): string {
  const d = town.town && settlementById(town, town.town.id);
  if (!d) return '';
  const { kind } = town.town as TownMark;
  const from = d.founders.length ? ` par ${listed(d.founders)}` : '';
  return (
    `${d.name} n'est pas le premier village de ce peuple : c'est un ${SPECIALITIES[d.speciality].label}, ${d.local ? 'à l’autre bout de la même île' : WHERE[kind]}, fondé au jour ${Math.floor(d.founded / DAY_LENGTH) + 1}${from} par des gens venus ${of(homeName(town))}, le premier village, ` +
    `dont on reçoit des nouvelles. Ils parlent de leur vie ici, pas de celle du premier village.`
  );
}

const WHERE: Record<SiteKind, string> = {
  coast: 'au bord de la mer',
  river: 'au bord d’un fleuve',
  plain: 'au milieu d’une grande plaine',
  forest: 'dans une clairière, au cœur de la forêt',
  hills: 'entre les collines et les rochers',
  island: 'sur une île',
};

/** The hamlet of the home island and the village are one: those the creator knows there are now of the village. How many of them there are. */
export function comeHome(home: GameState, d: Settlement): number {
  const kept = home.towns?.[d.id];
  if (home.towns) delete home.towns[d.id];
  const town = isAlive(kept) ? kept : kept ? reviveTown(home, d, kept) : null;
  const lost = town ? Math.max(0, home.time - town.time) : 0;
  const folk = [...(town?.settlers ?? []).map((s) => ({ who: s, since: home.time - lost })), ...(d.folk ?? [])];
  delete d.folk;
  const at = d.local ?? home.camp;
  let n = 0;
  for (const { who, since } of folk) {
    if (home.settlers.length >= MAX_POP || home.settlers.some((s) => s.id === who.id)) continue;
    const s: Settler = { ...who, age: who.age + Math.max(0, home.time - since), task: { kind: 'idle', until: home.time + 1 }, path: [] };
    if (!town?.settlers.includes(who)) Object.assign(s, { x: at.x, y: at.y });
    home.settlers.push(s);
    milestone(home, s, `${d.name} et ${home.people?.name ?? 'le village'} ne font plus qu’un`);
    n++;
  }
  const here = new Set(home.settlers.map((s) => s.id));
  for (const b of town?.bonds ?? []) if (here.has(b.a) && here.has(b.b) && !bondOf(home, b.a, b.b)) home.bonds.push(b);
  return Math.min(n, Math.floor(d.pop));
}

// ---------------------------------------------------------------- the files

/** The pages of a notebook that matter most, in their order. */
function abridged(s: Settler, most: number): Settler['diary'] {
  if (s.diary.length <= most) return s.diary;
  const big = s.diary.filter((m) => m.big).slice(-most);
  const rest = new Set([...big, ...s.diary.filter((m) => !m.big).slice(-(most - big.length || -s.diary.length))].slice(0, most));
  return s.diary.filter((m) => rest.has(m));
}

const LINES_KEPT = 60;
const PAGES_KEPT = 14;
const CODES = '0123456789abcdefghijklmnopqrstuv';

/** One letter a tile: the ground, what grows there and how much of it, and whether it is under the clouds. */
function packLand(tiles: readonly Tile[], seen: readonly number[]): string {
  return tiles
    .map((t, i) => {
      const n = t.node;
      const code = t.terrain === 'water' ? 0 : t.terrain === 'sand' ? 1 : !n ? 2 : n.kind === 'rock' ? 3 : n.kind === 'bush' ? 4 + Math.max(0, Math.min(4, n.amount)) : 9 + Math.max(0, Math.min(6, n.amount));
      return CODES[code + (seen[i] ? 16 : 0)];
    })
    .join('');
}

function unpackLand(land: string): { tiles: Tile[]; seen: number[] } | null {
  const tiles: Tile[] = [];
  const seen: number[] = [];
  for (const c of land) {
    const v = CODES.indexOf(c);
    if (v < 0) return null;
    const code = v & 15;
    seen.push(v >> 4);
    const node = code === 3 ? { kind: 'rock' as const, amount: 1, regrow: 0 } : code >= 9 ? { kind: 'tree' as const, amount: code - 9, regrow: 0 } : code >= 4 ? { kind: 'bush' as const, amount: code - 4, regrow: 0 } : null;
    tiles.push({ terrain: code === 0 ? 'water' : code === 1 ? 'sand' : 'grass', node, building: null });
  }
  return { tiles, seen };
}

/** Cents are enough: a file has no use for seventeen digits. */
function tidy(v: unknown): unknown {
  if (typeof v === 'number') return Math.round(v * 100) / 100;
  if (Array.isArray(v)) return v.map(tidy);
  return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) : v;
}

/** Someone without what they are doing right now, nor what goes without saying. */
function abroad(s: Settler): object {
  const { path: _path, task: _task, carrying: _carrying, say: _say, cold: _cold, petCooldown: _cooldown, facing: _facing, work, ...own } = s;
  return { ...own, work: Object.fromEntries(Object.entries(work).filter(([, n]) => n > 0)), diary: abridged(s, PAGES_KEPT) };
}

/** What a file keeps of a town: the ground in a few letters, the lives without their smallest days. */
export function packTown(town: GameState): object {
  const { tiles, seen, settlers, log, prayers: _prayers, script: _script, chat, ...own } = town;
  return tidy({
    ...own,
    land: packLand(tiles, seen),
    settlers: settlers.map(abroad),
    // Two people who only crossed paths have nothing to be remembered by.
    bonds: town.bonds.filter((b) => b.tale.length || b.love || b.united || b.feud || Math.abs(b.warmth) >= 12),
    log: log.slice(-LINES_KEPT),
    chat: chat.slice(-8),
  }) as object;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Brings a town back from a file. Null when what it says makes no sense: the village is then drawn anew. */
function reviveTown(home: GameState, d: Settlement, raw: object): GameState | null {
  const file = raw as Record<string, unknown>;
  const land = typeof file.land === 'string' && file.land.length === home.w * home.h ? unpackLand(file.land) : null;
  if (!land || !finite(file.time) || file.time > home.time + 1 || !Array.isArray(file.settlers) || !Array.isArray(file.buildings)) return null;
  const town = blank(home, d);
  const own = town as unknown as Record<string, unknown>;
  for (const key of Object.keys(own)) {
    if (['version', 'seed', 'w', 'h', 'people', 'town', 'tiles', 'seen', 'doom', 'prayers', 'script', 'mapped', 'away'].includes(key) || !(key in file)) continue;
    const [a, b] = [own[key], file[key]];
    if (typeof a === typeof b && Array.isArray(a) === Array.isArray(b) && (typeof b !== 'number' || Number.isFinite(b))) own[key] = b;
  }
  Object.assign(town, land);
  const mark = file.town as Partial<TownMark> | undefined;
  const { town: here } = town;
  if (finite(mark?.heard)) here!.heard = Math.max(0, Math.min(town.known.length, Math.floor(mark.heard)));
  if (finite(mark?.left)) here!.left = mark.left;
  if (d.local) here!.plan = hamletPlots(home, { ...d, pop: MAX_POP });
  town.fog = town.tiles.reduce((n, t, i) => n + (t.terrain !== 'water' && !town.seen[i] ? 1 : 0), 0);
  town.settlers = parsePeople(town.settlers, town.seed).filter((s) => s.x >= 0 && s.y >= 0 && s.x < town.w && s.y < town.h);
  if (!town.settlers.length) return null;
  town.buildings = (town.buildings as Array<Building | null>).filter((b): b is Building => !!b && b.kind in BUILDINGS && finite(b.id) && finite(b.progress) && !!town.tiles[idx(town, b.x, b.y)] && (b.kind !== 'monument' || (!!b.monument && b.monument.shape in MONUMENTS)));
  for (const b of town.buildings) {
    const tile = town.tiles[idx(town, b.x, b.y)]!;
    tile.building = b.id;
    tile.node = null;
  }
  town.log = town.log.filter((e) => e && typeof e.text === 'string' && finite(e.time));
  town.ancestors = town.ancestors.filter((a) => a && typeof a.name === 'string' && finite(a.time));
  town.works = town.works.filter((w) => w && typeof w.name === 'string' && w.shape in MONUMENTS);
  town.rank = Math.max(0, Math.min(LAST_RANK, Math.floor(town.rank)));
  backfillBonds(town);
  backfillDaily(town);
  const last = Math.max(town.nextId, ...[...town.settlers, ...town.buildings, ...town.log].map((o) => (o.id >= d.id * ID_SPAN && o.id < (d.id + 1) * ID_SPAN ? o.id + 1 : 0)));
  town.nextId = last;
  return town;
}

function parsePeople(raw: readonly unknown[], seed: number): Settler[] {
  return raw.filter((v): v is Settler => {
    const s = v as Partial<Settler> | null;
    if (!s || typeof s !== 'object' || !finite(s.id) || typeof s.name !== 'string' || !finite(s.age) || !finite(s.x) || !finite(s.y)) return false;
    if (!s.look || !finite(s.look.skin) || !finite(s.look.hair) || !finite(s.look.tunic)) return false;
    Object.assign(s, { path: [], task: { kind: 'idle', until: 0 }, carrying: null, say: null, cold: false, facing: s.facing === -1 ? -1 : 1 });
    for (const [key, usual] of [['hunger', 70], ['mood', 65], ['health', 100], ['petCooldown', 0]] as const) if (!finite(s[key])) s[key] = usual;
    backfillSettler(s as Settler, seed);
    return true;
  });
}

/** Those who left the home village, as a file remembers them. */
export function parseFolk(raw: unknown, seed: number): Emigrant[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Array<Partial<Emigrant> | null>).filter((e): e is Emigrant => !!e && typeof e === 'object' && finite(e.since) && parsePeople([e.who], seed).length === 1).slice(0, 24);
}

/** Keeps from a save the towns whose settlement still stands; each is read for good the day it is visited. */
export function backfillTowns(home: GameState): void {
  const raw = home.towns as unknown;
  if (raw === undefined) return;
  delete home.towns;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const kept = Object.entries(raw as Record<string, unknown>).filter((e): e is [string, object] => !!e[1] && typeof e[1] === 'object' && !!settlementById(home, Number(e[0])));
  if (kept.length) home.towns = Object.fromEntries(kept.slice(-TOWNS_KEPT));
}
