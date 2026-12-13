import { BOROUGH, CITY, RANK_IDS, TOWN } from '../sim/ranks';
import type { Building, GameState, SeasonId, Tile } from '../sim/types';
import { SNOW, TH, TW, blob, hash, outline, roundRect, shadow, snowCap, toScreenX, toScreenY, type Ctx } from './shapes';

/**
 * What a settlement looks like beyond its buildings, as it climbs the ladder:
 * trodden paths from the hamlet on, wider ones and a few stalls at the
 * borough, paved streets and a wall at the town, a skyline along the far
 * shore at the top ranks.
 *
 * All of it derives from where the buildings stand and from the rank, so it is
 * worked out once (`buildTownscape`) and kept until `townKey` changes: the
 * streets are searched and painted into an offscreen canvas, the wall is cut
 * into small sprites, the skyline is painted once. The renderer then paints
 * streets and skyline into its cached ground, so a frame pays for neither.
 */

export const HAMLET = RANK_IDS.indexOf('hamlet');
export const METROPOLIS = RANK_IDS.indexOf('metropolis');

/** A painted canvas and where its top-left corner sits in world pixels. */
export interface Layer {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
}

/** One tile's length of wall. `x`, `y` is its middle in tile units: one of them ends in .5, which is what sorts it between the tiles it parts. */
export interface WallPiece {
  x: number;
  y: number;
  /** Which grid axis it runs along: 'x' goes down-right on screen, 'y' down-left. */
  side: 'x' | 'y';
  /** On the viewer's side of the town: kept low and translucent, so that nobody hides behind it. */
  near: boolean;
  /** A street goes through here. */
  gate: boolean;
}

export interface Townscape {
  /** Streets and square, and the far skyline: painted into the ground by the renderer, then let go. */
  streets: Layer | null;
  wallKind: 'palisade' | 'stone';
  wall: WallPiece[];
  towers: Array<{ x: number; y: number; near: boolean }>;
  /** Wall sprites, drawn at twice their size for sharpness: [far x, far y, near x, near y]. */
  sprites: HTMLCanvasElement[];
  stalls: Array<{ x: number; y: number; colour: number }>;
  /** Street lanterns, in tile units. */
  lamps: Array<{ x: number; y: number }>;
  skyline: Layer | null;
  /** The lit windows of the skyline, blitted over the night. */
  skylineLights: Layer | null;
}

/** Nothing yet: a camp or a tribe. A fresh object each time, since the renderer lets go of the layers it has used. */
const empty = (): Townscape => ({ streets: null, wallKind: 'palisade', wall: [], towers: [], sprites: [], stalls: [], lamps: [], skyline: null, skylineLights: null });

/** Pixels of sprite per world pixel. */
const SPRITE_SCALE = 2;
const SPRITE_W = 44;
const SPRITE_H = 48;
/** Where the middle of the wall's foot sits in a sprite. */
const SPRITE_OX = SPRITE_W / 2;
const SPRITE_OY = SPRITE_H - 12;

/**
 * Cheap to compute every frame; changes whenever the townscape must be
 * redone: another rank, another season, a building more or less or elsewhere.
 */
export function townKey(state: GameState, season: SeasonId, avoid: { x: number; y: number } | undefined): string {
  if (state.rank < HAMLET) return '';
  let sum = 0;
  for (const b of state.buildings) sum += b.x * 131 + b.y * 17 + (b.kind === 'farm' ? 1 : 7);
  return `${state.rank}|${season}|${state.buildings.length}|${sum}|${avoid ? avoid.x * 64 + avoid.y : -1}`;
}

// ------------------------------------------------------------ streets

