import { EFFECTS, EFFECT_LABELS, FALLBACK_DIRECTIONS, type EffectKind } from './catalog';
import { advanceAxis, backboneIdea, isAxis } from './civ';
import { troubled } from './life';
import { childrenOf, keeper, milestone, of, parentsOf, partnerOf, remember, siblingsOf } from './people';
import { TOWN, deservedRank, formatPop, population, wantedShapes } from './ranks';
import {
  HAMLET_RADIUS,
  LOCAL_MAX_POP,
  PIONEER_GAP,
  SITES,
  addSettlement,
  backfillRealm,
  chooseTarget,
  crowded,
  fallbackPlace,
  homeParty,
  localDaughter,
  sendParty,
  siteOf,
  tickRealm,
  type Target,
} from './realm';
import { comeHome, emigrant } from './towns';
import { DAY_LENGTH, SEASONS, SEASON_IDS, seasonIndex, seasonOf, yearNumber } from './seasons';
import { ADULT_AGE, BUILDINGS, addIdeas, dayNumber, dayPhase, isNight, knows, pushChat, pushLog, say, stockCap, store } from './sim';
import type {
  Annal,
  AnnalKind,
  Building,
  Colony,
  Direction,
  DirectionKind,
  GameEvent,
  GameState,
  Monument,
  MonumentShape,
  Quest,
  Settler,
  Speciality,
  Tile,
} from './types';
import { findPath, idx, inBounds, tileAt, walkable } from './world';

/**
 * History: what the people undertake of their own, from the first day. They
 * lead (through the LLM, or the game's own lists when it stays silent):
 * inventions, but also buildings of their own
 * that are really built, customs, a chronicle they keep themselves, and a
 * daughter village.
 *
 * As everywhere else, the words are free and the rules are not: every shape,
 * effect and speciality comes from a closed list checked here, and nothing
 * waits for an LLM: `fallbackIdeas` leads a game without one through the same
 * things, in a sensible order.
 */

// ---------------------------------------------------------------- monuments

export interface MonumentDef {
  /** What the shape is, for the player. */
  label: string;
  emoji: string;
  /** What it may stand for, told to the LLM so it can pick the shape that fits its idea. */
  hint: string;
  wood: number;
  stone: number;
}

export const MONUMENTS: Record<MonumentShape, MonumentDef> = {
  tower: { label: 'Tour', emoji: '🗼', hint: 'tour, observatoire, phare, beffroi', wood: 14, stone: 34 },
  market: { label: 'Étal de marché', emoji: '🧺', hint: 'marché, étal, comptoir, auberge', wood: 26, stone: 8 },
  forge: { label: 'Atelier', emoji: '⚒️', hint: 'atelier, forge, four, moulin', wood: 20, stone: 24 },
  hall: { label: 'Grande halle', emoji: '🏛️', hint: 'grande halle, maison commune, palais, entrepôt', wood: 34, stone: 22 },
  library: { label: 'Maison des écrits', emoji: '📚', hint: 'bibliothèque, archives, école, maison des tablettes', wood: 18, stone: 30 },
  well: { label: 'Puits', emoji: '💧', hint: 'puits, fontaine, canal, citerne, bains', wood: 8, stone: 26 },
  pier: { label: 'Ponton', emoji: '⚓', hint: 'ponton, port, quai, chantier de barques (au bord de l’eau)', wood: 36, stone: 6 },
  statue: { label: 'Monument', emoji: '🗿', hint: 'statue, stèle, obélisque, mémorial', wood: 4, stone: 36 },
  garden: { label: 'Jardin', emoji: '🌷', hint: 'jardin, verger, parc, potager des simples', wood: 16, stone: 10 },
};

export const MONUMENT_SHAPES = Object.keys(MONUMENTS) as MonumentShape[];

/** The shape given to a building whose own was not understood: the one that best fits what it is good for. */
export const DEFAULT_SHAPE: Record<EffectKind, MonumentShape> = {
  food: 'well',
  work: 'forge',
  ideas: 'library',
  carry: 'market',
  mood: 'statue',
  storage: 'hall',
};

/** A building costs wood, stone and work on top of ideas, so it weighs more than a plain invention. */
export const MONUMENT_WEIGHT = 1.5;
/** Each one already standing makes the next a fifth dearer in wood and stone. */
const MONUMENT_DEARER = 0.2;
/** Never more than this share of what the village can keep: a price it could not save up for would block the site forever. */
const MONUMENT_MAX_SHARE = 0.8;

export const DIRECTION_KINDS: readonly DirectionKind[] = ['invention', 'building', 'custom', 'colony'];
/** Share of an invention's price in ideas: the plans of a building are the easy part, and a custom does half as much. */
const IDEA_SHARE: Record<DirectionKind, number> = { invention: 1, building: 0.6, custom: 0.5, colony: 1 };

export const isShape = (v: unknown): v is MonumentShape => typeof v === 'string' && v in MONUMENTS;
export const isSpeciality = (v: unknown): v is Speciality => typeof v === 'string' && v in SPECIALITIES;

/** Their own buildings, standing or still a site. */
export function monuments(state: GameState): Building[] {
  return state.buildings.filter((b) => b.kind === 'monument' && !!b.monument);
}

/** What a building of this shape costs today. */
export function monumentCost(state: GameState, shape: MonumentShape): { wood: number; stone: number } {
  const def = MONUMENTS[shape];
  const dearer = 1 + MONUMENT_DEARER * monuments(state).length;
  const most = Math.floor(stockCap(state) * MONUMENT_MAX_SHARE);
  return { wood: Math.min(most, Math.round(def.wood * dearer)), stone: Math.min(most, Math.round(def.stone * dearer)) };
}

/** The harbour, once it stands: boats leave from there. */
export function harbour(state: GameState): Building | null {
  return state.buildings.find((b) => b.monument?.shape === 'pier' && b.progress >= 1) ?? null;
}

const NEIGHBOURS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

const touchesWater = (state: GameState, x: number, y: number): boolean =>
  NEIGHBOURS.some(([dx, dy]) => tileAt(state, x + dx, y + dy)?.terrain === 'water');

/**
 * Where a building of this shape must stand, when it cannot stand just
 * anywhere: a pier goes on the nearest free shore. Null lets the village pick
 * a site as for any other building.
 */
export const monumentSite = (state: GameState, shape: MonumentShape): { x: number; y: number } | null => (shape === 'pier' ? shoreSite(state) : null);

/** The nearest free ground at the water's edge, away from what already stands there as long as there is shore enough. */
export function shoreSite(state: GameState): { x: number; y: number } | null {
  const free = (x: number, y: number, tile: Tile): boolean => !tile.node && tile.building === null && touchesWater(state, x, y) && !(x === state.camp.x && y === state.camp.y);
  const roomy = (x: number, y: number): boolean => !state.buildings.some((b) => Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) < 2);
  const path = findPath(state, state.camp.x, state.camp.y, (x, y, tile) => free(x, y, tile) && roomy(x, y)) ?? findPath(state, state.camp.x, state.camp.y, free);
  if (!path || !path.length) return null;
  const last = path[path.length - 1] as number;
  return { x: last % state.w, y: Math.floor(last / state.w) };
}

/** How much they have undertaken of their own: what the price of the next direction and the name of their age follow. */
export function historyWeight(state: GameState): number {
  let n = state.inventions.length + state.works.length + monuments(state).length;
  // A custom of their own is a smaller step than an invention; the creator's whispers are paid for otherwise.
  for (const c of state.customs) if (c.by !== 'creator') n += 0.5;
  if (state.realm.settlements.length || state.realm.parties.length || state.expedition) n += 1;
  return n;
}

