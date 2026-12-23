import { clamp, cross, ease, invert, lerp, lookAt, multiply, perspective, project, smoothstep, unit, type Mat4, type Vec3 } from './engine/math';
import type { View } from './engine/stage';

/**
 * Where the world is seen from: a long lens above the island, as one looks at
 * a scale model. It leans down as it comes closer, turns around what it looks
 * at, and always gets where it is asked with a little inertia.
 */

const FOV = (22 * Math.PI) / 180;
/** Pixels a tile takes across at zoom 1, in a window of ordinary size: the measure the rest of the game was tuned with. */
const TILE = 45.25;
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3;
/** As close as the eye goes on its own, to see what hands are busy with: further than a hand may take it. */
export const ZOOM_CLOSE = 4.4;
const DEFAULT_YAW = Math.PI / 4;

export class Camera {
  /** What it looks at, in tiles; and where it is on its way to. */
  x = 20;
  y = 20;
  zoom = 1.4;
  yaw = DEFAULT_YAW;
  readonly goal = { x: 20, y: 20, zoom: 1.4, yaw: DEFAULT_YAW, tilt: 0, aside: 0, lift: 0 };
  tilt = 0;
  /** How far the lens is shifted: what it looks at stands that much to the right of the middle, in half widths. */
  aside = 0;
  /** The same upwards, in half heights: over a sheet that takes the bottom of a small screen. */
  lift = 0;
  /** How briskly it gets where it is asked: 1 under the hand, far less when it strolls on its own. */
  haste = 1;
  /** Height of the ground at the target. */
  private floor = 0;
  /** Seconds the picture still trembles, after a tremor or a blow. */
  private tremor = 0;
  view: View;
  private inverse: Mat4;
  /** How much larger than usual the window is: it shows the same view, larger, rather than more of it. */
  ample = 1;
  private width = 1;
  private height = 1;
  /** Bounds of what can be looked at, in tiles. */
  limits = { x0: 0, y0: 0, x1: 40, y1: 40 };

  constructor() {
    this.view = this.look();
    this.inverse = invert(this.view.matrix);
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }
  jump(x: number, y: number): void {
    this.goal.x = this.x = x;
    this.goal.y = this.y = y;
  }
  glide(x: number, y: number): void {
    this.goal.x = x;
    this.goal.y = y;
  }
  /** Is there already. */
  arrive(): void {
    const { x, y, zoom, yaw, tilt } = this.goal;
    Object.assign(this, { x, y, zoom, yaw, tilt });
  }
  /** Drags the ground under the pointer. */
  pan(dx: number, dy: number): void {
    const k = 1 / (TILE * this.ample * this.zoom);
    const side = -dx * k;
    // The picture is foreshortened: what goes up on screen goes further away on the ground.
    const away = (dy * k) / Math.sin(this.pitch());
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    this.goal.x += side * c - away * s;
    this.goal.y += -side * s - away * c;
    this.hold();
    // Under the hand, it follows at once.
    this.x = this.goal.x;
    this.y = this.goal.y;
  }
  /** Comes closer while keeping what is under the pointer in place. */
  zoomAt(px: number, py: number, factor: number): void {
    const from = this.goal.zoom;
    const to = clamp(from * factor, ZOOM_MIN, ZOOM_MAX);
    if (to === from) return;
    const at = this.ground(px, py);
    this.goal.zoom = to;
    const k = 1 - from / to;
    this.goal.x += (at.x - this.goal.x) * k;
    this.goal.y += (at.y - this.goal.y) * k;
    this.hold();
  }
  turn(yaw: number, tilt = 0): void {
    this.goal.yaw += yaw;
    this.goal.tilt = clamp(this.goal.tilt + tilt, -0.35, 0.4);
  }
  /** Back to the usual point of view, by the shorter way round. */
  straighten(): void {
    this.goal.yaw = DEFAULT_YAW + Math.round((this.goal.yaw - DEFAULT_YAW) / (Math.PI * 2)) * Math.PI * 2;
    this.goal.tilt = 0;
  }
  shake(seconds: number): void {
    this.tremor = Math.max(this.tremor, seconds);
  }
  private hold(): void {
    const { x0, y0, x1, y1 } = this.limits;
    this.goal.x = clamp(this.goal.x, x0, x1);
    this.goal.y = clamp(this.goal.y, y0, y1);
  }

