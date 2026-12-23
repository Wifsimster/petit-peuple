/**
 * What the picture tells the ear, so that one hears what one sees: how close
 * the eye is, what lies around it, and every blow, step and splash of the last
 * frame, with the side it comes from. Filled by the renderer, read by `Sound`,
 * and nothing in it ever goes back to either.
 */

/** Seconds between two landings of a dancing foot, and so between two beats of what is played for them. */
export const DANCE_BEAT = Math.PI / 6.3;

/** What the foot comes down on. */
export type Ground = 'grass' | 'sand' | 'snow' | 'street';
/** One noise, short and over at once, made by somebody's hands or feet. */
export type Din =
  | Ground
  | 'chop' | 'pick' | 'knock' | 'dig' | 'reap' | 'toss' | 'split' | 'shave'
  | 'flake' | 'scrape' | 'grind' | 'pound' | 'stir' | 'sweep' | 'creak' | 'drag' | 'squelch' | 'bellows' | 'drum' | 'clap' | 'dance'
  | 'rustle' | 'tap' | 'spin' | 'splash' | 'cast' | 'laugh' | 'fell';
/** What goes on by itself in a place, as long as one is near. */
export type Hum = 'fire' | 'water' | 'bees' | 'sheep' | 'hens' | 'ox' | 'brew' | 'school' | 'sleep';

export interface Whence {
  /** -1 on the left, 1 on the right. */
  pan: number;
  /** 1 right there, 0 out of hearing. */
  near: number;
}
export interface Noise extends Whence {
  din: Din;
  /** 0..1: how hard it was struck. */
  force: number;
}

export interface Scape {
  /** 0 from up among the clouds, 1 in the middle of them. */
  close: number;
  /** What lies around: the sea, the trees, 0..1 each. */
  sea: number;
  woods: number;
  rain: number;
  /** How much snow there is to swallow the sounds. */
  snow: number;
  /** How many people are up and about within earshot. */
  crowd: number;
  /** The nearest of each kind. */
  hums: ReadonlyMap<Hum, Whence>;
  noises: readonly Noise[];
  /** How far the dancers are from one landing to the next, 0..1. */
  beat: number;
}

/** When nobody says what there is to hear: a clearing, neither near nor far. */
export const CLEARING: Scape = { close: 0.4, sea: 0.2, woods: 0.4, rain: 0, snow: 0, crowd: 0, hums: new Map(), noises: [], beat: 0 };