/** True when something of theirs already bears this name (lower case). */
export function nameTaken(state: GameState, lower: string): boolean {
  const same = (name: string): boolean => name.toLowerCase() === lower;
  return (
    state.inventions.some((i) => same(i.name)) ||
    state.customs.some((c) => same(c.name)) ||
    state.works.some((w) => same(w.name)) ||
    state.buildings.some((b) => !!b.monument && same(b.monument.name)) ||
    state.realm.settlements.some((d) => same(d.name)) ||
    state.realm.parties.some((p) => same(p.name)) ||
    (!!state.expedition && same(state.expedition.name))
  );
}

/** What the simulation makes of a proposed direction: every field from a closed list, whatever was asked. */
export interface DirectionPlan {
  kind: DirectionKind;
  effect: EffectKind;
  shape?: MonumentShape;
  speciality?: Speciality;
  /** Share of an invention's price in ideas. */
  share: number;
}

/**
 * Checks a direction. An unknown kind is an invention, an unknown effect is
 * ideas, an unknown shape is the one that fits the effect; a colony asked for
 * when the village cannot found one is refused (null), so that the game's own
 * choice takes over.
 */
export function planDirection(state: GameState, idea: Direction): DirectionPlan | null {
  const effect: EffectKind = (EFFECTS as readonly unknown[]).includes(idea.effect) ? idea.effect : 'ideas';
  let kind: DirectionKind = DIRECTION_KINDS.includes(idea.kind as DirectionKind) ? (idea.kind as DirectionKind) : 'invention';
  // Whoever cannot raise a hut yet does not raise a tower: the idea is kept, as something they work out.
  if (kind === 'building' && !knows(state, 'shelter')) kind = 'invention';
  const share = IDEA_SHARE[kind];
  if (kind === 'building') {
    let shape = isShape(idea.shape) ? idea.shape : DEFAULT_SHAPE[effect];
    // No shore within reach: the idea is kept, in a shape that can stand in the village.
    if (shape === 'pier' && !monumentSite(state, 'pier')) shape = DEFAULT_SHAPE[effect];
    return { kind, effect, shape, share };
  }
  if (kind === 'colony') {
    if (!colonyReady(state)) return null;
    return { kind, effect: 'carry', speciality: isSpeciality(idea.speciality) ? idea.speciality : undefined, share };
  }
  return { kind, effect, share };
}

/** The journal line when they set out on a direction. */
export function announce(plan: DirectionPlan, name: string, desc: string, again = false): string {
  switch (plan.kind) {
    case 'building':
      return `Ils décident seuls de bâtir : ${name} (${MONUMENTS[plan.shape as MonumentShape].label.toLowerCase()}). ${desc}`;
    case 'custom':
      return `Une coutume se dessine parmi eux : ${name}. ${desc}`;
    case 'colony':
      return again ? `Ils rêvent d’envoyer des pionniers fonder ${name}. ${desc}` : `Ils rêvent d’un second village : ${name}. ${desc}`;
    default:
      return `Ils décident seuls de leur voie : ${name}. ${desc}`;
  }
}

/** A direction other than an invention has been thought through: what it now becomes. */
export function achieve(state: GameState, quest: Quest, events: GameEvent[]): void {
  const speaker = state.settlers[Math.floor(state.settlers.length / 2)] as Settler;
  if (quest.kind === 'building') {
    const shape = isShape(quest.shape) ? quest.shape : DEFAULT_SHAPE[quest.effect];
    state.works.push({ name: quest.name, desc: quest.desc, effect: quest.effect, by: quest.by, shape, requires: quest.requires, ...(quest.axis ? { axis: quest.axis } : {}) });
    pushLog(state, 'learn', `Les plans sont prêts : ${quest.name}. Reste à réunir le bois et la pierre, puis à bâtir.`);
    say(speaker, `${quest.name} ! Au travail, tout le monde !`, 6);
  } else if (quest.kind === 'custom') {
    state.customs.push({ name: quest.name, desc: quest.desc, effect: quest.effect, by: quest.by });
    pushLog(state, 'learn', `Une coutume est née parmi eux : ${quest.name} (${EFFECT_LABELS[quest.effect]}).`, { what: 'custom', who: [speaker.id] });
    chronicle(state, 'custom', `Le village adopte une coutume : ${quest.name}. ${quest.desc}`);
    advanceAxis(state, quest);
    remember(state, speaker, `A vu naître la coutume « ${quest.name} »`);
    say(speaker, `${quest.name} : désormais, c’est notre coutume !`, 6);
    for (const s of state.settlers) s.mood = Math.min(100, s.mood + 5);
  } else {
    state.expedition = {
      name: quest.name,
      desc: quest.desc,
      by: quest.by === 'llm' ? 'llm' : 'game',
      speciality: isSpeciality(quest.speciality) ? quest.speciality : null,
    };
    pushLog(state, 'learn', `C’est décidé : quelques-uns partiront fonder ${quest.name}, au premier beau matin, dès que les paniers seront pleins.`);
    say(speaker, state.realm.settlements.length ? `${quest.name}… des pionniers iront le fonder !` : `${quest.name}… nous y bâtirons un second village !`, 6);
  }
  events.push({ type: 'invent', name: quest.name });
  events.push({ type: 'sparkle', x: speaker.x, y: speaker.y });
}

/** The last stone is laid: the building gets its name, and starts doing what it is good for. */
export function inaugurate(state: GameState, b: Building, builder: Settler): void {
  const m = b.monument;
  if (!m) return;
  const def = MONUMENTS[m.shape];
  pushLog(state, 'build', `${def.emoji} Le village inaugure ${m.name} (${def.label.toLowerCase()}) : ${EFFECT_LABELS[m.effect]}.`, { what: 'build', who: [builder.id] });
  chronicle(state, 'monument', `Le village a bâti de ses mains ${m.name}. ${m.desc}`);
  advanceAxis(state, m);
  milestone(state, builder, `A posé la dernière pierre : ${m.name}`);
  for (const s of state.settlers) s.mood = Math.min(100, s.mood + 6);
}

// ------------------------------------------------------- the game's own way

/** How a game without an LLM alternates what it undertakes. It starts with an invention, and builds early. */
const FALLBACK_ORDER: readonly DirectionKind[] = ['invention', 'building', 'invention', 'custom', 'invention', 'building'];
/** Directions behind them before a second village is thought of. */
const COLONY_AFTER = 4;

type Proposal = Omit<Direction, 'by'>;

export const FALLBACK_WORKS: ReadonlyArray<Proposal & { shape: MonumentShape }> = [
  { name: 'Grand puits', desc: 'Une eau fraîche au cœur du village, et des rigoles jusqu’aux champs.', effect: 'food', shape: 'well' },
  { name: 'Maison des archives', desc: 'Les tablettes du village y dorment à l’abri, rangées saison par saison.', effect: 'ideas', shape: 'library' },
  { name: 'Étal du marché', desc: 'Chacun y apporte ce qu’il a en trop et repart avec ce qui lui manque.', effect: 'carry', shape: 'market' },
  { name: 'Atelier du fondeur', desc: 'On y coule le métal et on y répare tous les outils.', effect: 'work', shape: 'forge' },
  { name: 'Ponton des barques', desc: 'Des planches sur l’eau, où accostent les barques chargées de poisson.', effect: 'food', shape: 'pier' },
  { name: 'Grande halle', desc: 'Un toit immense pour les réserves, les fêtes et les jours de pluie.', effect: 'storage', shape: 'hall' },
  { name: 'Pierre des fondateurs', desc: 'Deux silhouettes sculptées : les premiers à avoir ouvert les yeux.', effect: 'mood', shape: 'statue' },
  { name: 'Tour des étoiles', desc: 'De là-haut, on compte les astres et on voit venir le mauvais temps.', effect: 'ideas', shape: 'tower' },
  { name: 'Jardin des simples', desc: 'Des plantes qui soignent et sentent bon, où l’on vient souffler un peu.', effect: 'mood', shape: 'garden' },
];

