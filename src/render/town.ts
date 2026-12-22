import { BOROUGH, CITY, RANK_IDS, TOWN } from '../sim/ranks';
import type { Building, GameState, Tile } from '../sim/types';
import { hash } from './engine/math';

/**
 * What a settlement looks like beyond its buildings, as it climbs the ladder:
 * trodden paths from the hamlet on, wider ones and a few stalls at the
 * borough, paved streets and a wall at the town, whole quarters by the sea at
 * the top ranks.
 *
 * All of it derives from where the buildings stand and from the rank, so it is
 * worked out once (`planTown`) and kept until `townKey` changes. Nothing here
 * draws: it only says what goes where.
 */

export const HAMLET = RANK_IDS.indexOf('hamlet');
export const METROPOLIS = RANK_IDS.indexOf('metropolis');

/** One tile's length of wall. `x`, `y` is its middle in tile units. */
export interface WallPiece {
  x: number;
  y: number;
  /** Which grid axis it runs along. */
  side: 'x' | 'y';
  /** A street goes through here. */
  gate: boolean;
}

/** A house of the crowd nobody sees up close: the city beyond the village. */
export interface Outskirt {
  x: number;
  y: number;
  yaw: number;
  kind: 'home' | 'tower' | 'dome' | 'lighthouse';
  seed: number;
}

export interface Town {
  streets: Streets | null;
  /** Width of a street, in tiles. */
  width: number;
  paved: boolean;
  /** The square around the fire. */
  square: { x: number; y: number; r: number } | null;
  wallKind: 'palisade' | 'stone';
  wall: WallPiece[];
  towers: Array<{ x: number; y: number }>;
  stalls: Array<{ x: number; y: number; yaw: number; colour: number }>;
  /** Street lanterns, in tile units. */
  lamps: Array<{ x: number; y: number }>;
  outskirts: Outskirt[];
  /** What fills the plots left between the buildings, inside the walls. */
  yards: Yard[];
}

export const YARDS = ['laundry', 'haystack', 'hives', 'crates', 'orchard', 'topiary'] as const;
/** A plot the crowd has made its own: a house, or what lies behind one. */
export interface Yard {
  x: number;
  y: number;
  yaw: number;
  kind: 'home' | (typeof YARDS)[number];
  seed: number;
}

const empty = (): Town => ({ streets: null, width: 0, paved: false, square: null, wallKind: 'palisade', wall: [], towers: [], stalls: [], lamps: [], outskirts: [], yards: [] });

/**
 * Cheap to compute every frame; changes whenever the town must be planned
 * again: another rank, a building more or less or elsewhere.
 */
export function townKey(state: GameState, avoid: { x: number; y: number } | undefined): string {
  let sum = 0;
  for (const b of state.buildings) sum += b.x * 131 + b.y * 17 + (b.kind === 'farm' ? 1 : 7);
  return `${state.rank}|${state.buildings.length}|${sum}|${avoid ? avoid.x * 64 + avoid.y : -1}`;
}

// ------------------------------------------------------------ streets

/** Where the wall runs, between tiles. */
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Streets {
  tiles: Set<number>;
  /** Pairs of neighbouring tiles a street joins. */
  edges: Array<readonly [number, number]>;
  edgeKeys: Set<number>;
  /** Roads that leave town and lose themselves in the grass: from, to, in tiles. */
  trails: Array<readonly [number, number, number, number]>;
}

/** A plain binary heap of (cost, value): the street search is the only user. */
class Heap {
  private readonly keys: number[] = [];
  private readonly values: number[] = [];
  get size(): number {
    return this.keys.length;
  }
  push(key: number, value: number): void {
    const { keys, values } = this;
    let i = keys.length;
    keys.push(key);
    values.push(value);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((keys[p] as number) <= key) break;
      keys[i] = keys[p] as number;
      values[i] = values[p] as number;
      i = p;
    }
    keys[i] = key;
    values[i] = value;
  }
  pop(): number {
    const { keys, values } = this;
    const top = values[0] as number;
    const key = keys.pop() as number;
    const value = values.pop() as number;
    const n = keys.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && (keys[c + 1] as number) < (keys[c] as number)) c++;
        if ((keys[c] as number) >= key) break;
        keys[i] = keys[c] as number;
        values[i] = values[c] as number;
        i = c;
      }
      keys[i] = key;
      values[i] = value;
    }
    return top;
  }
}

