import type { Tile } from '../sim/types';
import { clamp, dice, smoothstep } from './engine/math';

/**
 * The island as it is seen: the simulation knows square tiles of water, sand
 * and grass; this turns them into a coast that winds, a beach that rises out
 * of the sea and low hills inland. The centre of every tile keeps the nature
 * the simulation gave it, so nobody ever walks on water.
 */

/** Tiles of sea modelled around the simulated square. */
export const MARGIN = 9;
/** Samples of the maps per tile. */
export const FINE = 8;

export interface Land {
  /** Tiles of the simulated square. */
  w: number;
  h: number;
  /** World coordinate where the maps begin, and how many tiles they span. */
  origin: number;
  span: number;
  /** Samples per side of `shape`. */
  size: number;
  /** Four numbers per sample: tiles inland (negative at sea), how sandy, height, how wooded. */
  shape: Float32Array;
  height(x: number, z: number): number;
  /** Tiles inland, negative at sea. */
  coast(x: number, z: number): number;
}

/** How sandy the ground is at a point, from 0 in the grass to 1 on the beach. */
export function sandy(land: Land, x: number, z: number): number {
  const at = (v: number): number => Math.min(land.size - 1, Math.max(0, Math.round(((v - land.origin) / land.span) * land.size - 0.5)));
  return land.shape[(at(z) * land.size + at(x)) * 4 + 1];
}

/** Smooth random hills: one value per cell of a grid that repeats nowhere on the island. */
function waves(seed: number): (x: number, z: number) => number {
  const r = dice(seed | 1);
  const table = Array.from({ length: 1024 }, r);
  const at = (i: number, j: number): number => table[(i * 73 + j * 179 + 4096 * 73) & 1023];
  return (x, z) => {
    const i = Math.floor(x);
    const j = Math.floor(z);
    const fx = x - i;
    const fz = z - j;
    const u = fx * fx * (3 - 2 * fx);
    const v = fz * fz * (3 - 2 * fz);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
    return a + (b - a) * v;
  };
}

/** Distance of each sample to the nearest one where `inside` is 0, in samples, squared (Felzenszwalb & Huttenlocher). */
function distances(inside: Uint8Array, n: number): Float32Array {
  const far = 1e8;
  const f = new Float32Array(n * n);
  for (let k = 0; k < f.length; k++) f[k] = inside[k] ? far : 0;
  const line = new Float32Array(n);
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  const pass = (from: number, step: number): void => {
    for (let q = 0; q < n; q++) line[q] = f[from + q * step];
    let k = 0;
    v[0] = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s = 0;
      do {
        const p = v[k];
        s = (line[q] + q * q - (line[p] + p * p)) / (2 * q - 2 * p);
      } while (s <= z[k] && --k > -1);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      f[from + q * step] = (q - v[k]) ** 2 + line[v[k]];
    }
  };
  for (let x = 0; x < n; x++) pass(x, n);
  for (let y = 0; y < n; y++) pass(y * n, 1);
  return f;
}

function blur(f: Float32Array, n: number, rounds: number): void {
  const row = new Float32Array(n);
  const pass = (from: number, step: number): void => {
    for (let q = 0; q < n; q++) row[q] = f[from + q * step];
    for (let q = 0; q < n; q++) f[from + q * step] = (row[Math.max(0, q - 1)] + row[q] * 2 + row[Math.min(n - 1, q + 1)]) / 4;
  };
  for (let r = 0; r < rounds; r++) {
    for (let k = 0; k < n; k++) pass(k * n, 1);
    for (let k = 0; k < n; k++) pass(k, n);
  }
}