export const FALLBACK_CUSTOMS: ReadonlyArray<Proposal> = [
  { name: 'Fête des moissons', desc: 'Quand les greniers sont pleins, tout le village danse jusqu’au matin.', effect: 'mood' },
  { name: 'Conseil des anciens', desc: 'Les cheveux blancs se réunissent pour démêler les disputes.', effect: 'ideas' },
  { name: 'Jour du troc', desc: 'Tous les sept jours, on échange ce qu’on a fait de ses mains.', effect: 'carry' },
  { name: 'Corvée partagée', desc: 'Chacun donne une journée aux travaux de tous.', effect: 'work' },
  { name: 'Part du grenier', desc: 'Un dixième de chaque récolte va aux réserves communes.', effect: 'storage' },
  { name: 'Repas des voisins', desc: 'On ne mange jamais seul : chaque repas se partage.', effect: 'food' },
  { name: 'Veillée des récits', desc: 'Chaque soir de pleine lune, les plus vieux racontent et les petits écoutent.', effect: 'mood' },
  { name: 'Leçon du matin', desc: 'Avant le travail, les enfants tracent leurs signes dans le sable.', effect: 'ideas' },
];

export const FALLBACK_COLONIES: ReadonlyArray<{ name: string; desc: string }> = [
  { name: 'Val-Fleuri', desc: 'Quelques familles s’installent là où la terre est encore neuve.' },
  { name: 'Petite-Rive', desc: 'Un hameau au bout de l’île, pour que le peuple ne tienne plus dans un seul village.' },
  { name: 'Bois-Joli', desc: 'Une clairière lointaine, que les plus jeunes rêvaient d’habiter.' },
  { name: 'Les Deux-Sources', desc: 'Un second foyer pour le peuple, à une journée de marche.' },
];

/**
 * What the people undertake next when nobody leads: candidates, best first.
 * The caller takes the first one the rules accept; the last ones are plain
 * inventions, which can always be accepted.
 */
export function fallbackIdeas(state: GameState): Direction[] {
  const taken = (name: string): boolean => nameTaken(state, name.toLowerCase());
  /** The first entry of a list not used yet; once all are, the list starts again as « … (2) », « … (3) ». */
  const fresh = <T extends { name: string }>(list: readonly T[]): T | null => {
    for (let round = 1; round <= 60; round++) {
      for (const item of list) {
        const name = round > 1 ? `${item.name} (${round})` : item.name;
        if (!taken(name)) return { ...item, name };
      }
    }
    return null;
  };
  const out: Direction[] = [];
  const add = (idea: Proposal | null, kind: DirectionKind): void => {
    if (idea) out.push({ ...idea, kind, by: 'game' });
  };
  const done = Math.floor(historyWeight(state));
  // The game's own list only dreams up the first daughter village: afterwards pioneers leave by themselves when the place is cramped.
  if (done >= COLONY_AFTER && !state.realm.settlements.length && colonyReady(state)) {
    const pool = FALLBACK_COLONIES.filter((c) => !taken(c.name));
    const place = (pool.length ? pool : FALLBACK_COLONIES)[Math.abs(state.seed) % (pool.length || FALLBACK_COLONIES.length)];
    if (place) add({ ...place, effect: 'carry' }, 'colony');
  }
  const kind = FALLBACK_ORDER[done % FALLBACK_ORDER.length] as DirectionKind;
  // Plans pile up when wood and stone are short: they think of something else meanwhile.
  if (kind === 'building' && state.works.length < 2) {
    const shore = !!monumentSite(state, 'pier');
    // What the next rank asks for comes first: a council thinks of its market before its statue.
    const wanted = wantedShapes(state);
    const useful = FALLBACK_WORKS.filter((w) => wanted.includes(w.shape));
    if (useful.length) add(fresh(useful), 'building');
    add(fresh(FALLBACK_WORKS.filter((w) => w.shape !== 'pier' || shore)), 'building');
  } else if (kind === 'custom') {
    add(fresh(FALLBACK_CUSTOMS), 'custom');
  }
  // Left to themselves they follow the record, one axis after the other; the old list is what remains once it is exhausted.
  const stage = backboneIdea(state);
  if (stage) add(taken(stage.name) ? null : stage, 'invention');
  add(fresh(FALLBACK_DIRECTIONS), 'invention');
  // Whatever names are in the way, there is always something left to look for.
  add({ name: `Voie nouvelle n° ${state.nextId}`, desc: 'Ils cherchent, sans trop savoir quoi encore.', effect: 'ideas' }, 'invention');
  return out;
}

// ------------------------------------------------------------- the chronicle

/** Entries kept: the oldest fade, as on any clay tablet. */
export const CHRONICLE_MAX = 60;
const FACT_LENGTH = 220;
const ANNAL_LENGTH = 240;
/** Times an entry may be handed to the LLM before its plain fact is left as it is. */
const ANNAL_TRIES = 2;

/** The ages of their history, by what they have undertaken of their own. */
export const HISTORY_AGES: ReadonlyArray<{ from: number; name: string }> = [
  { from: 0, name: 'le temps des commencements' },
  { from: 3, name: 'l’âge des inventeurs' },
  { from: 7, name: 'l’âge des bâtisseurs' },
  { from: 12, name: 'l’âge des cités' },
  { from: 18, name: 'l’âge des routes et des voiles' },
  { from: 26, name: 'l’âge d’or' },
];

const tidy = (text: string, max: number): string => {
  const line = text.trim().replace(/\s+/g, ' ');
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};

/** The first line of their annals says when they began. */
function openAnnals(state: GameState): void {
  if (state.chronicle.length || !knows(state, 'writing')) return;
  const opening = `${state.people?.name ?? 'Le peuple'} sait écrire. Ce jour-là commencent ses annales, pour que rien ne se perde plus.`;
  state.chronicle.push({ id: state.nextId++, time: state.time, kind: 'age', fact: tidy(opening, FACT_LENGTH) });
}

/** Adds a line to their annals. Keeping annals is what writing is for: nothing is written before they can write. */
export function chronicle(state: GameState, kind: AnnalKind, fact: string): void {
  // The annals are those of the people: a daughter village keeps its own journal.
  if (state.town || !knows(state, 'writing')) return;
  state.chronicle.push({ id: state.nextId++, time: state.time, kind, fact: tidy(fact, FACT_LENGTH) });
  if (state.chronicle.length > CHRONICLE_MAX) state.chronicle.splice(0, state.chronicle.length - CHRONICLE_MAX);
}

/** « An 2, automne, jour 23 » : the date written in front of an entry. */
export function annalDate(time: number): string {
  const at = { time };
  return `An ${yearNumber(at)}, ${SEASONS[seasonOf(at)].name.toLowerCase()}, jour ${Math.floor(time / DAY_LENGTH) + 1}`;
}

/** The newest entries still waiting to be told in the people's own voice. */
export function pendingAnnals(state: GameState, max: number): Annal[] {
  return state.chronicle.filter((a) => !a.text && (a.tries ?? 0) < ANNAL_TRIES).slice(-Math.max(0, max));
}

/** Notes that a rewriting was asked for these entries: one that never comes back is not asked for ever after. */
export function attemptAnnals(state: GameState, ids: readonly number[]): void {
  for (const a of state.chronicle) if (ids.includes(a.id)) a.tries = (a.tries ?? 0) + 1;
}

/**
 * Keeps the people's own words for an entry. The text is the LLM's, so it is
 * cleaned and cut here; the fact stays underneath whatever it says.
 */
export function inscribe(state: GameState, id: number, text: string): boolean {
  const annal = state.chronicle.find((a) => a.id === id);
  if (!annal || annal.text || typeof text !== 'string') return false;
  const clean = tidy(text.replace(/[\u0000-\u001f]/g, ' '), ANNAL_LENGTH);
  if (clean.length < 8) return false;
  annal.text = clean;
  return true;
}