/**
 * Streets from the camp to every building but the fields, laid one after the
 * other, nearest first: each new one joins the network where it is cheapest,
 * so they merge into a few lanes instead of a star. The dwellings stand two
 * tiles apart, which leaves lanes between them: streets prefer those, and
 * prefer going straight, so that the plan reads as streets and not as tracks.
 */
function layStreets(state: GameState, extra: ReadonlyArray<readonly [number, number]>, box: Box | null): Streets {
  const { w, h, camp } = state;
  const n = w * h;
  const byId = new Map<number, Building>();
  for (const b of state.buildings) byId.set(b.id, b);
  const cost = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const tile = state.tiles[i] as Tile;
    if (tile.terrain === 'water') {
      cost[i] = Infinity;
      continue;
    }
    const x = i % w;
    const y = (i - x) / w;
    const lane = (x - camp.x) % 2 !== 0 || (y - camp.y) % 2 !== 0;
    let c = lane ? 1 : 1.8;
    const b = tile.building === null ? undefined : byId.get(tile.building);
    if (b) c += b.kind === 'farm' ? 7 : b.kind === 'campfire' ? 0 : 16;
    if (tile.node) c += tile.node.kind === 'rock' ? 3 : 1;
    cost[i] = c;
  }
  const streets: Streets = { tiles: new Set([camp.y * w + camp.x]), edges: [], edgeKeys: new Set(), trails: [] };
  const targets: number[] = [];
  for (const b of state.buildings) {
    if (b.kind === 'farm' || b.kind === 'campfire') continue;
    targets.push(b.y * w + b.x);
  }
  const far = (i: number): number => Math.abs((i % w) - camp.x) + Math.abs(Math.floor(i / w) - camp.y);
  targets.sort((a, b) => far(a) - far(b) || a - b);
  const own = targets.length;
  let roads = 0;
  for (const [x, y] of extra) {
    if (x >= 0 && y >= 0 && x < w && y < h && (state.tiles[y * w + x] as Tile).terrain !== 'water') targets.push(y * w + x);
  }
  const step = [1, w, -1, -w];
  const dist = new Float32Array(n * 4);
  const prev = new Int32Array(n * 4);
  for (const [k, target] of targets.entries()) {
    if (k <= own) roads = streets.edges.length;
    if (streets.tiles.has(target)) continue;
    dist.fill(Infinity);
    const heap = new Heap();
    for (const p of streets.tiles) {
      for (let d = 0; d < 4; d++) {
        dist[p * 4 + d] = 0;
        prev[p * 4 + d] = -1;
        heap.push(0, p * 4 + d);
      }
    }
    let end = -1;
    while (heap.size > 0) {
      const s = heap.pop();
      const tile = s >> 2;
      if (tile === target) {
        end = s;
        break;
      }
      const dir = s & 3;
      const x = tile % w;
      const base = dist[s] as number;
      for (let d = 0; d < 4; d++) {
        if ((d === 0 && x === w - 1) || (d === 2 && x === 0)) continue;
        const next = tile + (step[d] as number);
        if (next < 0 || next >= n) continue;
        // Its own doorstep costs a building nothing; a street already laid is the cheapest ground there is.
        const c = next === target ? 1 : streets.tiles.has(next) ? 0.4 : (cost[next] as number);
        const total = base + c + (d === dir ? 0 : 0.8);
        const key = next * 4 + d;
        if (total < (dist[key] as number)) {
          dist[key] = total;
          prev[key] = s;
          heap.push(total, key);
        }
      }
    }
    for (let s = end; s >= 0 && (prev[s] as number) >= 0; s = prev[s] as number) {
      const a = s >> 2;
      const b = (prev[s] as number) >> 2;
      streets.tiles.add(a);
      const key = Math.min(a, b) * n + Math.max(a, b);
      if (!streets.edgeKeys.has(key)) {
        streets.edgeKeys.add(key);
        streets.edges.push([a, b]);
      }
    }
  }
  if (box && targets.length > own) loosen(state, streets, roads, box);
  return streets;
}