interface Streets {
  tiles: Set<number>;
  /** Pairs of neighbouring tiles a street joins. */
  edges: Array<readonly [number, number]>;
  edgeKeys: Set<number>;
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
function layStreets(state: GameState, extra: ReadonlyArray<readonly [number, number]>): Streets {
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
  const streets: Streets = { tiles: new Set([camp.y * w + camp.x]), edges: [], edgeKeys: new Set() };
  const targets: number[] = [];
  for (const b of state.buildings) {
    if (b.kind === 'farm' || b.kind === 'campfire') continue;
    targets.push(b.y * w + b.x);
  }
  const far = (i: number): number => Math.abs((i % w) - camp.x) + Math.abs(Math.floor(i / w) - camp.y);
  targets.sort((a, b) => far(a) - far(b) || a - b);
  for (const [x, y] of extra) {
    if (x >= 0 && y >= 0 && x < w && y < h && (state.tiles[y * w + x] as Tile).terrain !== 'water') targets.push(y * w + x);
  }
  const step = [1, w, -1, -w];
  const dist = new Float32Array(n * 4);
  const prev = new Int32Array(n * 4);
  for (const target of targets) {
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
  return streets;
}

// --------------------------------------------------------- ground layer

/** How wide a street is, in pixels across, for each rank. */
function streetWidth(rank: number): number {
  if (rank < BOROUGH) return rank === HAMLET ? 9 : 11;
  if (rank < TOWN) return 17;
  return rank < CITY ? 19 : 21;
}

function paintGround(state: GameState, streets: Streets, season: SeasonId): Layer | null {
  const { w, rank } = state;
  const winter = season === 'winter';
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const i of streets.tiles) {
    const x = i % w;
    const y = (i - x) / w;
    x0 = Math.min(x0, toScreenX(x, y));
    x1 = Math.max(x1, toScreenX(x, y));
    y0 = Math.min(y0, toScreenY(x, y));
    y1 = Math.max(y1, toScreenY(x, y));
  }
  if (x0 > x1) return null;
  // Room for the square around the camp and for the round ends of the streets.
  x0 = Math.floor(x0 - TW * 2.5);
  y0 = Math.floor(y0 - TH * 2.5);
  const width = Math.ceil(x1 + TW * 2.5 - x0);
  const height = Math.ceil(y1 + TH * 2.5 - y0);
  const make = (): [HTMLCanvasElement, Ctx] => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d') as Ctx;
    ctx.translate(-x0, -y0);
    return [canvas, ctx];
  };
  const [canvas, ctx] = make();
  const paved = rank >= TOWN;
  const wide = streetWidth(rank);
  // The square: around the camp and its fire, from the borough on.
  const fire = state.buildings.find((b) => b.kind === 'campfire');
  const px = fire ? (fire.x + state.camp.x) / 2 : state.camp.x;
  const py = fire ? (fire.y + state.camp.y) / 2 : state.camp.y;
  const square = rank >= BOROUGH ? (rank >= TOWN ? 72 : 62) : 0;
  const sx = (i: number): number => toScreenX(i % w, Math.floor(i / w));
  const sy = (i: number): number => toScreenY(i % w, Math.floor(i / w));

  /**
   * Strokes every street at once, in a space twice as tall as the screen: a
   * round brush there is an ellipse lying on the ground here, which is what a
   * path seen from above at this angle looks like.
   */
  const lay = (to: Ctx, colour: string, width: number, bulge: number): void => {
    to.save();
    to.scale(1, 0.5);
    to.lineCap = 'round';
    to.lineJoin = 'round';
    to.strokeStyle = colour;
    to.fillStyle = colour;
    to.lineWidth = width;
    to.beginPath();
    for (const [a, b] of streets.edges) {
      to.moveTo(sx(a), sy(a) * 2);
      to.lineTo(sx(b), sy(b) * 2);
    }
    to.stroke();
    if (bulge > 0) {
      // A trodden path is never a ribbon: it swells and thins from tile to tile.
      for (const i of streets.tiles) {
        const x = i % w;
        const y = (i - x) / w;
        to.beginPath();
        to.arc(sx(i) + (hash(x, y + 40) - 0.5) * 9, sy(i) * 2 + (hash(x + 40, y) - 0.5) * 9, (width / 2) * (0.8 + hash(x + 3, y + 5) * bulge), 0, Math.PI * 2);
        to.fill();
      }
    }
    if (square > 0) {
      to.beginPath();
      to.arc(toScreenX(px, py), toScreenY(px, py) * 2, square + (width - wide) / 2, 0, Math.PI * 2);
      to.fill();
    }
    to.restore();
  };

  if (!paved) {
    const earth = winter ? '#e4e2dc' : season === 'autumn' ? '#d2b684' : '#dac190';
    lay(ctx, winter ? 'rgba(150, 162, 180, 0.4)' : 'rgba(140, 108, 62, 0.38)', wide + 4, 0.55);
    lay(ctx, earth, wide, 0.55);
    // Pebbles and scuffs, so that the earth is not a flat colour.
    for (const i of streets.tiles) {
      const x = i % w;
      const y = (i - x) / w;
      for (let k = 0; k < 3; k++) {
        const fx = sx(i) + (hash(x + k * 7, y) - 0.5) * wide * 1.1;
        const fy = sy(i) + (hash(x, y + k * 7) - 0.5) * wide * 0.5;
        ctx.beginPath();
        ctx.ellipse(fx, fy, 1.6 + hash(x + k, y + k) * 1.4, 0.9, 0, 0, Math.PI * 2);
        ctx.fillStyle = k === 0 ? 'rgba(255, 246, 220, 0.5)' : winter ? 'rgba(150, 130, 105, 0.3)' : 'rgba(140, 108, 62, 0.3)';
        ctx.fill();
      }
    }
    return { canvas, x: x0, y: y0 };
  }

