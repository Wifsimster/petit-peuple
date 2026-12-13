import { formatPop, population, rankDef } from '../sim/ranks';
import { CHART, HOME_SCALE, LAND, SITES, convoyPhase, knownShare, knownSites, partyAt, placeOf, relief, scoutAt, settlementById, siteOf } from '../sim/realm';
import type { GameState, Party, Settlement, Site, SiteKind } from '../sim/types';

/**
 * The world map: the lands, the islands, the daughter settlements, the
 * pioneers and the explorers on their way, drawn in the same soft hand as the
 * village, and the clouds over everything nobody has seen yet.
 *
 * The world is much larger than the canvas: the view is a window on it that
 * the player drags and zooms. At zoom 1 the home region (the whole map of
 * earlier versions) fills the canvas, as it always did.
 *
 * Land and sea only depend on the seed and on the size of the canvas, so the
 * whole world is painted once into an offscreen canvas (as are the little
 * pictures of the settlements, one per rank); a frame then only copies the
 * part in view and draws what moves. Everything is laid out in the world's
 * own pixels; pictures and names are sized so that they stay readable on
 * screen at any zoom. The map reads the game and never changes it.
 */

/** Something of the map the pointer can be on. */
export type MapTarget = { kind: 'home' } | { kind: 'settlement'; id: number } | { kind: 'party'; id: number } | { kind: 'site'; id: number } | { kind: 'scout'; id: number };

export const sameTarget = (a: MapTarget | null, b: MapTarget | null): boolean =>
  a === b || (!!a && !!b && a.kind === b.kind && ('id' in a ? a.id : 0) === ('id' in b ? b.id : 0));

const FONT = 'ui-rounded, "Nunito", "Segoe UI", system-ui, sans-serif';
const PAPER = '#fff8e8';
const INK = '#4a382b';
const INK_SOFT = '#8a735f';
const ACCENT = '#e4572e';
const GOLD = '#e0a422';
const TUNICS = ['#e4572e', '#4f86c6', '#76b041', '#e8a93a', '#a56cc1', '#3fb8af'];

/** Heights at which the colour changes, from the open sea to the high ground: flat bands, like cut paper. */
const BANDS: ReadonlyArray<readonly [number, number, number, number]> = [
  [LAND - 0.34, 0x3d, 0x93, 0xc6],
  [LAND - 0.17, 0x4a, 0xa0, 0xd0],
  [LAND - 0.07, 0x5c, 0xb0, 0xda],
  [LAND - 0.026, 0x86, 0xca, 0xe4],
  [LAND, 0xb4, 0xe2, 0xec],
  [LAND + 0.022, 0xf5, 0xe6, 0xb3],
  [LAND + 0.17, 0xac, 0xda, 0x76],
  [LAND + 0.33, 0x98, 0xcf, 0x68],
  [LAND + 0.48, 0x86, 0xc2, 0x5e],
  [LAND + 0.64, 0xb4, 0xc4, 0x80],
  [Infinity, 0xcf, 0xcb, 0x9c],
];

/** How large the picture of a settlement of each rank is, before scaling: it visibly grows with rank. */
const ICON: ReadonlyArray<{ w: number; h: number }> = [
  { w: 16, h: 12 },
  { w: 22, h: 12 },
  { w: 24, h: 13 },
  { w: 30, h: 15 },
  { w: 36, h: 19 },
  { w: 42, h: 26 },
  { w: 50, h: 32 },
  { w: 58, h: 40 },
  { w: 72, h: 48 },
];
const iconOf = (rank: number): { w: number; h: number } => ICON[Math.max(0, Math.min(ICON.length - 1, rank))] as { w: number; h: number };
/** The humblest places are drawn a little larger than life, or a tent would be a speck: the ladder still climbs at every rung. */
const ZOOM: readonly number[] = [1.4, 1.4, 1.38, 1.34, 1.3, 1.2, 1.1, 1.02, 1];
const zoomOf = (rank: number): number => ZOOM[Math.max(0, Math.min(ZOOM.length - 1, rank))] as number;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Label {
  rect: Rect;
  name: string;
  pop: string;
  home: boolean;
}

/** A settlement as the map places it: where its picture stands, and its label if there was room for one. */
interface Mark {
  target: MapTarget;
  x: number;
  y: number;
  rank: number;
  scale: number;
  box: Rect;
  name: string;
  pop: string;
  label: Label | null;
}

interface Route {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  cx: number;
  cy: number;
  sea: boolean;
}

const overlap = (a: Rect, b: Rect, pad = 0): boolean => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