export function shapeLand(tiles: readonly Tile[], w: number, h: number, seed: number, camp: { x: number; y: number }): Land {
  const origin = -MARGIN - 0.5;
  const span = Math.max(w, h) + MARGIN * 2;
  const size = span * FINE;
  const ground = waves(seed ^ 0x51ab);
  const wind = waves(seed ^ 0x9e37);
  const at = (x: number, y: number): Tile | undefined => (x >= 0 && y >= 0 && x < w && y < h ? tiles[y * w + x] : undefined);
  const n = size;
  const dry = new Float32Array(n * n);
  const green = new Float32Array(n * n);
  const wood = new Float32Array(n * n);
  const inside = new Uint8Array(n * n);
  const outside = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const x = origin + (i + 0.5) / FINE;
      const z = origin + (j + 0.5) / FINE;
      const wx = x + (wind(x * 0.55, z * 0.55) - 0.5) * 0.75;
      const wz = z + (wind(x * 0.55 + 31, z * 0.55 + 17) - 0.5) * 0.75;
      const cx = Math.round(wx);
      const cz = Math.round(wz);
      let land = 0;
      let grass = 0;
      let trees = 0;
      let all = 0;
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const d = (cx + dx - wx) ** 2 + (cz + dz - wz) ** 2;
          const g = Math.exp(-d / 0.42);
          const wide = Math.exp(-d / 1.1);
          const tile = at(cx + dx, cz + dz);
          all += g;
          if (tile && tile.terrain !== 'water') land += g;
          if (tile?.terrain === 'grass') grass += g;
          if (tile?.node?.kind === 'tree') trees += wide;
        }
      }
      // Whatever the winding of the coast, the middle of a tile stays what it is.
      const own = at(Math.round(x), Math.round(z));
      const near = Math.exp(-((x - Math.round(x)) ** 2 + (z - Math.round(z)) ** 2) / 0.075);
      const sure = own && own.terrain !== 'water' ? 0.85 : 0.12;
      dry[k] = (land / all) * (1 - near) + sure * near;
      green[k] = grass / all;
      wood[k] = Math.min(1, trees / 2.4);
      if (dry[k] > 0.46) inside[k] = 1;
      else outside[k] = 1;
    }
  }
  const inland = distances(inside, n);
  const offshore = distances(outside, n);
  const shore = new Float32Array(n * n);
  for (let k = 0; k < shore.length; k++) shore[k] = (Math.sqrt(inland[k]) - Math.sqrt(offshore[k])) / FINE;
  blur(shore, n, 2);
  const shape = new Float32Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const x = origin + (i + 0.5) / FINE;
      const z = origin + (j + 0.5) / FINE;
      const s = shore[k];
      const sandy = s < 0 ? 1 : 1 - smoothstep(0.3, 0.62, green[k]);
      let y: number;
      if (s < 0) {
        y = -1.25 * (1 - Math.exp(s * 0.55));
      } else {
        const hills = ground(x / 7.5, z / 7.5) * 0.8 + ground(x / 3.1 + 40, z / 3.1 + 9) * 0.2;
        const flat = smoothstep(4, 13, Math.hypot(x - camp.x, z - camp.y));
        y = 0.3 * smoothstep(-0.25, 1.5, s) - 0.3 * smoothstep(-0.25, 1.5, 0) + s * 0.02;
        // Grass that meets the sea does so with a small bank.
        y += (1 - sandy) * 0.12 * smoothstep(0, 0.4, s);
        y += (hills * (0.25 + 0.75 * flat) - 0.2) * 1.05 * smoothstep(1.1, 5, s);
      }
      shape[k * 4] = s;
      shape[k * 4 + 1] = sandy;
      shape[k * 4 + 2] = y;
      shape[k * 4 + 3] = wood[k];
    }
  }
  const sample = (x: number, z: number, channel: number): number => {
    const u = clamp((x - origin) * FINE - 0.5, 0, n - 1.001);
    const v = clamp((z - origin) * FINE - 0.5, 0, n - 1.001);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const q = (a: number, b: number): number => shape[(b * n + a) * 4 + channel];
    return (q(i, j) * (1 - fu) + q(i + 1, j) * fu) * (1 - fv) + (q(i, j + 1) * (1 - fu) + q(i + 1, j + 1) * fu) * fv;
  };
  return { w, h, origin, span, size, shape, height: (x, z) => sample(x, z, 2), coast: (x, z) => sample(x, z, 0) };
}