  // Paved: the stones are drawn on a canvas of their own, so that the joints
  // can be ruled across whole tiles and kept only where there is a street.
  const [stones, sctx] = make();
  lay(sctx, winter ? '#d5dbe0' : '#ded7c7', wide, 0);
  sctx.globalCompositeOperation = 'source-atop';
  // Tile space: one unit is one tile, so the joints follow the grid as the walls of the houses do.
  sctx.setTransform(TW / 2, TH / 2, -TW / 2, TH / 2, -x0, -y0);
  const around = new Set<number>();
  for (const i of streets.tiles) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = (i % w) + dx;
        const y = Math.floor(i / w) + dy;
        if (x >= 0 && y >= 0 && x < w && y < state.h) around.add(y * w + x);
      }
    }
  }
  const ROWS = 4;
  const COLS = 3;
  sctx.lineWidth = 0.032;
  sctx.strokeStyle = winter ? 'rgba(120, 132, 150, 0.34)' : 'rgba(128, 112, 90, 0.34)';
  sctx.beginPath();
  for (const i of around) {
    const x = (i % w) - 0.5;
    const y = Math.floor(i / w) - 0.5;
    for (let r = 0; r < ROWS; r++) {
      const ry = y + r / ROWS;
      sctx.moveTo(x, ry);
      sctx.lineTo(x + 1, ry);
      for (let c = 0; c < COLS; c++) {
        const cx = x + (c + (r % 2) * 0.5) / COLS;
        sctx.moveTo(cx, ry);
        sctx.lineTo(cx, ry + 1 / ROWS);
        // Now and then a stone is paler or darker than its neighbours.
        const v = hash(i + r * 13, c * 7 + r);
        if (v < 0.16 || v > 0.86) {
          sctx.fillStyle = v < 0.16 ? 'rgba(255, 255, 255, 0.3)' : 'rgba(128, 112, 90, 0.14)';
          sctx.fillRect(cx, ry, 1 / COLS, 1 / ROWS);
        }
      }
    }
  }
  sctx.stroke();
  // A kerb under the stones; in winter the snow is shovelled to the sides.
  lay(ctx, winter ? 'rgba(255, 255, 255, 0.85)' : 'rgba(120, 104, 84, 0.5)', wide + (winter ? 6 : 3.5), 0);
  ctx.drawImage(stones, x0, y0);
  return { canvas, x: x0, y: y0 };
}

// ---------------------------------------------------------------- wall

/** The two ends of a tile's length of wall, around its middle. */
const ends = (side: 'x' | 'y'): readonly [number, number, number, number] => (side === 'x' ? [-16, -8, 16, 8] : [16, -8, -16, 8]);

function paintWallPiece(ctx: Ctx, kind: 'palisade' | 'stone', side: 'x' | 'y', near: boolean, snowy: boolean): void {
  const [ax, ay, bx, by] = ends(side);
  if (kind === 'palisade') {
    const tall = near ? 8 : 15;
    const stakes = 7;
    for (let i = 0; i < stakes; i++) {
      const f = (i + 0.5) / stakes;
      const x = ax + (bx - ax) * f;
      const y = ay + (by - ay) * f;
      const top = y - tall - (i % 2) * 1.5;
      ctx.beginPath();
      ctx.moveTo(x - 2.5, y + 1);
      ctx.lineTo(x - 2.5, top);
      ctx.lineTo(x, top - 3.2);
      ctx.lineTo(x + 2.5, top);
      ctx.lineTo(x + 2.5, y + 1);
      ctx.closePath();
      ctx.fillStyle = (i + (side === 'x' ? 0 : 1)) % 2 ? '#b08350' : '#9c7040';
      ctx.fill();
      outline(ctx, 0.8);
      if (snowy && i % 2 === 0) blob(ctx, x, top - 2.2, 1.7, SNOW);
    }
    // The rail that holds the stakes together.
    ctx.strokeStyle = 'rgba(95, 62, 32, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ax, ay - tall * 0.55);
    ctx.lineTo(bx, by - tall * 0.55);
    ctx.stroke();
    return;
  }
  const tall = near ? 7 : 14;
  ctx.beginPath();
  ctx.moveTo(ax, ay + 1);
  ctx.lineTo(bx, by + 1);
  ctx.lineTo(bx, by - tall);
  ctx.lineTo(ax, ay - tall);
  ctx.closePath();
  ctx.fillStyle = side === 'x' ? '#d6cebc' : '#c8c0ad';
  ctx.fill();
  outline(ctx, 1);
  ctx.strokeStyle = 'rgba(150, 135, 110, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const [f, v] of [[0.15, 0.3], [0.5, 0.65], [0.78, 0.3]] as const) {
    const x = ax + (bx - ax) * f;
    const y = ay + (by - ay) * f - tall * v;
    ctx.moveTo(x, y);
    ctx.lineTo(x + (bx - ax) * 0.14, y + (by - ay) * 0.14);
  }
  ctx.stroke();
  if (!near) {
    // Merlons along the top.
    for (let i = 0; i < 4; i++) {
      const f = (i + 0.5) / 4;
      const x = ax + (bx - ax) * f;
      const y = ay + (by - ay) * f - tall;
      const dx = (bx - ax) * 0.075;
      const dy = (by - ay) * 0.075;
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy + 0.5);
      ctx.lineTo(x - dx, y - dy - 4);
      ctx.lineTo(x + dx, y + dy - 4);
      ctx.lineTo(x + dx, y + dy + 0.5);
      ctx.closePath();
      ctx.fillStyle = side === 'x' ? '#e0d9c8' : '#d3cbb9';
      ctx.fill();
      outline(ctx, 0.9);
      if (snowy) {
        ctx.strokeStyle = SNOW;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x - dx, y - dy - 4.4);
        ctx.lineTo(x + dx, y + dy - 4.4);
        ctx.stroke();
      }
    }
  } else {
    ctx.strokeStyle = snowy ? SNOW : 'rgba(255, 250, 235, 0.8)';
    ctx.lineWidth = snowy ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(ax, ay - tall + 0.4);
    ctx.lineTo(bx, by - tall + 0.4);
    ctx.stroke();
  }
}

