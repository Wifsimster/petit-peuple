import type { AxisId } from './axes';
import type { EffectKind, SkillId, ToolId } from './catalog';
import type { Civ } from './civ';
import type { CalamityKind, DeathCause, Doom } from './doom';
import type { Mood } from './talk';

export type Terrain = 'grass' | 'sand' | 'water';
export type ResourceKind = 'food' | 'wood' | 'stone';
export type NodeKind = 'bush' | 'tree' | 'rock';
/** The places of every day, one of each: what they are is told in `workshops.ts`. */
export type WorkshopKind =
  | 'knap' | 'rack' | 'woodshed' | 'ancestors' | 'lookout' | 'tannery' | 'healer' | 'smokehouse' | 'playground' | 'dancefloor' | 'oven'
  | 'potter' | 'boatyard' | 'pen' | 'mill' | 'commons' | 'orchard' | 'well' | 'saltworks' | 'weaver' | 'brickyard' | 'brewery'
  | 'apiary' | 'suncircle' | 'washhouse' | 'press' | 'stable' | 'cartwright' | 'foundry' | 'archive' | 'schoolhouse' | 'guesthouse' | 'baths';
export type BuildingKind = 'campfire' | 'hut' | 'house' | 'farm' | 'granary' | 'shrine' | 'monument' | WorkshopKind;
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
  /** Farm only: how many armfuls are still to be brought back from a ripe field. */
  sheaves?: number;
  /** True while it is being put back up after a storm: the work is a repair, not a new building. */
  damaged?: boolean;
  /**
   * Set while the settlers redo an older building: `rebuild` is a hut taken down and put back up as a
   * house, or a roof raised where a field used to be; `move` is a field sown again further out.
   */
  renewal?: 'rebuild' | 'move';
  /** `move` only: the field left behind, cleared away once this one is ready. */
  replaces?: number;
  /** `monument` only: what the people called it, what it is, what it looks like and what it is good for. */
  monument?: Monument;
  /** A place of every day only: the day it was finished, and who answers for it (their name outlives them). */
  since?: number;
  keeper?: number;
  keeperName?: string;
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
  | { kind: 'sleep'; phase: 'go' | 'sleep' }
  /** Everything that is not needed to survive: see `daily.ts`. */
  | {
      kind: 'life';
      act: Act;
      phase: 'go' | 'do';
      /** Seconds left once they are at it. */
      timer: number;
      /** What they are turned towards: a person, a tree, the sea. */
      x: number;
      y: number;
      /** Id of whoever they are with, or making something for. */
      other?: number;
      /** Craft and gift only: what is in their hands. */
      thing?: ThingId;
      /** Tend only: which of the small tasks of the day. */
      chore?: ChoreId;
      /** Make only: the tool nobody here has ever held. */
      tool?: ToolId;
      /** Chat and walk only: what kind of conversation it is, and what a quarrel was about. */
      mood?: Mood;
      about?: string;
      /** They already looked for the other one a second time. */
      tried?: boolean;
    };

/** What they do with their own time. */
export type Act = 'chat' | 'study' | 'craft' | 'gift' | 'care' | 'walk' | 'visit' | 'muse' | 'play' | 'watch' | 'vigil' | 'tend' | 'make';

/** The small tasks of a village where nothing presses (see `chores.ts`): those of old, one for each place, one for each tool. */
export type ChoreId = BasicChoreId | WorkshopKind | `use:${ToolId}`;
export type BasicChoreId = 'water' | 'sweep' | 'herbs' | 'embers' | 'bark' | 'flakes' | 'roof' | 'drying' | 'lines' | 'hides' | 'clay' | 'sorting' | 'counting' | 'weeding' | 'grain' | 'beasts' | 'flowers' | 'paving' | 'accounts' | 'lesson';

/** The small things they make with their hands (see `things.ts`). */
export type ThingId =
  | 'shells'
  | 'crown'
  | 'doll'
  | 'whistle'
  | 'flute'
  | 'blade'
  | 'basket'
  | 'soup'
  | 'coat'
  | 'boots'
  | 'painted'
  | 'notches'
  | 'jar'
  | 'honey'
  | 'bread'
  | 'cart'
  | 'letter';

/** Something someone keeps: who made it, and who gave it to them if it was a gift. */
export interface Thing {
  id: ThingId;
  by: string;
  from?: string;
  time: number;
}