const eraOf = (weight: number): number => {
  let era = 0;
  HISTORY_AGES.forEach((age, i) => {
    if (weight >= age.from) era = i;
  });
  return era;
};

/**
 * True while winter is really biting: the store all but empty, a quarter of
 * the village with an empty stomach, or a great frost that finds someone
 * shivering. An ordinary winter, lived on full granaries, is not worth a line.
 */
export function hardTimes(state: GameState): boolean {
  const pop = state.settlers.length;
  if (state.stock.food < pop * 0.5) return true;
  if (state.happening?.kind === 'frost' && state.settlers.some((s) => s.cold)) return true;
  return state.settlers.filter((s) => s.hunger < 15).length >= Math.max(1, pop / 4);
}

// ------------------------------------------------------ the daughter village

export const SPECIALITIES: Record<Speciality, { label: string; emoji: string; gift: string }> = {
  fishers: { label: 'village de pêche', emoji: '🐟', gift: 'du poisson séché' },
  farmers: { label: 'village des moissons', emoji: '🌾', gift: 'des sacs de grain' },
  woodcutters: { label: 'village des bois', emoji: '🪵', gift: 'de belles bûches' },
  quarriers: { label: 'village des carrières', emoji: '🪨', gift: 'de la pierre taillée' },
  artisans: { label: 'village d’artisans', emoji: '🏺', gift: 'de jolies choses faites main' },
  scholars: { label: 'village des tablettes', emoji: '📜', gift: 'des tablettes pleines d’idées' },
};

export const SPECIALITY_IDS = Object.keys(SPECIALITIES) as Speciality[];

/** A village this large starts to feel cramped: half of what the island can hold. */
export const COLONY_MIN_POP = 26;
/** The mother village never shows fewer people than this because of a departure. */
export const COLONY_FLOOR = 22;
/** Those who leave: four at most, three at least. */
export const COLONY_FOUNDERS = 4;
const COLONY_FOUNDERS_MIN = 3;
/** What the pioneers take with them. */
export const COLONY_PROVISIONS = { food: 24, wood: 16, stone: 8 } as const;
/** Food per head the mother village keeps for itself before giving any away. */
const COLONY_KEEP_FOOD = 4;
/** The daughter village of the home island is far enough to be another place. */
const COLONY_DISTANCE = 11;
/** What an open tile around a site is worth against a tile of distance: a far end with room is preferred to a farther spit of sand. */
const ROOM_WEIGHT = 0.12;
export const COLONY_MAX_POP = LOCAL_MAX_POP;
/** When pioneers leave by themselves (nobody decided it), the faces on screen get time to come back: twice the usual wait, and a fuller village. */
const URGE_GAP = 2 * PIONEER_GAP;
const URGE_MIN_POP = 30;
/** Share of the unseen crowd that follows the visible pioneers, and of a town that leaves as plain numbers. */
const FOLLOWERS_SHARE = 0.05;
const ABSTRACT_SHARE = 0.02;
const ABSTRACT_MIN = 20;
const ABSTRACT_MAX = 5000;
/** The day of a caravan, as phases of the day: it leaves in the morning and is back well before dusk. */
export const TRADE_LEAVES = 0.1;
export const TRADE_ARRIVES = 0.3;
export const TRADE_RETURNS = 0.36;
export const TRADE_BACK = 0.56;
/** What a caravan brings back: a little more as the daughter grows, never more than this. */
const TRADE_BASE = 6;
const TRADE_PER_HEAD = 0.75;
export const TRADE_MAX = 16;
/** What all routes together may bring the home village in a day, however many daughters there are: three full caravans. */
export const TRADE_DAY_MAX = 48;

/**
 * Breadth-first search over the tiles `open` accepts. Returns for each tile
 * the one it was reached from (-1 for the starts), or -2 where it never went.
 */
function flood(state: GameState, starts: readonly number[], open: (tile: Tile) => boolean): Int32Array {
  const from = new Int32Array(state.w * state.h).fill(-2);
  const queue: number[] = [];
  for (const s of starts) {
    if (from[s] !== -2) continue;
    from[s] = -1;
    queue.push(s);
  }
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head] as number;
    const x = cur % state.w;
    const y = (cur - x) / state.w;
    for (const [dx, dy] of NEIGHBOURS) {
      if (!inBounds(state, x + dx, y + dy)) continue;
      const ni = idx(state, x + dx, y + dy);
      if (from[ni] !== -2 || !open(state.tiles[ni] as Tile)) continue;
      from[ni] = cur;
      queue.push(ni);
    }
  }
  return from;
}

function trail(from: Int32Array, end: number): number[] {
  const path: number[] = [];
  for (let at = end; at >= 0; at = from[at] as number) path.push(at);
  return path.reverse();
}

const waterAround = (state: GameState, x: number, y: number): number[] =>
  NEIGHBOURS.filter(([dx, dy]) => tileAt(state, x + dx, y + dy)?.terrain === 'water').map(([dx, dy]) => idx(state, x + dx, y + dy));

export interface ColonySite {
  x: number;
  y: number;
  overseas: boolean;
  route: number[];
}

/**
 * Where a daughter village could be founded: as far from the camp as the
 * island allows, on a spot with room around it. With a harbour, a shore the
 * boats can reach is preferred, best of all one no path leads to.
 */
export function colonySite(state: GameState): ColonySite | null {
  const camp = idx(state, state.camp.x, state.camp.y);
  const byLand = flood(state, [camp], walkable);
  const port = harbour(state);
  const bySea = port ? flood(state, waterAround(state, port.x, port.y), (tile) => tile.terrain === 'water') : null;
  let best: ColonySite | null = null;
  let bestScore = -1;
  for (let y = 1; y < state.h - 1; y++) {
    for (let x = 1; x < state.w - 1; x++) {
      const tile = state.tiles[idx(state, x, y)] as Tile;
      if (!walkable(tile) || tile.building !== null) continue;
      const far = Math.hypot(x - state.camp.x, y - state.camp.y);
      if (far < COLONY_DISTANCE) continue;
      // Room for a few roofs: mostly land around, and nothing built there yet.
      let land = 0;
      let clear = true;
      // And, further out, room for the small village it will become.
      let room = 0;
      for (let dy = -HAMLET_RADIUS; dy <= HAMLET_RADIUS; dy++) {
        for (let dx = -HAMLET_RADIUS; dx <= HAMLET_RADIUS; dx++) {
          const near = tileAt(state, x + dx, y + dy);
          if (near && walkable(near) && near.building === null) room++;
        }
      }
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const near = state.tiles[idx(state, x + dx, y + dy)] as Tile;
          if (walkable(near)) land++;
          if (near.building !== null) clear = false;
        }
      }
      if (!clear) continue;
      const i = idx(state, x, y);
      const walk = byLand[i] !== -2;
      const dock = bySea ? waterAround(state, x, y).find((w) => bySea[w] !== -2) : undefined;
      const grass = tile.terrain === 'grass' ? 2 : 0;
      if (bySea && dock !== undefined && land >= 4) {
        const score = 1000 + far + grass + room * ROOM_WEIGHT + (walk ? 0 : 100);
        if (score > bestScore) {
          bestScore = score;
          best = { x, y, overseas: true, route: trail(bySea, dock) };
        }
      } else if (walk && land >= 6) {
        const score = far + grass + room * ROOM_WEIGHT;
        if (score > bestScore) {
          bestScore = score;
          best = { x, y, overseas: false, route: trail(byLand, i) };
        }
      }
    }
  }
  return best;
}

/** What a place lends itself to, when nobody chose: the sea, the forest, the rocks, or else the fields. */
function siteSpeciality(state: GameState, site: ColonySite): Speciality {
  let water = 0;
  let trees = 0;
  let rocks = 0;
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const tile = tileAt(state, site.x + dx, site.y + dy);
      if (!tile) continue;
      if (tile.terrain === 'water') water++;
      else if (tile.node?.kind === 'tree') trees++;
      else if (tile.node?.kind === 'rock') rocks++;
    }
  }
  if (rocks >= 3) return 'quarriers';
  if (trees >= 10) return 'woodcutters';
  if (site.overseas || water >= 14) return 'fishers';
  return 'farmers';
}