function wallSprites(kind: 'palisade' | 'stone', snowy: boolean): HTMLCanvasElement[] {
  const sprites: HTMLCanvasElement[] = [];
  for (const near of [false, true]) {
    for (const side of ['x', 'y'] as const) {
      const canvas = document.createElement('canvas');
      canvas.width = SPRITE_W * SPRITE_SCALE;
      canvas.height = SPRITE_H * SPRITE_SCALE;
      const ctx = canvas.getContext('2d') as Ctx;
      ctx.scale(SPRITE_SCALE, SPRITE_SCALE);
      ctx.translate(SPRITE_OX, SPRITE_OY);
      // The near wall lets what stands behind it show through.
      ctx.globalAlpha = near ? 0.78 : 1;
      paintWallPiece(ctx, kind, side, near, snowy);
      sprites.push(canvas);
    }
  }
  return sprites;
}

/** One length of wall, from its sprite. The context is at the middle of its foot. */
export function drawWallPiece(ctx: Ctx, town: Townscape, piece: WallPiece): void {
  const sprite = town.sprites[(piece.near ? 2 : 0) + (piece.side === 'x' ? 0 : 1)];
  if (sprite) ctx.drawImage(sprite, -SPRITE_OX, -SPRITE_OY, SPRITE_W, SPRITE_H);
}

function gatePost(ctx: Ctx, x: number, y: number, tall: number, stone: boolean, snowy: boolean): void {
  ctx.fillStyle = stone ? '#d3cbb9' : '#a8794a';
  roundRect(ctx, x - 3.6, y - tall, 7.2, tall + 1.5, 1.5);
  ctx.fill();
  outline(ctx, 1);
  ctx.beginPath();
  ctx.moveTo(x - 5, y - tall + 0.5);
  ctx.lineTo(x, y - tall - 6.5);
  ctx.lineTo(x + 5, y - tall + 0.5);
  ctx.closePath();
  ctx.fillStyle = stone ? '#c5593f' : '#7a5a3c';
  ctx.fill();
  outline(ctx, 1);
  if (snowy) snowCap(ctx, x, y - tall - 3.5, 3, 1.3);
}

/** A gate: two posts either side of the street; on the far side of the town, a beam across and a pennant. */
export function drawGate(ctx: Ctx, town: Townscape, piece: WallPiece, t: number, lit: boolean, snowy: boolean): void {
  const stone = town.wallKind === 'stone';
  const [ax, ay, bx, by] = ends(piece.side);
  const tall = piece.near ? 13 : 25;
  ctx.globalAlpha = piece.near ? 0.85 : 1;
  // The post further from the viewer first.
  if (!piece.near) {
    const beam = tall - 3;
    gatePost(ctx, ax * 0.9, ay * 0.9, tall, stone, snowy);
    ctx.strokeStyle = stone ? '#b3a78f' : '#7a5236';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax * 0.9, ay * 0.9 - beam);
    ctx.lineTo(bx * 0.9, by * 0.9 - beam);
    ctx.stroke();
    gatePost(ctx, bx * 0.9, by * 0.9, tall, stone, snowy);
    // The pennant of the town over the nearer post.
    const wave = Math.sin(t * 3 + piece.x + piece.y) * 1.4;
    ctx.strokeStyle = '#7a5236';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bx * 0.9, by * 0.9 - tall - 6);
    ctx.lineTo(bx * 0.9, by * 0.9 - tall - 15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx * 0.9, by * 0.9 - tall - 15);
    ctx.lineTo(bx * 0.9 + 7, by * 0.9 - tall - 13 + wave);
    ctx.lineTo(bx * 0.9, by * 0.9 - tall - 10.5);
    ctx.closePath();
    ctx.fillStyle = '#e4572e';
    ctx.fill();
  } else {
    gatePost(ctx, ax * 0.9, ay * 0.9, tall, stone, snowy);
    gatePost(ctx, bx * 0.9, by * 0.9, tall, stone, snowy);
  }
  // A lantern on each post: the way home at night.
  for (const [x, y] of [[ax * 0.9, ay * 0.9], [bx * 0.9, by * 0.9]] as const) {
    blob(ctx, x, y - tall * 0.55, 1.9, lit ? '#ffcf5a' : '#8a7f6a');
  }
  ctx.globalAlpha = 1;
}

