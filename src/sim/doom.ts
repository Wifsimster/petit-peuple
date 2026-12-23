import { SKILLS, type SkillId } from './catalog';
import { population, souls } from './ranks';
import { runRecord, type RunRecord } from './run';
import { chronicle } from './history';
import { bury, childrenOf, milestone, parentsOf, partnerOf, remember, siblingsOf, stoneOf } from './people';
import { DAY_LENGTH, SEASONS, seasonOf } from './seasons';
import { ADULT_AGE, averageMood, dayNumber, knows, litFire, pushChat, pushLog } from './sim';
import type { Building, GameEvent, GameState, Prayer, Settler } from './types';
import { rand, randInt } from './world';

/**
 * What can end a people. Hunger, cold and sickness wear a settler's health
 * down, and at nothing they die. Now and then a calamity strikes: famine, a
 * killing winter, a tempest, a fire, a plague, an earthquake, a crisis, a
 * raid, a war among themselves. A village can lose half its people, and it
 * can lose them all: the world then stops, and what killed it is remembered.
 *
 * Whatever goes wrong is noted in `doom.news`. The simulation only writes
 * there; the game outside keeps those notes from one world to the next, and
 * hands the next people what the ones before learnt the hard way (`doom.lore`).
 *
 * Two mercies remain: nothing kills during the first two days, and nothing
 * strikes nor kills while the creator is away.
 */

export type DeathCause = 'hunger' | 'cold' | 'sickness' | 'storm' | 'fire' | 'quake' | 'war' | 'strife' | 'alone';
export type CalamityKind = 'famine' | 'deepwinter' | 'tempest' | 'blaze' | 'plague' | 'quake' | 'crisis' | 'raid' | 'strife';

export interface Calamity {
  kind: CalamityKind;
  started: number;
  until: number;
}

/** The end of a people. */
export interface Fall {
  time: number;
  cause: DeathCause;
  days: number;
  /** The most they ever were. */
  peak: number;
  name: string;
}

/** Something that went wrong, noted for the worlds to come. */
export interface Omen {
  kind: 'death' | 'collapse' | 'fall';
  /** For a fall: the most they ever were. */
  peak?: number;
  /** For a fall: the record of the people, for comparing the minds that led peoples. */
  record?: RunRecord;
  cause: DeathCause;
  text: string;
  day: number;
  people: string;
}

export type Toll = Partial<Record<DeathCause, number>>;

export interface Doom {
  /** The dead of this world, by what took them. */
  toll: Toll;
  /** The most they ever were, since the last collapse. */
  peak: number;
  /** The most they ever were. */
  best: number;
  calamity: Calamity | null;
  /** Not before this time does the world think of another calamity. */
  next: number;
  last: CalamityKind | null;
  /** Notes waiting to be carried out of this world. */
  news: Omen[];
  /** Causes of death already noted here: one lesson each. */
  told: DeathCause[];
  /** Seconds the last survivor has spent alone. */
  alone: number;
  fallen: Fall | null;
  /** The dead of the peoples before them, by cause: what this people is wary of from birth. */
  lore: Toll;
}

export const CAUSES: Record<DeathCause, { emoji: string; name: string; of: string; died: string }> = {
  hunger: { emoji: '🍂', name: 'la faim', of: 'de faim', died: 'n’a pas survécu à la faim' },
  cold: { emoji: '❄️', name: 'le froid', of: 'de froid', died: 'n’a pas survécu au froid' },
  sickness: { emoji: '🤒', name: 'la maladie', of: 'de maladie', died: 'n’a pas survécu à la maladie' },
  storm: { emoji: '🌪️', name: 'la tempête', of: 'dans la tempête', died: 'n’a pas survécu à la tempête' },
  fire: { emoji: '🔥', name: 'l’incendie', of: 'dans l’incendie', died: 'n’a pas survécu à l’incendie' },
  quake: { emoji: '🌋', name: 'le tremblement de terre', of: 'sous les décombres', died: 'n’a pas survécu au tremblement de terre' },
  war: { emoji: '⚔️', name: 'les pillards', of: 'sous les coups des pillards', died: 'n’a pas survécu à l’attaque' },
  strife: { emoji: '🗡️', name: 'la guerre entre les siens', of: 'dans la guerre entre les siens', died: 'n’a pas survécu aux combats entre les siens' },
  alone: { emoji: '🌫️', name: 'la solitude', of: 'de solitude', died: 'a cherché d’autres vivants derrière l’horizon, et n’a laissé que ses traces' },
};

