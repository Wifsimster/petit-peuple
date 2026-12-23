import { formatPop, population, rankDef } from '../sim/ranks';
import { CHART, HOME_SCALE, LAND, SITES, convoyPhase, partyAt, placeOf, relief, scoutAt, settlementById, siteOf } from '../sim/realm';
import { seasonIndex, seasonOf } from '../sim/seasons';
import type { GameState, Party, Scout, Settlement, Site, Speciality } from '../sim/types';
import { dice, hash, smoothstep } from './engine/math';
import { place, plots, rock, roomOf, STEPS, tree, TREE_KINDS, trodden, vessel, wagon, walkers, type Pose } from './miniatures';
import { Studio } from './studio';
import { Parting } from './veil';
import { Worldscape } from './worldscape';

/**
 * The world map: the lands, the islands, the daughter settlements, the
 * pioneers and the explorers on their way, and the clouds over everything
 * nobody has seen yet. The ground is painted in relief by the graphics card
 * (worldscape.ts); what stands on it are photographs of the island's own
 * models (miniatures.ts), so that a village looks the same from here.
 *
 * The world is much larger than the canvas: the view is a window on it that
 * the player drags and zooms. At zoom 1 the home region (the whole map of
 * earlier versions) fills the canvas, as it always did.
 *
 * Heights, woods and rivers only depend on the seed, the season and the size
 * of the canvas, so they are worked out once, as are the little pictures; a
 * frame then only copies the part in view and draws what moves. Everything is
 * laid out in the world's own pixels; pictures and names are sized so that
 * they stay readable on screen at any zoom. The map reads the game and never
 * changes it.
 */

/** Something of the map the pointer can be on. */
export type MapTarget = { kind: 'home' } | { kind: 'settlement'; id: number } | { kind: 'party'; id: number } | { kind: 'site'; id: number } | { kind: 'scout'; id: number };

export const sameTarget = (a: MapTarget | null, b: MapTarget | null): boolean =>
  a === b || (!!a && !!b && a.kind === b.kind && ('id' in a ? a.id : 0) === ('id' in b ? b.id : 0));

const FONT = 'Nunito, ui-rounded, "Segoe UI", system-ui, sans-serif';
const DISPLAY = 'Fredoka, ui-rounded, "Segoe UI", system-ui, sans-serif';
const PAPER = '#fff8e8';
const INK = '#4a3527';
const INK_SOFT = '#8a735f';
const ACCENT = '#e4572e';
const GOLD = '#f2b233';
/** The cloth of the daughter village one is in, the same as on its nameplate. */
const TEAL = '#1c6169';

/** Size of a tile of the island on the map, in details, for the places and for what grows between them, and how steeply the little pictures are looked down on. */
const TILE = 10;
const GROWTH = 8.5;
const PITCH = 0.68;
/** The same for those who travel: a person has to be seen, whatever the size of the houses. */
const STRIDE = 21;

/** The room a settlement of each rank takes around the point it stands on, before scaling: it visibly grows with rank. */
const iconOf = (rank: number): { w: number; up: number; down: number } => {
  const { x, y, z } = roomOf(rank);
  const deep = z * Math.sin(PITCH);
  return { w: 2 * x * TILE, up: (deep + y * Math.cos(PITCH)) * TILE, down: deep * TILE };
};
/** The humblest places are drawn a little larger than life, or a hut would be a speck: the ladder still climbs at every rung. */
const ZOOM: readonly number[] = [1.5, 1.4, 1.3, 1.18, 1.1, 1, 0.94, 0.92, 0.92];
const zoomOf = (rank: number): number => ZOOM[Math.max(0, Math.min(ZOOM.length - 1, rank))] as number;
/** The home village stands out a little. */
const HOME = 1.12;

/** A little picture: where its foot is on it, and how many of its pixels make a tile. */
interface Picture {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  unit: number;
}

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
  speciality: Speciality | null;
  seed: number;
  scale: number;
  box: Rect;
  name: string;
  pop: string;
  label: Label | null;
}

/** One way to look at the world: how much it is magnified, and the point of it (0..1) in the middle of the canvas. */
interface Eye {
  z: number;
  x: number;
  y: number;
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

export class WorldMap {
  /** What the player clicked: ringed on the map. */
  selected: MapTarget | null = null;
  /** The village the creator is in: 0 at home. */
  here = 0;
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
  /** How large the interface is drawn: what comes from the pointer or goes to a card is in the screen's pixels, `ui` times ours. */
  private ui = 1;
  /** The view, as an `Eye` has it; and where it is being taken, from one look to another, since when. */
  private z = 1;
  private cx = 0.5;
  private cy = 0.5;
  private flight: { from: Eye; to: Eye; since: number | null } | null = null;
  /** The world's pixel at the canvas' corner. */
  private camX = 0;
  private camY = 0;
  /** World pixels per screen pixel for what must stay readable (pictures, names), and the scale of those pictures. */
  private u = 1;
  private ko = 1;
  /** The same for the settlements: they grow a little more when the eye comes closer. */
  private kp = 1;
  /** The scale of the ways: they never get thinner than the eye can follow. */
  private kr = 1;
  /** Pixels of the layers painted in advance per world pixel: the whole world must fit in memory. */
  private bd = 1;
  private viewKey = '';

  /** What paints the ground and the clouds; made at the first look. */
  private scape: Worldscape | null = null;
  /** Woods, wheat and rocks, painted once for this world, this size and this season. */
  private grove: HTMLCanvasElement | null = null;
  private baseKey = '';
  /** Heights on a coarse grid of the canvas, islands included; and all the ground is painted from, four numbers a point. */
  private field = new Float32Array(0);
  private lay = new Float32Array(0);
  /** Where nothing grows, a place standing there or likely to: from 0 to 1 on the same grid. */
  private clear = new Float32Array(0);
  private cols = 0;
  /** The rivers, from source to sea. */
  private rivers: Path2D[] = [];
  /** Pictures by name and size, the last used at the end; the size each was last taken at; and how many this frame has taken. */
  private readonly pictures = new Map<string, Picture>();
  private readonly sizes = new Map<string, string>();
  private taken = 0;
  private warmth = 0;
  private readonly signs = new Map<string, HTMLImageElement | null>();
  private season = -1;
  private snowy = false;
  private readonly routes = new Map<string, Route>();
  private readonly widths = new Map<string, number>();
  private marks: Mark[] = [];
  private marksKey = '';
  /** The ways between settlements, painted once for as long as no settlement appears or moves: dashes are dear to draw. */
  private ways: HTMLCanvasElement | null = null;
  private waysKey = '';
  /** How the clouds part, when that was last looked at, for what base they were last told, and whether there are any left. */
  private readonly parting = new Parting();
  private looked = 0;
  private fogKey = '';
  private veiled = false;
  /** The home island as the base painted it: the clouds never hide it. */
  private isle = { x: 0, y: 0, rx: 0, ry: 0 };

