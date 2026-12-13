import type { EffectKind, SkillId, ToolId } from './catalog';

export type Terrain = 'grass' | 'sand' | 'water';
export type ResourceKind = 'food' | 'wood' | 'stone';
export type NodeKind = 'bush' | 'tree' | 'rock';
export type BuildingKind = 'campfire' | 'hut' | 'house' | 'farm' | 'granary' | 'shrine' | 'monument';
/**
 * What a building founded by the people themselves may look like: a closed
 * list of drawn shapes. Its name and story are free, its look is one of these.
 */
export type MonumentShape = 'tower' | 'market' | 'forge' | 'hall' | 'library' | 'well' | 'pier' | 'statue' | 'garden';
export type GatherSource = NodeKind | 'farm' | 'fish';

export interface ResourceNode {
  kind: NodeKind;
  /** Remaining units (berries on a bush, wood in a tree). Rocks never run out. */
  amount: number;
  /** Seconds accumulated towards the next regrown unit. */
  regrow: number;
}

export interface Tile {
  terrain: Terrain;
  node: ResourceNode | null;
  /** Id of the building standing here, if any. */
  building: number | null;
}

export interface Building {
  id: number;
  kind: BuildingKind;
  x: number;
  y: number;
  /** 0..1, the building works once it reaches 1. */
  progress: number;
  /** Campfire only: seconds of fuel left. */
  fuel: number;
  /** Farm only: 0..1, harvestable at 1. */
  growth: number;
  /** True while it is being put back up after a storm: the work is a repair, not a new building. */
  damaged?: boolean;
  /** `monument` only: what the people called it, what it is, what it looks like and what it is good for. */
  monument?: Monument;
}

export type Task =
  | { kind: 'idle'; until: number }
  | { kind: 'wander' }
  | {
      kind: 'gather';
      res: ResourceKind;
      source: GatherSource;
      tx: number;
      ty: number;
      phase: 'go' | 'work' | 'return';
      timer: number;
    }
  | { kind: 'build'; buildingId: number; phase: 'go' | 'work' }
  | { kind: 'eat'; phase: 'go' | 'eat'; timer: number }
  | { kind: 'sleep'; phase: 'go' | 'sleep' };

/** A settler's character, from the closed list in `people.ts`. */
export type TraitId = 'curious' | 'greedy' | 'dreamer' | 'brave' | 'chatty' | 'cuddly' | 'stubborn' | 'joker';

/**
 * The kinds of work a settler can be known for. Their craft is simply the one
 * they did most: nobody is assigned a job.
 */
export type WorkKind = 'forage' | 'wood' | 'stone' | 'farm' | 'fish' | 'build' | 'shrine';

export interface Settler {
  id: number;
  name: string;
  /** Position in tile units; integers are tile centres. */
  x: number;
  y: number;
  /** Remaining tile indices to walk through. */
  path: number[];
  task: Task;
  /** 0 (starving) .. 100 (full). */
  hunger: number;
  /** 0 (miserable) .. 100 (delighted). */
  mood: number;
  carrying: { res: ResourceKind; n: number } | null;
  /** Seconds lived; children do not work. */
  age: number;
  petCooldown: number;
  /** Day of the last cuddle that inspired the creator: a cuddle always warms the heart, but inspires once a day. */
  petDay?: number;
  say: { text: string; ttl: number } | null;
  look: { skin: number; hair: number; tunic: number };
  facing: 1 | -1;
  cold: boolean;
  trait: TraitId;
  /** What they have become known for, once they did enough of it; null for children and jacks of all trades. */
  craft: WorkKind | null;
  /** Work completed, by kind: the craft emerges from these counts. */
  work: Record<WorkKind, number>;
  /** Ids of both parents; null for the first couple and for the few who, like them, simply opened their eyes one day. */
  parents: [number, number] | null;
  /** Id of the settler they had a child with. */
  partner: number | null;
  /** What matters to them, in a few words, newest last. Kept short: it is read by the LLM that speaks for them. */
  memory: string[];
  /** Seconds of a cold (« un rhume ») left to rest through; 0 when well. Nobody ever gets worse than that. */
  sick: number;
  /** White hair: one of the village's elders. They leave heavy work to others and tell stories instead. */
  elder: boolean;
}