/** Something worth remembering, and when it happened. */
export interface Moment {
  time: number;
  text: string;
  /** One of the great days of a life: a notebook never loses it. */
  big?: true;
}

/** What there is between two people: see `bonds.ts`. `a` is always the smaller id. */
export interface Bond {
  a: number;
  b: number;
  /** −100 (they cannot stand each other) to 100. */
  warmth: number;
  /** A heart beats faster, and nothing is said yet. */
  love?: boolean;
  /** They are not on speaking terms. */
  feud?: boolean;
  /** Conversations they had, and things they gave each other. */
  met: number;
  given?: number;
  /** The day they became a couple. */
  united?: number;
  since: number;
  last: number;
  /** What happened between them, newest last. */
  tale: Moment[];
  /** What the village was already told about them. */
  told?: 'friend' | 'close';
}

/** A settler's character, from the closed list in `people.ts`. */
export type TraitId = 'curious' | 'greedy' | 'dreamer' | 'brave' | 'chatty' | 'cuddly' | 'stubborn' | 'joker';

/**
 * The kinds of work a settler can be known for. Their craft is simply the one
 * they did most: nobody is assigned a job.
 */
/** What a settler dreams of: their own aspiration, besides their character. */
export type DreamId = 'explorer' | 'builder' | 'sage' | 'parent' | 'keeper' | 'gardener' | 'singer' | 'friend';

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
  /** 100 when hale; hunger, cold and sickness wear it down, and at nothing they die. */
  health: number;
  /** What they long for. */
  dream: DreamId;
  /** Tiles this settler was the first to lay eyes on. */
  scouted?: number;
  /** True once life gave it to them. */
  fulfilled?: boolean;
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
  /** The notebook of their life: what they remember and much more, with its date, newest last. Read by the creator only. */
  diary: Moment[];
  /** What they keep in their pockets. */
  things: Thing[];
  /** Seconds of a cold (« un rhume ») left to rest through; 0 when well. Nobody ever gets worse than that. */
  sick: number;
  /** White hair: one of the village's elders. They leave heavy work to others and tell stories instead. */
  elder: boolean;
}

export interface LogEntry {
  id: number;
  time: number;
  kind: 'story' | 'learn' | 'build' | 'birth' | 'bond' | 'craft' | 'creator' | 'settler' | 'system';
  text: string;
  /** What it tells, for those worth finding again once one has looked away; absent for the small talk of the days. */
  what?: Deed;
  /** Ids of those it is about, the first one first. */
  who?: number[];
}

/** What can happen in a village that one would be sorry to have missed: see `gazette.ts`. */
export type Deed =
  | 'birth'
  | 'arrival'
  | 'union'
  | 'love'
  | 'friend'
  | 'quarrel'
  | 'peace'
  | 'gift'
  | 'grown'
  | 'elder'
  | 'dream'
  | 'trade'
  | 'death'
  | 'find'
  | 'custom'
  | 'build'
  | 'first'
  | 'rank'
  | 'age'
  | 'name'
  | 'belief'
  | 'voyage'
  | 'colony'
  | 'trouble';

/** Something the people came up with on their own, once history has begun. */
export interface Invention {
  /** Names of acquired knowledge chosen as foundations by the mind. */
  requires?: string[];
  name: string;
  desc: string;
  effect: EffectKind;
  /** Who came up with it: the LLM that thinks for them, the game's own list, or the creator's whisper. */
  by: 'llm' | 'game' | 'creator';
  /** The axis of their civilisation it takes one step further (see civ.ts). */
  axis?: AxisId;
}

/**
 * A discovery as their own mind imagined it: free words and foundations, over
 * one of the game's hidden capacities (fire, shelter, speech…), or over a plain
 * effect when it is an invention of their own.
 */
export interface Trail {
  name: string;
  desc: string;
  emoji: string;
  /** Names of what they had already acquired when it was glimpsed, and that it stands on. */
  requires: string[];
  /** The hidden capacity it gives them; none for an invention of their own. */
  skill?: SkillId;
  /** For an invention of their own: what it changes, and the axis of their civilisation it belongs to. */
  effect?: EffectKind;
  axis?: AxisId;
}