/** A corner of the wall: a squat round tower under a pointed roof, or a watch post of logs. */
export function drawWallTower(ctx: Ctx, town: Townscape, near: boolean, lit: boolean, snowy: boolean): void {
  const stone = town.wallKind === 'stone';
  const tall = near ? 17 : 27;
  ctx.globalAlpha = near ? 0.85 : 1;
  shadow(ctx, 10, 4.5);
  ctx.beginPath();
  ctx.moveTo(-7.5, 1);
  ctx.lineTo(-6.5, -tall);
  ctx.lineTo(6.5, -tall);
  ctx.lineTo(7.5, 1);
  ctx.quadraticCurveTo(0, 4.5, -7.5, 1);
  ctx.fillStyle = stone ? '#d3cbb9' : '#a8794a';
  ctx.fill();
  outline(ctx, 1.1);
  if (stone) {
    ctx.fillStyle = 'rgba(150, 135, 110, 0.5)';
    for (const [x, y] of [[-4, -6], [1, -12], [-3, -19]] as const) {
      if (-y > tall - 4) continue;
      roundRect(ctx, x, y, 4, 2.4, 1);
      ctx.fill();
    }
  } else {
    ctx.strokeStyle = 'rgba(95, 62, 32, 0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const x of [-2.5, 2.5]) {
      ctx.moveTo(x, 1.5);
      ctx.lineTo(x * 0.9, -tall);
    }
    ctx.stroke();
  }
  ctx.fillStyle = lit ? '#ffd27a' : '#3a2a22';
  roundRect(ctx, -1.3, -tall + 4, 2.6, 5, 1.2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-9.5, -tall + 1);
  ctx.lineTo(0, -tall - 11);
  ctx.lineTo(9.5, -tall + 1);
  ctx.quadraticCurveTo(0, -tall + 3.5, -9.5, -tall + 1);
  ctx.fillStyle = stone ? '#c5593f' : '#7a5a3c';
  ctx.fill();
  outline(ctx, 1.1);
  if (snowy) {
    ctx.beginPath();
    ctx.moveTo(0, -tall - 11);
    ctx.lineTo(-5.5, -tall - 4);
    ctx.quadraticCurveTo(-2.5, -tall - 6, 0, -tall - 4);
    ctx.quadraticCurveTo(2.5, -tall - 6, 5.5, -tall - 4);
    ctx.closePath();
    ctx.fillStyle = SNOW;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------- stalls and lanterns

const AWNINGS: ReadonlyArray<readonly [string, string]> = [
  ['#4f86c6', '#fff3d6'],
  ['#76b041', '#fff3d6'],
  ['#e8a93a', '#fff3d6'],
  ['#a56cc1', '#fff3d6'],
];

/** A market-day stall: a small awning on two poles, a trestle of goods, a crate and a barrel beside it. */
export function drawStall(ctx: Ctx, colour: number, snowy: boolean): void {
  const [a, b] = AWNINGS[colour % AWNINGS.length] as readonly [string, string];
  shadow(ctx, 15, 5.5);
  ctx.strokeStyle = '#7a5236';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const x of [-10, 10]) {
    ctx.moveTo(x, 1);
    ctx.lineTo(x, -17);
  }
  ctx.stroke();
  ctx.fillStyle = '#c99d5e';
  roundRect(ctx, -11, -8, 22, 7, 2);
  ctx.fill();
  outline(ctx, 1);
  const goods = colour % 2 ? ['#e9b96a', '#dca352', '#e9b96a'] : ['#e23d5b', '#76b041', '#f0cf55'];
  goods.forEach((g, i) => blob(ctx, -6 + i * 6, -9.5, 2, g));
  for (let i = 0; i < 4; i++) {
    const x0 = -13 + i * 6.5;
    ctx.beginPath();
    ctx.moveTo(-10.5 + i * 5.25, -23);
    ctx.lineTo(-10.5 + (i + 1) * 5.25, -23);
    ctx.lineTo(x0 + 6.5, -15.5);
    ctx.quadraticCurveTo(x0 + 3.25, -12.5, x0, -15.5);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? b : a;
    ctx.fill();
    outline(ctx, 0.7);
  }
  if (snowy) {
    ctx.fillStyle = SNOW;
    roundRect(ctx, -11, -24.8, 22, 3, 1.5);
    ctx.fill();
  }
  // A crate and a barrel.
  ctx.fillStyle = '#b88d5a';
  roundRect(ctx, 12, -5, 7, 6.5, 1.2);
  ctx.fill();
  outline(ctx, 0.8);
  ctx.beginPath();
  ctx.ellipse(-15.5, -3, 3.4, 4.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#9a6a42';
  ctx.fill();
  outline(ctx, 0.8);
  ctx.strokeStyle = 'rgba(60, 40, 25, 0.5)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-18.6, -4.4);
  ctx.lineTo(-12.4, -4.4);
  ctx.moveTo(-18.6, -1.4);
  ctx.lineTo(-12.4, -1.4);
  ctx.stroke();
}

/** A street lantern on its post. */
export function drawLamp(ctx: Ctx, lit: boolean, snowy: boolean): void {
  ctx.strokeStyle = '#6e4a2a';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 1);
  ctx.lineTo(0, -15);
  ctx.stroke();
  ctx.fillStyle = lit ? '#ffcf5a' : '#f1e6c4';
  roundRect(ctx, -2.4, -20.5, 4.8, 5.8, 1.4);
  ctx.fill();
  outline(ctx, 0.8);
  if (lit) blob(ctx, 0, -17.6, 1.1, '#fff6c9');
  ctx.fillStyle = snowy ? SNOW : '#6e4a2a';
  roundRect(ctx, -3.2, -22, 6.4, 2, 1);
  ctx.fill();
}