export interface LogEntry {
  id: number;
  time: number;
  kind: 'story' | 'learn' | 'build' | 'birth' | 'creator' | 'settler' | 'system';
  text: string;
}

/** Something the people came up with on their own, once history has begun. */
export interface Invention {
  name: string;
  desc: string;
  effect: EffectKind;
  /** Who came up with it: the LLM that thinks for them, the game's own list, or the creator's whisper. */
  by: 'llm' | 'game' | 'creator';
}

/** A building of their own: free words, a drawn shape and an effect both taken from closed lists. */
export interface Monument extends Invention {
  shape: MonumentShape;
}

/**
 * What a direction leads to. An invention only changes numbers; a building is
 * then built for real; a custom is adopted by everyone; a colony sends a few
 * of them to found a second village.
 */
export type DirectionKind = 'invention' | 'building' | 'custom' | 'colony';

/** What the daughter village lives on, and sends back with its caravan. */
export type Speciality = 'fishers' | 'farmers' | 'woodcutters' | 'quarriers' | 'artisans' | 'scholars';

/** A direction as it is proposed: an invention unless `kind` says otherwise. The simulation checks every field. */
export interface Direction extends Invention {
  kind?: DirectionKind;
  /** For a building: the shape wished for. */
  shape?: MonumentShape;
  /** For a colony: what it would live on. */
  speciality?: Speciality;
}

/** The direction they are pursuing right now. */
export interface Quest extends Direction {
  progress: number;
  cost: number;
}

/** A second village decided upon, waiting for a fine morning and full baskets to set off. */
export interface Expedition {
  name: string;
  desc: string;
  by: 'llm' | 'game';
  speciality: Speciality | null;
}

/**
 * The daughter village: not a second simulation, only what the mother village
 * sees of it. A name, a place, a headcount that grows slowly, and a caravan.
 */
export interface Colony {
  name: string;
  desc: string;
  by: 'llm' | 'game';
  x: number;
  y: number;
  /** Simulated time of the founding. */
  founded: number;
  /** Names of those who left to found it. */
  founders: string[];
  /** Grows slowly up to a small cap; only its whole part counts. */
  pop: number;
  speciality: Speciality;
  /** True when it is reached by boat from the harbour, false when a cart takes the path. */
  overseas: boolean;
  /** Tiles the caravan (or the boat) goes through, from the mother village to the daughter. */
  route: number[];
  /** Last day whose caravan came back. */
  lastTrade: number;
  trades: number;
}

export type AnnalKind = 'age' | 'invention' | 'monument' | 'custom' | 'passing' | 'winter' | 'name' | 'colony';

/** One entry of the chronicle the people keep once they write. */
export interface Annal {
  id: number;
  time: number;
  kind: AnnalKind;
  /** What happened, as the game noted it: always there. */
  fact: string;
  /** The same, told in the people's own voice by the LLM, when there is one. */
  text?: string;
  /** Times a rewriting was asked for: after two, the plain fact stays. */
  tries?: number;
}

/** An idea the creator whispered at the sanctuary, on its way from mouth to mouth. */
export interface Notion extends Invention {
  /** Ids of the settlers who have heard it so far. */
  holders: number[];
}

/** What they believe in, in their own words. */
export interface Belief {
  name: string;
  desc: string;
  by: 'llm' | 'game';
}

/** The name the people gave themselves. `rank` is how far they had come when they chose it. */
export interface PeopleName {
  name: string;
  rank: number;
  by: 'llm' | 'game';
}

/** One line of the conversation held at the sanctuary. */
export interface ChatLine {
  id: number;
  time: number;
  kind: 'creator' | 'settler' | 'system';
  text: string;
}

/** Something the settlers cannot solve alone: a call for the creator. */
export interface Prayer {
  id: string;
  text: string;
  hint: string;
}

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

/** What the world may throw at them, gently. The first four are hardships, the last three are gifts. */
export type HappeningKind = 'dry' | 'frost' | 'storm' | 'cold' | 'shoal' | 'bumper' | 'rainbow';