  /** `sign` gives the address of the picture that stands for an emoji, if there is one. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly sign: (emoji: string) => string | null = () => null,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponible');
    this.ctx = ctx;
  }

  /** Fits the canvas to the room its element has. Everything painted in advance is painted again at the next frame. */
  resize(ui = this.ui): void {
    this.ui = ui;
    // Measured as if the interface had its ordinary size: more pixels each, and every name and picture grows with it.
    const w = Math.max(1, Math.round(this.canvas.clientWidth / ui));
    const h = Math.max(1, Math.round(this.canvas.clientHeight / ui));
    const dpr = Math.min(2, window.devicePixelRatio || 1) * ui;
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
    this.baseKey = '';
    this.marksKey = '';
    this.look();
  }

  // ------------------------------------------------------------- the view

  /** Opens the view on the home island, the home region around it. */
  focus(state: GameState): void {
    if (!this.w) this.resize();
    this.land();
    this.gaze(this.framed(state, { kind: 'home' }) as Eye);
  }

  /** Takes the view to something of the map, by the air: one sees where it is from where one was. `close` goes as near as the map allows. */
  show(state: GameState, target: MapTarget, close = false): void {
    if (!this.w) this.resize();
    const eye = this.framed(state, target, close);
    if (eye) this.fly(eye);
  }

  /** True when the view is, or will be in a moment, as `show` would leave it. */
  showing(state: GameState, target: MapTarget, close = false): boolean {
    const eye = this.framed(state, target, close);
    if (!eye) return false;
    const want = this.within(eye);
    const is = this.flight?.to ?? { z: this.z, x: this.cx, y: this.cy };
    return Math.abs(want.z / is.z - 1) < 0.02 && Math.hypot((want.x - is.x) * this.mw, (want.y - is.y) * this.mh) * is.z < 24;
  }

  /** One step nearer or further, for the buttons and the keys. */
  step(factor: number): void {
    const { z, x, y } = this.flight?.to ?? { z: this.z, x: this.cx, y: this.cy };
    this.fly({ z: z * factor, x, y });
  }

  /** The same for a part of what the canvas shows, to the side or up and down. */
  stride(dx: number, dy: number): void {
    const { z, x, y } = this.flight?.to ?? { z: this.z, x: this.cx, y: this.cy };
    this.fly({ z, x: x + (dx * this.w) / z / this.mw, y: y + (dy * this.h) / z / this.mh });
  }