/** What would have helped against each way of dying: what a wary people learns first. */
export const PROTECT: Record<DeathCause, readonly SkillId[]> = {
  hunger: ['forage', 'fishing', 'cooking', 'storage', 'farming', 'husbandry', 'pottery'],
  cold: ['fire', 'shelter', 'sewing'],
  sickness: ['fire', 'cooking', 'shelter'],
  storm: ['shelter', 'masonry'],
  fire: ['masonry', 'pottery'],
  quake: ['masonry'],
  war: ['speech', 'apprenticeship'],
  strife: ['storytelling', 'ritual', 'speech'],
  alone: [],
};

/** Nothing kills before this: they have only just opened their eyes. */
export const GRACE = 2 * DAY_LENGTH;
/** Health lost per second with an empty stomach: gone in about two days. */
const STARVING = 54 / DAY_LENGTH;
const FREEZING = 18 / DAY_LENGTH;
/** In a killing winter, a night outside is a third of a life. */
const DEEP_FREEZING = 90 / DAY_LENGTH;
const PLAGUE = 36 / DAY_LENGTH;
const HEALING = 14 / DAY_LENGTH;
/** Children and elders are worn down faster. */
const FRAIL = 1.4;
/** A people that loses half of what it was has collapsed. */
const COLLAPSE_FROM = 8;
/** How long a last survivor holds on alone. */
const ALONE = 3 * DAY_LENGTH;
const FIRST_CALAMITY = 10 * DAY_LENGTH;
/** Rarer than births: each face lost here had a name, and takes a long time to be followed by another. */
const CALAMITY_GAP: readonly [number, number] = [10 * DAY_LENGTH, 20 * DAY_LENGTH];
/** A town is harder to empty than a village: the unseen crowd loses this much of what the faces lose. */
const CROWD_SHARE = 0.3;
const MAX_NEWS = 30;

export function emptyDoom(lore: Toll = {}): Doom {
  return { toll: {}, peak: 0, best: 0, calamity: null, next: FIRST_CALAMITY, last: null, news: [], told: [], alone: 0, fallen: null, lore: cleanToll(lore) };
}

function cleanToll(raw: unknown): Toll {
  const out: Toll = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const cause of Object.keys(CAUSES) as DeathCause[]) {
    const n = (raw as Record<string, unknown>)[cause];
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) out[cause] = Math.floor(n);
  }
  return out;
}

/** Makes a loaded save's doom whole, whatever it held. */
export function backfillDoom(state: GameState): void {
  const raw = (state as { doom?: Partial<Doom> }).doom;
  const doom = emptyDoom(raw?.lore);
  if (raw && typeof raw === 'object') {
    doom.toll = cleanToll(raw.toll);
    const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
    doom.peak = num(raw.peak, 0);
    doom.best = num(raw.best, doom.peak);
    doom.next = num(raw.next, state.time + FIRST_CALAMITY);
    doom.alone = num(raw.alone, 0);
    const c = raw.calamity;
    if (c && c.kind in CALAMITIES && typeof c.until === 'number') doom.calamity = { kind: c.kind, started: num(c.started, state.time), until: c.until };
    if (raw.last && raw.last in CALAMITIES) doom.last = raw.last;
    if (Array.isArray(raw.news)) doom.news = raw.news.filter((o) => o && typeof o.text === 'string' && o.cause in CAUSES).slice(-MAX_NEWS);
    if (Array.isArray(raw.told)) doom.told = raw.told.filter((c) => c in CAUSES);
    const f = raw.fallen;
    if (f && typeof f.time === 'number' && f.cause in CAUSES) doom.fallen = { time: f.time, cause: f.cause, days: num(f.days, 0), peak: num(f.peak, 0), name: typeof f.name === 'string' ? f.name : 'Un peuple sans nom' };
  } else {
    // A world from before calamities is given the same quiet start as a new one.
    doom.next = state.time + FIRST_CALAMITY;
  }
  state.doom = doom;
  for (const s of state.settlers) if (typeof s.health !== 'number' || !Number.isFinite(s.health)) s.health = 100;
}

// ------------------------------------------------------------------ lessons