// ------------------------------------------------------------- skyline

/** Soft, slightly misted colours: the far city must sit behind the village, never compete with it. */
const HAZE = {
  wall: ['#e9e2d4', '#e2dccf', '#ded9d2'],
  roof: ['#d2826a', '#c97862', '#8fa3c0', '#d8ae68'],
  tower: ['#cfd3dc', '#c5cbd6'],
  cap: ['#93a6c2', '#c98f7c'],
} as const;

/**
 * The rest of the city, hinted at: rows of roofs and a few towers along the
 * far shore of the island, where nothing stands behind them but the sea.
 * Painted once; the lit windows go on a second canvas, laid over the night.
 */
function paintSkyline(state: GameState, season: SeasonId, avoid: { x: number; y: number } | undefined): [Layer | null, Layer | null] {
  const { w, h, camp, rank } = state;
  const snowy = season === 'winter';
  const mega = rank > METROPOLIS;
  const reach = mega ? 30 : 18;
  // The far edge of the island: on each screen column, the land tile furthest from the viewer.
  const spots: Array<{ x: number; y: number }> = [];
  for (let d = -(h - 1); d <= w - 1; d++) {
    if (Math.abs(d - (camp.x - camp.y)) > reach) continue;
    // A megalopolis is two rows deep.
    let rows = mega ? 2 : 1;
    for (let s = Math.abs(d); s <= w + h - 2 && rows > 0; s++) {
      if ((s + d) % 2 !== 0) continue;
      const x = (s + d) / 2;
      const y = (s - d) / 2;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const tile = state.tiles[y * w + x] as Tile;
      if (tile.terrain === 'water') continue;
      // The far city keeps clear of what really stands there, and of the heart of the village.
      const taken =
        state.buildings.some((b) => Math.abs(b.x - x) <= 2 && Math.abs(b.y - y) <= 2) ||
        (avoid !== undefined && Math.abs(avoid.x - x) <= 3 && Math.abs(avoid.y - y) <= 3) ||
        Math.abs(x - camp.x) + Math.abs(y - camp.y) < 10;
      if (!taken) spots.push({ x, y });
      rows--;
    }
  }
  if (spots.length === 0) return [null, null];
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of spots) {
    x0 = Math.min(x0, toScreenX(p.x, p.y));
    x1 = Math.max(x1, toScreenX(p.x, p.y));
    y0 = Math.min(y0, toScreenY(p.x, p.y));
    y1 = Math.max(y1, toScreenY(p.x, p.y));
  }
  x0 = Math.floor(x0 - 60);
  y0 = Math.floor(y0 - 110);
  const make = (): [HTMLCanvasElement, Ctx] => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(x1 + 60 - x0);
    canvas.height = Math.ceil(y1 + 24 - y0);
    const ctx = canvas.getContext('2d') as Ctx;
    ctx.translate(-x0, -y0);
    return [canvas, ctx];
  };
  const [day, ctx] = make();
  const [night, lights] = make();
  lights.fillStyle = '#ffd98a';
  const windowAt = (x: number, y: number, v: number): void => {
    ctx.fillStyle = 'rgba(120, 140, 170, 0.5)';
    ctx.fillRect(x, y, 1.6, 2.2);
    if (v < 0.6) lights.fillRect(x - 0.2, y - 0.2, 2, 2.6);
  };
  const edge = 'rgba(90, 80, 90, 0.28)';
  const block = (x: number, y: number, bw: number, bh: number, v: number): void => {
    ctx.fillStyle = HAZE.wall[Math.floor(v * 30) % HAZE.wall.length] as string;
    roundRect(ctx, x - bw / 2, y - bh, bw, bh + 2, 1.2);
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = edge;
    ctx.stroke();
    for (let wy = y - bh + 3.5; wy < y - 4; wy += 6) {
      for (let wx = x - bw / 2 + 2.2; wx < x + bw / 2 - 2.5; wx += 4.2) windowAt(wx, wy, hash(wx, wy));
    }
    ctx.beginPath();
    ctx.moveTo(x - bw / 2 - 1.8, y - bh + 0.6);
    ctx.lineTo(x, y - bh - bw * 0.42);
    ctx.lineTo(x + bw / 2 + 1.8, y - bh + 0.6);
    ctx.closePath();
    ctx.fillStyle = snowy ? SNOW : (HAZE.roof[Math.floor(v * 70) % HAZE.roof.length] as string);
    ctx.fill();
    ctx.stroke();
  };
  const tower = (x: number, y: number, th: number, v: number): void => {
    ctx.fillStyle = HAZE.tower[v < 0.5 ? 0 : 1];
    roundRect(ctx, x - 3.6, y - th, 7.2, th + 2, 1.2);
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = edge;
    ctx.stroke();
    for (let wy = y - th + 4; wy < y - 5; wy += 8) windowAt(x - 0.8, wy, hash(x, wy));
    ctx.beginPath();
    ctx.moveTo(x - 5, y - th + 0.5);
    ctx.lineTo(x, y - th - 10);
    ctx.lineTo(x + 5, y - th + 0.5);
    ctx.closePath();
    ctx.fillStyle = snowy ? SNOW : HAZE.cap[v < 0.5 ? 0 : 1];
    ctx.fill();
    ctx.stroke();
  };
  // From the furthest spot to the nearest, so that each row stands in front of the one behind.
  spots.sort((a, b) => a.x + a.y - (b.x + b.y) || a.x - b.x);
  const middle = spots.reduce((best, p) => (Math.abs(p.x - p.y - (camp.x - camp.y)) < Math.abs(best.x - best.y - (camp.x - camp.y)) ? p : best), spots[0] as { x: number; y: number });
  const tip = spots.reduce((best, p) => (p.x - p.y > best.x - best.y ? p : best), spots[0] as { x: number; y: number });
  for (const p of spots) {
    const sx = toScreenX(p.x, p.y);
    const sy = toScreenY(p.x, p.y) - 2;
    const v = hash(p.x + 11, p.y + 5);
    const u = hash(p.y + 23, p.x + 2);
    if (p === middle) {
      // The great dome, in the middle of it all.
      block(sx, sy - 6, 30, 20, 0.2);
      ctx.beginPath();
      ctx.arc(sx, sy - 27, 12, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = snowy ? SNOW : '#9fb0c6';
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = edge;
      ctx.stroke();
      blob(ctx, sx, sy - 41, 1.8, '#e8c66a');
      ctx.fillStyle = '#e8c66a';
      ctx.fillRect(sx - 0.5, sy - 41, 1, 3);
      continue;
    }
    if (p === tip) {
      // A lighthouse where the city meets the open sea.
      ctx.beginPath();
      ctx.moveTo(sx - 5.5, sy - 4);
      ctx.lineTo(sx - 3.4, sy - 46);
      ctx.lineTo(sx + 3.4, sy - 46);
      ctx.lineTo(sx + 5.5, sy - 4);
      ctx.closePath();
      ctx.fillStyle = '#f1ece2';
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = edge;
      ctx.stroke();
      ctx.fillStyle = '#d98a7c';
      ctx.fillRect(sx - 4.4, sy - 22, 8.8, 5);
      ctx.fillRect(sx - 3.8, sy - 36, 7.6, 5);
      ctx.fillStyle = '#fff3c4';
      roundRect(ctx, sx - 3.2, sy - 52, 6.4, 6, 1.5);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sx - 4.6, sy - 51.5);
      ctx.lineTo(sx, sy - 58);
      ctx.lineTo(sx + 4.6, sy - 51.5);
      ctx.closePath();
      ctx.fillStyle = snowy ? SNOW : '#c98f7c';
      ctx.fill();
      ctx.stroke();
      // Its lamp, and the soft halo around it.
      lights.fillStyle = 'rgba(255, 226, 150, 0.35)';
      lights.beginPath();
      lights.arc(sx, sy - 49, 9, 0, Math.PI * 2);
      lights.fill();
      lights.fillStyle = '#fff3c4';
      lights.fillRect(sx - 2.6, sy - 51.4, 5.2, 4.8);
      lights.fillStyle = '#ffd98a';
      continue;
    }
    // A back row of tall things, then the roofs in front of it.
    if (v > (mega ? 0.55 : 0.75)) tower(sx - 10 + u * 20, sy - 9, (mega ? 40 : 32) + u * 16, u);
    block(sx - 13 + v * 6, sy - 7, 15 + u * 5, (mega ? 24 : 17) + v * 14, v);
    block(sx + 10 - u * 6, sy - 5, 14 + v * 5, (mega ? 17 : 13) + u * 11, u);
    block(sx - 1 + (v - 0.5) * 8, sy, 13 + v * 6, 9 + u * 7 + (mega ? 4 : 0), (u + v) / 2);
  }
  // A veil of sea mist over the whole: it is far away.
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = snowy ? 'rgba(226, 236, 246, 0.3)' : 'rgba(196, 222, 240, 0.15)';
  ctx.fillRect(x0, y0, day.width, day.height);
  return [
    { canvas: day, x: x0, y: y0 },
    { canvas: night, x: x0, y: y0 },
  ];
}

