import type { GameState } from '../sim/types';
import { approach, clamp, hash, lerp, smoothstep } from './engine/math';

/**
 * The clouds over what nobody has seen yet, and how they go. A tile that is
 * seen for the first time does not simply lose its cloud: whoever comes near
 * pushes it away. It waits its turn, lifts, spreads, comes apart in wisps and
 * melts, while the mist on the ground draws back.
 *
 * Nothing here draws: it says where every tuft is and how much of it is left.
 */

/** Seconds a cloud takes to go, and how fast the wave of it travels, in seconds per tile. */
const GOES = 2.7;
const WAVE = 0.13;
/** However far the last of them is, nobody waits longer than this for it. */
const LONGEST = 4;

export interface Bank {
  x: number;
  y: number;
  z: number;
  size: number;
  /** A number of its own, in [0, 1). */
  h: number;
  /** The tile it hides; -1 around the edge of the world. */
  tile: number;
  /** One in two only shows at the edge of what is known: further in, its neighbour does for both. */
  spare: boolean;
  near: number;
  /** Seconds since it began to go, below 0 while it waits its turn; null as long as it stays. */
  going: number | null;
  /** Which way it is pushed. */
  px: number;
  pz: number;
}

/** One soft tuft to draw. `gone` goes from 0, whole, to 1, melted. */
export interface Tuft {
  x: number;
  y: number;
  z: number;
  size: number;
  turn: number;
  seed: number;
  gone: number;
}

/** The same on the map of the world, where the clouds are a picture: how much of each cell of the chart is open, from 0 to 1. */
export class Parting {
  open = new Float32Array(0);
  /** Seconds before each cell opens; below 0, it is opening. */
  private wait = new Float32Array(0);
  private side = 0;
  private world = NaN;
  private moving = false;

  /** True when something changed since last time. What was found while nobody looked parts under the eyes of whoever comes back. */
  tick(world: number, charted: ArrayLike<number>, dt: number): boolean {
    const n = charted.length;
    if (world !== this.world || n !== this.open.length) {
      this.world = world;
      this.side = Math.round(Math.sqrt(n));
      this.open = Float32Array.from({ length: n }, (_, i) => (charted[i] ? 1 : 0));
      this.wait = new Float32Array(n).fill(Infinity);
      this.moving = false;
      return true;
    }
    const found: number[] = [];
    let changed = false;
    for (let i = 0; i < n; i++) {
      if (charted[i] && !this.open[i] && this.wait[i] === Infinity) found.push(i);
      else if (!charted[i] && (this.open[i] || this.wait[i] !== Infinity)) {
        this.open[i] = 0;
        this.wait[i] = Infinity;
        changed = true;
      }
    }
    for (const i of found) this.wait[i] = 0.35 + Math.min(LONGEST, this.away(i) * 0.22);
    if (found.length > 0) this.moving = true;
    if (!this.moving) return changed;
    this.moving = false;
    for (let i = 0; i < n; i++) {
      if (this.wait[i] === Infinity || this.open[i] >= 1) continue;
      this.moving = true;
      this.wait[i] -= dt;
      if (this.wait[i] < 0) this.open[i] = Math.min(1, -this.wait[i] / GOES);
    }
    return true;
  }

  /** How many cells away the nearest one that was open already is. */
  private away(i: number): number {
    const { side, open } = this;
    const x = i % side;
    const y = (i - x) / side;
    let best = side;
    for (let k = 0; k < open.length; k++) if (open[k] >= 1) best = Math.min(best, Math.hypot((k % side) - x, Math.floor(k / side) - y));
    return best;
  }
}

export class Veil {
  /** For each tile, how much of it shows, from 0 under the clouds to 1. */
  cleared = new Float32Array(0);
  banks: Bank[] = [];
  /** Something changed since the mist was last painted. */
  stale = true;
  private crowded = new Uint8Array(0);
  private fog = NaN;

  /** A new land: its clouds are laid at once, and what is known already is clear. */
  lay(state: GameState, coast: (x: number, y: number) => boolean, height: (x: number, z: number) => number): void {
    const { w, h } = state;
    const n = w * h;
    this.fog = NaN;
    this.stale = true;
    this.cleared = Float32Array.from({ length: n }, (_, i) => (state.seen[i] || state.mapped ? 1 : 0));
    this.banks = [];
    // A daughter village on the great land has country all around it, not the sea: the clouds go on much further, but over its own shore.
    const inland = !!state.town && state.town.kind !== 'island';
    const reach = inland ? 14 : 5;
    for (let y = -reach; y < h + reach; y++) {
      for (let x = -reach; x < w + reach; x++) {
        const inside = x >= 0 && y >= 0 && x < w && y < h;
        const seed = hash(x + 11, y + 5);
        if (inside ? this.cleared[y * w + x] : state.mapped) continue;
        if (!inside) {
          const out = Math.max(-x, -y, x - w + 1, y - h + 1);
          if (seed < (inland ? (out - 9) / 6.5 : out / (reach + 1.5)) || coast(x, y)) continue;
        }
        const k = hash(x + 70, y + 31);
        // They roll in long swells rather than lie flat.
        const swell = 0.5 + 0.25 * Math.sin(x * 0.55 + y * 0.21 + state.seed) + 0.25 * Math.sin(y * 0.47 - x * 0.18 + state.seed * 0.7);
        this.banks.push({ x: x + (seed - 0.5) * 0.6, z: y + (k - 0.5) * 0.6, y: Math.max(0, height(x, y)) + 0.42 + k * 0.28 + swell * 0.7, size: 0.98 + k * 0.42 + swell * 0.36, h: seed, tile: inside ? y * w + x : -1, spare: ((x + y) & 1) !== 0, near: -1, going: null, px: 0, pz: 0 });
      }
    }
  }