/** Past the gate, a road that leads nowhere in particular goes straight on for a few tiles and fades. */
function loosen(state: GameState, streets: Streets, from: number, box: Box): void {
  const { w, h } = state;
  const out = (i: number): boolean => i % w < box.x0 || i % w > box.x1 || Math.floor(i / w) < box.y0 || Math.floor(i / w) > box.y1;
  const kept = streets.edges.slice(0, from);
  for (const [a, b] of streets.edges.slice(from)) {
    if (out(a) && out(b)) {
      streets.edgeKeys.delete(Math.min(a, b) * w * h + Math.max(a, b));
      continue;
    }
    kept.push([a, b]);
    if (out(a) === out(b)) continue;
    const [near, gate] = out(a) ? [b, a] : [a, b];
    const x = gate % w;
    const y = Math.floor(gate / w);
    const dx = x - (near % w);
    const dy = y - Math.floor(near / w);
    let n = 0;
    while (n < 4) {
      const tile = state.tiles[(y + dy * (n + 1)) * w + x + dx * (n + 1)] as Tile | undefined;
      if (!tile || tile.terrain === 'water' || tile.building !== null) break;
      n++;
    }
    if (n > 0) streets.trails.push([x, y, x + dx * n, y + dy * n]);
  }
  streets.edges = kept;
  streets.tiles = new Set([state.camp.y * w + state.camp.x, ...kept.flat()]);
}

/** How wide a street is, in tiles, for each rank. */
function streetWidth(rank: number): number {
  if (rank < BOROUGH) return rank === HAMLET ? 0.32 : 0.4;
  if (rank < TOWN) return 0.56;
  return rank < CITY ? 0.64 : 0.7;
}

const SIDES = [[0, 1], [1, 0], [-1, 0], [0, -1]] as const;

/** Which way a front looks: the angle from +z, as every model is built. */
export const heading = (dx: number, dy: number): number => Math.atan2(dx, dy);

/** Which way a building looks: to the street at its door, else to the fire everyone gathers around. */
export function frontOf(state: GameState, town: Town, b: { x: number; y: number }): number {
  const { w, h, camp } = state;
  const n = w * h;
  const own = b.y * w + b.x;
  if (town.streets) {
    for (const [dx, dy] of SIDES) {
      const x = b.x + dx;
      const y = b.y + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const next = y * w + x;
      if (town.streets.edgeKeys.has(Math.min(own, next) * n + Math.max(own, next))) return heading(dx, dy);
    }
  }
  const dx = camp.x - b.x;
  const dy = camp.y - b.y;
  if (dx === 0 && dy === 0) return heading(1, 1);
  return Math.abs(dx) > Math.abs(dy) ? heading(Math.sign(dx), 0) : heading(0, Math.sign(dy));
}

/** The quarters of the crowd, along the shores where nothing stands yet. */
function settleOutskirts(state: GameState, streets: Streets, avoid: { x: number; y: number } | undefined): Outskirt[] {
  const { w, h, camp, rank } = state;
  const mega = rank > METROPOLIS;
  const water = (x: number, y: number): boolean => x < 0 || y < 0 || x >= w || y >= h || (state.tiles[y * w + x] as Tile).terrain === 'water';
  const spots: Array<{ x: number; y: number; order: number; far: number }> = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const tile = state.tiles[y * w + x] as Tile;
      if (tile.terrain === 'water' || tile.node || tile.building !== null || streets.tiles.has(y * w + x)) continue;
      const far = Math.hypot(x - camp.x, y - camp.y);
      if (far < 9) continue;
      if (SIDES.some(([dx, dy]) => water(x + dx, y + dy))) continue;
      let shore = false;
      for (let r = 2; r <= (mega ? 4 : 3) && !shore; r++) shore = SIDES.some(([dx, dy]) => water(x + dx * r, y + dy * r));
      if (!shore) continue;
      if (state.buildings.some((b) => Math.abs(b.x - x) <= 1 && Math.abs(b.y - y) <= 1)) continue;
      if (avoid && Math.abs(avoid.x - x) <= 4 && Math.abs(avoid.y - y) <= 4) continue;
      spots.push({ x, y, order: hash(x + 11, y + 5), far });
    }
  }
  spots.sort((a, b) => a.order - b.order);
  const out: Outskirt[] = [];
  const most = mega ? 96 : 44;
  const reach = mega ? 1 : 2;
  for (const p of spots) {
    if (out.length >= most) break;
    if (out.some((o) => Math.max(Math.abs(o.x - p.x), Math.abs(o.y - p.y)) < reach + (hash(p.x, p.y) < 0.4 ? 1 : 0))) continue;
    const dx = camp.x - p.x;
    const dy = camp.y - p.y;
    const yaw = Math.abs(dx) > Math.abs(dy) ? heading(Math.sign(dx), 0) : heading(0, Math.sign(dy) || 1);
    out.push({ x: p.x, y: p.y, yaw, kind: hash(p.y + 23, p.x + 2) > (mega ? 0.86 : 0.93) ? 'tower' : 'home', seed: hash(p.x + 3, p.y + 41) });
  }
  if (out.length > 4) {
    // The great dome stands closest to the village, the lighthouse where the city meets the open sea.
    const by = [...out].sort((a, b) => Math.hypot(a.x - camp.x, a.y - camp.y) - Math.hypot(b.x - camp.x, b.y - camp.y));
    (by[0] as Outskirt).kind = 'dome';
    (by[by.length - 1] as Outskirt).kind = 'lighthouse';
  }
  return out;
}

