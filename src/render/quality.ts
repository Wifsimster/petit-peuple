/** How much of the picture the machine can afford. The player may choose; by default the game watches its own pace. */

export type Quality = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type TierId = Exclude<Quality, 'auto'>;

export interface Tier {
  id: TierId;
  /** Most device pixels per CSS pixel. */
  dpr: number;
  msaa: number;
  /** Side of the shadow map, and looks into it per pixel. */
  shadow: number;
  taps: number;
  ao: boolean;
  bloom: boolean;
  /** Tufts of grass per tile of meadow. */
  grass: number;
  /** How strongly the near and the far go out of focus. */
  lens: number;
  /** Quads per tile of ground. */
  ground: number;
  /** How close (zoom times pixel density) models are shown in full. */
  near: number;
  /** How many pictures one look at the shadows serves. */
  rest: number;
}

export const TIERS: Record<TierId, Tier> = {
  low: { id: 'low', dpr: 1, msaa: 0, shadow: 1024, taps: 4, ao: false, bloom: false, grass: 0, lens: 0, ground: 2, near: 99, rest: 2 },
  medium: { id: 'medium', dpr: 1.25, msaa: 2, shadow: 2048, taps: 6, ao: false, bloom: true, grass: 14, lens: 0, ground: 3, near: 2.4, rest: 1 },
  high: { id: 'high', dpr: 1.75, msaa: 4, shadow: 3072, taps: 10, ao: true, bloom: true, grass: 34, lens: 0.7, ground: 4, near: 1.7, rest: 1 },
  ultra: { id: 'ultra', dpr: 2, msaa: 4, shadow: 4096, taps: 16, ao: true, bloom: true, grass: 60, lens: 0.8, ground: 4, near: 1.35, rest: 1 },
};
const LADDER: readonly TierId[] = ['low', 'medium', 'high', 'ultra'];

export const QUALITY_KEY = 'petit-peuple-graphics';
/** Where the automatic setting settled last time, so that it does not stumble again at every start. */
const FOUND_KEY = 'petit-peuple-graphics-auto';

const isTier = (v: unknown): v is TierId => LADDER.includes(v as TierId);

export function loadQuality(): Quality {
  try {
    const v = localStorage.getItem(QUALITY_KEY);
    return isTier(v) ? v : 'auto';
  } catch {
    return 'auto';
  }
}
export function saveQuality(q: Quality): void {
  try {
    localStorage.setItem(QUALITY_KEY, q);
    if (q === 'auto') localStorage.removeItem(FOUND_KEY);
  } catch {
    // Private browsing: the choice only lasts for the session.
  }
}

/** A first guess from the name the graphics card gives. */
export function guessTier(card: string): TierId {
  if (/swiftshader|llvmpipe|software|basic render/i.test(card)) return 'low';
  if (/rtx|radeon rx|apple m\d|arc\b/i.test(card)) return 'high';
  if (/intel|mali|adreno|powervr|uhd|iris|vega|radeon\(tm\) graphics/i.test(card)) return 'medium';
  return 'high';
}

/** Slower than this on average over a whole look, and the picture gives something up. */
const SLOW = 1 / 38;
/** Seconds of a look, and seconds to settle in before the next one: a start or a change is all loading, it says nothing. */
const LOOK = 1.6;
const SETTLE = 1.2;
/** Coarsest grain, against the pixels of the lowest tier. */
const COARSEST = 0.5;

/** Watches the pace of the frames and steps down when the machine cannot follow. */
export class Pace {
  tier: TierId;
  /** Below the lowest tier only the grain is left to give: fewer pixels, stretched. */
  squeeze = 1;
  private frames = 0;
  private sum = 0;
  private wait = SETTLE;

  constructor(card: string) {
    let found: string | null = null;
    try {
      found = localStorage.getItem(FOUND_KEY);
    } catch {
      // Nothing kept: guess again.
    }
    this.tier = isTier(found) ? found : guessTier(card);
  }

  /** Seconds since the last frame; returns true when something just changed. */
  tick(dt: number): boolean {
    // A hidden tab, a breakpoint: not the card's fault.
    if (dt <= 0 || dt > 1) return false;
    if (this.wait > 0) {
      this.wait -= dt;
      return false;
    }
    this.frames++;
    this.sum += dt;
    if (this.sum < LOOK) return false;
    const mean = this.sum / this.frames;
    this.frames = 0;
    this.sum = 0;
    const at = LADDER.indexOf(this.tier);
    if (mean < SLOW || (at === 0 && this.squeeze <= COARSEST)) return false;
    this.wait = SETTLE;
    if (at === 0) {
      this.squeeze = Math.max(COARSEST, this.squeeze * 0.78);
      return true;
    }
    this.tier = LADDER[at - 1];
    try {
      localStorage.setItem(FOUND_KEY, this.tier);
    } catch {
      // It will find it again next time.
    }
    return true;
  }
}