  /** Time goes by: those who are told to leave do. */
  tick(state: GameState, dt: number): void {
    if (state.fog !== this.fog) {
      this.fog = state.fog;
      this.edge(state);
      for (const b of this.banks) if (b.going === null && (state.mapped || (b.tile >= 0 && state.seen[b.tile]))) this.dismiss(state, b);
      this.stale = true;
    }
    let left = 0;
    for (const b of this.banks) {
      const goal = this.isEdge(b) ? 1 : 0;
      b.near = b.near < 0 ? goal : approach(b.near, goal, dt * 1.5);
      if (b.going !== null) {
        b.going += dt;
        if (b.going > 0) this.stale = true;
        if (b.tile >= 0) this.cleared[b.tile] = Math.max(this.cleared[b.tile], clamp((b.going - 0.3) / 1.5, 0, 1));
        if (b.going >= GOES * (1 + b.h * 0.35)) continue;
      }
      this.banks[left++] = b;
    }
    this.banks.length = left;
  }

  /** Sent away from whoever comes: the nearest of them, or the camp when the whole land opens at once. */
  private dismiss(state: GameState, b: Bank): void {
    let from: { x: number; y: number } = state.camp;
    let best = 9;
    for (const s of state.settlers) {
      const d = Math.hypot(s.x - b.x, s.y - b.z);
      if (d < best) [best, from] = [d, s];
    }
    const dx = b.x - from.x;
    const dz = b.z - from.y;
    const d = Math.hypot(dx, dz) || 1;
    // The wind has its say too.
    b.px = dx / d + 0.35;
    b.pz = dz / d + 0.2;
    b.going = -Math.min(LONGEST, Math.max(0, d - 2) * WAVE) - b.h * 0.25;
  }

  /** Which banks stand at the edge of what is known: only those need to look their best. */
  private edge(state: GameState): void {
    const { w, h } = state;
    this.crowded = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const x = i % w;
      const y = (i - x) / w;
      let near = false;
      for (let j = Math.max(0, y - 2); j <= Math.min(h - 1, y + 2) && !near; j++) for (let k = Math.max(0, x - 2); k <= Math.min(w - 1, x + 2) && !near; k++) near = !!state.seen[j * w + k];
      this.crowded[i] = near ? 0 : 1;
    }
  }

  isEdge(b: Bank): boolean {
    return b.tile >= 0 && !this.crowded[b.tile];
  }

  /** The tufts one bank is made of at this moment. */
  tufts(b: Bank, out: (t: Tuft) => void): void {
    const far = 1 - b.near;
    const whole = b.spare ? b.near : 1;
    if (whole < 0.03) return;
    const size = b.size * (b.spare ? smoothstep(0, 1, whole) : lerp(1, 1.28 + b.h * 0.34, far));
    const life = b.going === null ? 0 : clamp(b.going / (GOES * (1 + b.h * 0.35)), 0, 1);
    // Fast at first, then slower and slower: a push, not a journey.
    const pushed = 1 - (1 - life) ** 2.2;
    // Further in they stray from their tile, or the eye would find the rows they were laid in.
    const stray = hash(b.x * 13.7, b.z * 7.3);
    const x = b.x + (b.h - 0.5) * far * 1.3 + b.px * pushed * (1.1 + b.h);
    const z = b.z + (stray - 0.5) * far * 1.3 + b.pz * pushed * (1.1 + b.h);
    const y = b.y + (stray - 0.4) * far * 0.45 + life * 0.7;
    out({ x, y, z, size: size * (1 + pushed * 0.45), turn: b.h * 6.283 + life * (b.h - 0.5) * 1.6, seed: b.h, gone: life });
    if (b.near > 0.5 || life > 0) {
      // At the edge, smaller tufts break the outline; when it goes, they are the wisps that come off it.
      const some = Math.max(smoothstep(0.5, 1, b.near), smoothstep(0, 0.15, life));
      for (let k = 0; k < (life > 0 ? 4 : 2); k++) {
        const own = hash(b.h * 97 + k, 3);
        const a = own * 6.283 + life * (own - 0.5) * 2.5;
        const r = size * (0.62 + own * 0.3) * (1 + pushed * 1.5);
        const shown = k < 2 ? some : smoothstep(0, 0.2, life);
        out({ x: x + Math.cos(a) * r + b.px * pushed * own * 1.3, y: y - 0.16 + hash(k, b.h * 31) * 0.4 + pushed * own * 0.7, z: z + Math.sin(a) * r + b.pz * pushed * own * 1.3, size: size * (0.42 + own * 0.24) * shown * (1 + pushed * 0.8), turn: own * 12 + life * (own - 0.5) * 3, seed: (b.h + own) % 1, gone: clamp(life * (1.05 + own * 0.35), 0, 1) });
      }
    }
  }

  /** How much of the unknown lies on each tile, as the ground, the grass and the sea are to see it. */
  paint(into: Uint8Array): void {
    for (let i = 0; i < this.cleared.length; i++) into[i * 4] = Math.round((1 - this.cleared[i]) * 255);
    this.stale = false;
  }
}