/** The record of one people, kept to compare the minds that lead peoples. */
export interface RunSheet {
  /** Simulated seconds each model spent leading them. */
  models: Record<string, number>;
  /** What the creator gave them: every help is counted, so that a run is never taken for what it was not. */
  help: { lessons: number; gifts: number; manna: number; ideas: number };
  /** Choices their mind made that the game could apply. */
  choices: number;
  /** Answers the game could not read, and choices it had to refuse. */
  silences: number;
  refusals: number;
  /** Why its last choice was refused, told to it before the next one. */
  refusal?: string;
  /** The highest rank they ever reached (index into RANKS). */
  bestRank: number;
}

export interface Trails {
  /** Discoveries glimpsed and not made yet: at most one per hidden capacity. */
  open: Trail[];
  /** The capacities they made theirs through one of their discoveries, under its name. */
  found: Partial<Record<SkillId, Trail>>;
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

/** A departure of pioneers decided upon, waiting for a fine morning and full baskets to set off. */
export interface Expedition {
  /** Empty while the pioneers have not found a name for the place they will found. */
  name: string;
  desc: string;
  by: 'llm' | 'game';
  speciality: Speciality | null;
  /** True once the creator blessed it: they travel faster and settle stronger. */
  blessed?: boolean;
}

/** The kinds of place the wider world offers: a closed list, like everything that has an effect. */
export type SiteKind = 'coast' | 'river' | 'plain' | 'forest' | 'hills' | 'island';

/** A place of the world map where a settlement can stand. Coordinates are in 0..1 of the map. */
export interface Site {
  id: number;
  kind: SiteKind;
  x: number;
  y: number;
  /** True once the people have seen it: pioneers only go where someone has looked. */
  known: boolean;
  /** Index of the highest rank a settlement can reach there. */
  capacity: number;
  /** How well people grow there, around 1. */
  fertility: number;
}

/** What may happen on the road: a delay or a little luck, never a loss. */
export type IncidentKind = 'storm' | 'crossing' | 'omen';

/**
 * A daughter settlement: not a second simulation, only numbers. A name, a
 * place, a headcount, a rank, and what it sends back. The very first one may
 * stand on the home island itself (`local`), where it can be seen.
 */
export interface Settlement {
  id: number;
  /** Index of its site on the world map; the home site for the one that stands on the home island. */
  site: number;
  name: string;
  desc: string;
  by: 'llm' | 'game';
  /** Simulated time of the founding. */
  founded: number;
  /** Names of those who left to found it. */
  founders: string[];
  /** Id of the settlement the pioneers came from; 0 is the home village. */
  parent: number;
  /** Only its whole part counts. */
  pop: number;
  /** Index in the ladder of ranks; never goes down. */
  rank: number;
  speciality: Speciality;
  /** True when it is reached by boat, false when a cart takes the path. */
  overseas: boolean;
  /** Where it stands on the home island, and the tiles its caravan (or boat) goes through; absent for places beyond the island. */
  local?: { x: number; y: number; route: number[] };
  /** Last day whose caravan came back. */
  lastTrade: number;
  trades: number;
  /** Simulated time its own last pioneers left. */
  lastDeparture: number;
  blessed?: boolean;
  /** For the hamlet of the home island: simulated time since which the home village has stood at its door; absent while they are apart. */
  closeSince?: number;
  /** Those of the home village who settled there and whom nobody has visited since. */
  folk?: Emigrant[];
}

/** Someone who left the home village for good, kept as they were: whoever visits the place finds them again. */
export interface Emigrant {
  who: Settler;
  /** Simulated time at which they were as `who` says. */
  since: number;
}

/** What makes a world a daughter village rather than the home of the people (see `towns.ts`). */
export interface TownMark {
  /** Its settlement in the realm. */
  id: number;
  /** The kind of place it stands on. */
  kind: SiteKind;
  /** How many of the people's discoveries have been told there. */
  heard: number;
  /** Simulated time the creator last left it; 0 during a first visit. */
  left: number;
  /** For the hamlet of the home island: where its roofs and its fields go, the same as seen from the home village. */
  plan?: { homes: Array<{ x: number; y: number }>; fields: Array<{ x: number; y: number }> };
}

/** A hamlet of the home island that the village grew into: its roofs are now the village's own, its name stays on the place. */
export interface Quarter {
  name: string;
  x: number;
  y: number;
  /** Simulated time of the merging. */
  joined: number;
}

/** The first daughter village was once the only one; the name is kept where the code speaks of it. */
export type Colony = Settlement;

/** Pioneers on the road. */
export interface Party {
  id: number;
  /** Settlement they left; 0 is the home village. */
  from: number;
  /** Site they are heading for. */
  to: number;
  /** Settlement they will join, when they go to strengthen an existing one; null when they will found a new one. */
  join: number | null;
  size: number;
  /** Names of the visible settlers among them, when they left the home village. */
  founders: string[];
  /** And those settlers themselves. */
  folk?: Emigrant[];
  left: number;
  arrives: number;
  bySea: boolean;
  blessed: boolean;
  /** The name they chose for the place; empty until someone (their LLM, or the game's list) found one. */
  name: string;
  desc: string;
  by: 'llm' | 'game';
  speciality: Speciality | null;
  /** What happened to them on the way, if anything: one incident at most. */
  incident: IncidentKind | null;
  /** Simulated time at which the road may still surprise them; 0 once it did, or never will. */
  incidentAt: number;
}

/**
 * Explorers at sea: a handful of people who sail to the edge of the known
 * world, look around, and come back. Like pioneers they are only numbers.
 */
export interface Scout {
  id: number;
  /** Settlement they left; 0 is the home village. */
  from: number;
  /** The farthest point of their journey, where they turn back. */
  x: number;
  y: number;
  left: number;
  /** Simulated time they reach that point, and the time they are home again. */
  turns: number;
  back: number;
  /** The settler of the home village whose longing sent them, if any: their id and their name. */
  who: number | null;
  name: string;
  /** Sites nobody had seen before them. */
  found: number[];
  /** Simulated time the sea takes them on the way back; 0 when it never does. */
  lostAt: number;
}

/** Everything beyond the home village: the map, the daughter settlements and those on the road. */
export interface Realm {
  /** Its own random generator: what happens far away never changes the dice of the village. */
  rng: number;
  sites: Site[];
  /** Index of the site of the home island. */
  home: number;
  settlements: Settlement[];
  /** Hamlets of the home island that have become part of the village. */
  quarters: Quarter[];
  parties: Party[];
  /** Explorers out at sea. */
  scouts: Scout[];
  /**
   * The fog of the world: a coarse grid over the whole map, 1 where someone
   * has looked. A site is known exactly when its cell is.
   */
  charted: number[];
  /** How far around the home island they already see: 0 until they know their island or have a pier. */
  sight: number;
  /** Simulated time the home village last saw explorers leave. */
  lastScout: number;
  nextId: number;
  /** Where the creator told the next pioneers to go, if they did. */
  wish: SiteKind | null;
  /** Simulated time the home village last saw pioneers leave. */
  lastDeparture: number;
  /** The day whose caravans are being counted, and what they already brought: all routes together stay bounded. */
  tradeDay: number;
  tradeToday: number;
  /** Seconds the rank has been waiting for a building nobody thought of: after a while the council decides it. */
  rankWait: number;
}

export type AnnalKind = 'age' | 'invention' | 'monument' | 'custom' | 'passing' | 'winter' | 'name' | 'colony' | 'rank' | 'pioneers';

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
  /** Who they were to those who are still there; absent for those who left before it was kept. */
  id?: number;
  look?: Settler['look'];
  parents?: Settler['parents'];
  elder?: boolean;
  /** What took them, when it was not a long life. */
  cause?: DeathCause;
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
  /** What they are working out by themselves. `why` is the reason they gave when they chose it themselves (their LLM). */
  research: { id: SkillId | null; progress: number; by?: 'llm' | 'game'; why?: string; cost?: number };
  /**
   * Their own tree of knowledge, as their mind imagines it: the discoveries it
   * glimpsed and they have not made yet, and the names under which they made
   * the game's hidden capacities theirs (see trails.ts).
   */
  trails: Trails;
  /** What this people's run says about the mind that led it: the record kept for comparing minds (see run.ts). */
  run: RunSheet;
  /** Seconds spent with ideas and no subject yet, waiting for their own mind to choose one. */
  researchWait?: number;
  /** True while an LLM thinks for them: choices are then left to it for a moment before the game decides. Never saved as true. */
  led?: boolean;
  /** Ideas waiting for a subject of research. */
  ideas: number;
  /** The creator's currency, spent to teach and to give. */
  inspiration: number;
  /** 0..1 progress towards the next birth, or the next arrival. */
  growth: number;
  /** What there is between them, two by two. Those who never spoke have none. */
  bonds: Bond[];
  /** Seconds each of them (by id) spent on what is being looked for: whoever thought longest is the one who finds it. */
  minds: Record<string, number>;
  /** The first of each kind of thing ever made here: by whom, and when. */
  firsts: Partial<Record<ThingId, { by: string; time: number }>>;
  /** Lines waiting to be said, each at its time. */
  script: Array<{ at: number; who: number; text: string }>;
  /** What is going on around the fire tonight. */
  vigil: { kind: 'tale' | 'song' | 'dance' | 'talk' | 'hush'; who: number; until: number; about: string } | null;
  /** Something to celebrate on the evening of that day. */
  feast: { why: string; day: number; begun: boolean } | null;
  /** Who told the last story. */
  lastTeller: number;
  /** Simulated time before which nobody quarrels again. */
  nextQuarrel: number;
  /** Who made the first of each tool, for those the creator did not give. */
  makers: Partial<Record<ToolId, { by: string; time: number }>>;
  /** Simulated time before which nobody brings another new tool. */
  nextTool?: number;
  /** The place whose idea the creator whispered, until its first stone. */
  wish?: WorkshopKind;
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
  /** Where they stand on each axis of a civilisation. */
  civ: Civ;
  /** Their annals, oldest first; empty until they write. */
  chronicle: Annal[];
  /** A departure of pioneers decided upon, not yet set off. */
  expedition: Expedition | null;
  /**
   * Those of the home settlement nobody sees: the settlers on screen are a sample that stands
   * for everyone, and the real population is their number plus this crowd. Never negative.
   */
  crowd: number;
  /** Index of the home settlement's rank in the ladder (`ranks.ts`); never goes down. */
  rank: number;
  /** The wider world: map, daughter settlements, pioneers on the road. */
  realm: Realm;
  /** Index of the age of their history they are in; -1 only until the first tick. */
  era: number;
  /** True when the winter under way has been a hard one: worth a line in the annals come spring. */
  hardWinter: boolean;
  /** Fog of war: 1 for each tile of the island someone has laid eyes on, 0 for the rest. */
  seen: number[];
  /** Land tiles nobody has seen yet. */
  fog: number;
  /** True once they have walked their whole island. */
  mapped: boolean;
  /** What can end them, and what already did: see `doom.ts`. */
  doom: Doom;
  /** What the chronicle has already seen: the season (0..3) and the last passing it recorded. */
  seasonMark: number;
  passingMark: number;
  /** Internal timers of the slow systems. */
  slow: number;
  savedAt: number;
  /** Set when this world is a daughter village: what the whole people share is then the home village's own. */
  town?: TownMark;
  /** In the home village only: the daughter villages the creator has visited, by settlement, as they were left. */
  towns?: Record<string, object>;
}