  /** From far it looks down on a map, from close it stands among the houses. */
  private pitch(): number {
    const f = Math.log(this.zoom / ZOOM_MIN) / Math.log(ZOOM_MAX / ZOOM_MIN);
    return clamp(lerp(0.94, 0.5, smoothstep(0, 1, f)) + this.tilt, 0.3, 1.35);
  }

  step(dt: number, floor: (x: number, y: number) => number, still = false): void {
    const f = still ? 1 : ease(9 * this.haste, dt);
    this.x += (this.goal.x - this.x) * f;
    this.y += (this.goal.y - this.y) * f;
    this.zoom *= Math.exp(Math.log(this.goal.zoom / this.zoom) * f);
    this.yaw += (this.goal.yaw - this.yaw) * (still ? 1 : ease(7 * this.haste, dt));
    this.tilt += (this.goal.tilt - this.tilt) * (still ? 1 : ease(7, dt));
    this.aside += (this.goal.aside - this.aside) * (still ? 1 : ease(3, dt));
    this.lift += (this.goal.lift - this.lift) * (still ? 1 : ease(5, dt));
    this.floor += (Math.max(0, floor(this.x, this.y)) - this.floor) * (still ? 1 : ease(3, dt));
    this.tremor = Math.max(0, this.tremor - dt);
    this.view = this.look();
    this.inverse = invert(this.view.matrix);
  }

  private look(): View {
    const { width, height, zoom, yaw } = this;
    const scale = TILE * this.ample * zoom;
    const distance = height / (2 * Math.tan(FOV / 2) * scale);
    const pitch = this.pitch();
    const quake = this.tremor > 0 ? Math.min(1, this.tremor) * 0.09 : 0;
    const t = this.tremor * 41;
    const target: Vec3 = [this.x + Math.sin(t) * quake, this.floor + 0.25, this.y + Math.cos(t * 1.3) * quake];
    const back: Vec3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const eye: Vec3 = [target[0] + back[0] * distance, target[1] + back[1] * distance, target[2] + back[2] * distance];
    const near = Math.max(0.6, distance * 0.3);
    const far = distance * 4 + 40;
    const lens = perspective(FOV, width / height, near, far);
    lens[8] = -this.aside;
    lens[9] = -this.lift;
    const matrix = multiply(lens, lookAt(eye, target));
    const right = unit(cross([0, 1, 0], back));
    const up = cross(back, right);
    // The farthest corner of the picture on the ground, seen from the middle.
    const half = Math.tan(FOV / 2);
    const drop = Math.max(0.12, Math.sin(pitch) - half * Math.cos(pitch));
    const reach = eye[1] / drop;
    const wide = reach * half * (width / height) * (1 + Math.abs(this.aside));
    const deep = (reach * (Math.cos(pitch) + half * Math.sin(pitch)) - distance * Math.cos(pitch)) * (1 + Math.abs(this.lift));
    return { eye, target, matrix, near, far, radius: Math.hypot(wide, deep), zoom, scale, right, up };
  }

  /** Of the picture, in CSS pixels. */
  get size(): readonly [number, number] {
    return [this.width, this.height];
  }

  /** CSS pixel of a point of the world; `w` tells how far it is, against the target. */
  screen(x: number, height: number, y: number): { x: number; y: number; k: number } {
    const p = project(this.view.matrix, x, height, y);
    const d = this.height / (2 * Math.tan(FOV / 2) * this.view.scale);
    return { x: (p[0] * 0.5 + 0.5) * this.width, y: (0.5 - p[1] * 0.5) * this.height, k: d / p[3] };
  }

  /** The point of the ground (taken flat, at the height of the target) under a pixel. */
  ground(px: number, py: number): { x: number; y: number } {
    const nx = (px / this.width) * 2 - 1;
    const ny = 1 - (py / this.height) * 2;
    const a = project(this.inverse, nx, ny, -1);
    const b = project(this.inverse, nx, ny, 1);
    const f = (this.view.target[1] - a[1]) / (b[1] - a[1] || 1e-6);
    // Above the horizon there is no ground: stay on what is looked at.
    if (!(f > 0 && f < 1)) return { x: this.x, y: this.y };
    return { x: a[0] + (b[0] - a[0]) * f, y: a[2] + (b[2] - a[2]) * f };
  }
}
