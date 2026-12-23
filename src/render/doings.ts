import type { ToolId } from '../sim/tools';
import type { ChoreId, WorkshopKind } from '../sim/types';
import type { GearId } from './assets/gear';
import { isGear } from './assets/gear';
import type { Held, Tool } from './assets/people';
import { hash, type Vec3 } from './engine/math';

/**
 * How everything is gone about: what the body does, what the hands hold, and
 * in the places of the village where exactly one stands. A task the rules only
 * know by a name is told apart here at a glance.
 */

export type Pose = 'stand' | 'walk' | 'swing' | 'reach' | 'fish' | 'sit' | 'lie' | 'ground' | 'kneel';
/** What the arms and the head say while the legs stand, sit or kneel. */
export type Gesture =
  | 'eat' | 'think' | 'craft' | 'offer' | 'angry' | 'hug' | 'tell' | 'sing' | 'dance' | 'clap' | 'sway' | 'glee' | 'sweep' | 'stomp' | 'touch'
  | 'scan' | 'haul' | 'grind' | 'stir' | 'beat' | 'pump';

export interface Doing {
  pose: Pose;
  gesture?: Gesture;
  tool?: Tool;
  held?: Held;
  /** One of the tools they make: how it is held is its own business (`WAY`). */
  gear?: GearId;
  /** Where they stand in the place itself, from its middle, as it faces: x to the right, y up, z to the front. */
  at?: Vec3;
  /** Which way they look there: 0 is away from the back wall. */
  turn?: number;
}

/** Seconds between two blows of a tool, how far each of them is into theirs, and where in a blow the tool lands. */
export const BLOW = 0.95;
export const LANDS = 0.73;
export const blowAt = (t: number, id: number): number => (t / BLOW + hash(id, 3)) % 1;

/** The small tasks of the day that ask for no place. */
type Basic = Exclude<ChoreId, WorkshopKind | `use:${string}`>;
const BASIC: Record<Basic, Doing> = {
  water: { pose: 'kneel', gesture: 'touch', tool: 'pail' },
  sweep: { pose: 'stand', gesture: 'sweep', tool: 'broom' },
  herbs: { pose: 'reach', tool: 'basket' },
  embers: { pose: 'kneel', gesture: 'touch' },
  bark: { pose: 'reach' },
  flakes: { pose: 'ground', gesture: 'craft', held: 'blade' },
  roof: { pose: 'swing', tool: 'hammer' },
  drying: { pose: 'reach', tool: 'basket' },
  lines: { pose: 'ground', gesture: 'craft', held: 'stick' },
  hides: { pose: 'kneel', gesture: 'craft', held: 'cloth' },
  clay: { pose: 'stand', gesture: 'stomp' },
  sorting: { pose: 'kneel', gesture: 'touch', tool: 'basket' },
  counting: { pose: 'stand', gesture: 'think', held: 'stick' },
  weeding: { pose: 'kneel', gesture: 'touch' },
  grain: { pose: 'kneel', gesture: 'craft', held: 'bowl' },
  beasts: { pose: 'reach' },
  flowers: { pose: 'stand', gesture: 'offer', held: 'flowers' },
  paving: { pose: 'swing', tool: 'pick' },
  accounts: { pose: 'ground', gesture: 'craft', held: 'slab' },
  lesson: { pose: 'stand', gesture: 'tell' },
};

export const AT_PLACE: Record<WorkshopKind, Doing> = {
  knap: { pose: 'ground', gesture: 'craft', held: 'blade', at: [0.12, 0.02, 0.3], turn: 0.35 },
  rack: { pose: 'reach', tool: 'basket' },
  woodshed: { pose: 'reach' },
  ancestors: { pose: 'kneel', gesture: 'touch' },
  lookout: { pose: 'stand', gesture: 'scan', at: [0, 1.155, 0.04], turn: 0 },
  tannery: { pose: 'stand', gesture: 'grind', gear: 'scraper' },
  healer: { pose: 'kneel', gesture: 'grind', gear: 'pestle' },
  smokehouse: { pose: 'reach', tool: 'basket' },
  playground: { pose: 'stand', gesture: 'pump', at: [-0.14, 0.03, -0.44], turn: 0 },
  dancefloor: { pose: 'stand', gesture: 'dance', at: [0, 0.03, 0.04], turn: 0 },
  oven: { pose: 'reach', held: 'bowl' },
  potter: { pose: 'ground', gesture: 'craft', held: 'jar', at: [0, 0.02, 0.36], turn: Math.PI },
  boatyard: { pose: 'swing', gear: 'adze' },
  pen: { pose: 'reach', at: [0.08, 0.01, 0.12], turn: -2.3 },
  mill: { pose: 'kneel', gesture: 'grind', at: [0.0, 0.02, 0.26], turn: Math.PI },
  commons: { pose: 'stand', gesture: 'sweep', tool: 'broom' },
  orchard: { pose: 'reach', tool: 'basket', at: [0.06, 0.02, 0.12], turn: 2.3 },
  well: { pose: 'stand', gesture: 'haul', at: [0, 0.02, 0.44], turn: Math.PI },
  saltworks: { pose: 'stand', gesture: 'sweep', tool: 'broom' },
  weaver: { pose: 'kneel', gesture: 'touch', at: [-0.15, 0.02, 0.2], turn: Math.PI },
  brickyard: { pose: 'kneel', gesture: 'touch', gear: 'mold' },
  brewery: { pose: 'stand', gesture: 'stir', at: [0.04, 0.02, 0.44], turn: 1.75 },
  apiary: { pose: 'reach', at: [0.02, 0.01, 0.02], turn: Math.PI },
  suncircle: { pose: 'stand', gesture: 'scan', at: [0.0, 0.01, 0.42], turn: Math.PI },
  washhouse: { pose: 'kneel', gesture: 'grind', held: 'cloth' },
  press: { pose: 'stand', gesture: 'stomp', at: [-0.12, 0.13, 0.1], turn: 0 },
  stable: { pose: 'reach', at: [0.02, 0.02, 0.5], turn: Math.PI - 0.7 },
  cartwright: { pose: 'swing', tool: 'hammer' },
  foundry: { pose: 'stand', gesture: 'stomp', gear: 'bellows' },
  archive: { pose: 'stand', gesture: 'offer', held: 'slab' },
  schoolhouse: { pose: 'stand', gesture: 'tell' },
  guesthouse: { pose: 'stand', gesture: 'haul', held: 'cloth' },
  baths: { pose: 'kneel', gesture: 'touch', tool: 'pail' },
};

