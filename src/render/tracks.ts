import { ink, type Look } from './engine/gl';
import { clamp, placed, smoothstep, type Affine } from './engine/math';
import type { Rgb } from './engine/stage';

/**
 * What feet leave behind: prints that stay a while in the snow and a moment in
 * the sand, and a little dust, or powder, under those who run.
 */

export type Ground = 'snow' | 'sand' | 'grass';
/** Seconds a print lasts: the wind and the tide see to the rest. */
const LASTS: Record<Ground, number> = { snow: 50, sand: 16, grass: 0 };
const HOLLOW: Record<'snow' | 'sand', number> = { snow: ink('#b4c3e2'), sand: ink('#c39a66') };
const DUST: Record<Ground, Rgb> = { snow: [0.96, 0.97, 1], sand: [0.9, 0.78, 0.56], grass: [0.72, 0.64, 0.46] };
const DUST_LASTS = 0.7;
/** The oldest prints make room for the new ones, and fade before they go. */
const MOST = 700;
const GOING = 90;

interface Print {
  x: number;
  y: number;
  z: number;
  yaw: number;
  size: number;
  ground: Ground;
  /** How hard the foot came down: only runners raise dust. */
  force: number;
  born: number;
}

interface Floor {
  batch(name: string): { add(m: Affine, look?: Look): void };
  speck(kind: number, x: number, y: number, z: number, size: number, color: Rgb, alpha: number, turn?: number): void;
}

export class Tracks {
  private prints: Print[] = [];

  clear(): void {
    this.prints = [];
  }
  get count(): number {
    return this.prints.length;
  }

  press(print: Print): void {
    if (print.ground === 'grass' && print.force < 0.2) return;
    this.prints.push(print);
  }

  draw(floor: Floor, t: number): void {
    // A clock that went back belongs to another village.
    this.prints = this.prints.filter((p) => t >= p.born && t - p.born < Math.max(LASTS[p.ground], DUST_LASTS)).slice(-MOST);
    const n = this.prints.length;
    this.prints.forEach((p, k) => {
      const age = t - p.born;
      if (p.ground !== 'grass') {
        const left = 1 - age / LASTS[p.ground];
        // It fills up from the edges.
        const open = smoothstep(0, 0.4, left) * clamp((k + MOST - n) / GOING, 0, 1);
        if (open > 0.1) floor.batch('print').add(placed(p.x, p.y + 0.004, p.z, p.yaw, p.size * open), { a: HOLLOW[p.ground], snow: 0, firm: true });
      }
      if (p.force > 0.2 && age < DUST_LASTS) {
        const f = age / DUST_LASTS;
        floor.speck(0, p.x - Math.sin(p.yaw) * f * 0.12, p.y + 0.03 + f * 0.09, p.z - Math.cos(p.yaw) * f * 0.12, p.size * (0.09 + f * 0.24), DUST[p.ground], p.force * 0.42 * (1 - f) ** 1.4, p.born % 6);
      }
    });
  }
}