const peopleName = (state: GameState): string => state.people?.name ?? 'Un peuple sans nom';

function note(state: GameState, kind: Omen['kind'], cause: DeathCause, text: string, end: Pick<Omen, 'peak' | 'record'> = {}): void {
  state.doom.news.push({ kind, cause, text, day: dayNumber(state), people: peopleName(state), ...end });
  if (state.doom.news.length > MAX_NEWS) state.doom.news.splice(0, state.doom.news.length - MAX_NEWS);
}

/** What their state says about a death: when, how many they were, and what they did not know that would have helped. */
export function lessonOf(state: GameState, cause: DeathCause): string {
  const missing = PROTECT[cause].filter((id) => !knows(state, id)).map((id) => SKILLS[id].name);
  const season = SEASONS[seasonOf(state)].name.toLowerCase();
  const parts = [`Jour ${dayNumber(state)}, ${season}, ${state.settlers.length} survivant${state.settlers.length > 1 ? 's' : ''} : des morts ${CAUSES[cause].of}.`];
  if (cause === 'hunger') parts.push(`Il restait ${Math.floor(state.stock.food)} rations.`);
  if (cause === 'cold') parts.push(litFire(state) ? 'Le feu brûlait, mais il n’y avait pas de toit pour tous.' : 'Aucun feu ne brûlait.');
  if (cause === 'strife') parts.push('Ils étaient malheureux depuis longtemps.');
  if (missing.length) parts.push(`Ils ne connaissaient pas : ${missing.join(', ')}.`);
  else if (PROTECT[cause].length) parts.push('Ils savaient pourtant s’en protéger : cela n’a pas suffi.');
  return parts.join(' ');
}

/** Among what they could look for, what the peoples before them died for want of; the first when nothing stands out. */
export function waryChoice(state: GameState, options: readonly SkillId[]): SkillId | undefined {
  let best = options[0];
  let top = 0;
  for (const id of options) {
    let score = 0;
    for (const cause of Object.keys(state.doom.lore) as DeathCause[]) if (PROTECT[cause].includes(id)) score += state.doom.lore[cause] ?? 0;
    if (score > top) {
      top = score;
      best = id;
    }
  }
  return best;
}

// ------------------------------------------------------------------- deaths

/** Someone dies. Their family grieves, the village remembers, and what took them is counted. */
export function perish(state: GameState, s: Settler, cause: DeathCause, events: GameEvent[]): void {
  const at = state.settlers.indexOf(s);
  if (at < 0) return;
  const family = new Set<Settler>([...childrenOf(state, s), ...siblingsOf(state, s), ...parentsOf(state, s)]);
  const partner = partnerOf(state, s);
  if (partner) family.add(partner);
  state.settlers.splice(at, 1);
  bury(state, { ...stoneOf(state, s), cause });
  state.doom.toll[cause] = (state.doom.toll[cause] ?? 0) + 1;
  for (const o of state.settlers) {
    o.mood = Math.max(0, o.mood - (family.has(o) ? 20 : 8));
    if (family.has(o)) milestone(state, o, `${s.name} ${CAUSES[cause].died}`);
  }
  const text = `💀 ${s.name} ${CAUSES[cause].died}.`;
  pushLog(state, 'story', text, { what: 'death' });
  pushChat(state, 'system', text);
  chronicle(state, 'passing', `${s.name} ${CAUSES[cause].died}.`);
  events.push({ type: 'death', name: s.name, cause });
  if (!state.doom.told.includes(cause) && cause !== 'alone') {
    state.doom.told.push(cause);
    note(state, 'death', cause, lessonOf(state, cause));
  }
}

/** A blow: some health gone at once, and death when none is left. */
function wound(state: GameState, s: Settler, amount: number, cause: DeathCause, events: GameEvent[]): boolean {
  s.health -= amount * (s.age < ADULT_AGE || s.elder ? FRAIL : 1);
  if (s.health > 0) return false;
  perish(state, s, cause, events);
  return true;
}

/** Each of them, with this chance, takes a blow. Returns how many died of it. */
function strike(state: GameState, chance: number, amount: number, cause: DeathCause, events: GameEvent[]): number {
  let dead = 0;
  for (const s of [...state.settlers]) if (rand(state) < chance && wound(state, s, amount, cause, events)) dead += 1;
  return dead;
}

