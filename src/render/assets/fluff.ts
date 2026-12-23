import { clamp, dice } from '../engine/math';

/**
 * Four tufts of cloud, painted once and worn by every bank of them. Each is a
 * heap of billows seen from the front: which way its surface faces (red,
 * green), how much of it the eye goes through (blue), and the hollows between
 * the billows (alpha). The light is worked out later, so the same tuft serves
 * at noon and by moonlight.
 */

/** Side of one tuft, in texels, and how many of them there are on a side of the sheet. */
export const TUFT = 128;
const SIDE = 2;

interface Billow {
  x: number;
  y: number;
  z: number;
  r: number;
}

function heap(seed: number): Billow[] {
  const r = dice(seed);
  const all: Billow[] = [];
  const add = (n: number, near: number, far: number, small: number, large: number): void => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r() * 1.4;
      const d = near + (far - near) * r();
      const size = small + (large - small) * r();
      // They sit on a dome, so that the heap is round rather than flat.
      all.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * 0.86, z: Math.sqrt(Math.max(0, 0.7 - d * d)) * 0.62, r: Math.min(size, 0.93 - d) });
    }
  };
  add(5, 0.05, 0.28, 0.36, 0.48);
  add(12, 0.34, 0.58, 0.18, 0.3);
  add(20, 0.5, 0.78, 0.07, 0.16);
  add(14, 0.1, 0.5, 0.12, 0.2);
  return all;
}

/** The sheet of tufts, four bytes a texel. */
export function fluffData(): { size: number; data: Uint8Array } {
  const size = TUFT * SIDE;
  const data = new Uint8Array(size * size * 4);
  for (let v = 0; v < SIDE * SIDE; v++) {
    const billows = heap(900 + v * 17);
    const high = new Float32Array(TUFT * TUFT);
    const thick = new Float32Array(TUFT * TUFT);
    const at = (k: number): number => ((k + 0.5) / TUFT) * 2 - 1;
    for (let j = 0; j < TUFT; j++) {
      for (let i = 0; i < TUFT; i++) {
        const x = at(i);
        const y = at(j);
        let top = 0;
        let deep = 0;
        for (const b of billows) {
          const left = b.r * b.r - (x - b.x) ** 2 - (y - b.y) ** 2;
          if (left <= 0) continue;
          const half = Math.sqrt(left);
          // Neighbours melt into one another where they meet, with a crease that stays readable.
          const h = b.z + half;
          const gap = clamp(0.5 + (h - top) / 0.12, 0, 1);
          top = top + (h - top) * gap + 0.06 * gap * (1 - gap);
          deep += half * 0.9;
        }
        high[j * TUFT + i] = top;
        thick[j * TUFT + i] = 1 - Math.exp(-deep * 1.5);
      }
    }
    const h = (i: number, j: number): number => high[clamp(j, 0, TUFT - 1) * TUFT + clamp(i, 0, TUFT - 1)];
    for (let j = 0; j < TUFT; j++) {
      for (let i = 0; i < TUFT; i++) {
        const nx = ((h(i - 1, j) - h(i + 1, j)) * TUFT) / 4;
        const ny = ((h(i, j - 1) - h(i, j + 1)) * TUFT) / 4;
        const l = Math.hypot(nx, ny, 1);
        // A hollow is whatever lies lower than what surrounds it.
        let around = 0;
        for (let k = 0; k < 12; k++) around += h(i + Math.round(Math.cos(k * 0.5236) * 5), j + Math.round(Math.sin(k * 0.5236) * 5));
        const open = clamp(1 - (around / 12 - h(i, j)) * 7, 0, 1);
        const o = ((Math.floor(v / SIDE) * TUFT + j) * size + (v % SIDE) * TUFT + i) * 4;
        data[o] = Math.round((nx / l) * 127 + 128);
        data[o + 1] = Math.round((ny / l) * 127 + 128);
        data[o + 2] = Math.round(thick[j * TUFT + i] * 255);
        data[o + 3] = Math.round(open * 255);
      }
    }
  }
  return { size, data };
}