/** The ground as a mesh: `per` quads a tile. */
export function landMesh(land: Land, per: number): { pos: Float32Array; nrm: Float32Array; idx: Uint32Array } {
  const n = land.span * per + 1;
  const pos = new Float32Array(n * n * 3);
  const nrm = new Float32Array(n * n * 4);
  const e = 0.12;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const x = land.origin + i / per;
      const z = land.origin + j / per;
      pos[k * 3] = x;
      pos[k * 3 + 1] = land.height(x, z);
      pos[k * 3 + 2] = z;
      const dx = land.height(x - e, z) - land.height(x + e, z);
      const dz = land.height(x, z - e) - land.height(x, z + e);
      const l = Math.hypot(dx, 2 * e, dz);
      nrm[k * 4] = dx / l;
      nrm[k * 4 + 1] = (2 * e) / l;
      nrm[k * 4 + 2] = dz / l;
    }
  }
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let o = 0;
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      // Quads are cut along the shorter diagonal in turn, so that no grain shows in the light.
      const cut = (i + j) % 2 === 0 ? [a, a + n, a + n + 1, a, a + n + 1, a + 1] : [a, a + n, a + 1, a + 1, a + n, a + n + 1];
      for (const v of cut) idx[o++] = v;
    }
  }
  return { pos, nrm, idx };
}

/** Samples of the street map per tile. */
export const WAY_FINE = 16;

/**
 * Where people walk, painted into a map: red is how deep into a street a
 * point lies (half at its edge), green how worn the ground is.
 */
export function paintWays(
  land: Land,
  streets: { edges: ReadonlyArray<readonly [number, number]>; trails: ReadonlyArray<readonly [number, number, number, number]>; width: number; square: { x: number; y: number; r: number } | null } | null,
  worn: ReadonlyArray<{ x: number; y: number; r: number; k?: number }>,
): { size: number; data: Uint8Array } {
  const n = land.span * WAY_FINE;
  const data = new Uint8Array(n * n * 4);
  const soft = 0.3;
  const stamp = (cx0: number, cz0: number, cx1: number, cz1: number, reach: number, value: (x: number, z: number) => number, channel: number): void => {
    const i0 = Math.max(0, Math.floor((Math.min(cx0, cx1) - reach - land.origin) * WAY_FINE));
    const i1 = Math.min(n - 1, Math.ceil((Math.max(cx0, cx1) + reach - land.origin) * WAY_FINE));
    const j0 = Math.max(0, Math.floor((Math.min(cz0, cz1) - reach - land.origin) * WAY_FINE));
    const j1 = Math.min(n - 1, Math.ceil((Math.max(cz0, cz1) + reach - land.origin) * WAY_FINE));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const v = Math.round(clamp(value(land.origin + (i + 0.5) / WAY_FINE, land.origin + (j + 0.5) / WAY_FINE), 0, 1) * 255);
        const k = (j * n + i) * 4 + channel;
        if (v > data[k]) data[k] = v;
      }
    }
  };
  if (streets) {
    const half = streets.width / 2;
    const inside = (d: number, r: number): number => 0.5 + (r - d) / (2 * soft);
    for (const [a, b] of streets.edges) {
      const ax = a % land.w;
      const az = (a - ax) / land.w;
      const bx = b % land.w;
      const bz = (b - bx) / land.w;
      stamp(ax, az, bx, bz, half + soft, (x, z) => {
        const f = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1), 0, 1);
        return inside(Math.hypot(x - ax - (bx - ax) * f, z - az - (bz - az) * f), half);
      }, 0);
    }
    for (const [ax, az, bx, bz] of streets.trails) {
      stamp(ax, az, bx, bz, half + soft, (x, z) => {
        const f = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1), 0, 1);
        return inside(Math.hypot(x - ax - (bx - ax) * f, z - az - (bz - az) * f), half * (1 - f * 0.15)) - f ** 4 * 0.62;
      }, 0);
      stamp(ax, az, bx, bz, half + soft, (x, z) => {
        const f = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1), 0, 1);
        return (inside(Math.hypot(x - ax - (bx - ax) * f, z - az - (bz - az) * f), half * 0.8) + 0.1) * (1 - f * 0.7);
      }, 1);
    }
    const sq = streets.square;
    if (sq) stamp(sq.x, sq.y, sq.x, sq.y, sq.r + soft, (x, z) => inside(Math.hypot(x - sq.x, z - sq.y), sq.r), 0);
  }
  for (const p of worn) stamp(p.x, p.y, p.x, p.y, p.r, (x, z) => (p.k ?? 1) * (1 - smoothstep(p.r * 0.35, p.r, Math.hypot(x - p.x, z - p.y))), 1);
  return { size: n, data };
}