/** The unseen crowd of a town pays its share too. */
function thin(state: GameState, share: number): number {
  const lost = Math.floor(Math.max(0, state.crowd) * share * CROWD_SHARE);
  state.crowd -= lost;
  return lost;
}

const fragile = (state: GameState): Building[] => state.buildings.filter((b) => b.progress >= 1 && b.kind !== 'campfire' && b.kind !== 'shrine');

/** Brings down up to `count` buildings to what is left standing; returns how many. */
function wreck(state: GameState, count: number, left: number): number {
  const pool = fragile(state);
  let done = 0;
  while (done < count && pool.length) {
    const b = pool.splice(randInt(state, pool.length), 1)[0] as Building;
    b.progress = left;
    b.damaged = true;
    b.growth = 0;
    done += 1;
  }
  return done;
}

// --------------------------------------------------------------- calamities

interface CalamityDef {
  emoji: string;
  name: string;
  days: number;
  /** How likely today, against the others; 0 when it makes no sense here. */
  weight: (state: GameState) => number;
  /** Strikes, and returns what the journal says. */
  start: (state: GameState, events: GameEvent[]) => string;
  ending: string;
  prayer: string;
  hint: string;
}

const lostLine = (dead: number, crowd: number): string => {
  const parts: string[] = [];
  if (dead) parts.push(dead > 1 ? `${dead} des leurs n’y ont pas survécu` : 'l’un des leurs n’y a pas survécu');
  if (crowd) parts.push(`${crowd} habitants de la ville ont péri`);
  return parts.length ? ` ${parts.join(', et ')}.` : '';
};

function barren(state: GameState): void {
  for (const tile of state.tiles) if (tile.node?.kind === 'bush') tile.node.amount = 0;
  for (const b of state.buildings) if (b.kind === 'farm') b.growth = 0;
}