/** A small generator of its own: the map's trees and waves never touch the dice of the game. */
function dice(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class WorldMap {
  /** What the player clicked: ringed on the map. */
  selected: MapTarget | null = null;
  /** What the pointer is on: named on the map. */
  hover: MapTarget | null = null;

  private readonly ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  /** The whole world in its own pixels (what it measures on screen at zoom 1), and how large the land's details are drawn on it. */
  private readonly ox = 0;
  private readonly oy = 0;
  private mw = 1;
  private mh = 1;
  private k = 1;
  /** The view: how much the world is magnified, and the point of the world (0..1) at the centre of the canvas. */
  private z = 1;
  private cx = 0.5;
  private cy = 0.5;
  /** The world's pixel at the canvas' corner. */
  private camX = 0;
  private camY = 0;
  /** World pixels per screen pixel for what must stay readable (pictures, names), and the scale of those pictures. */
  private u = 1;
  private ko = 1;
  /** The scale of the ways: they never get thinner than the eye can follow. */
  private kr = 1;
  /** Pixels of the layers painted in advance per world pixel: the whole world must fit in memory. */
  private bd = 1;
  private viewKey = '';

  private base: HTMLCanvasElement | null = null;
  private baseKey = '';
  /** Heights on a coarse grid of the canvas, islands included: what the base was painted from. */
  private field = new Float32Array(0);
  private cols = 0;
  private waves: Array<{ x: number; y: number; phase: number; cell: number }> = [];
  private readonly sprites = new Map<string, HTMLCanvasElement>();
  private readonly routes = new Map<string, Route>();
  private readonly widths = new Map<string, number>();
  private marks: Mark[] = [];
  private marksKey = '';
  /** The ways between settlements, painted once for as long as no settlement appears or moves: dashes are dear to draw. */
  private ways: HTMLCanvasElement | null = null;
  private waysKey = '';
  /** The clouds over what nobody has seen, painted again each time the fog is pushed back. */
  private fog: HTMLCanvasElement | null = null;
  private fogKey = '';
  /** The home island as the base painted it: the clouds never hide it. */
  private isle = { x: 0, y: 0, rx: 0, ry: 0 };

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponible');
    this.ctx = ctx;
  }

  /** Fits the canvas to the room its element has. Everything painted in advance is painted again at the next frame. */
  resize(): void {
    const w = Math.max(1, Math.round(this.canvas.clientWidth));
    const h = Math.max(1, Math.round(this.canvas.clientHeight));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    // The home region stretches with the window, within reason; the world is that region, many times over.
    const aspect = Math.max(0.95, Math.min(1.75, w / h));
    const rw = Math.min(w, h * aspect);
    const rh = rw / aspect;
    this.mw = rw / HOME_SCALE;
    this.mh = rh / HOME_SCALE;
    this.k = Math.max(0.8, Math.min(1.2, Math.min(rw / 880, rh / 590)));
    this.bd = Math.min(dpr, Math.sqrt(BASE_PIXELS / (this.mw * this.mh)));
    this.sprites.clear();
    this.baseKey = '';
    this.marksKey = '';
    this.look();
  }

  // ------------------------------------------------------------- the view

  /** Opens the view on the home island, the home region around it. */
  focus(state: GameState): void {
    if (!this.w) this.resize();
    const home = placeOf(state, 0);
    this.z = 0.9;
    this.cx = home.x;
    this.cy = home.y;
    this.look();
  }

  /** Recentre la carte sur un village-fille, assez près pour que son nom reste lisible. */
  focusSettlement(state: GameState, id: number): void {
    if (!this.w) this.resize();
    const settlement = settlementById(state, id);
    if (!settlement) return;
    const at = placeOf(state, id);
    this.z = Math.max(this.z, 1.8);
    this.cx = at.x;
    this.cy = at.y;
    this.look();
  }

  /** Moves the view by so many screen pixels: the map follows the hand. */
  pan(dx: number, dy: number): void {
    this.cx -= dx / this.z / this.mw;
    this.cy -= dy / this.z / this.mh;
    this.look();
  }

  /** Zooms by `factor` around a point of the canvas, which stays under the pointer. */
  zoom(factor: number, x = this.w / 2, y = this.h / 2): void {
    const before = this.z;
    const wx = this.camX + x / before;
    const wy = this.camY + y / before;
    this.z = before * factor;
    this.look();
    this.cx = (wx - (x - this.w / 2) / this.z) / this.mw;
    this.cy = (wy - (y - this.h / 2) / this.z) / this.mh;
    this.look();
  }

  /** Keeps the view inside the world, and works out everything that depends on it. */
  private look(): void {
    const least = Math.max(this.w / this.mw, this.h / this.mh);
    this.z = Math.max(least, Math.min(Math.max(least, ZOOM_MAX), this.z));
    const halfW = this.w / this.z / 2;
    const halfH = this.h / this.z / 2;
    this.camX = Math.max(0, Math.min(this.mw - halfW * 2, this.cx * this.mw - halfW));
    this.camY = Math.max(0, Math.min(this.mh - halfH * 2, this.cy * this.mh - halfH));
    this.cx = (this.camX + halfW) / this.mw;
    this.cy = (this.camY + halfH) / this.mh;
    // Zoomed out, pictures and names shrink less than the land does: there are fewer pixels, not fewer things to read.
    const g = Math.max(0.74, Math.min(1.12, this.z ** 0.35));
    this.u = g / this.z;
    this.ko = this.k * this.u;
    this.kr = this.k * Math.max(1, 0.75 / this.z);
    const key = this.z.toFixed(3);
    if (key !== this.viewKey) {
      this.viewKey = key;
      this.routes.clear();
      this.marksKey = '';
      this.waysKey = '';
    }
  }

  /** Where a point of the canvas is in the world's pixels. */
  private world(x: number, y: number): { x: number; y: number } {
    return { x: this.camX + x / this.z, y: this.camY + y / this.z };
  }

  /** True when something of this size around a point of the world shows on the canvas. */
  private inView(x: number, y: number, pad: number): boolean {
    return x > this.camX - pad && y > this.camY - pad && x < this.camX + this.w / this.z + pad && y < this.camY + this.h / this.z + pad;
  }

  // ------------------------------------------------------------ geometry

  private px(p: { x: number; y: number }): { x: number; y: number } {
    return { x: this.ox + p.x * this.mw, y: this.oy + p.y * this.mh };
  }

  /** Where a settlement stands on the canvas; 0 is the home village. The hamlet of the home island is put right beside it, whatever the size of the map. */
  private at(state: GameState, id: number): { x: number; y: number } {
    const d = id === 0 ? null : settlementById(state, id);
    if (!d?.local) return this.px(placeOf(state, id));
    const home = this.px(placeOf(state, 0));
    return { x: home.x + (iconOf(state.rank).w * 0.56 * zoomOf(state.rank) * 1.12 + 30) * this.ko, y: home.y - 9 * this.ko };
  }

  /** Height of the painted world at one of its pixels. */
  private heightAt(x: number, y: number): number {
    const cols = this.cols;
    const rows = this.field.length / cols;
    const fx = Math.max(0, Math.min(cols - 1.001, x / GRID));
    const fy = Math.max(0, Math.min(rows - 1.001, y / GRID));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const f = this.field;
    const a = (f[j * cols + i] as number) + ((f[j * cols + i + 1] as number) - (f[j * cols + i] as number)) * (fx - i);
    const b = (f[(j + 1) * cols + i] as number) + ((f[(j + 1) * cols + i + 1] as number) - (f[(j + 1) * cols + i] as number)) * (fx - i);
    return a + (b - a) * (fy - j);
  }

  /**
   * The way between two places: a gentle curve, always the same for the same
   * two ends, so that pioneers walk the very path the carts will take later.
   * It is a sea route when the game says so, or when most of it lies on water
   * (the home village is an island: whoever leaves it crosses the sea).
   */
  private route(a: { x: number; y: number }, b: { x: number; y: number }, overseas: boolean): Route {
    const key = `${a.x.toFixed(1)},${a.y.toFixed(1)},${b.x.toFixed(1)},${b.y.toFixed(1)}`;
    let r = this.routes.get(key);
    if (r) return r;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const side = Math.round(a.x + b.y * 3) % 2 === 0 ? 1 : -1;
    const bend = (s: number): Route => ({ ax: a.x, ay: a.y, bx: b.x, by: b.y, cx: (a.x + b.x) / 2 - dy * s * side, cy: (a.y + b.y) / 2 + dx * s * side, sea: false });
    r = bend(0.1);
    let wet = 0;
    for (let i = 1; i < 10; i++) {
      const p = along(r, i / 10);
      if (this.heightAt(p.x, p.y) < LAND) wet++;
    }
    r.sea = overseas || wet >= 3;
    if (r.sea) {
      const wide = bend(0.2);
      wide.sea = true;
      r = wide;
    }
    this.routes.set(key, r);
    return r;
  }

  // ---------------------------------------------------- painted in advance

  /** Land and sea, rivers, trees and hills: painted once for this seed and this size. */
  private paintBase(state: GameState): void {
    const key = `${state.seed}:${this.mw.toFixed(1)}:${this.mh.toFixed(1)}:${this.bd.toFixed(3)}:${state.rank}`;
    if (this.baseKey === key && this.base) return;
    this.baseKey = key;
    this.routes.clear();
    this.marksKey = '';
    this.fogKey = '';
    const k = this.k;
    const w = this.mw;
    const h = this.mh;
    const sites = state.realm.sites;
    const home = this.px(placeOf(state, 0));
    // The home island is as wide as it takes to carry the village's picture and the hamlet beside it.
    const half = iconOf(state.rank).w * 0.56 * zoomOf(state.rank) * 1.12;
    const shoreL = -(half + 20) * k;
    const shoreR = (half + 30 + 36) * k;
    const isle = { x: home.x + (shoreL + shoreR) / 2, y: home.y - 8 * k, rx: (shoreR - shoreL) / 2 / 0.9, ry: 46 * k };
    this.isle = isle;

    // Heights on a coarse grid. Islands are not in the game's relief (their sites lie in open sea): each is a soft bump raised here.
    const cols = Math.ceil(w / GRID) + 2;
    const rows = Math.ceil(h / GRID) + 2;
    const field = new Float32Array(cols * rows);
    const height = relief(state.seed);
    const bumps = sites
      .filter((s) => s.kind === 'island')
      .map((s) => {
        const p = this.px(s);
        return s.id === state.realm.home
          ? { ...isle, phase: 1.3 }
          : { x: p.x, y: p.y - 2 * k, rx: 30 * k, ry: 22 * k, phase: s.id * 1.7 };
      });
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = i * GRID;
        const y = j * GRID;
        let e = height((x - this.ox) / this.mw, (y - this.oy) / this.mh);
        for (const b of bumps) {
          if (Math.abs(x - b.x) > b.rx * 1.8 || Math.abs(y - b.y) > b.ry * 1.8) continue;
          const dx = (x - b.x) / b.rx;
          const dy = (y - b.y) / b.ry;
          const d2 = dx * dx + dy * dy;
          if (d2 > 3) continue;
          const a = Math.atan2(dy, dx);
          const wobble = 1 + 0.1 * Math.sin(3 * a + b.phase) + 0.06 * Math.sin(5 * a + b.phase * 2);
          e = Math.max(e, LAND + 0.14 * (1 - d2 / (wobble * wobble)));
        }
        field[j * cols + i] = e;
      }
    }
    this.field = field;
    this.cols = cols;

    const base = this.base ?? document.createElement('canvas');
    this.base = base;
    base.width = Math.round(w * this.bd);
    base.height = Math.round(h * this.bd);
    const ctx = base.getContext('2d') as CanvasRenderingContext2D;
    const image = ctx.createImageData(base.width, base.height);
    const data = image.data;
    const soft = 0.006;
    for (let Y = 0; Y < base.height; Y++) {
      const fy = Math.min(rows - 1.001, Y / this.bd / GRID);
      const j = Math.floor(fy);
      const ty = fy - j;
      for (let X = 0; X < base.width; X++) {
        const fx = Math.min(cols - 1.001, X / this.bd / GRID);
        const i = Math.floor(fx);
        const tx = fx - i;
        const n = j * cols + i;
        const a = (field[n] as number) + ((field[n + 1] as number) - (field[n] as number)) * tx;
        const b = (field[n + cols] as number) + ((field[n + cols + 1] as number) - (field[n + cols] as number)) * tx;
        const e = a + (b - a) * ty;
        let band = 0;
        while (e >= (BANDS[band] as (typeof BANDS)[number])[0]) band++;
        const c = BANDS[band] as (typeof BANDS)[number];
        let r = c[1];
        let g = c[2];
        let bl = c[3];
        // A hair of blending just under each edge, so that the bands are crisp without being jagged.
        const edge = c[0] - e;
        if (edge < soft && band + 1 < BANDS.length) {
          const next = BANDS[band + 1] as (typeof BANDS)[number];
          const t = 0.5 * (1 - edge / soft);
          r += (next[1] - r) * t;
          g += (next[2] - g) * t;
          bl += (next[3] - bl) * t;
        }
        const o = (Y * base.width + X) * 4;
        data[o] = r;
        data[o + 1] = g;
        data[o + 2] = bl;
        data[o + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    ctx.setTransform(this.bd, 0, 0, this.bd, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const random = dice(state.seed ^ 0x3a9c11);
    // A river runs from each river valley down to the sea, and a little way up to its source.
    for (const s of sites) if (s.kind === 'river') this.paintRiver(ctx, this.px(s), random);

    // Trees, wheat and hills: thicker around the places known for them, sparse elsewhere. Nothing right where a settlement may stand.
    const spots = sites.map((s) => ({ ...this.px(s), kind: s.kind }));
    const things: Array<{ x: number; y: number; what: 'tree' | 'pine' | 'wheat' | 'hill' | 'tuft'; size: number }> = [];
    const count = Math.round((w * h) / 520);
    for (let n = 0; n < count; n++) {
      const x = random() * w;
      const y = random() * h;
      const roll = random();
      const size = 0.8 + random() * 0.45;
      const e = this.heightAt(x, y);
      if (e < LAND + 0.04) continue;
      let near: SiteKind | null = null;
      let best = 78 * k;
      let blocked = false;
      for (const s of spots) {
        const d = Math.hypot(s.x - x, (s.y - y) * 1.25);
        if (d < 26 * k && !(s.kind === 'island' && d > 12 * k)) blocked = true;
        if (d < best) {
          best = d;
          near = s.kind;
        }
      }
      if (blocked || Math.hypot(x - isle.x, (y - isle.y) * 1.6) < isle.rx * 1.15) continue;
      if (near === 'forest') things.push({ x, y, what: roll < 0.6 ? 'tree' : 'pine', size });
      else if (near === 'hills') {
        if (roll < 0.55) things.push({ x, y, what: 'hill', size });
      } else if (near === 'plain') {
        if (roll < 0.5) things.push({ x, y, what: 'wheat', size });
      } else if (e > LAND + 0.5) {
        if (roll < 0.22) things.push({ x, y, what: 'hill', size: size * 0.85 });
      } else if (roll < 0.1) things.push({ x, y, what: 'tree', size: size * 0.9 });
      else if (roll < 0.16) things.push({ x, y, what: 'pine', size: size * 0.9 });
      else if (roll < 0.3) things.push({ x, y, what: 'tuft', size });
    }
    // A palm or two on the islets, a few trees on the home island: they are small, but they are someone's home.
    for (const b of bumps.slice(1)) things.push({ x: b.x + 11 * k, y: b.y + 1 * k, what: 'tree', size: 0.8 }, { x: b.x - 13 * k, y: b.y + 3 * k, what: 'pine', size: 0.75 });
    const hb = bumps[0];
    if (hb) {
      things.push({ x: hb.x - hb.rx * 0.72, y: hb.y + 2 * k, what: 'tree', size: 0.9 }, { x: hb.x - hb.rx * 0.6, y: hb.y - 14 * k, what: 'pine', size: 0.85 });
      things.push({ x: hb.x + hb.rx * 0.7, y: hb.y + 8 * k, what: 'tree', size: 0.85 }, { x: hb.x + hb.rx * 0.2, y: hb.y - hb.ry * 0.62, what: 'tree', size: 0.8 });
    }
    things.sort((a, b) => a.y - b.y);
    for (const t of things) paintThing(ctx, t.x, t.y, t.what, t.size * k);

    // Where the little waves of the open sea will glint.
    this.waves = [];
    for (let n = 0; n < 4000 && this.waves.length < Math.round((w * h) / 9000); n++) {
      const x = random() * w;
      const y = random() * h;
      if (this.heightAt(x, y) < LAND - 0.1) this.waves.push({ x, y, phase: random() * Math.PI * 2, cell: cellAt(x / w, y / h) });
    }
  }

  private paintRiver(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, random: () => number): void {
    const trace = (dir: 1 | -1, steps: number): Array<{ x: number; y: number }> => {
      const out: Array<{ x: number; y: number }> = [];
      let { x, y } = from;
      let hx = 0;
      let hy = 0;
      for (let n = 0; n < steps; n++) {
        const e = this.heightAt(x, y);
        if (dir === 1 && e < LAND - 0.012) break;
        const gx = this.heightAt(x + 5, y) - this.heightAt(x - 5, y);
        const gy = this.heightAt(x, y + 5) - this.heightAt(x, y - 5);
        const g = Math.hypot(gx, gy) || 1;
        // Downhill, with some of the heading kept: a river meanders, and does not stop in the first hollow.
        hx = hx * 0.55 - (gx / g) * dir * 0.45;
        hy = hy * 0.55 - (gy / g) * dir * 0.45;
        const hl = Math.hypot(hx, hy) || 1;
        const sway = Math.sin(n * 0.55 + from.x) * 0.6;
        x += ((hx / hl) * 1 - (hy / hl) * sway) * 4;
        y += ((hy / hl) * 1 + (hx / hl) * sway) * 4;
        if (x < 0 || y < 0 || x > this.mw || y > this.mh) break;
        out.push({ x, y });
      }
      return out;
    };
    const down = trace(1, 260);
    const up = trace(-1, 10 + Math.floor(random() * 10));
    const path = [...up.reverse(), from, ...down];
    if (path.length < 4) return;
    const stroke = (color: string, width: number): void => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo((path[0] as { x: number }).x, (path[0] as { y: number }).y);
      for (let i = 1; i < path.length - 1; i++) {
        const p = path[i] as { x: number; y: number };
        const q = path[i + 1] as { x: number; y: number };
        ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
      }
      ctx.stroke();
    };
    stroke('#86cae4', 4.2 * this.k);
    stroke('#b4e2ec', 1.6 * this.k);
  }

  /** The picture of a settlement of this rank, painted once at this size. */
  private sprite(rank: number, scale: number): HTMLCanvasElement {
    // Painted at the size it has on screen, whatever the zoom.
    const res = scale * this.dpr * this.z;
    const key = `${rank}:${res.toFixed(3)}`;
    let c = this.sprites.get(key);
    if (c) return c;
    if (this.sprites.size > 90) this.sprites.clear();
    const icon = iconOf(rank);
    c = document.createElement('canvas');
    const pad = 10;
    c.width = Math.ceil((icon.w + pad * 2) * res);
    c.height = Math.ceil((icon.h + pad * 2) * res);
    const ctx = c.getContext('2d') as CanvasRenderingContext2D;
    ctx.setTransform(res, 0, 0, res, (icon.w / 2 + pad) * res, (icon.h + pad) * res);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    paintSettlement(ctx, rank);
    this.sprites.set(key, c);
    return c;
  }

  private drawSprite(rank: number, scale: number, x: number, y: number): void {
    const icon = iconOf(rank);
    const c = this.sprite(rank, scale);
    this.ctx.drawImage(c, x - (icon.w / 2 + 10) * scale, y - (icon.h + 10) * scale, (icon.w + 20) * scale, (icon.h + 20) * scale);
  }

  // ----------------------------------------------------------- the marks

  private textWidth(font: string, text: string): number {
    const key = `${font}|${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      this.ctx.font = font;
      w = this.ctx.measureText(text).width;
      if (this.widths.size > 600) this.widths.clear();
      this.widths.set(key, w);
    }
    return w;
  }

  private nameFont(home: boolean): string {
    return `700 ${(Math.round((home ? 12.5 : 11) * Math.max(0.9, Math.min(1.08, this.k))) * this.u).toFixed(2)}px ${FONT}`;
  }

  private popFont(): string {
    return `600 ${(Math.round(10 * Math.max(0.95, Math.min(1.08, this.k))) * this.u).toFixed(2)}px ${FONT}`;
  }

  /**
   * Where every settlement stands and where its label goes. The largest are
   * served first; a label that finds no free spot around its settlement first
   * gives up its headcount, then is left out (the pointer still shows it).
   * Only worked out again when something that shows has changed.
   */
  private layout(state: GameState): void {
    const all = state.realm.settlements;
    const homeName = state.people?.name ?? 'Ton village';
    let key = `${this.baseKey}|${this.viewKey}|${state.rank}|${homeName}|${formatPop(population(state))}`;
    for (const d of all) key += `|${d.id}:${d.rank}:${d.name}:${formatPop(d.pop)}`;
    if (key === this.marksKey) return;
    this.marksKey = key;
    const k = this.ko;
    const u = this.u;
    const mark = (target: MapTarget, id: number, rank: number, name: string, pop: number, size: number): Mark => {
      const p = this.at(state, id);
      const scale = size * zoomOf(rank);
      const icon = iconOf(rank);
      const box = { x: p.x - (icon.w / 2) * scale, y: p.y - icon.h * scale, w: icon.w * scale, h: (icon.h + 3) * scale };
      return { target, x: p.x, y: p.y, rank, scale, box, name, pop: formatPop(pop), label: null };
    };
    const marks: Mark[] = [mark({ kind: 'home' }, 0, state.rank, homeName, population(state), k * 1.12)];
    for (const d of all) marks.push(mark({ kind: 'settlement', id: d.id }, d.id, d.rank, d.name, d.pop, k * (d.local ? 0.95 : 1)));
    const order = [...marks].sort((a, b) => Number(b.target.kind === 'home') - Number(a.target.kind === 'home') || parsePop(state, b) - parsePop(state, a));
    const placed: Rect[] = [];
    const lineH = Math.round(13 * Math.max(0.95, Math.min(1.08, this.k))) * u;
    // Seen from far away, only names: the headcounts would be a crowd of their own.
    const far = this.z < 0.7;
    for (const m of order) {
      const home = m.target.kind === 'home';
      const local = m.target.kind === 'settlement' && !!settlementById(state, m.target.id)?.local;
      const nameW = this.textWidth(this.nameFont(home), m.name);
      const popW = this.textWidth(this.popFont(), m.pop);
      for (const withPop of far && !home ? [false] : [true, false]) {
        const w = Math.max(nameW, withPop ? popW : 0) + (home ? 18 : 12) * u;
        const h = (withPop ? lineH * 2 : lineH) + (home ? 7 : 5) * u;
        const cx = m.x - w / 2;
        const below = m.box.y + m.box.h + 3 * k;
        const above = m.box.y - h - 3 * u;
        const right = m.box.x + m.box.w + 3 * u;
        const left = m.box.x - w - 3 * u;
        const mid = m.box.y + m.box.h / 2 - h / 2;
        // The hamlet of the home island sits to the right of the village: its label goes further right, or above.
        const spots: Array<[number, number]> = local
          ? [[right, mid], [right, above + h / 2], [cx + w * 0.3, above], [right, below - h / 2]]
          : [[cx, below], [cx, above], [right, mid], [left, mid], [cx + w * 0.35, below], [cx - w * 0.35, below], [right, below - h * 0.6], [left, below - h * 0.6], [cx + w * 0.35, above], [cx - w * 0.35, above]];
        for (const [x, y] of spots) {
          const rect = { x: Math.max(3, Math.min(this.mw - w - 3, x)), y, w, h };
          if (rect.y < 3 || rect.y + h > this.mh - 3) continue;
          if (placed.some((p) => overlap(p, rect, 2 * u)) || marks.some((o) => o !== m && overlap(o.box, rect, u))) continue;
          m.label = { rect, name: m.name, pop: withPop ? m.pop : '', home };
          placed.push(rect);
          break;
        }
        if (m.label) break;
      }
    }
    this.marks = marks;
  }

  // ------------------------------------------------------------- pointing

  /** What lies under a point of the canvas (in CSS pixels from its corner). Pioneers first, then settlements, then free land. */
  targetAt(state: GameState, sx: number, sy: number): MapTarget | null {
    if (!this.base) return null;
    const k = this.ko;
    const { x, y } = this.world(sx, sy);
    for (const p of state.realm.parties) {
      const at = this.partyPoint(state, p);
      if (Math.hypot(at.x - x, at.y - 6 * k - y) < 15 * k) return { kind: 'party', id: p.id };
    }
    for (const s of state.realm.scouts) {
      const at = this.px(scoutAt(state, s));
      if (Math.hypot(at.x - x, at.y - 6 * k - y) < 14 * k) return { kind: 'scout', id: s.id };
    }
    const point = { x, y, w: 0, h: 0 };
    let found: Mark | null = null;
    for (const m of this.marks) if (overlap(m.box, point, 4 * this.u)) found = !found || m.box.w < found.box.w ? m : found;
    if (!found) for (const m of this.marks) if (m.label && overlap(m.label.rect, point, this.u)) found = m;
    if (found) return found.target;
    for (const s of this.freeSites(state)) {
      const p = this.px(s);
      if (Math.hypot(p.x - x, p.y - y) < 15 * k) return { kind: 'site', id: s.id };
    }
    return null;
  }

  /** Where something is on the canvas, and how much room it takes: for a card to open beside it. */
  anchor(state: GameState, target: MapTarget): { x: number; y: number; r: number } | null {
    const at = this.spot(state, target);
    return at ? { x: (at.x - this.camX) * this.z, y: (at.y - this.camY) * this.z, r: at.r * this.z } : null;
  }

  /** The same, in the world's own pixels. */
  private spot(state: GameState, target: MapTarget): { x: number; y: number; r: number } | null {
    if (target.kind === 'party') {
      const p = state.realm.parties.find((o) => o.id === target.id);
      if (!p) return null;
      const at = this.partyPoint(state, p);
      return { x: at.x, y: at.y - 6 * this.ko, r: 16 * this.ko };
    }
    if (target.kind === 'scout') {
      const s = state.realm.scouts.find((o) => o.id === target.id);
      if (!s) return null;
      const at = this.px(scoutAt(state, s));
      return { x: at.x, y: at.y - 6 * this.ko, r: 16 * this.ko };
    }
    if (target.kind === 'site') {
      const s = state.realm.sites[target.id];
      return s ? { ...this.px(s), r: 14 * this.ko } : null;
    }
    const m = this.marks.find((o) => sameTarget(o.target, target));
    return m ? { x: m.x, y: m.box.y + m.box.h / 2, r: Math.max(m.box.w, m.box.h) / 2 + 4 } : null;
  }

  /** The room a settlement takes on the canvas, its label included: what a card opened beside it should leave in view. */
  extent(target: MapTarget): { left: number; right: number } | null {
    const m = this.marks.find((o) => sameTarget(o.target, target));
    if (!m) return null;
    const l = m.label?.rect;
    return { left: (Math.min(m.box.x, l ? l.x : Infinity) - this.camX) * this.z, right: (Math.max(m.box.x + m.box.w, l ? l.x + l.w : -Infinity) - this.camX) * this.z };
  }

  private freeSites(state: GameState): Site[] {
    const realm = state.realm;
    // What nobody has seen is not on the map yet.
    return realm.sites.filter((s) => s.known && s.id !== realm.home && !realm.settlements.some((d) => d.site === s.id && !d.local));
  }

  private partyRoute(state: GameState, p: Party): Route {
    return this.route(this.at(state, p.from), this.px(siteOf(state, p.to)), p.bySea);
  }

  private partyPoint(state: GameState, p: Party): { x: number; y: number } {
    return along(this.partyRoute(state, p), partyAt(state, p).f);
  }

  // ------------------------------------------------------------- a frame

  /** Draws the map as it is now. `t` is a clock in seconds that only makes things bob: the game's own time moves the travellers. */
  draw(state: GameState, t: number): void {
    if (!this.w) this.resize();
    this.paintBase(state);
    this.layout(state);
    this.paintFog(state);
    const ctx = this.ctx;
    const realm = state.realm;
    // Everything below is drawn in the world's own pixels, through the window of the view.
    const k = this.ko;
    const scale = this.dpr * this.z;
    ctx.setTransform(scale, 0, 0, scale, -this.camX * scale, -this.camY * scale);
    ctx.drawImage(this.base as HTMLCanvasElement, 0, 0, this.mw, this.mh);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // The open sea glints, where someone is there to see it.
    const kw = this.kr;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4 * kw;
    for (const wave of this.waves) {
      const a = Math.sin(t * 0.7 + wave.phase);
      if (a <= 0 || !realm.charted[wave.cell] || !this.inView(wave.x, wave.y, 12 * kw)) continue;
      ctx.globalAlpha = a * 0.45;
      const x = wave.x + Math.sin(t * 0.25 + wave.phase) * 3;
      ctx.beginPath();
      ctx.moveTo(x - 5 * kw, wave.y);
      ctx.quadraticCurveTo(x - 2.5 * kw, wave.y - 2.5 * kw, x, wave.y);
      ctx.quadraticCurveTo(x + 2.5 * kw, wave.y + 2.5 * kw, x + 5 * kw, wave.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // The ways: each settlement to the one its founders came from, and the road still ahead of those who travel.
    const all = state.realm.settlements;
    const ways: Array<{ d: Settlement; r: Route }> = [];
    let waysKey = this.baseKey;
    for (const d of all) {
      ways.push({ d, r: this.route(this.at(state, d.parent), this.at(state, d.id), d.overseas) });
      waysKey += `|${d.id}:${d.parent}`;
    }
    if (waysKey !== this.waysKey || !this.ways) {
      this.waysKey = waysKey;
      const layer = this.ways ?? document.createElement('canvas');
      this.ways = layer;
      layer.width = (this.base as HTMLCanvasElement).width;
      layer.height = (this.base as HTMLCanvasElement).height;
      const lc = layer.getContext('2d') as CanvasRenderingContext2D;
      lc.setTransform(this.bd, 0, 0, this.bd, 0, 0);
      lc.clearRect(0, 0, this.mw, this.mh);
      lc.lineCap = 'round';
      for (const { r } of ways) this.strokeRoute(lc, r, 1);
    }
    ctx.drawImage(this.ways, 0, 0, this.mw, this.mh);
    for (const p of state.realm.parties) this.strokeRoute(ctx, this.partyRoute(state, p), 0.55);

    // The wake still ahead of the explorers, out to where they will turn back.
    for (const s of realm.scouts) {
      const at = scoutAt(state, s);
      if (at.back) continue;
      const a = this.px(at);
      const b = this.px(s);
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6 * this.kr;
      ctx.setLineDash([2 * this.kr, 6 * this.kr]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    // The clouds over what nobody has seen: they drift a little, like those of the island.
    if (this.fog) {
      ctx.globalAlpha = 0.97;
      ctx.drawImage(this.fog, Math.sin(t * 0.25) * 3 * this.kr, Math.cos(t * 0.2) * 1.5 * this.kr, this.mw, this.mh);
      ctx.globalAlpha = 1;
    }

    // Free land: a discreet sign, clearer under the pointer or when the creator wishes for that kind of place.
    for (const s of this.freeSites(state)) {
      const p = this.px(s);
      if (!this.inView(p.x, p.y, 14 * k)) continue;
      const target: MapTarget = { kind: 'site', id: s.id };
      const lit = sameTarget(this.hover, target) || sameTarget(this.selected, target);
      const wished = state.realm.wish === s.kind;
      const awaited = state.realm.parties.some((o) => o.to === s.id);
      ctx.globalAlpha = lit ? 1 : wished || awaited ? 0.9 : 0.6;
      const r = (lit ? 10.5 : 8.5) * k;
      ctx.fillStyle = PAPER;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = wished ? GOLD : lit ? INK_SOFT : '#c9b68f';
      ctx.lineWidth = (wished ? 2.2 : 1.3) * k;
      if (awaited) ctx.setLineDash([3 * k, 3 * k]);
      ctx.stroke();
      ctx.setLineDash([]);
      paintSiteGlyph(ctx, s.kind, p.x, p.y, r * 0.62);
      ctx.globalAlpha = 1;
    }

    // Carts and boats of the trade routes, each on its own way.
    const convoy = convoyPhase(state);
    if (convoy) {
      for (const { d, r } of ways) {
        if (d.local) continue;
        // The route is drawn from the parent to the daughter; the convoy leaves from the daughter.
        const f = 1 - convoy.f;
        const p = along(r, f);
        const ahead = along(r, f + (convoy.back ? 0.02 : -0.02));
        const flip = ahead.x < p.x ? -1 : 1;
        if (r.sea) paintBoat(ctx, p.x, p.y + Math.sin(t * 2 + d.id) * 1.1 * k, k * 0.95, flip, Math.sin(t * 1.6 + d.id) * 0.07, '#fff3d6');
        else paintCart(ctx, p.x, p.y + Math.abs(Math.sin(t * 7 + d.id)) * -0.9 * k, k * 1.25, flip);
      }
    }

    // What the player picked, ringed under its picture.
    const sel = this.selected ? this.spot(state, this.selected) : null;
    if (sel && this.selected?.kind !== 'party' && this.selected?.kind !== 'scout') {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2.4 * k;
      ctx.setLineDash([5 * k, 4 * k]);
      ctx.lineDashOffset = -t * 8;
      ctx.beginPath();
      ctx.ellipse(sel.x, sel.y + (this.selected?.kind === 'site' ? 0 : sel.r * 0.35), sel.r + 5 * k, (sel.r + 5 * k) * (this.selected?.kind === 'site' ? 1 : 0.72), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
    }

    // Settlements, the farthest first.
    const byDepth = [...this.marks].sort((a, b) => a.y - b.y);
    for (const m of byDepth) {
      if (m.target.kind === 'home') {
        // The home village: a ring of light that breathes, and a star above.
        const pulse = 0.5 + 0.5 * Math.sin(t * 2);
        ctx.strokeStyle = GOLD;
        ctx.globalAlpha = 0.55 + 0.35 * pulse;
        ctx.lineWidth = (2.2 + pulse) * k;
        ctx.beginPath();
        ctx.ellipse(m.x, m.y - 1 * k, m.box.w * 0.62 + (3 + pulse * 2) * k, m.box.w * 0.24 + (4 + pulse) * k, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      this.drawSprite(m.rank, m.scale, m.x, m.y);
      if (m.target.kind === 'home') paintStar(ctx, m.x, m.box.y - 8 * k + Math.sin(t * 2) * 1.2 * k, 6.5 * k);
    }

    // Pioneers: on foot with their bundles, or in a boat.
    for (const p of state.realm.parties) {
      const r = this.partyRoute(state, p);
      const f = partyAt(state, p).f;
      const at = along(r, f);
      const flip = along(r, Math.min(1, f + 0.02)).x < at.x - 0.01 || (f > 0.98 && r.bx < r.ax) ? -1 : 1;
      const target: MapTarget = { kind: 'party', id: p.id };
      if (sameTarget(this.selected, target) || sameTarget(this.hover, target)) {
        ctx.fillStyle = 'rgba(255, 248, 232, 0.75)';
        ctx.beginPath();
        ctx.ellipse(at.x, at.y - 5 * k, 17 * k, 13 * k, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 2 * k;
        ctx.stroke();
      }
      if (r.sea) {
        paintBoat(ctx, at.x, at.y + Math.sin(t * 2.2 + p.id) * 1.4 * k, k * 1.3, flip, Math.sin(t * 1.7 + p.id) * 0.09, '#ffffff');
        paintHeads(ctx, at.x, at.y + Math.sin(t * 2.2 + p.id) * 1.4 * k, k * 1.3, flip, p.id);
      } else paintWalkers(ctx, at.x, at.y, k * 1.2, flip, t, p.id, Math.min(3, Math.max(1, p.size)));
      if (p.blessed) paintSpark(ctx, at.x + 9 * k * flip, at.y - 19 * k + Math.sin(t * 3 + p.id) * 1.5 * k, 3.2 * k);
    }

    // Explorers: a small boat with a golden sail (or two walkers where there is land), out to the edge of the clouds and back.
    for (const s of realm.scouts) {
      const where = scoutAt(state, s);
      const at = this.px(where);
      const goal = this.px(s);
      const origin = this.px(placeOf(state, s.from));
      const flip = (where.back ? origin.x < goal.x : goal.x < origin.x) ? -1 : 1;
      const target: MapTarget = { kind: 'scout', id: s.id };
      if (sameTarget(this.selected, target) || sameTarget(this.hover, target)) {
        ctx.fillStyle = 'rgba(255, 248, 232, 0.75)';
        ctx.beginPath();
        ctx.ellipse(at.x, at.y - 5 * k, 16 * k, 12 * k, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 2 * k;
        ctx.stroke();
      }
      if (this.heightAt(at.x, at.y) < LAND) {
        const bob = Math.sin(t * 2.2 + s.id) * 1.4 * k;
        paintBoat(ctx, at.x, at.y + bob, k * 1.1, flip, Math.sin(t * 1.7 + s.id) * 0.09, '#ffd98a');
        paintHeads(ctx, at.x, at.y + bob, k * 1.1, flip, s.id);
      } else paintWalkers(ctx, at.x, at.y, k * 1.1, flip, t, s.id, 2);
    }

    // Names, over everything else.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const m of this.marks) {
      const l = m.label;
      if (!l) continue;
      const lit = sameTarget(this.hover, m.target) || sameTarget(this.selected, m.target);
      this.pill(l.rect, l.home ? ACCENT : lit ? '#ffffff' : 'rgba(255, 248, 232, 0.9)', l.home ? 'rgba(0,0,0,0.18)' : lit ? GOLD : 'rgba(201, 182, 143, 0.9)');
      const cx = l.rect.x + l.rect.w / 2;
      ctx.font = this.nameFont(l.home);
      ctx.fillStyle = l.home ? '#ffffff' : INK;
      if (l.pop) {
        ctx.fillText(l.name, cx, l.rect.y + l.rect.h * 0.3 + 0.5);
        ctx.font = this.popFont();
        ctx.fillStyle = l.home ? 'rgba(255,255,255,0.92)' : INK_SOFT;
        ctx.fillText(l.pop, cx, l.rect.y + l.rect.h * 0.73);
      } else ctx.fillText(l.name, cx, l.rect.y + l.rect.h / 2 + 0.5);
    }

    this.drawHover(state);

    // In the canvas' own pixels, in two corners: how much of the world they know, and how to move about.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const lands = knownSites(state).length;
    const boats = realm.scouts.length;
    const share = knownShare(state);
    const known = !lands
      ? '☁️ Au-delà de leur île, tout est sous les nuages'
      : `☁️ ${share > 0.995 ? 'Le monde entier est connu' : `${Math.max(1, Math.round(share * 100))} % du monde connu`} · ${lands} terre${lands > 1 ? 's' : ''} repérée${lands > 1 ? 's' : ''}${
          boats ? ` · 🧭 ${boats > 1 ? `${boats} barques d’explorateurs` : 'une barque d’explorateurs'} en mer` : ''
        }`;
    this.note(known, 8, 'rgba(255, 248, 232, 0.92)', INK);
    this.note('Glisser pour parcourir le monde · molette ou deux doigts pour zoomer', this.h - 30, 'rgba(74, 56, 43, 0.62)', '#ffffff');
  }

  /** A line of text in a rounded band at the left of the canvas, when there is room for it. */
  private note(text: string, y: number, fill: string, ink: string): void {
    const ctx = this.ctx;
    const font = `600 11px ${FONT}`;
    const w = this.textWidth(font, text) + 18;
    if (w > this.w - 16) return;
    ctx.font = font;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(8, y, w, 22, 11);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.fillText(text, 8 + w / 2, y + 11.5);
  }

  /** The clouds: a puff over every cell of the world nobody has looked at, in the hand of the island's own fog. */
  private paintFog(state: GameState): void {
    const charted = state.realm.charted;
    let seen = 0;
    for (const c of charted) if (c) seen++;
    const key = `${this.baseKey}|${seen}`;
    if (key === this.fogKey && this.fog) return;
    this.fogKey = key;
    const fog = this.fog ?? document.createElement('canvas');
    this.fog = fog;
    const density = this.bd / 2;
    fog.width = Math.round(this.mw * density);
    fog.height = Math.round(this.mh * density);
    const g = fog.getContext('2d') as CanvasRenderingContext2D;
    g.setTransform(density, 0, 0, density, 0, 0);
    g.clearRect(0, 0, this.mw, this.mh);
    if (seen >= charted.length) return;
    const cw = this.mw / CHART;
    const ch = this.mh / CHART;
    const random = dice(state.seed ^ 0x5f0f3d);
    const puffs: Array<{ x: number; y: number; a: number; b: number }> = [];
    for (let n = 0; n < CHART * CHART; n++) puffs.push({ x: random(), y: random(), a: random(), b: random() });
    // Three passes: the bank itself, its rounded edge, then lighter crests on top.
    g.fillStyle = '#dfe8ef';
    for (let n = 0; n < charted.length; n++) {
      if (charted[n]) continue;
      const i = n % CHART;
      const j = (n - i) / CHART;
      g.fillRect(i * cw - 0.5, j * ch - 0.5, cw + 1, ch + 1);
      g.beginPath();
      g.ellipse((i + 0.5) * cw, (j + 0.5) * ch, cw * 0.74, ch * 0.74, 0, 0, Math.PI * 2);
      g.fill();
    }
    for (let n = 0; n < charted.length; n++) {
      if (charted[n]) continue;
      const i = n % CHART;
      const j = (n - i) / CHART;
      const p = puffs[n] as { x: number; y: number; a: number; b: number };
      for (const [dx, dy, r] of [[p.x, p.y, 0.2 + p.a * 0.12], [p.b, p.a, 0.14 + p.b * 0.1]] as const) {
        g.fillStyle = dx > 0.5 ? 'rgba(255, 255, 255, 0.75)' : 'rgba(241, 246, 250, 0.7)';
        g.beginPath();
        g.ellipse((i + 0.15 + dx * 0.7) * cw, (j + 0.15 + dy * 0.7) * ch, cw * r * 1.5, ch * r, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    // Their own island is theirs from the first day: the clouds part around it, whatever the grid says.
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.ellipse(this.isle.x, this.isle.y, this.isle.rx * 1.3, this.isle.ry * 1.45, 0, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }

  private strokeRoute(ctx: CanvasRenderingContext2D, r: Route, alpha: number): void {
    const k = this.kr;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(r.ax, r.ay);
    ctx.quadraticCurveTo(r.cx, r.cy, r.bx, r.by);
    if (r.sea) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 3.4 * k;
      ctx.setLineDash([7 * k, 6 * k]);
      ctx.stroke();
      ctx.strokeStyle = '#2d6f9f';
      ctx.lineWidth = 1.8 * k;
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(255, 248, 232, 0.55)';
      ctx.lineWidth = 4.2 * k;
      ctx.setLineDash([0.1, 6.5 * k]);
      ctx.stroke();
      ctx.strokeStyle = '#8a5a3a';
      ctx.lineWidth = 2.5 * k;
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  private pill(r: Rect, fill: string, line: string): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, Math.min(9 * this.u, r.h / 2));
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = line;
    ctx.lineWidth = this.u;
    ctx.stroke();
  }

  /** A word next to what the pointer is on, when the map does not already say it. */
  private drawHover(state: GameState): void {
    const target = this.hover;
    // What is picked has its card open: no need to name it twice.
    if (!target || sameTarget(target, this.selected)) return;
    let text = '';
    if (target.kind === 'home') text = 'Retourner au village';
    else if (target.kind === 'site') {
      const s = state.realm.sites[target.id];
      if (!s) return;
      const def = SITES[s.kind];
      text = `${def.label.charAt(0).toUpperCase()}${def.label.slice(1)} · ${state.realm.parties.some((p) => p.to === s.id && p.join === null) ? 'des pionniers y vont' : 'terre libre'}`;
    } else if (target.kind === 'party') {
      const p = state.realm.parties.find((o) => o.id === target.id);
      if (!p) return;
      text = `${formatPop(p.size)} pionnier${p.size > 1 ? 's' : ''} ${SITES[siteOf(state, p.to).kind].toward}`;
    } else if (target.kind === 'scout') {
      const s = state.realm.scouts.find((o) => o.id === target.id);
      if (!s) return;
      text = `Explorateurs · ${state.time >= s.turns ? 'sur le chemin du retour' : 'vers l’inconnu'}`;
    } else {
      const m = this.marks.find((o) => sameTarget(o.target, target));
      if (!m || m.label?.pop) return;
      text = `${m.name} · ${rankDef(m.rank).name} · ${m.pop}`;
    }
    const at = this.spot(state, target);
    if (!at) return;
    const ctx = this.ctx;
    const u = this.u;
    const font = `700 ${(Math.round(11.5 * Math.max(0.95, Math.min(1.08, this.k))) * u).toFixed(2)}px ${FONT}`;
    const w = this.textWidth(font, text) + 16 * u;
    const h = 21 * u;
    // Kept whole inside what the canvas shows of the world.
    const x = Math.max(this.camX + 4 * u, Math.min(this.camX + this.w / this.z - w - 4 * u, at.x - w / 2));
    const m = target.kind === 'home' || target.kind === 'settlement' ? this.marks.find((o) => sameTarget(o.target, target)) : null;
    let y = (m ? m.box.y : at.y - at.r) - h - 5 * u;
    if (m?.label && overlap(m.label.rect, { x, y, w, h })) y = m.label.rect.y - h - 3 * u;
    if (y < this.camY + 4 * u) y = at.y + at.r + 6 * u;
    this.pill({ x, y, w, h }, INK, 'rgba(0,0,0,0)');
    ctx.font = font;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
  }
}

/** Side of a cell of the coarse grid of heights, in the world's pixels. */
const GRID = 3;
/** The most pixels the painted world may take: beyond that it is painted coarser. */
const BASE_PIXELS = 6e6;
/** The closest look: a little nearer than the home region filling the canvas. */
const ZOOM_MAX = 1.6;

/** The cell of the fog a point of the world (0..1) lies in. */
const cellAt = (x: number, y: number): number => Math.max(0, Math.min(CHART - 1, Math.floor(y * CHART))) * CHART + Math.max(0, Math.min(CHART - 1, Math.floor(x * CHART)));

/** Labels are served in order of size: the real headcount, not the rounded text. */
function parsePop(state: GameState, m: Mark): number {
  if (m.target.kind === 'settlement') return settlementById(state, m.target.id)?.pop ?? 0;
  return population(state);
}

function along(r: Route, f: number): { x: number; y: number } {
  const t = Math.max(0, Math.min(1, f));
  const u = 1 - t;
  return { x: u * u * r.ax + 2 * u * t * r.cx + t * t * r.bx, y: u * u * r.ay + 2 * u * t * r.cy + t * t * r.by };
}

// ----------------------------------------------------------- little pictures

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function paintThing(ctx: CanvasRenderingContext2D, x: number, y: number, what: 'tree' | 'pine' | 'wheat' | 'hill' | 'tuft', s: number): void {
  if (what === 'tree') {
    ctx.fillStyle = 'rgba(40, 80, 40, 0.16)';
    ctx.beginPath();
    ctx.ellipse(x, y + 0.5 * s, 4.6 * s, 1.8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a5a3a';
    ctx.fillRect(x - 0.8 * s, y - 4 * s, 1.6 * s, 4.2 * s);
    disc(ctx, x, y - 7 * s, 4.6 * s, '#3f955a');
    disc(ctx, x - 1.2 * s, y - 8.2 * s, 2.6 * s, '#56ad67');
  } else if (what === 'pine') {
    ctx.fillStyle = 'rgba(40, 80, 40, 0.16)';
    ctx.beginPath();
    ctx.ellipse(x, y + 0.5 * s, 3.8 * s, 1.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a5a3a';
    ctx.fillRect(x - 0.7 * s, y - 2.5 * s, 1.4 * s, 2.7 * s);
    for (const [top, half, color] of [[-7.5, 4.2, '#2f7d4f'], [-11, 3.2, '#39905a']] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x - half * s, y + (top + 6) * s);
      ctx.lineTo(x, y + top * s);
      ctx.lineTo(x + half * s, y + (top + 6) * s);
      ctx.closePath();
      ctx.fill();
    }
  } else if (what === 'wheat') {
    ctx.strokeStyle = '#d9b23a';
    ctx.lineWidth = 1.3 * s;
    for (const dx of [-3, 0, 3]) {
      ctx.beginPath();
      ctx.moveTo(x + dx * s, y);
      ctx.lineTo(x + (dx + 0.8) * s, y - 4.5 * s);
      ctx.stroke();
      disc(ctx, x + (dx + 0.9) * s, y - 5 * s, 1.1 * s, '#f0cf55');
    }
  } else if (what === 'hill') {
    ctx.fillStyle = '#a99f84';
    ctx.beginPath();
    ctx.moveTo(x - 8 * s, y);
    ctx.quadraticCurveTo(x - 2 * s, y - 13 * s, x, y - 11 * s);
    ctx.quadraticCurveTo(x + 3 * s, y - 10 * s, x + 8 * s, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c4bba0';
    ctx.beginPath();
    ctx.moveTo(x - 8 * s, y);
    ctx.quadraticCurveTo(x - 2 * s, y - 13 * s, x, y - 11 * s);
    ctx.quadraticCurveTo(x - 1 * s, y - 5 * s, x - 2 * s, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f4f1e6';
    ctx.beginPath();
    ctx.moveTo(x - 3.2 * s, y - 7.6 * s);
    ctx.quadraticCurveTo(x - 1.2 * s, y - 12 * s, x, y - 11 * s);
    ctx.quadraticCurveTo(x + 1.6 * s, y - 10.2 * s, x + 2.8 * s, y - 7.2 * s);
    ctx.quadraticCurveTo(x, y - 8.6 * s, x - 3.2 * s, y - 7.6 * s);
    ctx.fill();
  } else {
    ctx.strokeStyle = '#6fae4c';
    ctx.lineWidth = 1.1 * s;
    for (const dx of [-1.6, 0, 1.6]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx * s, y - 3 * s);
      ctx.stroke();
    }
  }
}

/** The sign of a kind of place, small enough for a free site: drawn, like everything else. */
function paintSiteGlyph(ctx: CanvasRenderingContext2D, kind: SiteKind, x: number, y: number, r: number): void {
  ctx.lineWidth = Math.max(1.1, r * 0.3);
  if (kind === 'coast' || kind === 'river') {
    ctx.strokeStyle = kind === 'coast' ? '#3f97c9' : '#5cb0da';
    for (const dy of kind === 'coast' ? [-0.35, 0.45] : [0]) {
      ctx.beginPath();
      ctx.moveTo(x - r, y + dy * r);
      ctx.bezierCurveTo(x - r * 0.4, y + (dy - 0.8) * r, x + r * 0.4, y + (dy + 0.8) * r, x + r, y + dy * r);
      ctx.stroke();
    }
    if (kind === 'river') {
      disc(ctx, x - r * 0.55, y + r * 0.7, r * 0.22, '#76b041');
      disc(ctx, x + r * 0.55, y - r * 0.7, r * 0.22, '#76b041');
    }
  } else if (kind === 'plain') {
    ctx.strokeStyle = '#d9a92a';
    for (const dx of [-0.6, 0, 0.6]) {
      ctx.beginPath();
      ctx.moveTo(x + dx * r, y + r * 0.8);
      ctx.lineTo(x + dx * r * 1.25, y - r * 0.5);
      ctx.stroke();
      disc(ctx, x + dx * r * 1.3, y - r * 0.65, r * 0.26, '#e8bd3c');
    }
  } else if (kind === 'forest') {
    ctx.fillStyle = '#8a5a3a';
    ctx.fillRect(x - r * 0.14, y + r * 0.3, r * 0.28, r * 0.6);
    ctx.fillStyle = '#39905a';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.85, y + r * 0.4);
    ctx.lineTo(x, y - r);
    ctx.lineTo(x + r * 0.85, y + r * 0.4);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'hills') {
    ctx.fillStyle = '#9a8f78';
    ctx.beginPath();
    ctx.moveTo(x - r, y + r * 0.7);
    ctx.lineTo(x - r * 0.25, y - r * 0.8);
    ctx.lineTo(x + r * 0.2, y + r * 0.1);
    ctx.lineTo(x + r * 0.5, y - r * 0.3);
    ctx.lineTo(x + r, y + r * 0.7);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#e8cf8a';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.55, r * 0.9, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8a5a3a';
    ctx.beginPath();
    ctx.moveTo(x, y + r * 0.45);
    ctx.quadraticCurveTo(x + r * 0.25, y - r * 0.1, x + r * 0.05, y - r * 0.55);
    ctx.stroke();
    disc(ctx, x - r * 0.3, y - r * 0.6, r * 0.38, '#46a567');
    disc(ctx, x + r * 0.4, y - r * 0.65, r * 0.38, '#46a567');
  }
}

function paintStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 === 0 ? r : r * 0.48;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffd34d';
  ctx.fill();
  ctx.strokeStyle = '#c98a1a';
  ctx.lineWidth = Math.max(1, r * 0.18);
  ctx.stroke();
}

function paintSpark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = '#ffe27a';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const d = i % 2 === 0 ? r : r * 0.32;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fill();
}

/** Up to three little people in a file, each with a bundle on a stick, stepping in turn. */
function paintWalkers(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, flip: number, t: number, id: number, count: number): void {
  ctx.fillStyle = 'rgba(60, 40, 20, 0.2)';
  ctx.beginPath();
  ctx.ellipse(x, y + 0.5 * s, (3 + count * 3.4) * s, 2.2 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = count - 1; i >= 0; i--) {
    const wx = x + (i - (count - 1) / 2) * 7.2 * s * flip;
    const hop = Math.abs(Math.sin(t * 5 + i * 1.3 + id)) * 1.6 * s;
    const wy = y - hop;
    // The stick over the shoulder, and the bundle at its end, behind them.
    ctx.strokeStyle = '#7a5236';
    ctx.lineWidth = 1 * s;
    ctx.beginPath();
    ctx.moveTo(wx + 2 * s * flip, wy - 5 * s);
    ctx.lineTo(wx - 4.5 * s * flip, wy - 11 * s);
    ctx.stroke();
    disc(ctx, wx - 4.6 * s * flip, wy - 10.6 * s, 2.1 * s, '#f4ead0');
    ctx.fillStyle = TUNICS[(id + i * 2) % TUNICS.length] as string;
    ctx.beginPath();
    ctx.roundRect(wx - 2.4 * s, wy - 7.5 * s, 4.8 * s, 7.5 * s, 2 * s);
    ctx.fill();
    disc(ctx, wx, wy - 10 * s, 2.7 * s, ['#ffd9b8', '#f3c29b', '#d9a074'][(id + i) % 3] as string);
    disc(ctx, wx - 0.5 * s * flip, wy - 11.3 * s, 2.3 * s, ['#5a3a22', '#2e2a28', '#c98a3a'][(id * 3 + i) % 3] as string);
    disc(ctx, wx + 0.4 * s * flip, wy - 9.6 * s, 2.3 * s, ['#ffd9b8', '#f3c29b', '#d9a074'][(id + i) % 3] as string);
  }
}

function paintBoat(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, flip: number, tilt: number, sail: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(flip, 1);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.moveTo(-9 * s, 1.5 * s);
  ctx.quadraticCurveTo(-13 * s, 0.5 * s, -15 * s, 2 * s);
  ctx.stroke();
  ctx.fillStyle = '#8a5a3a';
  ctx.beginPath();
  ctx.moveTo(-8 * s, -3 * s);
  ctx.lineTo(8.5 * s, -3 * s);
  ctx.quadraticCurveTo(6.5 * s, 2 * s, 3 * s, 2 * s);
  ctx.lineTo(-4.5 * s, 2 * s);
  ctx.quadraticCurveTo(-7 * s, 1.5 * s, -8 * s, -3 * s);
  ctx.fill();
  ctx.strokeStyle = '#6b4426';
  ctx.lineWidth = 1.1 * s;
  ctx.beginPath();
  ctx.moveTo(0.5 * s, -3 * s);
  ctx.lineTo(0.5 * s, -15 * s);
  ctx.stroke();
  ctx.fillStyle = sail;
  ctx.beginPath();
  ctx.moveTo(1.4 * s, -14.5 * s);
  ctx.quadraticCurveTo(8 * s, -9 * s, 7 * s, -4.5 * s);
  ctx.lineTo(1.4 * s, -4.5 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.moveTo(0.5 * s, -15.5 * s);
  ctx.lineTo(-3.5 * s, -14 * s);
  ctx.lineTo(0.5 * s, -12.6 * s);
  ctx.fill();
  ctx.restore();
}

/** The pioneers' heads over the side of their boat. */
function paintHeads(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, flip: number, id: number): void {
  for (const [dx, i] of [[-5, 0], [-1.6, 1]] as const) {
    disc(ctx, x + dx * s * flip, y - 4.6 * s, 1.9 * s, ['#ffd9b8', '#f3c29b', '#d9a074'][(id + i) % 3] as string);
    disc(ctx, x + (dx - 0.3) * s * flip, y - 5.5 * s, 1.6 * s, ['#5a3a22', '#2e2a28', '#c98a3a'][(id * 3 + i) % 3] as string);
  }
}

function paintCart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, flip: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip, 1);
  ctx.fillStyle = 'rgba(60, 40, 20, 0.2)';
  ctx.beginPath();
  ctx.ellipse(0, 0.5 * s, 8 * s, 2 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7a5236';
  ctx.lineWidth = 1.1 * s;
  ctx.beginPath();
  ctx.moveTo(5 * s, -4 * s);
  ctx.lineTo(9.5 * s, -3 * s);
  ctx.stroke();
  disc(ctx, -1.5 * s, -9 * s, 2.6 * s, '#f4ead0');
  disc(ctx, 2 * s, -8.6 * s, 2.3 * s, '#e8cf8a');
  ctx.fillStyle = '#c99d5e';
  ctx.beginPath();
  ctx.roundRect(-6 * s, -8 * s, 11.5 * s, 5.2 * s, 1.2 * s);
  ctx.fill();
  disc(ctx, -2.5 * s, -1.8 * s, 2.5 * s, '#6b4426');
  disc(ctx, -2.5 * s, -1.8 * s, 1 * s, '#d6a878');
  disc(ctx, 3 * s, -1.8 * s, 2.5 * s, '#6b4426');
  disc(ctx, 3 * s, -1.8 * s, 1 * s, '#d6a878');
  ctx.restore();
}

// ------------------------------------------------------------ settlements

function earth(ctx: CanvasRenderingContext2D, w: number, color = 'rgba(236, 219, 172, 0.92)'): void {
  ctx.fillStyle = 'rgba(60, 50, 20, 0.14)';
  ctx.beginPath();
  ctx.ellipse(0, 1.6, w * 0.56, w * 0.13 + 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 0.6, w * 0.54, w * 0.12 + 2, 0, 0, Math.PI * 2);
  ctx.fill();
}

function tent(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = '#f4ead0';
  ctx.beginPath();
  ctx.moveTo(x - s, y);
  ctx.lineTo(x, y - s * 1.45);
  ctx.lineTo(x + s, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d9b98a';
  ctx.beginPath();
  ctx.moveTo(x, y - s * 1.45);
  ctx.lineTo(x + s, y);
  ctx.lineTo(x + s * 0.3, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#6b4426';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.3, y);
  ctx.lineTo(x, y - s * 0.75);
  ctx.lineTo(x + s * 0.3, y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#7a5236';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x - s * 0.12, y - s * 1.7);
  ctx.lineTo(x, y - s * 1.45);
  ctx.lineTo(x + s * 0.12, y - s * 1.7);
  ctx.stroke();
}

function campfire(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.strokeStyle = '#7a4b2a';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(x - s, y);
  ctx.lineTo(x + s, y - 0.8);
  ctx.moveTo(x - s, y - 0.8);
  ctx.lineTo(x + s, y);
  ctx.stroke();
  for (const [r, h, color] of [[1, 1.7, '#f2792b'], [0.62, 1.1, '#ffc83d']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - s * r * 0.8, y - 0.6);
    ctx.quadraticCurveTo(x - s * r * 0.9, y - s * h * 0.7, x, y - s * h * 1.5);
    ctx.quadraticCurveTo(x + s * r * 0.9, y - s * h * 0.7, x + s * r * 0.8, y - 0.6);
    ctx.closePath();
    ctx.fill();
  }
}

/** A round hut under its thatch. */
function hut(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = '#ecdcb4';
  ctx.beginPath();
  ctx.roundRect(x - s * 0.85, y - s * 0.95, s * 1.7, s * 0.95, s * 0.2);
  ctx.fill();
  ctx.fillStyle = '#6b4426';
  ctx.beginPath();
  ctx.roundRect(x - s * 0.22, y - s * 0.62, s * 0.44, s * 0.62, s * 0.2);
  ctx.fill();
  ctx.fillStyle = '#c98a3a';
  ctx.beginPath();
  ctx.moveTo(x - s * 1.15, y - s * 0.8);
  ctx.quadraticCurveTo(x - s * 0.4, y - s * 1.2, x, y - s * 2.05);
  ctx.quadraticCurveTo(x + s * 0.4, y - s * 1.2, x + s * 1.15, y - s * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#b3742c';
  ctx.beginPath();
  ctx.moveTo(x, y - s * 2.05);
  ctx.quadraticCurveTo(x + s * 0.4, y - s * 1.2, x + s * 1.15, y - s * 0.8);
  ctx.lineTo(x + s * 0.35, y - s * 0.8);
  ctx.closePath();
  ctx.fill();
}

/** A house with a pitched roof. */
function house(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, roof: string): void {
  ctx.fillStyle = '#f6eed9';
  ctx.fillRect(x - w / 2, y - h, w, h);
  ctx.fillStyle = '#e2d6b8';
  ctx.fillRect(x + w * 0.2, y - h, w * 0.3, h);
  ctx.fillStyle = '#6b4426';
  ctx.fillRect(x - w * 0.12, y - h * 0.55, w * 0.24, h * 0.55);
  ctx.fillStyle = roof;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.66, y - h + 0.4);
  ctx.lineTo(x, y - h - w * 0.52);
  ctx.lineTo(x + w * 0.66, y - h + 0.4);
  ctx.closePath();
  ctx.fill();
}

/** A tall building: floors of little windows, and a top of some kind. */
function block(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, wall: string, top: 'flat' | 'roof' | 'spire' | 'dome', lit = false): void {
  ctx.fillStyle = wall;
  ctx.fillRect(x - w / 2, y - h, w, h);
  ctx.fillStyle = 'rgba(60, 40, 30, 0.13)';
  ctx.fillRect(x + w * 0.18, y - h, w * 0.32, h);
  ctx.fillStyle = lit ? '#ffe9a3' : '#7fb9d6';
  const colsN = w >= 7 ? 2 : 1;
  for (let fy = y - h + 2.4; fy < y - 2.2; fy += 3.3) {
    for (let c = 0; c < colsN; c++) ctx.fillRect(x - w / 2 + (w / (colsN + 1)) * (c + 1) - 0.8, fy, 1.6, 1.7);
  }
  if (top === 'flat') {
    ctx.fillStyle = 'rgba(60, 40, 30, 0.28)';
    ctx.fillRect(x - w / 2 - 0.6, y - h - 1, w + 1.2, 1.4);
  } else if (top === 'dome') {
    ctx.fillStyle = '#e8b84a';
    ctx.beginPath();
    ctx.arc(x, y - h, w * 0.46, Math.PI, 0);
    ctx.fill();
  } else {
    ctx.fillStyle = top === 'spire' ? '#8d96a0' : '#c0562c';
    ctx.beginPath();
    ctx.moveTo(x - w / 2 - 0.7, y - h + 0.3);
    ctx.lineTo(x, y - h - (top === 'spire' ? w * 1.25 : w * 0.7));
    ctx.lineTo(x + w / 2 + 0.7, y - h + 0.3);
    ctx.closePath();
    ctx.fill();
  }
}

/** A stone wall with its merlons and its gate, in front of a town. */
function rampart(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const y = 2.5;
  ctx.fillStyle = '#d4ccb9';
  ctx.beginPath();
  ctx.roundRect(-w / 2, y - h, w, h, 1.4);
  ctx.fill();
  ctx.fillStyle = '#bdb4a0';
  ctx.fillRect(-w / 2 + 1, y - h * 0.38, w - 2, h * 0.38 - 0.6);
  ctx.fillStyle = '#d4ccb9';
  for (let x = -w / 2 + 0.6; x < w / 2 - 2; x += 4.2) ctx.fillRect(x, y - h - 1.7, 2.4, 2);
  // A tower at each end.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#c9c0ac';
    ctx.fillRect(side * (w / 2 - 1.6) - 2.6, y - h - 4.4, 5.2, h + 4.4);
    ctx.fillStyle = '#c0562c';
    ctx.beginPath();
    ctx.moveTo(side * (w / 2 - 1.6) - 3.5, y - h - 4.2);
    ctx.lineTo(side * (w / 2 - 1.6), y - h - 8.6);
    ctx.lineTo(side * (w / 2 - 1.6) + 3.5, y - h - 4.2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#6b4426';
  ctx.beginPath();
  ctx.roundRect(-2.4, y - h * 0.78, 4.8, h * 0.78, [2.4, 2.4, 0, 0]);
  ctx.fill();
}

/** A hall with columns under a pediment: where a city decides. */
function temple(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = '#efe6d0';
  ctx.fillRect(x - w / 2, y - h, w, h);
  ctx.fillStyle = '#cfc4a8';
  for (let c = 0; c < 4; c++) ctx.fillRect(x - w / 2 + 1.2 + (c * (w - 4)) / 3, y - h + 1, 1.5, h - 1);
  ctx.fillStyle = '#e0a422';
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 1.2, y - h + 0.5);
  ctx.lineTo(x, y - h - w * 0.36);
  ctx.lineTo(x + w / 2 + 1.2, y - h + 0.5);
  ctx.closePath();
  ctx.fill();
}

const ROOFS = ['#d9603b', '#c0562c', '#e08a3c'] as const;
const WALLS = ['#f1e7d0', '#e6dcc8', '#dfe6ea', '#f0d9c4', '#d9dfe6'] as const;

/** The picture of a settlement, standing on (0, 0): a tent, huts, houses, a walled town, a city, a skyline. */
function paintSettlement(ctx: CanvasRenderingContext2D, rank: number): void {
  const icon = iconOf(rank);
  if (rank <= 0) {
    earth(ctx, icon.w);
    tent(ctx, 0, 0, 6.5);
  } else if (rank === 1) {
    earth(ctx, icon.w);
    tent(ctx, -4, 0, 6.5);
    campfire(ctx, 6.5, 1.2, 2.6);
  } else if (rank === 2) {
    earth(ctx, icon.w);
    hut(ctx, 5.5, -0.6, 4.4);
    hut(ctx, -5, 1, 5.2);
  } else if (rank === 3) {
    earth(ctx, icon.w);
    hut(ctx, 0, -2.6, 5.2);
    hut(ctx, -9, 0.4, 4.8);
    hut(ctx, 8.5, 1, 5.4);
  } else if (rank === 4) {
    earth(ctx, icon.w);
    house(ctx, 0, -3.4, 10, 7.5, ROOFS[2]);
    house(ctx, -11, 0.4, 9.5, 6.4, ROOFS[0]);
    house(ctx, 11, 0.8, 9.5, 6.8, ROOFS[1]);
    // The market stall that made it a borough.
    ctx.fillStyle = '#7a5236';
    ctx.fillRect(-3.6, -2.2, 0.9, 4.2);
    ctx.fillRect(2.7, -2.2, 0.9, 4.2);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? '#fff8e8' : '#e4572e';
      ctx.fillRect(-4.4 + i * 2.2, -4.4, 2.2, 2.6);
    }
  } else if (rank === 5) {
    earth(ctx, icon.w, 'rgba(226, 214, 180, 0.95)');
    block(ctx, 0, -3, 7, 15, WALLS[0], 'roof');
    house(ctx, -10.5, -3, 9.5, 8, ROOFS[0]);
    house(ctx, 10.5, -3, 9.5, 8.6, ROOFS[2]);
    rampart(ctx, 38, 7.5);
  } else if (rank === 6) {
    earth(ctx, icon.w, 'rgba(226, 214, 180, 0.95)');
    block(ctx, -15, -4, 7.5, 18, WALLS[1], 'roof');
    block(ctx, 15.5, -4, 7.5, 21, WALLS[3], 'dome');
    block(ctx, -6.5, -4, 6.5, 12, WALLS[0], 'flat');
    block(ctx, 7.5, -4, 6, 13.5, WALLS[2], 'flat');
    temple(ctx, 0, -3.4, 13, 9.5);
    rampart(ctx, 46, 8);
  } else if (rank === 7) {
    earth(ctx, icon.w, 'rgba(222, 214, 192, 0.95)');
    const back: ReadonlyArray<readonly [number, number, number, number, 'flat' | 'roof' | 'spire' | 'dome']> = [
      [-22, 7, 20, 1, 'flat'],
      [-13, 8, 29, 2, 'spire'],
      [-3.5, 8.5, 34, 0, 'flat'],
      [6, 7.5, 25, 4, 'dome'],
      [15, 8, 30, 3, 'flat'],
      [23.5, 6.5, 17, 1, 'roof'],
    ];
    for (const [x, w, h, c, top] of back) block(ctx, x, -3, w, h, WALLS[c] as string, top);
    for (const [x, c] of [[-19, 0], [-9, 2], [1.5, 1], [11.5, 0], [21, 2]] as const) house(ctx, x, 1.6, 8.4, 5.6, ROOFS[c]);
  } else {
    // A megalopolis never sleeps: a glow behind its towers.
    const glow = ctx.createRadialGradient(0, -18, 4, 0, -18, 44);
    glow.addColorStop(0, 'rgba(255, 226, 140, 0.55)');
    glow.addColorStop(1, 'rgba(255, 226, 140, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-46, -58, 92, 62);
    earth(ctx, icon.w, 'rgba(222, 214, 192, 0.95)');
    const back: ReadonlyArray<readonly [number, number, number, number, 'flat' | 'roof' | 'spire' | 'dome']> = [
      [-30, 7, 22, 1, 'flat'],
      [-22, 7.5, 31, 4, 'flat'],
      [-13, 8, 38, 2, 'spire'],
      [-4, 8.5, 33, 0, 'flat'],
      [5.5, 9, 42, 3, 'spire'],
      [15, 8, 35, 4, 'flat'],
      [23.5, 7.5, 27, 1, 'dome'],
      [31, 6.5, 19, 2, 'flat'],
    ];
    for (const [x, w, h, c, top] of back) block(ctx, x, -3.5, w, h, WALLS[c] as string, top, true);
    for (const [x, h, c] of [[-26, 11, 0], [-17, 14, 3], [-8, 10, 1], [1, 15, 2], [10.5, 11, 0], [19.5, 14, 4], [28, 10, 1]] as const) block(ctx, x, 0.6, 7.4, h, WALLS[c] as string, 'flat', true);
    for (const [x, c] of [[-21.5, 0], [-12, 2], [-3, 1], [6, 0], [15, 2], [24, 1]] as const) house(ctx, x, 3, 7, 4.4, ROOFS[c]);
  }
}