export const WITH_TOOL: Record<ToolId, Doing> = {
  basket: { pose: 'ground', gesture: 'craft', held: 'weave' },
  digger: { pose: 'swing', gear: 'digger' },
  rope: { pose: 'stand', gesture: 'stir', gear: 'rope' },
  scraper: { pose: 'ground', gesture: 'craft', gear: 'scraper' },
  axe: { pose: 'swing', tool: 'axe' },
  pick: { pose: 'swing', gear: 'pick' },
  wedge: { pose: 'swing', gear: 'wedge' },
  sledge: { pose: 'stand', gesture: 'haul', gear: 'sledge' },
  lamp: { pose: 'ground', gesture: 'craft', gear: 'lamp' },
  pestle: { pose: 'kneel', gesture: 'grind', gear: 'pestle' },
  needle: { pose: 'ground', gesture: 'craft', gear: 'needle' },
  packframe: { pose: 'kneel', gesture: 'touch', gear: 'packframe' },
  adze: { pose: 'swing', gear: 'adze' },
  drill: { pose: 'ground', gesture: 'grind', gear: 'drill' },
  hooks: { pose: 'fish', tool: 'rod' },
  net: { pose: 'stand', gesture: 'haul', gear: 'net' },
  trap: { pose: 'kneel', gesture: 'touch', gear: 'trap' },
  paddle: { pose: 'stand', gesture: 'sweep', gear: 'paddle' },
  drum: { pose: 'ground', gesture: 'beat', gear: 'drum' },
  hoe: { pose: 'swing', tool: 'hoe' },
  sickle: { pose: 'swing', gear: 'sickle' },
  winnow: { pose: 'swing', gear: 'winnow' },
  pot: { pose: 'stand', gesture: 'stir', gear: 'pot' },
  yoke: { pose: 'stand', gear: 'yoke' },
  spindle: { pose: 'stand', gesture: 'craft', gear: 'spindle' },
  shaduf: { pose: 'stand', gesture: 'haul', gear: 'shaduf' },
  mold: { pose: 'kneel', gesture: 'touch', gear: 'mold' },
  plumb: { pose: 'stand', gesture: 'offer', gear: 'plumb' },
  gnomon: { pose: 'kneel', gesture: 'touch', gear: 'gnomon' },
  potwheel: { pose: 'ground', gesture: 'touch', gear: 'potwheel' },
  scale: { pose: 'stand', gesture: 'offer', gear: 'scale' },
  bellows: { pose: 'stand', gesture: 'stomp', gear: 'bellows' },
  bronze: { pose: 'kneel', gesture: 'grind', gear: 'bronze' },
  stylus: { pose: 'ground', gesture: 'craft', gear: 'stylus' },
};

/** How a small task of the day is gone about. */
export function doingOf(chore: ChoreId): Doing {
  if (chore.startsWith('use:')) return WITH_TOOL[chore.slice(4) as ToolId];
  return chore in AT_PLACE ? AT_PLACE[chore as WorkshopKind] : BASIC[chore as Basic];
}

const OLD: Partial<Record<ToolId, Doing>> = { basket: { pose: 'ground', gesture: 'craft', held: 'weave' }, axe: { pose: 'ground', gesture: 'craft', held: 'blade' }, hoe: { pose: 'ground', gesture: 'craft', held: 'stick' } };
/** Making a tool, sat on the ground with it on the lap or standing there half done. */
export const making = (id: ToolId): Doing => (isGear(id) ? { pose: 'ground', gesture: 'craft', gear: id } : (OLD[id] as Doing));