export const CALAMITIES: Record<CalamityKind, CalamityDef> = {
  famine: {
    emoji: '🥀',
    name: 'Famine',
    days: 3,
    weight: (state) => (knows(state, 'forage') ? 3 : 0),
    start: (state) => {
      barren(state);
      state.stock.food *= 0.25;
      const crowd = thin(state, 0.15);
      return `Une maladie noire ronge les buissons, les champs et les réserves : c’est la famine.${lostLine(0, crowd)}`;
    },
    ending: 'Les premières pousses reviennent. La famine desserre son étreinte.',
    prayer: 'Tout a pourri… il n’y a plus rien à manger, nulle part.',
    hint: 'Une manne, de la pêche, des greniers : tout ce qui nourrit sans les buissons.',
  },
  deepwinter: {
    emoji: '🥶',
    name: 'Hiver meurtrier',
    days: 4,
    weight: (state) => (seasonOf(state) === 'winter' ? 6 : 0),
    start: (state) => {
      const crowd = thin(state, 0.08);
      return `Un froid comme personne n’en a jamais connu tombe sur le village. Ceux qui passeront la nuit dehors, sans feu ni toit, n’en verront pas beaucoup d’autres.${lostLine(0, crowd)}`;
    },
    ending: 'Le froid terrible relâche enfin sa prise.',
    prayer: 'Ce froid nous tue… nous ne tiendrons pas la nuit.',
    hint: 'Il leur faut du feu, des toits pour tous, des vêtements cousus.',
  },
  tempest: {
    emoji: '🌪️',
    name: 'Tempête',
    days: 1,
    weight: (state) => (fragile(state).length ? 3 : 0),
    start: (state, events) => {
      const down = wreck(state, 3, 0.35);
      state.stock.wood *= 0.6;
      const dead = strike(state, 0.08, 60, 'storm', events);
      return `Une tempête furieuse arrache les toits : ${down} bâtiment${down > 1 ? 's' : ''} à terre, le bois emporté.${lostLine(dead, thin(state, 0.03))}`;
    },
    ending: 'Le vent tombe. Il faut tout remettre debout.',
    prayer: 'La tempête a tout arraché…',
    hint: 'Du bois et des bras pour rebâtir ; la pierre résiste mieux.',
  },
  blaze: {
    emoji: '🔥',
    name: 'Incendie',
    days: 1,
    weight: (state) => (litFire(state) && fragile(state).length ? (seasonOf(state) === 'winter' ? 1 : 3) : 0),
    start: (state, events) => {
      const down = wreck(state, 1 + randInt(state, 3), 0.1);
      state.stock.wood *= 0.3;
      state.stock.food *= 0.6;
      const dead = strike(state, 0.12, 50, 'fire', events);
      return `Le feu s’échappe du foyer et court de toit en toit : ${down} bâtiment${down > 1 ? 's' : ''} en cendres, les réserves avec.${lostLine(dead, thin(state, 0.05))}`;
    },
    ending: 'Les dernières braises s’éteignent sous la cendre.',
    prayer: 'Le feu a tout pris…',
    hint: 'Du bois pour rebâtir, de quoi manger en attendant.',
  },
  plague: {
    emoji: '☠️',
    name: 'Épidémie',
    days: 3,
    weight: (state) => (state.settlers.length >= 6 ? 2.5 : 0),
    start: (state) => {
      const pool = [...state.settlers];
      const count = Math.ceil(pool.length / 2);
      for (let i = 0; i < count; i++) {
        const s = pool.splice(randInt(state, pool.length), 1)[0] as Settler;
        s.sick = 3 * DAY_LENGTH;
        remember(state, s, 'A été frappé par la grande fièvre');
      }
      return `Une fièvre mauvaise passe de bouche en bouche : ${count} malades, et ce n’est pas un rhume.${lostLine(0, thin(state, 0.2))}`;
    },
    ending: 'La fièvre s’en va comme elle était venue.',
    prayer: 'La fièvre nous emporte les uns après les autres…',
    hint: 'Un feu, des repas chauds et un toit raccourcissent la maladie.',
  },
  quake: {
    emoji: '🌋',
    name: 'Tremblement de terre',
    days: 1,
    weight: (state) => (fragile(state).length >= 2 ? 1 : 0),
    start: (state, events) => {
      const down = wreck(state, Math.ceil(fragile(state).length / 2), 0.2);
      state.stock.stone *= 0.8;
      const dead = strike(state, 0.1, 70, 'quake', events);
      return `La terre gronde et se fend : ${down} bâtiment${down > 1 ? 's' : ''} effondré${down > 1 ? 's' : ''}.${lostLine(dead, thin(state, 0.1))}`;
    },
    ending: 'La terre s’est rendormie.',
    prayer: 'La terre a tremblé, nos maisons sont tombées…',
    hint: 'Rebâtir, et panser ceux qui restent.',
  },
  crisis: {
    emoji: '📉',
    name: 'Crise',
    days: 3,
    weight: (state) => (knows(state, 'tokens') ? 2.5 : 0),
    start: (state) => {
      state.stock.food *= 0.5;
      state.stock.wood *= 0.5;
      state.stock.stone *= 0.5;
      for (const s of state.settlers) s.mood = Math.max(0, s.mood - 20);
      return `Plus personne ne veut des jetons : les comptes étaient faux, les greniers à moitié vides. On ne se fait plus confiance, on n’échange plus rien.${lostLine(0, thin(state, 0.05))}`;
    },
    ending: 'On recommence à se faire crédit, prudemment.',
    prayer: 'Nos comptes ne valent plus rien, et nos greniers sont vides…',
    hint: 'De quoi manger et de quoi sourire, le temps que la confiance revienne.',
  },
  raid: {
    emoji: '⚔️',
    name: 'Pillards',
    days: 1,
    weight: (state) => (state.settlers.length >= 8 && dayNumber(state) >= 12 ? 2 : 0),
    start: (state, events) => {
      state.stock.food *= 0.4;
      state.stock.wood *= 0.7;
      state.stock.stone *= 0.7;
      wreck(state, 1, 0.3);
      let dead = 0;
      const most = Math.ceil(state.settlers.length / 4);
      for (const s of state.settlers.filter((o) => o.age >= ADULT_AGE && !o.elder)) {
        if (dead >= most || rand(state) >= 0.12) continue;
        perish(state, s, 'war', events);
        dead += 1;
      }
      for (const s of state.settlers) s.mood = Math.max(0, s.mood - 10);
      return `Des inconnus armés surgissent à l’aube, vident les greniers et repartent avant le jour.${lostLine(dead, thin(state, 0.1))}`;
    },
    ending: 'Les pillards ne sont pas revenus. On dort d’un œil.',
    prayer: 'Ils ont tout pris… et s’ils revenaient ?',
    hint: 'Refaire les réserves, et consoler ceux qui ont perdu quelqu’un.',
  },
  strife: {
    emoji: '🗡️',
    name: 'Guerre entre les siens',
    days: 1,
    weight: (state) => (state.settlers.length >= 10 && averageMood(state) < 45 ? 5 : 0),
    start: (state, events) => {
      const adults = state.settlers.filter((o) => o.age >= ADULT_AGE);
      const count = Math.min(adults.length - 1, Math.ceil(state.settlers.length / 6));
      for (let i = 0; i < count; i++) perish(state, adults.splice(randInt(state, adults.length), 1)[0] as Settler, 'strife', events);
      wreck(state, 1, 0.1);
      return `La colère couvait depuis trop longtemps : le village se déchire, voisins contre voisins.${lostLine(count, thin(state, 0.12))}`;
    },
    ending: 'Les armes sont posées. Personne n’ose se regarder en face.',
    prayer: 'Nous nous sommes battus entre nous… comment vivre ensemble après cela ?',
    hint: 'Un peuple heureux ne se déchire pas : veille à leur humeur.',
  },
};