/** Something the world is doing right now. Only one at a time, always with an end. */
export interface Happening {
  kind: HappeningKind;
  started: number;
  /** Simulated time at which it is over, whatever happens. */
  until: number;
  /** Storm only: the building it damaged. */
  buildingId: number | null;
}

/** Someone who lived a long life here and now rests near the sanctuary. */
export interface Ancestor {
  name: string;
  /** Simulated time of their passing. */
  time: number;
  /** Kept for the flower on their stone. */
  tunic: number;
}

export interface GameState {
  version: 1;
  seed: number;
  /** Current state of the deterministic random generator. */
  rng: number;
  /** Simulated seconds since the beginning. */
  time: number;
  w: number;
  h: number;
  tiles: Tile[];
  camp: { x: number; y: number };
  buildings: Building[];
  settlers: Settler[];
  nextId: number;
  stock: Record<ResourceKind, number>;
  known: SkillId[];
  tools: ToolId[];
  research: { id: SkillId | null; progress: number };
  /** Ideas waiting for a subject of research. */
  ideas: number;
  /** The creator's currency, spent to teach and to give. */
  inspiration: number;
  /** 0..1 progress towards the next birth. */
  growth: number;
  /** What the settlers are saving up for. */
  plan: { wood: number; stone: number };
  /** What they invented by themselves after the last catalogued knowledge. */
  inventions: Invention[];
  quest: Quest | null;
  /** Seconds spent waiting for someone to choose the next direction. */
  questWait: number;
  /** Ideas from the creator that the whole village made its own. They count half an invention. */
  customs: Invention[];
  /** The idea currently spreading, if any. */
  notion: Notion | null;
  belief: Belief | null;
  beliefWait: number;
  /** How they call themselves; null until they have words. */
  people: PeopleName | null;
  formerNames: string[];
  nameWait: number;
  /** The conversation at the sanctuary. */
  chat: ChatLine[];
  prayers: Prayer[];
  log: LogEntry[];
  /** The gentle event under way, if any. */
  happening: Happening | null;
  /** Simulated time at which the world next thinks of something. */
  nextHappening: number;
  /** The last hardship they went through: the same one never comes twice in a row. */
  lastHardship: HappeningKind | null;
  /** Last day whose dawn has been seen: seasons turn and elders are honoured at dawn. */
  dayMark: number;
  /** Those who joined the ancestors, oldest first. */
  ancestors: Ancestor[];
  /** Simulated time until which the village mourns; 0 when nobody is mourned. */
  mourning: number;
  /** Simulated time of the last passing: two never come close together. */
  lastPassing: number;
  /** True while the world runs without its creator (offline catch-up): nobody leaves without a goodbye. */
  away: boolean;
  /** Buildings of their own that are decided and wait for wood, stone and a site. */
  works: Monument[];
  /** Their annals, oldest first; empty until they write. */
  chronicle: Annal[];
  /** The daughter village, once founded. */
  colony: Colony | null;
  /** A founding decided upon, not yet set off. */
  expedition: Expedition | null;
  /** Index of the age of their history they are in; -1 before writing. */
  era: number;
  /** True when the winter under way has been a hard one: worth a line in the annals come spring. */
  hardWinter: boolean;
  /** What the chronicle has already seen: the season (0..3) and the last passing it recorded. */
  seasonMark: number;
  passingMark: number;
  /** Internal timers of the slow systems. */
  slow: number;
  savedAt: number;
}

/** Transient things the display may react to; never saved. */
export type GameEvent =
  | { type: 'heart'; x: number; y: number }
  | { type: 'sparkle'; x: number; y: number }
  | { type: 'learn'; skill: SkillId }
  | { type: 'invent'; name: string }
  | { type: 'built'; kind: BuildingKind }
  | { type: 'birth'; name: string }
  | { type: 'season'; season: SeasonId }
  | { type: 'happening'; kind: HappeningKind }
  | { type: 'farewell'; name: string }
  | { type: 'colony'; name: string }
  | { type: 'trade'; x: number; y: number };