/**
 * Those who would leave: young adults in good health, couples together.
 * Never an elder, the voice of the sanctuary, someone with a cold, nor the
 * parent of a child who still needs them.
 */
export function colonists(state: GameState): Settler[] {
  const voice = keeper(state);
  const free = (s: Settler): boolean =>
    s.age >= ADULT_AGE && !s.elder && s.sick <= 0 && s !== voice && !childrenOf(state, s).some((c) => c.age < ADULT_AGE);
  const out: Settler[] = [];
  const young = state.settlers.filter(free).sort((a, b) => a.age - b.age || a.id - b.id);
  for (const s of young) {
    if (out.length >= COLONY_FOUNDERS) break;
    if (out.includes(s)) continue;
    const partner = partnerOf(state, s);
    if (!partner) out.push(s);
    else if (free(partner) && !out.includes(partner) && out.length + 2 <= COLONY_FOUNDERS) out.push(s, partner);
  }
  return out;
}

const ableAdult = (s: Settler): boolean => s.age >= ADULT_AGE && !s.elder && s.sick <= 0;

/** True when the village left behind would still be large and have hands enough. */
function leavesEnough(state: GameState, leaving: readonly Settler[]): boolean {
  const staying = state.settlers.filter((s) => !leaving.includes(s));
  if (staying.length < COLONY_FLOOR) return false;
  return staying.filter(ableAdult).length >= Math.max(6, Math.ceil(staying.length / 3));
}

/** From a town on, the home settlement is too large for a departure to be a few faces: pioneers leave as numbers, with a line in the journal. */
const leavesAsNumbers = (state: GameState): boolean => state.rank >= TOWN;

/** Where the next pioneers of the home village would go: the far end of their own island first, then the wider world. */
function destination(state: GameState): { local: ColonySite } | { far: Target } | null {
  // The creator's word about where to go is about the wider world: it skips the island.
  // And once a hamlet has become part of the village, the island is one place: the next ones cross the water.
  if (!localDaughter(state) && !state.realm.quarters.length && !state.realm.wish) {
    const site = colonySite(state);
    if (site) return { local: site };
  }
  const far = chooseTarget(state, 0, state.realm.wish);
  return far ? { far } : null;
}

/**
 * True when pioneers may be decided upon: they are many, they can
 * keep stores, the last ones left long enough ago, and there are both people
 * free to go and somewhere to go.
 */
export function colonyReady(state: GameState): boolean {
  if (state.expedition || homeParty(state)) return false;
  if (state.time - state.realm.lastDeparture < PIONEER_GAP) return false;
  if (state.settlers.length < COLONY_MIN_POP) return false;
  if (state.stock.food < state.settlers.length * COLONY_KEEP_FOOD) return false;
  if (!leavesAsNumbers(state)) {
    const leaving = colonists(state);
    if (leaving.length < COLONY_FOUNDERS_MIN || !leavesEnough(state, leaving)) return false;
  }
  return !!destination(state);
}

/** True when the home village, left to itself, decides that some must go: it is cramped, and everything allows it. */
export function pioneerUrge(state: GameState): boolean {
  if (state.expedition || !crowded(state)) return false;
  if (!leavesAsNumbers(state) && (state.settlers.length < URGE_MIN_POP || state.time - state.realm.lastDeparture < URGE_GAP)) return false;
  return colonyReady(state);
}

export type FoundingBlock = 'none' | 'away' | 'hour' | 'winter' | 'troubled' | 'stores' | 'people' | 'site';

/**
 * Why the pioneers do not set off right now; null when they may. Kept apart
 * from the departure itself so that each guard can be tested on its own.
 */
export function foundingBlock(state: GameState): FoundingBlock | null {
  if (!state.expedition) return 'none';
  const numbers = leavesAsNumbers(state);
  // Nobody the creator knows leaves the village while they are away: they wait to wave goodbye together.
  if (state.away && !numbers) return 'away';
  // They set off in the morning, with the whole day ahead.
  if (isNight(state) || dayPhase(state) > 0.4) return 'hour';
  if (seasonOf(state) === 'winter') return 'winter';
  if (troubled(state)) return 'troubled';
  const pop = state.settlers.length;
  if (
    state.stock.food < pop * COLONY_KEEP_FOOD + COLONY_PROVISIONS.food ||
    state.stock.wood < COLONY_PROVISIONS.wood ||
    state.stock.stone < COLONY_PROVISIONS.stone
  ) {
    return 'stores';
  }
  if (!numbers) {
    const leaving = colonists(state);
    if (leaving.length < COLONY_FOUNDERS_MIN || !leavesEnough(state, leaving)) return 'people';
  }
  return destination(state) ? null : 'site';
}

/** While a departure is decided, the village also saves up what the pioneers will take along. */
export function provision(state: GameState): void {
  if (!state.expedition) return;
  state.plan.wood += COLONY_PROVISIONS.wood;
  state.plan.stone += COLONY_PROVISIONS.stone;
}

const listNames = (names: readonly string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : (names[0] as string));

/** The tiles the pioneers walk through before they are out of sight: to the pier when they sail, else to the nearest shore, where their rafts wait. */
function wayOut(state: GameState, bySea: boolean): number[] {
  const port = bySea ? harbour(state) : null;
  const start = idx(state, state.camp.x, state.camp.y);
  const path = port
    ? findPath(state, state.camp.x, state.camp.y, (x, y) => x === port.x && y === port.y)
    : findPath(state, state.camp.x, state.camp.y, (x, y, tile) => walkable(tile) && Math.hypot(x - state.camp.x, y - state.camp.y) > 6 && touchesWater(state, x, y));
  return [start, ...(path ?? [])];
}

/**
 * The pioneers set off, if every guard allows it this morning. The first ones
 * found a hamlet at the far end of the home island, at once; later ones take
 * the road (or the sea) to a site of the wider world. Returns true when they left.
 */