// --------------------------------------------------------- everything

export function buildTownscape(state: GameState, season: SeasonId, avoid: { x: number; y: number } | undefined): Townscape {
  const { rank, camp, w, h } = state;
  if (rank < HAMLET) return empty();
  const snowy = season === 'winter';
  const land = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && (state.tiles[y * w + x] as Tile).terrain !== 'water';

  // The wall goes round the built-up heart: whatever stands close enough to the camp, fields and harbour left outside.
  let wallBox: { x0: number; y0: number; x1: number; y1: number } | null = null;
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

  const streets = layStreets(state, stubs);
  const town = empty();
  town.streets = paintGround(state, streets, season);

  if (wallBox) {
    town.wallKind = rank >= CITY ? 'stone' : 'palisade';
    town.sprites = wallSprites(town.wallKind, snowy);
    const n = w * h;
    const crossed = (ax: number, ay: number, bx: number, by: number): boolean => {
      const a = ay * w + ax;
      const b = by * w + bx;
      return streets.edgeKeys.has(Math.min(a, b) * n + Math.max(a, b));
    };
    for (const [edge, near] of [[wallBox.y0, false], [wallBox.y1, true]] as const) {
      for (let x = wallBox.x0 + 0.5; x <= wallBox.x1 - 0.5; x++) {
        if (!land(x, edge - 0.5) || !land(x, edge + 0.5)) continue;
        town.wall.push({ x, y: edge, side: 'x', near, gate: crossed(x, edge - 0.5, x, edge + 0.5) });
      }
    }
    for (const [edge, near] of [[wallBox.x0, false], [wallBox.x1, true]] as const) {
      for (let y = wallBox.y0 + 0.5; y <= wallBox.y1 - 0.5; y++) {
        if (!land(edge - 0.5, y) || !land(edge + 0.5, y)) continue;
        town.wall.push({ x: edge, y, side: 'y', near, gate: crossed(edge - 0.5, y, edge + 0.5, y) });
      }
    }
    for (const [x, y] of [[wallBox.x0, wallBox.y0], [wallBox.x1, wallBox.y0], [wallBox.x0, wallBox.y1], [wallBox.x1, wallBox.y1]] as const) {
      const inside = land(x < camp.x ? x + 0.5 : x - 0.5, y < camp.y ? y + 0.5 : y - 0.5);
      if (inside) town.towers.push({ x, y, near: x > camp.x && y > camp.y });
    }
  }

  if (rank >= BOROUGH) {
    const free = (x: number, y: number): boolean => {
      if (!land(x, y)) return false;
      const tile = state.tiles[y * w + x] as Tile;
      return tile.building === null && tile.node === null && !streets.tiles.has(y * w + x);
    };
    // Stalls on the empty plots closest to the square, beside a street.
    const plots: Array<{ x: number; y: number; d: number }> = [];
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = camp.x + dx;
        const y = camp.y + dy;
        const d = Math.abs(dx) + Math.abs(dy);
        // Not right behind a building either: an awning peeping over a roof reads as part of it.
        if (d < 2 || !free(x, y) || (land(x + 1, y + 1) && (state.tiles[(y + 1) * w + x + 1] as Tile).building !== null)) continue;
        const beside = [[1, 0], [0, 1], [-1, 0], [0, -1]].some(([ex, ey]) => streets.tiles.has((y + (ey as number)) * w + x + (ex as number)));
        if (beside) plots.push({ x, y, d: d + hash(x, y) * 0.5 });
      }
    }
    plots.sort((a, b) => a.d - b.d);
    const wanted = rank >= CITY ? 4 : rank >= TOWN ? 3 : 2;
    for (const p of plots) {
      if (town.stalls.length >= wanted) break;
      // Never two side by side: a market day, not a market hall.
      if (town.stalls.some((s) => Math.abs(s.x - p.x) + Math.abs(s.y - p.y) < 3)) continue;
      town.stalls.push({ x: p.x, y: p.y, colour: town.stalls.length });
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

  if (rank >= METROPOLIS) [town.skyline, town.skylineLights] = paintSkyline(state, season, avoid);
  return town;
}

/** A soft warm halo, painted once and blitted wherever a small light shines at night. */
export function glowSprite(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d') as Ctx;
  const glow = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  glow.addColorStop(0, 'rgba(255, 180, 80, 1)');
  glow.addColorStop(1, 'rgba(255, 180, 80, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  return canvas;
}
