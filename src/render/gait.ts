import { HIP, SHIN, SOLE, THIGH } from './assets/people';
import { clamp, lerp, smoothstep } from './engine/math';

/**
 * How someone walks. A step is drawn from the ground up: the angles of the two
 * legs come first, then the hips are set as high as the leg that carries the
 * body allows. So a foot never sinks into the grass, and nobody glides.
 *
 * Everything is measured in heights of the walker: a child takes smaller
 * steps than a grown-up, and more of them, without being told to.
 */

/** What makes someone's walk theirs. 1 is anybody's. */
export interface Gait {
  /** Length of a step. */
  step: number;
  /** How high the foot is picked up behind. */
  lift: number;
  /** How far both feet leave the ground between two steps. */
  spring: number;
  /** How much the body rolls from one foot to the other. */
  sway: number;
  /** How far the arms swing. */
  arms: number;
  /** Forward tilt of the trunk, and of the head on top of it. */
  lean: number;
  bow: number;
  /** Knees that never quite straighten, under a load or under the years. */
  bent: number;
}

export interface Walker {
  /** A stable number in [0, 1) that is theirs. */
  seed: number;
  child: boolean;
  elder: boolean;
  /** Sad or ill. */
  low: boolean;
  /** Something heavy in both arms. */
  laden: boolean;
  /** Playing: they run for the joy of it. */
  glee: boolean;
}

/** The walk of one person, as they are today. */
export function gaitOf(w: Walker): Gait {
  // No two of them go alike: one bounces, another rolls, a third hardly moves their arms.
  const own = (k: number, by: number): number => 1 + (((w.seed * k) % 1) - 0.5) * 2 * by;
  const g: Gait = { step: own(7.3, 0.1), lift: own(13.7, 0.25), spring: 0, sway: own(23.1, 0.45), arms: own(31.9, 0.35), lean: 0.07 + ((w.seed * 41.3) % 1) * 0.05, bow: 0, bent: 0 };
  if (w.child) {
    // Always on the point of skipping.
    g.lift *= 1.35;
    g.spring = 0.05 + ((w.seed * 53.9) % 1) * 0.05;
    g.arms *= 1.25;
    g.sway *= 1.15;
  }
  if (w.elder) {
    g.step *= 0.72;
    g.lift *= 0.55;
    g.arms *= 0.5;
    g.sway *= 1.35;
    g.lean += 0.12;
    g.bow += 0.05;
    g.bent += 0.16;
  }
  if (w.low) {
    g.step *= 0.82;
    g.lift *= 0.7;
    g.spring *= 0.3;
    g.arms *= 0.45;
    g.lean += 0.05;
    g.bow += 0.14;
  }
  if (w.laden) {
    // The load pulls forward, the back pulls the other way, and the feet stay under it.
    g.step *= 0.82;
    g.lift *= 0.8;
    g.spring = 0;
    g.sway *= 1.5;
    g.lean = -0.07;
    g.bent += 0.2;
  }
  if (w.glee) {
    g.spring = Math.max(g.spring, 0.09);
    g.lift *= 1.3;
  }
  return g;
}

/** Above this many heights a second they no longer walk, they trot; then they run. */
const TROT = 2;
const RUN = 4.6;
/** How much of a run it is, from 0 to 1. */
export const running = (speed: number): number => smoothstep(TROT, RUN, speed);

/** No leg goes round more often than this, however fast the village is made to live. */
const BUSIEST = 2.6;
/** Ground covered by a whole turn of the legs when strolling, in heights. */
const TURN = 0.64;
/** Turns of the legs per second at a given speed, in heights a second. */
export const cadence = (speed: number, gait: Gait): number => BUSIEST * (1 - Math.exp(-speed / (BUSIEST * TURN * gait.step)));

/**
 * A leg at one instant: the angle of the thigh, forwards positive; how much the
 * knee folds, never backwards; and the tilt of the foot from the ground, toes up positive.
 */
export type Leg = readonly [thigh: number, knee: number, foot: number];

/** How far below the hip the sole reaches: a foot is a flat egg at the end of the shin. */
export function reach([thigh, knee, foot]: Leg): number {
  const c = Math.cos(foot);
  const s = Math.sin(foot);
  return THIGH * Math.cos(thigh) + SHIN * Math.cos(thigh - knee) + SOLE.drop * c - SOLE.ahead * s + Math.hypot(SOLE.thick * c, SOLE.long * s);
}
const SETTLED = reach([0, 0, 0]) - HIP;
/** Height of the hips of whoever stands on these two legs. */
export const hipOn = (right: Leg, left: Leg): number => Math.max(reach(right), reach(left)) - SETTLED;