export function foundColony(state: GameState, events: GameEvent[]): boolean {
  const plan = state.expedition;
  if (!plan || foundingBlock(state) !== null) return false;
  const dest = destination(state);
  if (!dest) return false;
  const numbers = leavesAsNumbers(state);
  const leaving = numbers ? [] : colonists(state);
  // Family is looked up while they are still among the others.
  const kin = new Map<Settler, string>();
  for (const s of leaving) {
    for (const o of [...parentsOf(state, s), ...siblingsOf(state, s), ...childrenOf(state, s)]) {
      if (!leaving.includes(o) && !kin.has(o)) kin.set(o, s.name);
    }
  }
  // Behind the faces the creator knows, others follow: a share of the unseen crowd.
  const all = population(state);
  const crowd = Math.floor(state.crowd);
  const followers = numbers ? Math.min(crowd, Math.max(ABSTRACT_MIN, Math.min(ABSTRACT_MAX, Math.round(all * ABSTRACT_SHARE)))) : Math.min(crowd, Math.round(crowd * FOLLOWERS_SHARE));
  const walkers = leaving.map((s) => ({ name: s.name, look: s.look }));
  // They are not forgotten: whoever visits the place they settle in finds them there.
  const folk = leaving.map((s) => emigrant(state, s));
  state.settlers = state.settlers.filter((s) => !leaving.includes(s));
  state.crowd -= followers;
  state.stock.food -= COLONY_PROVISIONS.food;
  state.stock.wood -= COLONY_PROVISIONS.wood;
  state.stock.stone -= COLONY_PROVISIONS.stone;
  state.expedition = null;
  state.realm.lastDeparture = state.time;
  const names = leaving.map((s) => s.name);
  const size = leaving.length + followers;
  const who = names.length ? `${listNames(names)}${followers ? ` et ${formatPop(followers)} autres` : ''}` : `${formatPop(size)} pionniers`;
  const verb = names.length === 1 && !followers ? 'quitte' : 'quittent';
  const close = [...kin.keys()][0] ?? state.settlers[0];

  if ('local' in dest) {
    const site = dest.local;
    // A clearing for the first roofs.
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tile = tileAt(state, site.x + dx, site.y + dy);
        if (tile) tile.node = null;
      }
    }
    const speciality = plan.speciality ?? siteSpeciality(state, site);
    const pool = FALLBACK_COLONIES.filter((c) => !nameTaken(state, c.name.toLowerCase()));
    const own = pool[Math.abs(state.seed) % (pool.length || 1)];
    const colony = addSettlement(state, {
      site: state.realm.home,
      name: plan.name || own?.name || fallbackPlace(state, 'plain'),
      desc: plan.desc || (plan.name ? '' : (own?.desc ?? '')),
      by: plan.by,
      founded: state.time,
      founders: names,
      ...(folk.length ? { folk } : {}),
      parent: 0,
      pop: Math.min(LOCAL_MAX_POP, size * (plan.blessed ? 1.5 : 1)),
      speciality,
      overseas: site.overseas,
      local: { x: site.x, y: site.y, route: site.route },
      blessed: !!plan.blessed,
    });
    const way = site.overseas ? 'par la mer, depuis le ponton' : 'par le sentier';
    const text =
      `${who} ${verb} le village ${way}, les bras chargés de provisions, pour fonder ${colony.name} : un ${SPECIALITIES[speciality].label}. ` +
      'On s’embrasse, on se promet des nouvelles : une caravane fera bientôt l’aller-retour.';
    pushLog(state, 'story', `🏘️ ${text}`, { what: 'colony' });
    pushChat(state, 'system', text);
    chronicle(state, 'colony', `${who} ont fondé ${colony.name}, ${SPECIALITIES[speciality].label}, ${site.overseas ? 'de l’autre côté de l’eau' : 'à l’autre bout de l’île'}. ${colony.desc}`);
    for (const [o, name] of kin) milestone(state, o, `${name}, de sa famille, est parti·e fonder ${colony.name}`);
    for (const s of state.settlers) s.mood = Math.min(100, s.mood + 3);
    if (close) say(close, `Bonne route ! Donnez des nouvelles ${of(colony.name)} !`, 6);
    events.push({ type: 'departure', walkers, route: site.overseas ? wayOut(state, true) : site.route, bySea: site.overseas });
    events.push({ type: 'colony', name: colony.name });
    events.push({ type: 'sparkle', x: state.camp.x, y: state.camp.y });
    return true;
  }

  const target = dest.far;
  const kind = SITES[siteOf(state, target.site).kind];
  const joined = target.join !== null ? state.realm.settlements.find((d) => d.id === target.join) : undefined;
  sendParty(state, 0, target, { size, founders: names, folk, blessed: !!plan.blessed, name: plan.name, desc: plan.desc, by: plan.by, speciality: plan.speciality });
  state.realm.wish = null;
  const way = target.bySea ? 'en barque, depuis le ponton' : 'en radeau, par le détroit';
  const goal = joined ? `prêter main-forte à ${joined.name}` : `fonder ${plan.name || 'un nouveau foyer'} ${kind.toward}`;
  const text = numbers
    ? `🎒 ${who} ${verb} ${state.people?.name ?? 'la ville'} ${way} pour ${goal}.`
    : `🎒 ${who} ${verb} le village ${way}, les bras chargés de provisions, pour ${goal}. On s’embrasse longuement au bord de l’eau : la route est longue, mais ils donneront des nouvelles.`;
  pushLog(state, 'story', text, { what: 'voyage' });
  chronicle(state, 'pioneers', `${who} ${names.length ? 'sont partis' : 'sont partis de la ville'} ${kind.toward} pour ${goal}.`);
  if (numbers) return true;
  pushChat(state, 'system', text);
  for (const [o, name] of kin) milestone(state, o, `${name}, de sa famille, est parti·e en pionnier ${kind.toward}`);
  for (const s of state.settlers) s.mood = Math.min(100, s.mood + 3);
  if (close) say(close, 'Bonne route ! Revenez nous raconter !', 6);
  events.push({ type: 'departure', walkers, route: wayOut(state, target.bySea), bySea: target.bySea });
  events.push({ type: 'sparkle', x: state.camp.x, y: state.camp.y });
  return true;
}

// ------------------------------------------- the hamlet of the home island

/** Where the hamlet's roofs stand around its hearth when the ground allows, in the order they are built; and its fields, further out. */
const HAMLET_HOMES: ReadonlyArray<readonly [number, number]> = [[-2, 0], [0, -2], [2, 0], [0, 2], [-2, -2], [2, 2]];
const HAMLET_FIELDS: ReadonlyArray<readonly [number, number]> = [[3, -3], [-3, 3], [2, -3], [-3, 2], [3, -2], [-2, 3]];
const HAMLET_MAX_HOMES = 6;
const HAMLET_MAX_FIELDS = 5;
/** Every spot of the hamlet's ground but its square, the planned ones first, then the others from the hearth outward. */
const hamletSpots = (first: ReadonlyArray<readonly [number, number]>): Array<readonly [number, number]> => {
  const rest: Array<readonly [number, number]> = [];
  for (let dy = -HAMLET_RADIUS; dy <= HAMLET_RADIUS; dy++) {
    for (let dx = -HAMLET_RADIUS; dx <= HAMLET_RADIUS; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= 2 && !first.some(([x, y]) => x === dx && y === dy)) rest.push([dx, dy]);
    }
  }
  const far = ([x, y]: readonly [number, number]): number => Math.max(Math.abs(x), Math.abs(y)) * 10 + Math.abs(x) + Math.abs(y);
  return [...first, ...rest.sort((p, q) => far(p) - far(q))];
};
const HOME_SPOTS = hamletSpots(HAMLET_HOMES);
const FIELD_SPOTS = hamletSpots(HAMLET_FIELDS);

export interface HamletPlots {
  homes: Array<{ x: number; y: number }>;
  fields: Array<{ x: number; y: number }>;
}

/**
 * What the hamlet of the home island has built so far: a roof for every three
 * or four heads, a field for every four. Nothing of it is simulated: it
 * derives from the headcount and from the ground, so the view can draw a real
 * small village and the merging knows which roofs to hand over.
 *
 * The whole plan is laid out first, whatever the headcount, so that a roof
 * never moves as the hamlet grows: roofs never touch, and no field lies
 * straight behind or in front of a door. On a narrow shore the plan bends to
 * the land there is.
 */
export function hamletPlots(state: GameState, colony: Colony): HamletPlots {
  const at = colony.local;
  if (!at) return { homes: [], fields: [] };
  const open = (dx: number, dy: number): boolean => {
    const tile = tileAt(state, at.x + dx, at.y + dy);
    return !!tile && tile.terrain !== 'water' && tile.building === null;
  };
  const homes: Array<readonly [number, number]> = [];
  for (const [dx, dy] of HOME_SPOTS) {
    if (homes.length >= HAMLET_MAX_HOMES) break;
    if (open(dx, dy) && !homes.some(([x, y]) => Math.abs(x - dx) <= 1 && Math.abs(y - dy) <= 1)) homes.push([dx, dy]);
  }
  // Fields keep clear of the roofs where they can; where the land is short, they only stay out of the doorways.
  const fields: Array<readonly [number, number]> = [];
  for (const apart of [true, false]) {
    for (const [dx, dy] of FIELD_SPOTS) {
      if (fields.length >= HAMLET_MAX_FIELDS) break;
      if (!open(dx, dy) || fields.some(([x, y]) => x === dx && y === dy)) continue;
      const near = homes.some(([x, y]) => Math.abs(x - dx) <= 1 && Math.abs(y - dy) <= 1 && (apart || x - dx === y - dy));
      if (!near) fields.push([dx, dy]);
    }
  }
  const pop = Math.floor(colony.pop);
  const place = ([dx, dy]: readonly [number, number]): { x: number; y: number } => ({ x: at.x + dx, y: at.y + dy });
  return { homes: homes.slice(0, 2 + Math.floor(pop / 3.5)).map(place), fields: fields.slice(0, 1 + Math.floor(pop / 4)).map(place) };
}