export const CALAMITY_KINDS = Object.keys(CALAMITIES) as CalamityKind[];

/** Strikes now. Returns false when one is already under way or when it makes no sense here. */
export function startCalamity(state: GameState, kind: CalamityKind, events: GameEvent[]): boolean {
  const def = CALAMITIES[kind];
  if (state.doom.calamity || state.doom.fallen || def.weight(state) <= 0) return false;
  state.doom.calamity = { kind, started: state.time, until: state.time + def.days * DAY_LENGTH };
  state.doom.last = kind;
  const text = `${def.emoji} ${def.name} ! ${def.start(state, events)}`;
  pushLog(state, 'story', text, { what: 'trouble' });
  pushChat(state, 'system', text);
  chronicle(state, 'winter', `${def.name}. ${text.slice(text.indexOf('!') + 2)}`);
  events.push({ type: 'calamity', kind });
  return true;
}

function endCalamity(state: GameState): void {
  const calamity = state.doom.calamity;
  if (!calamity) return;
  const def = CALAMITIES[calamity.kind];
  state.doom.calamity = null;
  if (calamity.kind === 'plague') for (const s of state.settlers) s.sick = 0;
  pushLog(state, 'story', `${def.emoji} ${def.ending}`);
  const [min, max] = CALAMITY_GAP;
  state.doom.next = state.time + min + rand(state) * (max - min);
}

function drawCalamity(state: GameState, events: GameEvent[]): void {
  const kinds = CALAMITY_KINDS.filter((k) => k !== state.doom.last && CALAMITIES[k].weight(state) > 0);
  let total = 0;
  for (const k of kinds) total += CALAMITIES[k].weight(state);
  // One morning in three, when its time has come: nobody can tell the day.
  if (total <= 0 || rand(state) > 1 / 3) return;
  let roll = rand(state) * total;
  for (const k of kinds) {
    roll -= CALAMITIES[k].weight(state);
    if (roll < 0) {
      startCalamity(state, k, events);
      return;
    }
  }
}

/** What they cry out while a calamity lasts, and when some of them are close to death. */
export function doomPrayers(state: GameState): Prayer[] {
  const out: Prayer[] = [];
  const calamity = state.doom.calamity;
  if (calamity) out.push({ id: `doom_${calamity.kind}`, text: CALAMITIES[calamity.kind].prayer, hint: CALAMITIES[calamity.kind].hint });
  const weak = state.settlers.filter((s) => s.health < 40).map((s) => s.name);
  if (weak.length) {
    out.push({
      id: 'dying',
      text: `${weak.slice(0, 3).join(', ')}${weak.length > 3 ? ` et ${weak.length - 3} autres` : ''} ${weak.length > 1 ? 's’affaiblissent' : 's’affaiblit'} dangereusement…`,
      hint: 'Sans nourriture ni chaleur, ils vont mourir.',
    });
  }
  return out;
}

// --------------------------------------------------------------------- tick