/** Transient things the display may react to; never saved. */
export type GameEvent =
  | { type: 'heart'; x: number; y: number }
  | { type: 'sparkle'; x: number; y: number }
  | { type: 'learn'; skill: SkillId }
  | { type: 'invent'; name: string }
  | { type: 'built'; kind: BuildingKind }
  /** Someone made a tool the village had never seen. */
  | { type: 'made'; tool: ToolId; by: string }
  | { type: 'birth'; name: string }
  /** A stranger asked to stay. */
  | { type: 'arrival'; name: string }
  /** Two of them share their life from now on. */
  | { type: 'union'; names: [string, string] }
  /** The village starts dancing around the fire. */
  | { type: 'feast' }
  | { type: 'season'; season: SeasonId }
  | { type: 'happening'; kind: HappeningKind }
  | { type: 'farewell'; name: string }
  /** Someone died before their time. */
  | { type: 'death'; name: string; cause: DeathCause }
  | { type: 'calamity'; kind: CalamityKind }
  /** Nobody is left: the world has stopped. */
  | { type: 'fallen' }
  | { type: 'colony'; name: string }
  /** The hamlet of the home island and the village have become one. */
  | { type: 'merge'; name: string }
  /** The home settlement climbed a rank. */
  | { type: 'rank'; rank: number; name: string }
  /** Pioneers leave the home village: who walks away (for the farewell scene) and along which tiles. */
  | { type: 'departure'; walkers: Array<{ name: string; look: Settler['look'] }>; route: number[]; bySea: boolean }
  /** Something happened to pioneers on the road. */
  | { type: 'incident'; kind: IncidentKind }
  | { type: 'trade'; x: number; y: number };