/** The home village stands at the hamlet's door when one of its roofs is this close to the hamlet's hearth, in tiles. */
export const MERGE_REACH = HAMLET_RADIUS + 4;
/** A hamlet is left to itself for a while before anything of the kind is thought of. */
export const MERGE_MIN_AGE = 8 * DAY_LENGTH;
/** How long they must have been neighbours before they are one village. */
export const MERGE_AFTER = 3 * DAY_LENGTH;

/** True when the home village has grown up to the hamlet: somewhere people of its own live, within reach of the hamlet's hearth. A field, a well or a pier is only a neighbour's. */
export function hamletNeighbours(state: GameState, colony: Colony): boolean {
  const at = colony.local;
  if (!at) return false;
  return state.buildings.some((b) => b.progress >= 1 && BUILDINGS[b.kind].housing > 0 && Math.max(Math.abs(b.x - at.x), Math.abs(b.y - at.y)) <= MERGE_REACH);
}

/** The hamlet and the village become one: its roofs and fields are now buildings of the village, its people are of the village. */
export function mergeHamlet(state: GameState, colony: Colony, events: GameEvent[]): void {
  const at = colony.local;
  if (!at) return;
  const plots = hamletPlots(state, colony);
  const dwelling = knows(state, 'masonry') ? 'house' : 'hut';
  const raise = (spot: { x: number; y: number }, kind: Building['kind']): void => {
    const tile = tileAt(state, spot.x, spot.y);
    if (!tile || tile.building !== null) return;
    const building: Building = { id: state.nextId++, kind, x: spot.x, y: spot.y, progress: 1, fuel: 0, growth: 0 };
    tile.node = null;
    tile.building = building.id;
    state.buildings.push(building);
  };
  for (const spot of plots.homes) raise(spot, dwelling);
  for (const spot of plots.fields) raise(spot, 'farm');
  const heads = Math.floor(colony.pop);
  // Those the creator knows there keep their faces; the others join the crowd.
  state.crowd += Math.max(0, heads - comeHome(state, colony));
  const realm = state.realm;
  realm.settlements = realm.settlements.filter((d) => d !== colony);
  realm.quarters.push({ name: colony.name, x: at.x, y: at.y, joined: state.time });
  const home = state.people?.name ?? 'le village';
  const text =
    `À force de grandir, ${home} et ${colony.name} se touchent : on ne sait plus où finit l’un et où commence l’autre. ` +
    `${colony.name} devient un quartier du village, et ses ${heads} habitants sont désormais des nôtres.`;
  pushLog(state, 'story', `🏘️ ${text}`, { what: 'colony' });
  pushChat(state, 'system', text);
  chronicle(state, 'colony', `${colony.name}, fondé au jour ${Math.floor(colony.founded / DAY_LENGTH) + 1}, et ${home} n’ont plus fait qu’un : le hameau est devenu un quartier du village.`);
  for (const s of state.settlers) s.mood = Math.min(100, s.mood + 4);
  events.push({ type: 'merge', name: colony.name });
  events.push({ type: 'sparkle', x: at.x, y: at.y });
}

/** Once a simulated second: the hamlet keeps its ground clear, and joins the village once they have been neighbours long enough. */
function tickHamlet(state: GameState, events: GameEvent[]): void {
  const colony = localDaughter(state);
  const at = colony?.local;
  if (!colony || !at) return;
  // Nothing grows where they have built, nor on the square around their hearth.
  const plots = hamletPlots(state, colony);
  for (const spot of [...plots.homes, ...plots.fields]) (tileAt(state, spot.x, spot.y) as Tile).node = null;
  if (state.time - colony.founded < MERGE_MIN_AGE || !hamletNeighbours(state, colony)) {
    delete colony.closeSince;
    return;
  }
  colony.closeSince ??= state.time;
  if (state.time - colony.closeSince >= MERGE_AFTER) mergeHamlet(state, colony, events);
}

/** What the caravan brings back today. */
export function tradeAmount(colony: Colony): number {
  return Math.min(TRADE_MAX, Math.round(TRADE_BASE + TRADE_PER_HEAD * Math.floor(colony.pop)));
}

/** True on the days a caravan travels: not on the day of the founding, nor in winter, when path and shore are under snow and ice. */
function trading(state: GameState, colony: Colony): boolean {
  return seasonOf(state) !== 'winter' && state.time - colony.founded > DAY_LENGTH * 0.5;
}

/**
 * Where the caravan (or the boat) of the home island is right now, in tiles;
 * null while it rests at either end. Purely a matter of the hour, so nothing
 * has to be simulated.
 */
export function caravanAt(state: GameState): { x: number; y: number; back: boolean; boat: boolean } | null {
  const colony = localDaughter(state);
  const route = colony?.local?.route;
  if (!colony || !route || route.length < 2 || !trading(state, colony)) return null;
  const phase = dayPhase(state);
  let f: number;
  let back = false;
  if (phase >= TRADE_LEAVES && phase < TRADE_ARRIVES) f = (phase - TRADE_LEAVES) / (TRADE_ARRIVES - TRADE_LEAVES);
  else if (phase >= TRADE_RETURNS && phase < TRADE_BACK) {
    f = 1 - (phase - TRADE_RETURNS) / (TRADE_BACK - TRADE_RETURNS);
    back = true;
  } else return null;
  const at = f * (route.length - 1);
  const i = Math.min(route.length - 2, Math.floor(at));
  const a = route[i] as number;
  const b = route[i + 1] as number;
  const k = at - i;
  const ax = a % state.w;
  const bx = b % state.w;
  const ay = (a - ax) / state.w;
  const by = (b - bx) / state.w;
  return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, back, boat: colony.overseas };
}

/**
 * Once the caravans are back: what each daughter sends the home village
 * today. All routes together never bring more than `TRADE_DAY_MAX`, and
 * every gift goes through the village's own limits: a full store stays full.
 */
function tickTrade(state: GameState, events: GameEvent[]): void {
  const realm = state.realm;
  const all = realm.settlements;
  if (!all.length) return;
  const day = dayNumber(state);
  if (realm.tradeDay !== day) {
    realm.tradeDay = day;
    realm.tradeToday = 0;
  }
  if (dayPhase(state) < TRADE_BACK) return;
  let back = false;
  for (let k = 0; k < all.length; k++) {
    // Each day another daughter is served first, so that none is always left out once the day's share is spent.
    const colony = all[(k + day) % all.length] as Colony;
    if (colony.lastTrade >= day || !trading(state, colony)) continue;
    colony.lastTrade = day;
    const n = Math.min(tradeAmount(colony), TRADE_DAY_MAX - realm.tradeToday);
    if (n <= 0) continue;
    realm.tradeToday += n;
    colony.trades++;
    back = true;
    switch (colony.speciality) {
      case 'fishers':
      case 'farmers':
        store(state, 'food', n);
        break;
      case 'woodcutters':
        store(state, 'wood', Math.round(n * 0.75));
        break;
      case 'quarriers':
        store(state, 'stone', Math.round(n * 0.5));
        break;
      case 'artisans':
        for (const s of state.settlers) s.mood = Math.min(100, s.mood + n / 4);
        break;
      case 'scholars':
        addIdeas(state, n / 2, events);
        break;
    }
    // The first return is news; afterwards the journal only mentions it now and then, and less so as routes multiply.
    if (colony.trades === 1 || colony.trades % (all.length > 2 ? 16 : 4) === 0) {
      const gift = SPECIALITIES[colony.speciality].gift;
      const there = formatPop(colony.pop);
      pushLog(
        state,
        'story',
        colony.trades === 1
          ? `${colony.overseas ? '⛵ La première barque' : '🛒 La première caravane'} revient ${of(colony.name)} avec ${gift} et des nouvelles de tout le monde : là-bas, on est ${there}.`
          : `${colony.overseas ? '⛵ La barque' : '🛒 La caravane'} ${of(colony.name)} est de retour avec ${gift}. Là-bas, on est ${there} désormais.`,
      );
    }
  }
  if (back) events.push({ type: 'trade', x: state.camp.x, y: state.camp.y });
}