function fall(state: GameState, cause: DeathCause, events: GameEvent[]): void {
  const doom = state.doom;
  const main = (Object.keys(doom.toll) as DeathCause[]).filter((c) => c !== 'alone').sort((a, b) => (doom.toll[b] ?? 0) - (doom.toll[a] ?? 0))[0] ?? cause;
  doom.fallen = { time: state.time, cause: main, days: dayNumber(state), peak: doom.best, name: peopleName(state) };
  doom.calamity = null;
  // Nobody is left to feed a fire, in the village or in the town around it.
  state.crowd = 0;
  for (const b of state.buildings) if (b.kind === 'campfire') b.fuel = 0;
  const text = `🕯️ Il n’y a plus personne. ${peopleName(state)} a vécu ${doom.fallen.days} jours, a compté jusqu’à ${souls(doom.best)}, et s’est éteint.`;
  pushLog(state, 'story', text);
  pushChat(state, 'system', text);
  note(state, 'fall', main, `Ce peuple s’est éteint au jour ${doom.fallen.days}, après avoir compté ${souls(doom.best)}. La plupart sont morts ${CAUSES[main].of}. ${lessonOf(state, main)}`, { peak: doom.best, record: runRecord(state) });
  events.push({ type: 'fallen' });
}

/** Once a simulated second, last of all: health, deaths, collapse, the end. */
export function tickDoom(state: GameState, events: GameEvent[]): void {
  const doom = state.doom;
  if (doom.fallen) return;
  // What may end the people strikes where it began. In a daughter village one only gets better: its neighbours never let it starve.
  if (state.town) {
    for (const s of state.settlers) if (s.hunger > 0 && !s.cold) s.health = Math.min(100, s.health + HEALING);
    return;
  }
  const calamity = doom.calamity;
  if (calamity && (state.time >= calamity.until || (calamity.kind === 'deepwinter' && seasonOf(state) !== 'winter'))) endCalamity(state);
  const spared = state.away || state.time < GRACE;
  const deep = doom.calamity?.kind === 'deepwinter';
  const plague = doom.calamity?.kind === 'plague';
  for (const s of [...state.settlers]) {
    const hunger = s.hunger <= 0 ? STARVING : 0;
    const cold = s.cold ? (deep ? DEEP_FREEZING : FREEZING) : 0;
    const fever = plague && s.sick > 0 ? PLAGUE : 0;
    const hurt = hunger + cold + fever;
    if (!hurt || spared) {
      if (!hurt) s.health = Math.min(100, s.health + HEALING);
      continue;
    }
    s.health -= hurt * (s.age < ADULT_AGE || s.elder ? FRAIL : 1);
    if (s.health <= 0) perish(state, s, hunger >= cold && hunger >= fever ? 'hunger' : cold >= fever ? 'cold' : 'sickness', events);
  }
  const pop = state.settlers.length;
  // Those who are not on screen count as well: a city was never forty people.
  doom.best = Math.max(doom.best, population(state));
  doom.peak = Math.max(doom.peak, pop);
  if (pop === 0) return fall(state, 'hunger', events);
  if (pop === 1 && !spared) {
    doom.alone += 1;
    if (doom.alone > ALONE) {
      perish(state, state.settlers[0] as Settler, 'alone', events);
      return fall(state, 'alone', events);
    }
  } else if (pop > 1) doom.alone = 0;
  if (doom.peak >= COLLAPSE_FROM && pop <= doom.peak / 2) {
    const worst = (Object.keys(doom.toll) as DeathCause[]).sort((a, b) => (doom.toll[b] ?? 0) - (doom.toll[a] ?? 0))[0] ?? 'hunger';
    const text = `📉 Effondrement : ils étaient ${doom.peak}, ils ne sont plus que ${pop}.`;
    pushLog(state, 'story', text, { what: 'trouble' });
    pushChat(state, 'system', text);
    chronicle(state, 'winter', `Le peuple s’effondre : de ${doom.peak} âmes, il n’en reste que ${pop}.`);
    note(state, 'collapse', worst, `Effondrement de ${doom.peak} à ${pop} habitants. ${lessonOf(state, worst)}`);
    doom.peak = pop;
  }
}

/** At first light: a famine keeps the land barren, and the world may think of a calamity. */
export function dawnDoom(state: GameState, events: GameEvent[]): void {
  const doom = state.doom;
  if (doom.fallen || state.town) return;
  if (doom.calamity?.kind === 'famine') barren(state);
  if (state.away || doom.calamity || state.time < doom.next) return;
  drawCalamity(state, events);
  if (!doom.calamity) doom.next = state.time + DAY_LENGTH * 0.5;
}