/**
 * Inside the walls no plot stays bare for long: the village only holds a
 * sample of its people, and the rest have to live somewhere. Houses line the
 * streets, yards and small orchards lie behind them. Whatever the rules build
 * later on simply takes the place back.
 */
function fillPlots(state: GameState, town: Town, streets: Streets, box: Box): Yard[] {
  const { w, camp, rank } = state;
  const out: Yard[] = [];
  const stalls = new Set(town.stalls.map((s) => s.y * w + s.x));
  const homes = rank >= METROPOLIS ? 0.92 : rank >= CITY ? 0.75 : 0.2;
  const yards = rank >= CITY ? 0.8 : 0.5;
  const square = Math.ceil((town.square?.r ?? 0) + 0.4);
  for (let y = Math.ceil(box.y0); y <= Math.floor(box.y1); y++) {
    for (let x = Math.ceil(box.x0); x <= Math.floor(box.x1); x++) {
      const i = y * w + x;
      const tile = state.tiles[i] as Tile;
      if (tile.terrain !== 'grass' || tile.node || tile.building !== null || streets.tiles.has(i) || stalls.has(i)) continue;
      if (Math.hypot(x - camp.x, y - camp.y) < square + 0.6) continue;
      // The walk along the wall stays clear.
      if (x - box.x0 < 1 || box.x1 - x < 1 || y - box.y0 < 1 || box.y1 - y < 1) continue;
      const street = SIDES.find(([dx, dy]) => streets.tiles.has((y + dy) * w + x + dx));
      const seed = hash(x + 61, y + 17);
      const pick = hash(y + 5, x + 83);
      if (street && pick < homes) out.push({ x, y, yaw: heading(street[0], street[1]), kind: 'home', seed });
      else if (hash(x + 2, y + 47) < yards) {
        const kind = YARDS[Math.floor(seed * YARDS.length * 0.9999)] as (typeof YARDS)[number];
        out.push({ x, y, yaw: Math.floor(pick * 4) * (Math.PI / 2), kind, seed });
      }
    }
  }
  return out;
}

// --------------------------------------------------------- everything