// --------------------------------------------------------------------- tick

/** Once a simulated second, from the simulation's slow tick: their history runs from the first day. */
export function tickHistory(state: GameState, events: GameEvent[]): void {
  if (state.era < 0) {
    state.era = 0;
    state.seasonMark = seasonIndex(state);
    state.passingMark = state.lastPassing;
  }
  // The day they learn to write, their annals open, whatever happens next.
  openAnnals(state);
  const era = eraOf(historyWeight(state));
  if (era > state.era) {
    state.era = era;
    const name = (HISTORY_AGES[era] as { name: string }).name;
    pushLog(state, 'story', `📜 Une page se tourne : ${state.people?.name ?? 'le peuple'} entre dans ${name}.`, { what: 'age' });
    chronicle(state, 'age', `Une page se tourne : le peuple entre dans ${name}.`);
    for (const s of state.settlers) s.mood = Math.min(100, s.mood + 4);
  }
  const season = seasonIndex(state);
  if (season !== state.seasonMark) {
    if (SEASON_IDS[state.seasonMark] === 'winter' && state.hardWinter) {
      chronicle(state, 'winter', `L’hiver a été rude : la faim et le gel ont rôdé. Mais les ${state.settlers.length} du village ont tous revu le printemps.`);
    }
    state.seasonMark = season;
    state.hardWinter = false;
  }
  if (season === 3 && !state.hardWinter && hardTimes(state)) state.hardWinter = true;
  if (state.lastPassing > state.passingMark) {
    state.passingMark = state.lastPassing;
    const last = state.ancestors[state.ancestors.length - 1];
    if (last) chronicle(state, 'passing', `${last.name} a fermé les yeux paisiblement, après une longue vie, et repose près du sanctuaire parmi les ancêtres.`);
  }
  tickRealm(state, events);
  tickHamlet(state, events);
  // Nobody has to decide it: a cramped village sends pioneers by itself. Asked every few seconds only, the answer costs a look at the whole island.
  if (!state.expedition && Math.floor(state.time) % 10 === 0 && pioneerUrge(state)) {
    state.expedition = { name: '', desc: '', by: 'game', speciality: null };
    pushLog(state, 'story', '🎒 On se serre trop ici : des pionniers se préparent à partir fonder un nouveau foyer, au premier beau matin, dès que les paniers seront pleins.');
  }
  if (state.expedition) foundColony(state, events);
  tickTrade(state, events);
}

// -------------------------------------------------------------- old saves

/** The single daughter village as older saves kept it. */
interface OldColony {
  name: string;
  desc?: string;
  by?: string;
  x: number;
  y: number;
  founded: number;
  founders?: string[];
  pop: number;
  speciality?: string;
  overseas?: boolean;
  route: number[];
  lastTrade?: number;
  trades?: number;
}

/** Gives a save from before History what it lacks, and drops whatever does not belong to the closed lists. */
export function backfillHistory(state: GameState): void {
  const idea = (v: unknown): v is Monument =>
    !!v && typeof v === 'object' && typeof (v as Monument).name === 'string' && typeof (v as Monument).desc === 'string';
  const mend = (m: Monument): Monument => {
    const effect: EffectKind = (EFFECTS as readonly unknown[]).includes(m.effect) ? m.effect : 'ideas';
    return { name: m.name, desc: m.desc, effect, by: m.by === 'llm' || m.by === 'creator' ? m.by : 'game', shape: isShape(m.shape) ? m.shape : DEFAULT_SHAPE[effect], ...(isAxis(m.axis) ? { axis: m.axis } : {}), ...(Array.isArray(m.requires) ? { requires: m.requires.filter((r): r is string => typeof r === 'string') } : {}) };
  };
  state.works = Array.isArray(state.works) ? state.works.filter(idea).map(mend) : [];
  for (const b of state.buildings) {
    if (b.kind !== 'monument') delete b.monument;
    else b.monument = mend(idea(b.monument) ? b.monument : { name: 'Vieille pierre', desc: 'Plus personne ne sait qui l’a dressée.', effect: 'mood', by: 'game', shape: 'statue' });
  }
  state.chronicle = Array.isArray(state.chronicle)
    ? state.chronicle.filter((a) => !!a && typeof a.fact === 'string' && Number.isFinite(a.time) && Number.isFinite(a.id)).slice(-CHRONICLE_MAX)
    : [];
  backfillRealm(state);
  // The single daughter village of older saves becomes the first settlement of the realm, where it stood on the home island.
  const old = state as unknown as { colony?: OldColony | null };
  const c = old.colony;
  const sound =
    !!c &&
    typeof c === 'object' &&
    typeof c.name === 'string' &&
    Number.isFinite(c.x) &&
    Number.isFinite(c.y) &&
    Number.isFinite(c.pop) &&
    Number.isFinite(c.founded) &&
    Array.isArray(c.route) &&
    inBounds(state, c.x, c.y);
  if (sound && c && !localDaughter(state)) {
    const d = addSettlement(state, {
      site: state.realm.home,
      name: c.name,
      desc: typeof c.desc === 'string' ? c.desc : '',
      by: c.by === 'llm' ? 'llm' : 'game',
      founded: c.founded,
      founders: Array.isArray(c.founders) ? c.founders.filter((n) => typeof n === 'string') : [],
      parent: 0,
      pop: Math.min(COLONY_MAX_POP, Math.max(1, c.pop)),
      speciality: isSpeciality(c.speciality) ? c.speciality : 'farmers',
      overseas: !!c.overseas,
      local: { x: c.x, y: c.y, route: c.route.filter((i) => Number.isInteger(i) && i >= 0 && i < state.tiles.length) },
    });
    d.lastTrade = Number.isFinite(c.lastTrade) ? (c.lastTrade as number) : 0;
    d.trades = Number.isFinite(c.trades) ? (c.trades as number) : 0;
  }
  delete old.colony;
  if (!Number.isFinite(state.crowd) || state.crowd < 0) state.crowd = 0;
  // A save from before the ranks starts where it already stands, without fanfare.
  if (!Number.isInteger(state.rank) || state.rank < 0) state.rank = deservedRank(state);
  const e = state.expedition;
  if (!e || typeof e !== 'object' || typeof e.name !== 'string') state.expedition = null;
  else {
    if (typeof e.desc !== 'string') e.desc = '';
    if (!isSpeciality(e.speciality)) e.speciality = null;
    if (e.blessed !== true) delete e.blessed;
  }
  // -1 lets a village that already writes open its annals at the next tick.
  if (!Number.isInteger(state.era)) state.era = -1;
  if (typeof state.hardWinter !== 'boolean') state.hardWinter = false;
  if (!Number.isInteger(state.seasonMark)) state.seasonMark = seasonIndex(state);
  if (!Number.isFinite(state.passingMark)) state.passingMark = state.lastPassing;
  const quest = state.quest;
  if (quest) {
    if (!DIRECTION_KINDS.includes(quest.kind as DirectionKind)) delete quest.kind;
    if (!isShape(quest.shape)) delete quest.shape;
    if (!isSpeciality(quest.speciality)) delete quest.speciality;
  }
}