  /** How to look at something: a place in its surroundings; those who travel with both ends of their way. */
  private framed(state: GameState, target: MapTarget, close = false): Eye | null {
    const near = (p: { x: number; y: number }, z: number): Eye => ({ z, x: p.x, y: p.y });
    if (target.kind === 'home') return near(placeOf(state, 0), 0.9);
    if (target.kind === 'settlement') return settlementById(state, target.id) ? near(placeOf(state, target.id), close ? ZOOM_MAX : 1.25) : null;
    const site = target.kind === 'site' ? state.realm.sites[target.id] : null;
    if (target.kind === 'site') return site ? near(site, close ? ZOOM_MAX : 1.25) : null;
    const party = target.kind === 'party' ? state.realm.parties.find((p) => p.id === target.id) : null;
    const goer = party ?? (target.kind === 'scout' ? state.realm.scouts.find((s) => s.id === target.id) : null);
    if (!goer) return null;
    const a = placeOf(state, goer.from);
    const b = party ? siteOf(state, party.to) : (goer as Scout);
    const z = Math.min((this.w * 0.62) / (Math.abs(a.x - b.x) * this.mw + 1), (this.h * 0.56) / (Math.abs(a.y - b.y) * this.mh + 1), 1.25);
    return { z, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  private gaze(eye: Eye): void {
    this.z = eye.z;
    this.cx = eye.x;
    this.cy = eye.y;
    this.look();
  }

  private fly(eye: Eye): void {
    const to = this.within(eye);
    this.flight = matchMedia('(prefers-reduced-motion: reduce)').matches ? null : { from: { z: this.z, x: this.cx, y: this.cy }, to, since: null };
    if (!this.flight) this.gaze(to);
  }

  /** The view a little further on its way, at each frame. */
  private glide(t: number): void {
    const f = this.flight;
    if (!f) return;
    f.since ??= t;
    const done = Math.min(1, (t - f.since) / FLIGHT);
    const e = smoothstep(0, 1, 1 - (1 - done) ** 1.7);
    const mix = (a: number, b: number): number => a + (b - a) * e;
    if (done >= 1) this.land();
    this.gaze(done >= 1 ? f.to : { z: f.from.z * (f.to.z / f.from.z) ** e, x: mix(f.from.x, f.to.x), y: mix(f.from.y, f.to.y) });
  }

  /** Stops the view where it is: the ways are drawn again as they should be from there. */
  private land(): void {
    if (this.flight) this.waysKey = '';
    this.flight = null;
  }

  /** Moves the view by so many screen pixels: the map follows the hand. */
  pan(dx: number, dy: number): void {
    this.land();
    this.cx -= dx / this.ui / this.z / this.mw;
    this.cy -= dy / this.ui / this.z / this.mh;
    this.look();
  }

  /** Zooms by `factor` around a point of the canvas, which stays under the pointer. */
  zoom(factor: number, px = (this.w * this.ui) / 2, py = (this.h * this.ui) / 2): void {
    this.land();
    const x = px / this.ui;
    const y = py / this.ui;
    const before = this.z;
    const wx = this.camX + x / before;
    const wy = this.camY + y / before;
    this.z = before * factor;
    this.look();
    this.cx = (wx - (x - this.w / 2) / this.z) / this.mw;
    this.cy = (wy - (y - this.h / 2) / this.z) / this.mh;
    this.look();
  }

  /** The nearest view to that one that shows nothing but the world. */
  private within(eye: Eye): Eye {
    const least = Math.max(this.w / this.mw, this.h / this.mh);
    const z = Math.max(least, Math.min(Math.max(least, ZOOM_MAX), eye.z));
    const halfW = this.w / z / 2 / this.mw;
    const halfH = this.h / z / 2 / this.mh;
    return { z, x: Math.max(halfW, Math.min(1 - halfW, eye.x)), y: Math.max(halfH, Math.min(1 - halfH, eye.y)) };
  }

  /** Keeps the view inside the world, and works out everything that depends on it. */
  private look(): void {
    const eye = this.within({ z: this.z, x: this.cx, y: this.cy });
    this.z = eye.z;
    this.cx = eye.x;
    this.cy = eye.y;
    this.camX = this.cx * this.mw - this.w / this.z / 2;
    this.camY = this.cy * this.mh - this.h / this.z / 2;
    // Zoomed out, pictures and names shrink less than the land does: there are fewer pixels, not fewer things to read.
    this.u = Math.max(0.74, Math.min(1.12, this.z ** 0.35)) / this.z;
    this.ko = (this.k * Math.max(0.6, Math.min(1.1, this.z ** 0.5))) / this.z;
    this.kp = (this.k * Math.max(0.58, this.z ** 0.66)) / this.z;
    this.kr = this.k * Math.max(1, 0.75 / this.z);
    const key = this.z.toFixed(3);
    if (key !== this.viewKey) {
      this.viewKey = key;
      this.routes.clear();
      this.marksKey = '';
      // While the view flies the ways keep the breadth they had: the whole world would be painted again at every frame.
      if (!this.flight) this.waysKey = '';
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
    return { x: home.x + (iconOf(state.rank).w * 0.5 * zoomOf(state.rank) * HOME + iconOf(d.rank).w * 0.5 * zoomOf(d.rank) + 2) * this.kp, y: home.y - 7 * this.kp };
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

  /**
   * Makes ready, one small step a call, what does not depend on the world: the
   * painter's programs and the models of what stands on the map. Called now
   * and then before the first look, the map then opens at once. True while
   * there is more to do.
   */
  warm(): boolean {
    const step = this.warmth++;
    if (step === 0) this.scape ??= new Worldscape();
    else if (step === 1) this.scape?.rehearse();
    else if (step < 5) {
      const [from, to] = Object.values(TREE_KINDS)[step - 2];
      for (let kind = from; kind < to; kind++) this.photograph(tree(kind, 1), 2, 0, 0);
    } else if (step < 14) this.photograph(place(step - 5, null, 0), 2, 0, 0);
    return step < 14;
  }

  /** The world as it is this season, worked out only when something of it changed. */
  private paintBase(state: GameState): void {
    const season = seasonIndex(state);
    const key = `${state.seed}:${this.mw.toFixed(1)}:${this.mh.toFixed(1)}:${this.bd.toFixed(3)}:${state.rank}`;
    const same = this.baseKey === key && !!this.scape && !this.scape.lost;
    if (same && this.season === season) return;
    if (!same) this.raiseLand(state, key);
    this.season = season;
    this.snowy = season === 3;
    this.paintGrove(state, season);
  }

  /** Heights, shores, woods and hills: they only depend on the seed and on the size of the canvas. */
  private raiseLand(state: GameState, key: string): void {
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
    const icon = iconOf(state.rank);
    const half = icon.w * 0.5 * zoomOf(state.rank) * HOME;
    const shoreL = -(half + 22) * k;
    const shoreR = (half + 22 + iconOf(3).w * zoomOf(3)) * k;
    const isle = { x: home.x + (shoreL + shoreR) / 2, y: home.y - 3 * k, rx: (shoreR - shoreL) / 2 / 0.9, ry: (icon.down * zoomOf(state.rank) * HOME + 34) * k };
    this.isle = isle;

    // Heights on a coarse grid. Islands are not in the game's relief (their sites lie in open sea): each is a soft bump raised here.
    const cols = Math.ceil(w / GRID) + 2;
    const rows = Math.ceil(h / GRID) + 2;
    const field = new Float32Array(cols * rows);
    const height = relief(state.seed);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) field[j * cols + i] = height((i * GRID - this.ox) / w, (j * GRID - this.oy) / h);
    /** Does something at every point of the grid around a place. */
    const around = (x: number, y: number, rx: number, ry: number, f: (n: number, dx: number, dy: number) => void): void => {
      for (let j = Math.max(0, Math.ceil((y - ry) / GRID)); j <= Math.min(rows - 1, (y + ry) / GRID); j++) {
        for (let i = Math.max(0, Math.ceil((x - rx) / GRID)); i <= Math.min(cols - 1, (x + rx) / GRID); i++) f(j * cols + i, (i * GRID - x) / rx, (j * GRID - y) / ry);
      }
    };
    const bumps = sites
      .filter((s) => s.kind === 'island')
      .map((s) => {
        const p = this.px(s);
        return s.id === state.realm.home ? { ...isle, phase: 1.3 } : { x: p.x, y: p.y, rx: 36 * k, ry: 25 * k, phase: s.id * 1.7 };
      });
    for (const b of bumps) {
      around(b.x, b.y, b.rx * 1.8, b.ry * 1.8, (n, u, v) => {
        const d2 = (u * u + v * v) * 3.24;
        const a = Math.atan2(v, u);
        const wobble = 1 + 0.1 * Math.sin(3 * a + b.phase) + 0.06 * Math.sin(5 * a + b.phase * 2);
        field[n] = Math.max(field[n], LAND + 0.14 * (1 - d2 / (wobble * wobble)));
      });
    }
    this.field = field;
    this.cols = cols;

    // Around it: how far the shore is, what grows, and where the land rises. Places keep a clearing.
    const lay = new Float32Array(cols * rows * 4);
    const shore = shores(field, cols, rows, LAND);
    for (let n = 0; n < field.length; n++) {
      lay[n * 4] = field[n];
      lay[n * 4 + 1] = (shore[n] * GRID) / k;
      lay[n * 4 + 3] = 0.75 * smoothstep(LAND + 0.42, LAND + 0.62, field[n]);
    }
    const spots = sites.map((s) => ({ ...this.px(s), kind: s.kind }));
    for (const s of spots) {
      if (s.kind !== 'forest' && s.kind !== 'plain' && s.kind !== 'hills') continue;
      const r = (s.kind === 'hills' ? 92 : 84) * k;
      around(s.x, s.y, r, r * 0.8, (n, u, v) => {
        const near = 1 - smoothstep(0.35, 1, Math.hypot(u, v));
        if (s.kind === 'hills') lay[n * 4 + 3] = Math.max(lay[n * 4 + 3], near);
        else if (s.kind === 'forest') lay[n * 4 + 2] = Math.max(lay[n * 4 + 2], near);
        else if (lay[n * 4 + 2] <= 0) lay[n * 4 + 2] = Math.min(lay[n * 4 + 2], -near);
      });
    }
    const clear = new Float32Array(field.length).fill(1);
    for (const s of spots) {
      const r = s.kind === 'island' ? 17 : 52;
      // Hills stand behind a place, not all around it: its valley opens to the south.
      const south = s.kind === 'hills' ? 24 * k : 0;
      around(s.x, s.y + south, r * k, r * 0.66 * k + south, (n, u, v) => {
        const a = Math.atan2(v, u);
        clear[n] = Math.min(clear[n], smoothstep(0.55, 1, Math.hypot(u, v) * (1 + 0.16 * Math.sin(2 * a + s.x) + 0.11 * Math.sin(3 * a + s.y))));
      });
    }
    around(isle.x, isle.y, isle.rx, isle.ry, (n, u, v) => {
      clear[n] = Math.min(clear[n], smoothstep(0.7, 0.86, Math.hypot(u, v)));
    });
    for (let n = 0; n < field.length; n++) {
      lay[n * 4 + 3] *= clear[n];
      if (lay[n * 4 + 2] > 0) lay[n * 4 + 2] *= 0.3 + 0.7 * clear[n];
    }
    this.lay = lay;
    this.clear = clear;

    if (!this.scape || this.scape.lost) {
      // A graphics card that was taken back may have taken the pictures along: they are all taken again.
      this.waysKey = '';
      this.pictures.clear();
      this.sizes.clear();
      this.scape = new Worldscape();
    }
    this.scape.raise({ cols, rows, grid: GRID, w, h, k, data: lay });

    const random = dice(state.seed ^ 0x3a9c11);
    // A river runs from each river valley down to the sea, and a little way up to its source.
    this.rivers = [];
    for (const s of sites) if (s.kind === 'river') this.traceRiver(this.px(s), random);
  }

  /** Woods, wheat and rocks: thicker around the places known for them, sparse elsewhere. Nothing right where a settlement may stand. */
  private paintGrove(state: GameState, season: number): void {
    const { k, mw: w, mh: h, cols, lay, clear } = this;
    const random = dice(state.seed ^ 0x71c3);
    const at = (x: number, y: number): number => Math.round(y / GRID) * cols + Math.round(x / GRID);
    const things: Array<{ x: number; y: number; name: string; pose: () => Pose; size: number }> = [];
    /** Between 0 and 1, in patches of the size of a copse. */
    const patch = (x: number, y: number): number => {
      const u = x / (44 * k);
      const v = y / (36 * k);
      const i = Math.floor(u);
      const j = Math.floor(v);
      const f = smoothstep(0, 1, u - i);
      const g = smoothstep(0, 1, v - j);
      const top = hash(i, j) * (1 - f) + hash(i + 1, j) * f;
      const low = hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f;
      return top * (1 - g) + low * g;
    };
    const step = 8.4 * k;
    for (let y = step; y < h - step; y += step * 0.8) {
      for (let x = step; x < w - step; x += step) {
        const px = x + (random() - 0.5) * step * 1.1;
        const py = y + (random() - 0.5) * step * 0.9;
        const roll = random();
        const pick = random();
        const size = 0.78 + random() * 0.42;
        const n = at(px, py);
        if (lay[n * 4 + 1] < 6 || clear[n] < 0.6) continue;
        const woods = lay[n * 4 + 2];
        const hill = lay[n * 4 + 3];
        const copse = patch(px, py);
        const chance = Math.max(woods * 0.95, copse > 0.62 ? 0.5 * Math.min(1, (copse - 0.62) * 9) : 0.03) * (woods < -0.2 ? 0.12 : 1) * (1 - hill * 0.72);
        if (roll > chance) {
          const kind = Math.floor(pick * 3);
          if (hill > 0.3 && roll > 0.93) things.push({ x: px, y: py, name: `rock${kind}`, pose: () => rock(kind), size: size * 1.5 });
          continue;
        }
        const [from, to] = TREE_KINDS[hill > 0.15 || patch(px * 0.7 + 900, py * 0.7) > 0.56 ? 'pine' : pick < 0.2 ? 'birch' : 'oak'];
        const kind = from + Math.floor(random() * (to - from));
        things.push({ x: px, y: py, name: `tree${kind}`, pose: () => tree(kind, season), size });
      }
    }
    // The plains are ploughed, a little apart from where the village stands or may stand.
    for (const site of state.realm.sites) {
      if (site.kind !== 'plain') continue;
      const s = this.px(site);
      const turn = random() * 6;
      for (let n = 0; n < 6; n++) {
        const a = turn + (n * Math.PI) / 3 + (random() - 0.5) * 0.4;
        const r = (54 + random() * 16) * k;
        const x = s.x + Math.cos(a) * r * 1.15;
        const y = s.y + Math.sin(a) * r * 0.72;
        const here = at(x, y);
        if (!(lay[here * 4 + 1] > 14) || clear[here] < 0.9 || lay[here * 4 + 3] > 0.2) continue;
        const kind = Math.floor(random() * 5);
        for (let q = things.length - 1; q >= 0; q--) if (Math.abs(things[q].x - x) < 17 * k && Math.abs(things[q].y - 4 * k - y) < 11 * k) things.splice(q, 1);
        things.push({ x, y, name: `plots${kind}`, pose: () => plots(kind, season), size: 0.95 });
      }
    }
    things.sort((a, b) => a.y - b.y);

    const grove = this.grove ?? document.createElement('canvas');
    this.grove = grove;
    grove.width = Math.round(w * this.bd);
    grove.height = Math.round(h * this.bd);
    const ctx = grove.getContext('2d') as CanvasRenderingContext2D;
    ctx.setTransform(this.bd, 0, 0, this.bd, 0, 0);
    const taken = new Map<string, Picture>();
    for (const t of things) {
      let p = taken.get(t.name);
      if (!p) taken.set(t.name, (p = this.photograph(t.pose(), GROWTH * k * this.bd * 1.15, 0.26, 0.5)));
      this.stamp(ctx, p, t.x, t.y, GROWTH * k * t.size);
    }
  }

  private traceRiver(from: { x: number; y: number }, random: () => number): void {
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
    const line = new Path2D();
    line.moveTo((path[0] as { x: number }).x, (path[0] as { y: number }).y);
    for (let i = 1; i < path.length - 1; i++) {
      const p = path[i] as { x: number; y: number };
      const q = path[i + 1] as { x: number; y: number };
      line.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
    }
    this.rivers.push(line);
  }

  // --------------------------------------------------------- little pictures

  /** Takes a picture twice as fine as asked, then brings it down: at this size every edge counts. */
  private photograph(pose: Pose, unit: number, shade: number, snow: number, under?: (ctx: CanvasRenderingContext2D) => void): Picture {
    const studio = Studio.shared;
    const photo = studio.shoot(pose, { unit: unit * 2, yaw: 0, pitch: PITCH, sun: 1.35, ground: shade, snow: this.snowy ? snow : 0, rough: true });
    const canvas = document.createElement('canvas');
    const pad = under ? Math.ceil(unit * 0.8) : 0;
    const { w, h } = studio.size;
    canvas.width = Math.ceil(w / 2) + pad * 2;
    canvas.height = Math.ceil(h / 2) + pad * 2;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    const x = studio.foot.x / 2 + pad;
    const y = studio.foot.y / 2 + pad;
    if (under) {
      ctx.setTransform(unit, 0, 0, unit, x, y);
      under(ctx);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(photo, 0, 0, w, h, pad, pad, w / 2, h / 2);
    return { canvas, x, y, unit };
  }

  /** Puts a picture down with its foot on a point; `unit` is the size of a tile, in the pixels of the drawing. */
  private stamp(ctx: CanvasRenderingContext2D, p: Picture, x: number, y: number, unit: number, flip = 1, tilt = 0): void {
    const s = unit / p.unit;
    if (flip === 1 && !tilt) {
      ctx.drawImage(p.canvas, x - p.x * s, y - p.y * s, p.canvas.width * s, p.canvas.height * s);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flip, 1);
    if (tilt) ctx.rotate(tilt);
    ctx.drawImage(p.canvas, -p.x * s, -p.y * s, p.canvas.width * s, p.canvas.height * s);
    ctx.restore();
  }

  /**
   * The picture of that name, at about the size it is needed (`unit` world
   * pixels for a tile). It is taken again when the eye comes much closer, not
   * at every turn of the wheel.
   */
  private picture(name: string, unit: number, pose: () => Pose, shade: number, snow = 0, under?: (ctx: CanvasRenderingContext2D) => void): Picture {
    const fine = 2 ** (Math.ceil(Math.log2(unit * this.z * this.dpr) * 2 - 0.05) / 2);
    const key = `${this.snowy ? 'snow ' : ''}${name}@${fine.toFixed(2)}`;
    let p = this.pictures.get(key);
    // The same at another size will do for a frame or two: taking them all at once would be felt.
    const other = p || this.taken < 1 ? undefined : this.pictures.get(this.sizes.get(name) ?? '');
    if (other) return other;
    if (!p) {
      this.taken++;
      p = this.photograph(pose(), fine, shade, snow, under);
      this.sizes.set(name, key);
    }
    this.pictures.delete(key);
    this.pictures.set(key, p);
    for (const old of this.pictures.keys()) {
      if (this.pictures.size <= PICTURES) break;
      this.pictures.delete(old);
    }
    return p;
  }

  /** A settlement on its patch of trodden earth, or on its paving once it is a town. */
  private drawPlace(m: Mark): void {
    const unit = TILE * m.scale;
    const { x, z } = roomOf(m.rank);
    const p = this.picture(`place ${m.rank} ${m.speciality} ${m.seed}`, unit, () => place(m.rank, m.speciality, m.seed), 0.3, 0.72, (ctx) => {
      ctx.scale(1, (z * Math.sin(PITCH)) / x);
      trodden(ctx, x, m.rank >= 5, this.snowy);
    });
    this.stamp(this.ctx, p, m.x, m.y, unit);
  }

  /** The interface's own picture for an emoji, on the canvas, once it has loaded. */
  private drawSign(emoji: string, x: number, y: number, size: number): void {
    let img = this.signs.get(emoji);
    if (img === undefined) {
      const url = this.sign(emoji);
      img = url ? Object.assign(new Image(), { src: url }) : null;
      this.signs.set(emoji, img);
    }
    if (img?.complete && img.naturalWidth) this.ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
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
    return `600 ${(Math.round((home ? 14 : 12) * Math.max(0.9, Math.min(1.08, this.k))) * this.u).toFixed(2)}px ${DISPLAY}`;
  }

  private popFont(): string {
    return `800 ${(Math.round(10.5 * Math.max(0.95, Math.min(1.08, this.k))) * this.u).toFixed(2)}px ${FONT}`;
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
    let key = `${this.baseKey}|${this.viewKey}|${this.here}|${state.rank}|${homeName}|${formatPop(population(state))}`;
    for (const d of all) key += `|${d.id}:${d.rank}:${d.name}:${formatPop(d.pop)}`;
    if (key === this.marksKey) return;
    this.marksKey = key;
    const k = this.ko;
    const u = this.u;
    const mark = (target: MapTarget, id: number, rank: number, speciality: Speciality | null, name: string, pop: number, size: number): Mark => {
      const p = this.at(state, id);
      const scale = size * zoomOf(rank);
      const icon = iconOf(rank);
      const box = { x: p.x - (icon.w / 2) * scale, y: p.y - icon.up * scale, w: icon.w * scale, h: (icon.up + icon.down) * scale };
      return { target, x: p.x, y: p.y, rank, speciality, seed: id % 2, scale, box, name, pop: formatPop(pop), label: null };
    };
    const marks: Mark[] = [mark({ kind: 'home' }, 0, state.rank, null, homeName, population(state), this.kp * HOME)];
    for (const d of all) marks.push(mark({ kind: 'settlement', id: d.id }, d.id, d.rank, d.speciality, d.name, d.pop, this.kp));
    // The first village, then the one the creator is in, always have their names.
    const first = (m: Mark): number => (m.target.kind === 'home' ? 2 : m.target.kind === 'settlement' && m.target.id === this.here ? 1 : 0);
    const order = [...marks].sort((a, b) => first(b) - first(a) || parsePop(state, b) - parsePop(state, a));
    const placed: Rect[] = [];
    const lineH = Math.round(14 * Math.max(0.95, Math.min(1.08, this.k))) * u;
    // Seen from far away, only names: the headcounts would be a crowd of their own.
    const far = this.z < 0.7;
    for (const m of order) {
      const home = m.target.kind === 'home';
      const local = m.target.kind === 'settlement' && !!settlementById(state, m.target.id)?.local;
      const nameW = this.textWidth(this.nameFont(home), m.name);
      const popW = this.textWidth(this.popFont(), m.pop);
      // Where one is must be read, even over the picture of a neighbour.
      const tries = far && !home ? [false] : [true, false];
      for (const [n, withPop] of (first(m) === 1 ? [...tries, false] : tries).entries()) {
        const loose = n >= tries.length;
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
          if (placed.some((p) => overlap(p, rect, 2 * u)) || marks.some((o) => o !== m && !(loose && o.target.kind !== 'home') && overlap(o.box, rect, u))) continue;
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
    if (!this.scape) return null;
    const k = this.ko;
    const { x, y } = this.world(sx / this.ui, sy / this.ui);
    for (const p of state.realm.parties) {
      const at = this.partyPoint(state, p);
      if (Math.hypot(at.x - x, at.y - 6 * k - y) < 15 * k) return { kind: 'party', id: p.id };
    }
    for (const s of state.realm.scouts) {
      const at = this.scoutPoint(state, s);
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

  /** Where something is in the world's own pixels, and how much room it takes. */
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
      const at = this.scoutPoint(state, s);
      return { x: at.x, y: at.y - 6 * this.ko, r: 16 * this.ko };
    }
    if (target.kind === 'site') {
      const s = state.realm.sites[target.id];
      return s ? { ...this.px(s), r: 14 * this.ko } : null;
    }
    const m = this.marks.find((o) => sameTarget(o.target, target));
    return m ? { x: m.x, y: m.box.y + m.box.h / 2, r: Math.max(m.box.w, m.box.h) / 2 + 4 } : null;
  }

  private freeSites(state: GameState): Site[] {
    const realm = state.realm;
    // What nobody has seen is not on the map yet.
    return realm.sites.filter((s) => s.known && s.id !== realm.home && !realm.settlements.some((d) => d.site === s.id && !d.local));
  }

  private partyRoute(state: GameState, p: Party): Route {
    return this.route(this.at(state, p.from), this.px(siteOf(state, p.to)), p.bySea);
  }

  /** How far from the heart of a place one has to go, towards another point, to be out of its gate. */
  private gate(from: number, x: number, y: number): number {
    const m = this.marks.find((o) => (o.target.kind === 'home' ? from === 0 : o.target.kind === 'settlement' && o.target.id === from));
    const dx = x - (m?.x ?? x);
    const dy = y - (m?.y ?? y);
    const far = Math.hypot(dx, dy);
    if (!m || !far) return 0;
    const flat = (iconOf(m.rank).down * m.scale) / (m.box.w / 2);
    return Math.min(far * 0.8, (m.box.w * 0.46) / Math.hypot(dx / far, dy / far / flat) + 8 * this.ko);
  }

  /** Pioneers on their way: they set out from the gate, not from the roofs. */
  private partyPoint(state: GameState, p: Party): { x: number; y: number; flip: number } {
    const r = this.partyRoute(state, p);
    const out = this.gate(p.from, r.bx, r.by) / Math.max(1, Math.hypot(r.bx - r.ax, r.by - r.ay));
    const f = out + (1 - out) * partyAt(state, p).f;
    const at = along(r, f);
    return { ...at, flip: along(r, f + 0.02).x < at.x - 0.01 || (f > 0.98 && r.bx < r.ax) ? -1 : 1 };
  }

  private scoutPoint(state: GameState, s: Scout): { x: number; y: number; flip: number } {
    const where = scoutAt(state, s);
    const at = this.px(where);
    const goal = this.px(s);
    const origin = this.at(state, s.from);
    const out = this.gate(s.from, goal.x, goal.y);
    const gone = Math.hypot(at.x - origin.x, at.y - origin.y);
    if (gone < out) {
      const whole = Math.max(1, Math.hypot(goal.x - origin.x, goal.y - origin.y));
      at.x = origin.x + ((goal.x - origin.x) / whole) * out;
      at.y = origin.y + ((goal.y - origin.y) / whole) * out;
    }
    return { x: at.x, y: at.y, flip: (where.back ? origin.x < goal.x : goal.x < origin.x) ? -1 : 1 };
  }

  // ------------------------------------------------------------- a frame

  /** Draws the map as it is now. `t` is a clock in seconds that only makes things bob: the game's own time moves the travellers. */
  draw(state: GameState, t: number): void {
    if (!this.w) this.resize();
    this.taken = 0;
    this.glide(t);
    this.paintBase(state);
    this.layout(state);
    this.paintFog(state, t);
    const { ctx, canvas } = this;
    const scape = this.scape as Worldscape;
    const realm = state.realm;
    // The ground is soft by nature: past a few million pixels it is painted a little coarser, and nobody can tell.
    const gw = Math.round(canvas.width * Math.min(1, Math.sqrt(GROUND_PIXELS / (canvas.width * canvas.height))));
    const coarse = canvas.width / gw;
    const gh = Math.ceil(canvas.height / coarse);
    const px = this.dpr * this.z;
    const view = { x: this.camX, y: this.camY, step: coarse / px };
    // Everything but the ground is drawn in the world's own pixels, through the window of the view.
    const k = this.ko;
    const world = (): void => ctx.setTransform(px, 0, 0, px, -this.camX * px, -this.camY * px);
    ctx.setTransform(coarse, 0, 0, coarse, 0, 0);
    ctx.drawImage(scape.ground(gw, gh, view, t, seasonOf(state)), 0, 0);
    world();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // The rivers, and the ways: each settlement to the one its founders came from, and the road still ahead of those who travel.
    const ways: Array<{ d: Settlement; r: Route }> = [];
    let waysKey = `${this.baseKey}|${this.snowy}`;
    for (const d of realm.settlements) {
      ways.push({ d, r: this.route(this.at(state, d.parent), this.at(state, d.id), d.overseas) });
      waysKey += `|${d.id}:${d.parent}`;
    }
    if (waysKey !== this.waysKey || !this.ways) {
      this.waysKey = waysKey;
      const layer = this.ways ?? document.createElement('canvas');
      this.ways = layer;
      layer.width = Math.round(this.mw * this.bd);
      layer.height = Math.round(this.mh * this.bd);
      const lc = layer.getContext('2d') as CanvasRenderingContext2D;
      lc.setTransform(this.bd, 0, 0, this.bd, 0, 0);
      lc.lineCap = 'round';
      lc.lineJoin = 'round';
      for (const [color, width] of [['rgba(74, 66, 34, 0.3)', 6.4], [this.snowy ? '#a9d3df' : '#4fafc0', 4.2], [this.snowy ? '#d6ecf1' : '#8fdad8', 1.3]] as const) {
        lc.strokeStyle = color;
        lc.lineWidth = width * this.k;
        for (const river of this.rivers) lc.stroke(river);
      }
      for (const { r } of ways) if (!r.sea) this.strokeRoute(lc, r, 1);
      for (const { r } of ways) if (r.sea) this.strokeRoute(lc, r, 1);
    }
    this.copy(this.ways);
    this.copy(this.grove as HTMLCanvasElement);
    for (const p of realm.parties) this.strokeRoute(ctx, this.partyRoute(state, p), 0.7);

    // The wake still ahead of the explorers, out to where they will turn back.
    for (const s of realm.scouts) {
      const at = scoutAt(state, s);
      if (at.back) continue;
      const a = this.px(at);
      const b = this.px(s);
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = '#ffe3a0';
      ctx.lineWidth = 2 * this.kr;
      ctx.setLineDash([0.1, 7 * this.kr]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    // The clouds over what nobody has seen, and the shadow they throw.
    if (this.veiled) {
      ctx.setTransform(coarse, 0, 0, coarse, 0, 0);
      ctx.drawImage(scape.clouds(gw, gh, view, t, this.isle), 0, 0);
      world();
    }

    // Free land: a small token, clearer under the pointer or when the creator wishes for that kind of place.
    for (const s of this.freeSites(state)) {
      const p = this.px(s);
      if (!this.inView(p.x, p.y, 16 * k)) continue;
      const target: MapTarget = { kind: 'site', id: s.id };
      const lit = sameTarget(this.hover, target) || sameTarget(this.selected, target);
      const wished = realm.wish === s.kind;
      const awaited = realm.parties.some((o) => o.to === s.id);
      const r = (lit ? 12 : wished || awaited ? 10.5 : 9) * k;
      ctx.globalAlpha = lit || wished || awaited ? 1 : 0.86;
      disc(ctx, p.x + 0.6 * k, p.y + 1.8 * k, r, 'rgba(50, 34, 18, 0.3)');
      disc(ctx, p.x, p.y, r, PAPER);
      ctx.strokeStyle = wished ? GOLD : lit ? ACCENT : '#d8c095';
      ctx.lineWidth = (wished || lit ? 2.2 : 1.4) * k;
      if (awaited) ctx.setLineDash([3 * k, 3 * k]);
      ctx.stroke();
      ctx.setLineDash([]);
      this.drawSign(SITES[s.kind].emoji, p.x, p.y, r * 1.42);
      ctx.globalAlpha = 1;
    }

    // What the player picked, ringed under its picture.
    const sel = this.selected ? this.spot(state, this.selected) : null;
    if (sel && this.selected?.kind !== 'party' && this.selected?.kind !== 'scout') {
      const flat = this.selected?.kind === 'site' ? 1 : 0.6;
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2.6 * k;
      ctx.setLineDash([6 * k, 5 * k]);
      ctx.lineDashOffset = -t * 8;
      ctx.beginPath();
      ctx.ellipse(sel.x, sel.y + (flat === 1 ? 0 : sel.r * 0.2), sel.r + 5 * k, (sel.r + 5 * k) * flat, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
    }

    // Carts and boats of the trade routes, each on its own way: they come out of a place's gate, and go in by another.
    const unit = STRIDE * k;
    const step = Math.floor(t * 9);
    const convoy = convoyPhase(state);
    if (convoy) {
      for (const { d, r } of ways) {
        if (d.local) continue;
        // The route is drawn from the parent to the daughter; the convoy leaves from the daughter.
        const f = 1 - convoy.f;
        const p = along(r, f);
        if (!this.inView(p.x, p.y, unit * 2)) continue;
        const ahead = along(r, f + (convoy.back ? 0.02 : -0.02));
        const flip = ahead.x < p.x ? -1 : 1;
        const who = d.id % 3;
        if (this.heightAt(p.x, p.y) < LAND) this.sail(p.x, p.y, `trade ${d.speciality} ${who}`, unit * 0.8, flip, t, d.id, () => vessel('#f3ead2', 1, who, d.speciality));
        else {
          const at = (step + d.id) % STEPS;
          this.stamp(ctx, this.picture(`wagon ${d.speciality} ${who} ${at}`, unit * 0.8, () => wagon(d.speciality, who, at), 0.3), p.x, p.y, unit * 0.8, flip);
        }
      }
    }

    // Settlements, the farthest first.
    const byDepth = [...this.marks].sort((a, b) => a.y - b.y);
    for (const m of byDepth) {
      const home = m.target.kind === 'home';
      if (!this.inView(m.x, m.y, m.box.w + m.box.h)) continue;
      const here = home ? !this.here : m.target.kind === 'settlement' && m.target.id === this.here;
      if (here) {
        // Where one is: a ring of light that breathes. The star stays above the first village.
        const pulse = 0.5 + 0.5 * Math.sin(t * 2);
        ctx.strokeStyle = '#ffd766';
        ctx.globalAlpha = 0.5 + 0.35 * pulse;
        ctx.lineWidth = (2 + pulse) * k;
        ctx.beginPath();
        ctx.ellipse(m.x, m.y, m.box.w * 0.5 + (4 + pulse * 2) * k, iconOf(m.rank).down * m.scale + (5 + pulse) * k, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      this.drawPlace(m);
      if (home) this.drawSign('⭐', m.x, m.box.y - 7 * k + Math.sin(t * 2) * 1.4 * k, 17 * k);
      else if (here && !(m.label && m.label.rect.y < m.box.y)) {
        // Its nameplate above says it already, where there was no room below.
        const y = m.box.y - 10 * k + Math.sin(t * 2) * 1.4 * k;
        ctx.beginPath();
        ctx.arc(m.x, y, 11 * k, 0, Math.PI * 2);
        ctx.fillStyle = '#fff8e8';
        ctx.fill();
        ctx.strokeStyle = TEAL;
        ctx.lineWidth = 2.4 * k;
        ctx.stroke();
        this.drawSign('👣', m.x, y, 14 * k);
      }
    }

    // Pioneers: on foot with their bundles, or in a boat where there is water.
    for (const p of realm.parties) {
      const at = this.partyPoint(state, p);
      const { flip } = at;
      const who = p.id % 4;
      this.halo({ kind: 'party', id: p.id }, at.x, at.y - 6 * k);
      if (this.heightAt(at.x, at.y) < LAND) this.sail(at.x, at.y, `pioneers ${who}`, unit, flip, t, p.id, () => vessel('#f07a4c', 2, who, null));
      else this.walk(at.x, at.y, who, Math.min(3, Math.max(1, p.size)), unit, flip, step);
      if (p.blessed) this.drawSign('✨', at.x + 11 * k * flip, at.y - 21 * k + Math.sin(t * 3 + p.id) * 1.5 * k, 11 * k);
    }

    // Explorers: a small boat with a golden sail (or two walkers where there is land), out to the edge of the clouds and back.
    for (const s of realm.scouts) {
      const at = this.scoutPoint(state, s);
      const { flip } = at;
      const who = s.id % 4;
      this.halo({ kind: 'scout', id: s.id }, at.x, at.y - 6 * k);
      if (this.heightAt(at.x, at.y) < LAND) this.sail(at.x, at.y, `scouts ${who}`, unit, flip, t, s.id, () => vessel('#ffc53d', 1, who, null));
      else this.walk(at.x, at.y, who, 2, unit, flip, step);
    }

    // Names, over everything else.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const m of this.marks) {
      const l = m.label;
      if (!l) continue;
      const lit = sameTarget(this.hover, m.target) || sameTarget(this.selected, m.target);
      const dyed = l.home ? ACCENT : m.target.kind === 'settlement' && m.target.id === this.here ? TEAL : null;
      this.pill(l.rect, dyed ?? (lit ? '#ffffff' : 'rgba(255, 248, 232, 0.95)'), dyed ? '#fff3dc' : lit ? GOLD : '#d8c095');
      const cx = l.rect.x + l.rect.w / 2;
      ctx.font = this.nameFont(l.home);
      ctx.fillStyle = dyed ? '#ffffff' : INK;
      if (l.pop) {
        ctx.fillText(l.name, cx, l.rect.y + l.rect.h * 0.32);
        ctx.font = this.popFont();
        ctx.fillStyle = dyed ? 'rgba(255, 255, 255, 0.94)' : INK_SOFT;
        ctx.fillText(l.pop, cx, l.rect.y + l.rect.h * 0.73);
      } else ctx.fillText(l.name, cx, l.rect.y + l.rect.h / 2 + 0.5 * this.u);
    }

    this.drawHover(state);
  }

  /** Copies the part in view of a layer that covers the world. */
  private copy(layer: HTMLCanvasElement): void {
    const w = this.w / this.z;
    const h = this.h / this.z;
    const { bd } = this;
    this.ctx.drawImage(layer, this.camX * bd, this.camY * bd, w * bd, h * bd, this.camX, this.camY, w, h);
  }

  /** Lights up those who travel when the pointer is on them. */
  private halo(target: MapTarget, x: number, y: number): void {
    if (!sameTarget(this.selected, target) && !sameTarget(this.hover, target)) return;
    const { ctx, ko: k } = this;
    ctx.fillStyle = 'rgba(255, 248, 232, 0.6)';
    ctx.beginPath();
    ctx.ellipse(x, y, 20 * k, 15 * k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2.2 * k;
    ctx.stroke();
  }

  private walk(x: number, y: number, who: number, count: number, unit: number, flip: number, step: number): void {
    const at = step % STEPS;
    this.stamp(this.ctx, this.picture(`walkers ${who} ${count} ${at}`, unit, () => walkers(who, count, at), 0.3), x, y, unit, flip);
  }

  /** A boat rocks on its way, and leaves a wake. */
  private sail(x: number, y: number, name: string, unit: number, flip: number, t: number, id: number, pose: () => Pose): void {
    const { ctx } = this;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = unit * 0.06;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x - flip * unit * 0.4, y + side * unit * 0.05);
      ctx.quadraticCurveTo(x - flip * unit * 0.8, y + side * unit * 0.1, x - flip * unit * (1.15 + 0.08 * Math.sin(t * 3 + id)), y + side * unit * 0.24);
      ctx.stroke();
    }
    this.stamp(ctx, this.picture(name, unit, pose, 0.22), x, y + Math.sin(t * 2.2 + id) * unit * 0.045, unit, flip, Math.sin(t * 1.7 + id) * 0.06);
  }

  /** Tells the clouds what has been seen, each time more of the world has. */
  private paintFog(state: GameState, t: number): void {
    const charted = state.realm.charted;
    let seen = 0;
    for (const c of charted) if (c) seen++;
    const moved = this.parting.tick(state.seed, charted, Math.min(0.1, Math.max(0, t - this.looked)));
    this.looked = t;
    this.veiled = seen < charted.length || moved;
    if (!moved && this.baseKey === this.fogKey) return;
    this.fogKey = this.baseKey;
    if (this.veiled) this.scape?.chart(CHART, this.parting.open);
  }

  private strokeRoute(ctx: CanvasRenderingContext2D, r: Route, alpha: number): void {
    const k = this.kr;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(r.ax, r.ay);
    ctx.quadraticCurveTo(r.cx, r.cy, r.bx, r.by);
    if (r.sea) {
      ctx.setLineDash([0.1, 7.5 * k]);
      ctx.strokeStyle = 'rgba(20, 70, 100, 0.35)';
      ctx.lineWidth = 4 * k;
      ctx.stroke();
      ctx.strokeStyle = '#f3fbfc';
      ctx.lineWidth = 2.5 * k;
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(84, 62, 34, 0.4)';
      ctx.lineWidth = 5.4 * k;
      ctx.stroke();
      ctx.strokeStyle = this.snowy ? '#d9cfc0' : '#d9bb84';
      ctx.lineWidth = 3.6 * k;
      ctx.stroke();
      ctx.setLineDash([3 * k, 7 * k]);
      ctx.strokeStyle = 'rgba(255, 240, 206, 0.6)';
      ctx.lineWidth = 1.2 * k;
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  private pill(r: Rect, fill: string, line: string): void {
    const { ctx, u } = this;
    const round = Math.min(9 * u, r.h / 2);
    ctx.beginPath();
    ctx.roundRect(r.x, r.y + 2 * u, r.w, r.h, round);
    ctx.fillStyle = 'rgba(60, 38, 18, 0.32)';
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, round);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = line;
    ctx.lineWidth = 1.3 * u;
    ctx.stroke();
  }

  /** A word next to what the pointer is on, when the map does not already say it. */
  private drawHover(state: GameState): void {
    const target = this.hover;
    // What is picked is told beside the map: no need to name it twice.
    if (!target || sameTarget(target, this.selected)) return;
    let text = '';
    if (target.kind === 'home') text = this.here ? 'Rentrer au premier village' : 'Retourner au village';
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
    const font = `700 ${(Math.round(12 * Math.max(0.95, Math.min(1.08, this.k))) * u).toFixed(2)}px ${FONT}`;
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
    ctx.fillText(text, x + w / 2, y + h / 2 + 0.5 * u);
  }
}

/** Side of a cell of the coarse grid of heights, in the world's pixels. */
const GRID = 3;
/** The most pixels the painted world may take: beyond that it is painted coarser. */
const BASE_PIXELS = 8e6;
/** How many little pictures are kept at hand. */
const PICTURES = 320;
/** The most pixels the ground and the clouds are painted on for a frame. */
const GROUND_PIXELS = 2.6e6;
/** The closest look: a little nearer than the home region filling the canvas. */
const ZOOM_MAX = 1.6;
/** Seconds the view takes to go somewhere. */
const FLIGHT = 0.7;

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

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** How far every point of a grid is from the line where it crosses `level`, in steps: positive above it, negative below. */
export function shores(field: Float32Array, cols: number, rows: number, level: number): Float32Array {
  const out = new Float32Array(field.length).fill(1e6);
  const at = (i: number, j: number): number => field[Math.max(0, Math.min(rows - 1, j)) * cols + Math.max(0, Math.min(cols - 1, i))] - level;
  // Right beside the line, the slope tells how far it is.
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const e = at(i, j);
      const up = e >= 0;
      if (at(i - 1, j) >= 0 === up && at(i + 1, j) >= 0 === up && at(i, j - 1) >= 0 === up && at(i, j + 1) >= 0 === up) continue;
      const slope = Math.hypot(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1)) / 2;
      out[j * cols + i] = Math.min(1, Math.abs(e) / Math.max(slope, 1e-6));
    }
  }
  // Further away, one step more than the nearest neighbour: once down the grid, once back up.
  const pass = (from: number, to: number, dir: 1 | -1): void => {
    for (let j = from; j !== to; j += dir) {
      for (let c = 0; c < cols; c++) {
        const i = dir === 1 ? c : cols - 1 - c;
        const n = j * cols + i;
        let d = out[n];
        const back = i - dir;
        const ahead = i + dir;
        const row = j - dir;
        if (back >= 0 && back < cols) d = Math.min(d, out[n - dir] + 1);
        if (row >= 0 && row < rows) {
          d = Math.min(d, out[n - dir * cols] + 1);
          if (back >= 0 && back < cols) d = Math.min(d, out[n - dir * cols - dir] + Math.SQRT2);
          if (ahead >= 0 && ahead < cols) d = Math.min(d, out[n - dir * cols + dir] + Math.SQRT2);
        }
        out[n] = d;
      }
    }
  };
  pass(0, rows, 1);
  pass(rows - 1, -1, -1);
  for (let n = 0; n < out.length; n++) if (field[n] < level) out[n] = -out[n];
  return out;
}
