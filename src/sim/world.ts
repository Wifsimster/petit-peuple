import type { GameState, Tile } from './types';

export const WORLD_W = 40;
export const WORLD_H = 40;

/** Deterministic random number in [0, 1); the generator state lives in the save. */
export function rand(state: { rng: number }): number {
  state.rng = (state.rng + 0x6d2b79f5) | 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randInt(state: { rng: number }, n: number): number {
  return Math.floor(rand(state) * n);
}

export function pick<T>(state: { rng: number }, items: readonly T[]): T {
  return items[randInt(state, items.length)] as T;
}

export const idx = (state: { w: number }, x: number, y: number): number => y * state.w + x;
export const inBounds = (state: { w: number; h: number }, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < state.w && y < state.h;

export function tileAt(state: GameState, x: number, y: number): Tile | null {
  return inBounds(state, x, y) ? (state.tiles[idx(state, x, y)] as Tile) : null;
}

export const walkable = (tile: Tile): boolean => tile.terrain !== 'water';

/** A sand or grass tile that touches water: a place to fish from. */
export function isShore(state: GameState, x: number, y: number): boolean {
  const tile = tileAt(state, x, y);
  if (!tile || !walkable(tile)) return false;
  for (const [dx, dy] of DIRS) {
    const n = tileAt(state, x + dx, y + dy);
    if (n && n.terrain === 'water') return true;
  }
  return false;
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Smooth random field built from a coarse grid of random values. */
export function makeNoise(rng: { rng: number }, cells: number): (u: number, v: number) => number {
  const size = cells + 1;
  const grid: number[] = [];
  for (let i = 0; i < size * size; i++) grid.push(rand(rng));
  return (u, v) => {
    const fx = Math.min(cells - 1e-6, Math.max(0, u * cells));
    const fy = Math.min(cells - 1e-6, Math.max(0, v * cells));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = smooth(fx - x0);
    const ty = smooth(fy - y0);
    const g = (x: number, y: number): number => grid[y * size + x] as number;
    const a = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * tx;
    const b = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * tx;
    return a + (b - a) * ty;
  };
}

/** An island with a clearing in the middle, a few bushes and rocks close by. */
export function generateWorld(rng: { rng: number }, w: number, h: number): Tile[] {
  const relief = makeNoise(rng, 6);
  const forest = makeNoise(rng, 7);
  const tiles: Tile[] = [];
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - cx, y - cy) / (Math.min(w, h) / 2);
      const e = relief(x / w, y / h) * 0.55 + (1 - d) * 0.75;
      const campDist = Math.hypot(x - cx, y - cy);
      let terrain: Tile['terrain'] = e < 0.3 ? 'water' : e < 0.37 ? 'sand' : 'grass';
      if (campDist < 6) terrain = 'grass';
      const tile: Tile = { terrain, node: null, building: null };
      if (terrain === 'grass' && campDist > 3.5) {
        const f = forest(x / w, y / h);
        const r = rand(rng);
        if (f > 0.56 && r < 0.34) tile.node = { kind: 'tree', amount: 6, regrow: 0 };
        else if (r > 0.955) tile.node = { kind: 'bush', amount: 4, regrow: 0 };
        else if (r > 0.935) tile.node = { kind: 'rock', amount: 1, regrow: 0 };
        else if (r > 0.92 && f > 0.42) tile.node = { kind: 'tree', amount: 6, regrow: 0 };
      }
      tiles.push(tile);
    }
  }
  // The first lessons must be possible whatever the seed: guarantee what they need nearby.
  scatter(rng, tiles, w, h);
  return tiles;
}

/** Berries, wood and stone within a short walk of the middle, whatever the dice made of the land. */
export function scatter(rng: { rng: number }, tiles: Tile[], w: number, h: number): void {
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  const ensure = (kind: 'bush' | 'rock' | 'tree', count: number, amount: number): void => {
    let placed = 0;
    for (let tries = 0; tries < 400 && placed < count; tries++) {
      const a = rand(rng) * Math.PI * 2;
      const r = 4 + rand(rng) * 3.5;
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a) * r);
      const tile = tiles[y * w + x];
      if (!tile || tile.terrain !== 'grass' || tile.node) continue;
      tile.node = { kind, amount, regrow: 0 };
      placed++;
    }
  };
  ensure('bush', 7, 4);
  ensure('tree', 5, 6);
  ensure('rock', 3, 1);
}

// Scratch buffers for the breadth-first search, reused between calls.
let prev = new Int32Array(0);
let stamp = new Int32Array(0);
let queue = new Int32Array(0);
let generation = 0;

/**
 * Shortest walk from (sx, sy) to the nearest tile accepted by `accept`.
 * Returns the tiles to walk through (start excluded, target included),
 * an empty array if the start itself is accepted, or null if nothing is reachable.
 */
export function findPath(
  state: GameState,
  sx: number,
  sy: number,
  accept: (x: number, y: number, tile: Tile) => boolean,
): number[] | null {
  const n = state.w * state.h;
  if (prev.length !== n) {
    prev = new Int32Array(n);
    stamp = new Int32Array(n);
    queue = new Int32Array(n);
    generation = 0;
  }
  generation++;
  const startX = Math.min(state.w - 1, Math.max(0, Math.round(sx)));
  const startY = Math.min(state.h - 1, Math.max(0, Math.round(sy)));
  const start = idx(state, startX, startY);
  let head = 0;
  let tail = 0;
  queue[tail++] = start;
  stamp[start] = generation;
  prev[start] = -1;
  while (head < tail) {
    const cur = queue[head++] as number;
    const x = cur % state.w;
    const y = (cur - x) / state.w;
    if (accept(x, y, state.tiles[cur] as Tile)) {
      const path: number[] = [];
      for (let at = cur; at !== start; at = prev[at] as number) path.push(at);
      return path.reverse();
    }
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(state, nx, ny)) continue;
      const ni = idx(state, nx, ny);
      if (stamp[ni] === generation) continue;
      if (!walkable(state.tiles[ni] as Tile)) continue;
      stamp[ni] = generation;
      prev[ni] = cur;
      queue[tail++] = ni;
    }
  }
  return null;
}

export function pathTo(state: GameState, sx: number, sy: number, tx: number, ty: number): number[] | null {
  return findPath(state, sx, sy, (x, y) => x === tx && y === ty);
}