export function planTown(state: GameState, avoid: { x: number; y: number } | undefined): Town {
  const { rank, camp, w, h } = state;
  if (rank < HAMLET) return empty();
  const land = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && (state.tiles[y * w + x] as Tile).terrain !== 'water';

  // The wall goes round the built-up heart: whatever stands close enough to the camp, fields and harbour left outside.
  let wallBox: Box | null = null;
  const stubs: Array<readonly [number, number]> = [];
  if (rank >= TOWN) {
    let x0 = camp.x - 2;
    let y0 = camp.y - 2;
    let x1 = camp.x + 2;
    let y1 = camp.y + 2;
    for (const b of state.buildings) {
      if (b.kind === 'farm' || b.monument?.shape === 'pier') continue;
      if (Math.max(Math.abs(b.x - camp.x), Math.abs(b.y - camp.y)) > 9) continue;
      x0 = Math.min(x0, b.x);
      y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x);
      y1 = Math.max(y1, b.y);
    }
    // One lane between the last houses and the wall, which itself runs along tile edges.
    wallBox = { x0: x0 - 1.5, y0: y0 - 1.5, x1: x1 + 1.5, y1: y1 + 1.5 };
    // A road out through each side, on the lane next to the camp's own row.
    stubs.push([wallBox.x1 + 1.5, camp.y + 1], [camp.x + 1, wallBox.y1 + 1.5], [wallBox.x0 - 1.5, camp.y - 1], [camp.x - 1, wallBox.y0 - 1.5]);
  }

  const streets = layStreets(state, stubs, wallBox);
  const town = empty();
  town.streets = streets;
  town.width = streetWidth(rank);
  town.paved = rank >= TOWN;
  if (rank >= BOROUGH) {
    const fire = state.buildings.find((b) => b.kind === 'campfire');
    town.square = { x: fire ? (fire.x + camp.x) / 2 : camp.x, y: fire ? (fire.y + camp.y) / 2 : camp.y, r: rank >= TOWN ? 1.75 : 1.5 };
  }

  if (wallBox) {
    town.wallKind = rank >= CITY ? 'stone' : 'palisade';
    const n = w * h;
    const crossed = (ax: number, ay: number, bx: number, by: number): boolean => {
      const a = ay * w + ax;
      const b = by * w + bx;
      return streets.edgeKeys.has(Math.min(a, b) * n + Math.max(a, b));
    };
    for (const edge of [wallBox.y0, wallBox.y1]) {
      for (let x = wallBox.x0 + 0.5; x <= wallBox.x1 - 0.5; x++) {
        if (!land(x, edge - 0.5) || !land(x, edge + 0.5)) continue;
        town.wall.push({ x, y: edge, side: 'x', gate: crossed(x, edge - 0.5, x, edge + 0.5) });
      }
    }
    for (const edge of [wallBox.x0, wallBox.x1]) {
      for (let y = wallBox.y0 + 0.5; y <= wallBox.y1 - 0.5; y++) {
        if (!land(edge - 0.5, y) || !land(edge + 0.5, y)) continue;
        town.wall.push({ x: edge, y, side: 'y', gate: crossed(edge - 0.5, y, edge + 0.5, y) });
      }
    }
    for (const [x, y] of [[wallBox.x0, wallBox.y0], [wallBox.x1, wallBox.y0], [wallBox.x0, wallBox.y1], [wallBox.x1, wallBox.y1]] as const) {
      const inside = land(x < camp.x ? x + 0.5 : x - 0.5, y < camp.y ? y + 0.5 : y - 0.5);
      if (inside) town.towers.push({ x, y });
    }
  }

  if (rank >= BOROUGH) {
    const free = (x: number, y: number): boolean => {
      if (!land(x, y)) return false;
      const tile = state.tiles[y * w + x] as Tile;
      return tile.building === null && tile.node === null && !streets.tiles.has(y * w + x);
    };
    // Stalls on the empty plots closest to the square, beside a street.
    const plots: Array<{ x: number; y: number; d: number; yaw: number }> = [];
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = camp.x + dx;
        const y = camp.y + dy;
        const d = Math.abs(dx) + Math.abs(dy);
        if (d < 2 || !free(x, y)) continue;
        const beside = SIDES.find(([ex, ey]) => streets.tiles.has((y + ey) * w + x + ex));
        if (beside) plots.push({ x, y, d: d + hash(x, y) * 0.5, yaw: heading(beside[0], beside[1]) });
      }
    }
    plots.sort((a, b) => a.d - b.d);
    const wanted = rank >= CITY ? 4 : rank >= TOWN ? 3 : 2;
    for (const p of plots) {
      if (town.stalls.length >= wanted) break;
      // Never two side by side: a market day, not a market hall.
      if (town.stalls.some((s) => Math.abs(s.x - p.x) + Math.abs(s.y - p.y) < 3)) continue;
      town.stalls.push({ x: p.x, y: p.y, yaw: p.yaw, colour: town.stalls.length });
    }
    // Lanterns along the streets, at the far corner of a tile so that nobody walks into them.
    const most = rank >= METROPOLIS ? 36 : rank >= CITY ? 24 : rank >= TOWN ? 16 : 10;
    const every = rank >= METROPOLIS ? 2 : 3;
    const range = rank >= METROPOLIS ? 11 : rank >= TOWN ? 8 : 5;
    const candidates: Array<{ x: number; y: number; d: number }> = [];
    for (const i of streets.tiles) {
      const x = i % w;
      const y = (i - x) / w;
      const d = Math.abs(x - camp.x) + Math.abs(y - camp.y);
      if (d < 2 || d > range || (x + y * 2) % every !== 0) continue;
      if ((state.tiles[i] as Tile).building !== null) continue;
      candidates.push({ x: x - 0.42, y: y - 0.42, d });
    }
    candidates.sort((a, b) => a.d - b.d || a.x - b.x || a.y - b.y);
    town.lamps = candidates.slice(0, most).map(({ x, y }) => ({ x, y }));
  }

  if (wallBox) town.yards = fillPlots(state, town, streets, wallBox);
  if (rank >= METROPOLIS) town.outskirts = settleOutskirts(state, streets, avoid);
  return town;
}