/** Everything a step moves. Two values are always the right side, then the left. */
export interface Step {
  legs: readonly [Leg, Leg];
  /** Height of the hips, and how far they are carried to the right. */
  hip: number;
  side: number;
  /** The trunk: turned, tilted to the right, leaning forwards. */
  twist: number;
  roll: number;
  lean: number;
  bow: number;
  arms: readonly [number, number];
}

const TAU = Math.PI * 2;
const frac = (v: number): number => v - Math.floor(v);

/** The knee gives way this long before the foot leaves, in turns: the toes are the last to go. */
const HEEL = 0.06;

/** One leg, `u` turns after its heel touched down. */
function legAt(u: number, front: number, back: number, down: number, fold: number, bent: number): Leg {
  const off = clamp((u - down + HEEL) / (1 - down + HEEL), 0, 1);
  const folded = Math.sin(Math.PI * off ** 0.62);
  const knee = bent + fold * folded * folded;
  // The heel lands first, the toes leave last, and in between the foot lies flat.
  const toes = (u < down ? 1 - smoothstep(0, 0.3 * down, u) : smoothstep(lerp(down, 1, 0.35), 1, u)) * front * 0.7;
  const heel = (u < down ? smoothstep(down - 0.24, down, u) : 1 - smoothstep(down, lerp(down, 1, 0.45), u)) * back * 1.4;
  const foot = toes - heel;
  // On the ground, it goes back as evenly as the ground does.
  if (u < down) return [lerp(front, -back, u / down) + bent * 0.5, knee, foot];
  // In the air, forwards again, leaving and landing at the speed of the ground.
  const span = 1 - down;
  const k = (u - down) / span;
  const slope = (-(front + back) / down) * span;
  const k2 = k * k;
  const k3 = k2 * k;
  const thigh = (2 * k3 - 3 * k2 + 1) * -back + (k3 - 2 * k2 + k) * slope + (3 * k2 - 2 * k3) * front + (k3 - k2) * slope;
  return [thigh + bent * 0.5, knee, foot];
}

/**
 * The body at one moment of its walk. `phase` is in radians, a whole turn for
 * two steps; `walk` says how much of a walk it is, from standing still to a
 * full stride, and `run` how much of a run.
 */
export function stepAt(phase: number, gait: Gait, walk = 1, run = 0): Step {
  const long = gait.step * walk * lerp(0.88, 0.97, run);
  const front = 1.02 * long;
  const back = 0.98 * long;
  // Walking, one foot is always down. Running, neither is, for a moment.
  const airy = clamp(run + gait.spring * 5, 0, 1) * walk;
  const down = lerp(0.5, 0.36, airy);
  const fold = (0.95 + run * 0.75) * Math.min(1.5, gait.lift) * walk;
  const bent = gait.bent * walk;
  const u = frac(phase / TAU);
  const v = frac(u + 0.5);
  const right = legAt(u, front, back, down, fold, bent);
  const left = legAt(v, front, back, down, fold, bent);
  // Between the foot that leaves and the one that lands, the body flies.
  const half = u < 0.5 ? u : u - 0.5;
  const air = half > down ? Math.sin((Math.PI * (half - down)) / (0.5 - down)) : 0;
  const lift = air * air * (gait.spring + run * 0.06) * walk;

  // The leg that has just landed goes back while the arm on its side comes forward.
  const beat = Math.cos(phase);
  // Over the right foot for one half, over the left one for the other.
  const over = Math.sin(phase + (0.5 - down) * Math.PI) * walk;
  const swing = beat * (0.72 + run * 0.3) * gait.arms * walk;
  return {
    legs: [right, left],
    hip: hipOn(right, left) + lift,
    side: over * 0.017 * gait.sway,
    twist: beat * 0.17 * walk * (1 + run * 0.4),
    roll: over * 0.062 * gait.sway,
    lean: (gait.lean + run * 0.14) * walk,
    bow: gait.bow * walk,
    arms: [-swing + run * 0.3, swing + run * 0.3],
  };
}
