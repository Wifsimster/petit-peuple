import { compose, cross, dice, identity, lerp, rotX, rotY, rotZ, scaling, sub, translation, unit, type Affine, type Vec3 } from './math';

/**
 * Everything seen in the world is modelled here, in code: no file to load, no
 * texture to fetch, and each house can be a little different from its
 * neighbour. A `Builder` stacks simple solids (bevelled boxes, turned shapes,
 * displaced balls, swept tubes, leaves) and gives a mesh ready for the card.
 *
 * Fronts face +z, heights go up +y, feet stand at y = 0; one unit is one tile.
 */

export interface MeshData {
  /** x, y, z per vertex. */
  pos: Float32Array;
  /** Normals, signed bytes, four per vertex. */
  nrm: Int8Array;
  /** sRGB colour, and in the alpha how open to the sky the vertex is. */
  col: Uint8Array;
  /** Sway in the wind, how much snow settles, glow, which tint replaces white. */
  mat: Uint8Array;
  idx: Uint32Array;
  /** How far the mesh reaches from its foot, and how high. */
  radius: number;
  top: number;
}

/** Which part of the picture may be recoloured for each instance. */
export type Tint = 0 | 1 | 2;
/** 0: never; 1: a window, lit when someone is home; 2: a flame or an ember, always; 3: a lantern, at night. */
export type Glow = 0 | 1 | 2 | 3;

export interface Stuff {
  color?: string;
  tint?: Tint;
  glow?: Glow;
  /** 0 stands still, 1 bends with the wind. */
  sway?: number;
  /** 0 never whitens, 1 does under the snow. */
  snow?: number;
  /** How much the colour may wander from one piece to the next. */
  vary?: number;
}

const parsed = new Map<string, readonly [number, number, number]>();
export function rgb(hex: string): readonly [number, number, number] {
  let c = parsed.get(hex);
  if (!c) {
    const v = parseInt(hex.slice(1), 16);
    c = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    parsed.set(hex, c);
  }
  return c;
}

export function mix(a: string, b: string, f: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return `#${[0, 1, 2].map((i) => Math.round(lerp(x[i], y[i], f)).toString(16).padStart(2, '0')).join('')}`;
}

interface BoxOptions {
  /** Width of the soft edge. */
  bevel?: number;
  /** The top, as a share of the foot. */
  taper?: number;
  taperZ?: number;
  /** Stands on its middle rather than on its foot. */
  middle?: boolean;
}

interface TurnOptions {
  smooth?: boolean;
  /** Random push of each vertex, in units. */
  rough?: number;
  /** Starts elsewhere than at +z. */
  spin?: number;
}

/** True while a model is being built for a distant view. */
let plain = false;
/**
 * The same model with what cannot be seen from afar left out: straight edges
 * instead of bevelled ones, fewer sides, half the leaves, each a little
 * larger. The dice fall the same way, so nothing moves or changes colour from
 * one to the other.
 */
export function sketch(make: () => MeshData): MeshData {
  plain = true;
  try {
    return make();
  } finally {
    plain = false;
  }
}

export class Builder {
  readonly random: () => number;
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly c: number[] = [];
  private readonly m: number[] = [];
  private readonly i: number[] = [];
  private at: Affine = identity();
  /** Every other leaf is left out of a sketch. */
  private spared = false;
  private stuff: Required<Stuff> = { color: '#ffffff', tint: 0, glow: 0, sway: 0, snow: 1, vary: 0.05 };

  constructor(seed = 1) {
    this.random = dice(seed);
  }

  /** From now on, everything is made of this. */
  use(color: string, stuff: Omit<Stuff, 'color'> = {}): this {
    this.stuff = { color, tint: 0, glow: 0, sway: 0, snow: 1, vary: 0.05, ...stuff };
    return this;
  }

  /** Whatever `draw` adds is moved by `m` first. */
  within(m: Affine, draw: () => void): this {
    const before = this.at;
    this.at = compose(before, m);
    draw();
    this.at = before;
    return this;
  }
  move(x: number, y: number, z: number, draw: () => void): this {
    return this.within(translation(x, y, z), draw);
  }
  turn(yaw: number, draw: () => void): this {
    return this.within(rotY(yaw), draw);
  }
  pitch(a: number, draw: () => void): this {
    return this.within(rotX(a), draw);
  }
  roll(a: number, draw: () => void): this {
    return this.within(rotZ(a), draw);
  }
  size(x: number, y: number, z: number, draw: () => void): this {
    return this.within(scaling(x, y, z), draw);
  }

  /** One shade for a whole piece: a plank, a stone, a tile. */
  private shade(light = 1): readonly [number, number, number] {
    const base = rgb(this.stuff.color);
    const k = light * (1 + (this.random() - 0.5) * 2 * this.stuff.vary);
    return [Math.min(255, base[0] * k), Math.min(255, base[1] * k), Math.min(255, base[2] * k)];
  }

  private vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: readonly [number, number, number], sway = this.stuff.sway): number {
    const a = this.at;
    this.p.push(a[0] * x + a[1] * y + a[2] * z + a[3], a[4] * x + a[5] * y + a[6] * z + a[7], a[8] * x + a[9] * y + a[10] * z + a[11]);
    // Normals go through the inverse transpose; for the rotations and mild scales used here, cofactors are enough.
    const wx = (a[5] * a[10] - a[6] * a[9]) * nx + (a[6] * a[8] - a[4] * a[10]) * ny + (a[4] * a[9] - a[5] * a[8]) * nz;
    const wy = (a[2] * a[9] - a[1] * a[10]) * nx + (a[0] * a[10] - a[2] * a[8]) * ny + (a[1] * a[8] - a[0] * a[9]) * nz;
    const wz = (a[1] * a[6] - a[2] * a[5]) * nx + (a[2] * a[4] - a[0] * a[6]) * ny + (a[0] * a[5] - a[1] * a[4]) * nz;
    const l = Math.hypot(wx, wy, wz) || 1;
    this.n.push(wx / l, wy / l, wz / l);
    this.c.push(c[0], c[1], c[2]);
    this.m.push(sway, this.stuff.snow, this.stuff.glow, this.stuff.tint);
    return this.p.length / 3 - 1;
  }

  /** A flat face through these corners, counted anticlockwise as seen from outside. */
  face(corners: readonly Vec3[], light = 1, color = this.shade(light)): this {
    const nrm = unit(cross(sub(corners[1], corners[0]), sub(corners[2], corners[0])));
    const ids = corners.map((v) => this.vertex(v[0], v[1], v[2], nrm[0], nrm[1], nrm[2], color));
    for (let k = 2; k < ids.length; k++) this.i.push(ids[0], ids[k - 1], ids[k]);
    return this;
  }

  /** A box with soft edges, on its foot, centred on x and z. The edges catch the light a little more, as if painted by hand. */
  box(w: number, h: number, d: number, options: BoxOptions = {}): this {
    const { taper = 1, taperZ = taper, middle = false } = options;
    const bevel = plain ? 0 : Math.min(options.bevel ?? 0.02, w * 0.45, h * 0.45, d * 0.45);
    const y0 = middle ? -h / 2 : 0;
    const base = this.shade();
    const edge: readonly [number, number, number] = [Math.min(255, base[0] * 1.09), Math.min(255, base[1] * 1.09), Math.min(255, base[2] * 1.09)];
    // Each corner of the box is three points: one per face that meets there.
    const corner = (sx: number, sy: number, sz: number, axis: 0 | 1 | 2): Vec3 => {
      const k = sy > 0 ? taper : 1;
      const kz = sy > 0 ? taperZ : 1;
      const x = sx * ((w / 2) * k - (axis === 0 ? 0 : bevel));
      const y = y0 + (sy > 0 ? h - (axis === 1 ? 0 : bevel) : axis === 1 ? 0 : bevel);
      const z = sz * ((d / 2) * kz - (axis === 2 ? 0 : bevel));
      return [x, y, z];
    };
    const flat = (pts: Vec3[], c: readonly [number, number, number]): void => {
      // Whatever the order they came in, the face looks away from the middle of the box.
      const nrm = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
      const mid = pts.reduce<[number, number, number]>((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
      const out = nrm[0] * mid[0] + nrm[1] * (mid[1] - pts.length * (y0 + h / 2)) + nrm[2] * mid[2];
      this.face(out < 0 ? pts.reverse() : pts, 1, c);
    };
    for (const s of [-1, 1]) {
      flat([corner(s, -1, -1, 0), corner(s, 1, -1, 0), corner(s, 1, 1, 0), corner(s, -1, 1, 0)], base);
      flat([corner(-1, s, -1, 1), corner(1, s, -1, 1), corner(1, s, 1, 1), corner(-1, s, 1, 1)], base);
      flat([corner(-1, -1, s, 2), corner(1, -1, s, 2), corner(1, 1, s, 2), corner(-1, 1, s, 2)], base);
    }
    if (bevel < 0.004) return this;
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        flat([corner(a, b, -1, 0), corner(a, b, 1, 0), corner(a, b, 1, 1), corner(a, b, -1, 1)], edge);
        flat([corner(a, -1, b, 0), corner(a, 1, b, 0), corner(a, 1, b, 2), corner(a, -1, b, 2)], edge);
        flat([corner(-1, a, b, 1), corner(1, a, b, 1), corner(1, a, b, 2), corner(-1, a, b, 2)], edge);
        for (const e of [-1, 1]) flat([corner(a, b, e, 0), corner(a, b, e, 1), corner(a, b, e, 2)], edge);
      }
    }
    return this;
  }

  /** A shape turned on a wheel: `profile` lists radius and height from the foot up. A radius of 0 closes it. */
  lathe(profile: ReadonlyArray<readonly [number, number]>, around = 12, options: TurnOptions = {}): this {
    const { smooth = true, rough = 0, spin = 0 } = options;
    const sides = plain ? Math.min(around, Math.max(5, Math.round(around * 0.6))) : around;
    const c = this.shade();
    const ring = (k: number, a: number): Vec3 => [Math.sin(a) * profile[k][0], profile[k][1], Math.cos(a) * profile[k][0]];
    const jitter: number[][] = profile.map(() => Array.from({ length: around }, () => 1 + (this.random() - 0.5) * 2 * rough));
    const point = (k: number, s: number): Vec3 => {
      const v = ring(k, spin + (s / sides) * Math.PI * 2);
      const j = jitter[k][Math.floor(((s % sides) * around) / sides)];
      return [v[0] * j, v[1], v[2] * j];
    };
    if (!smooth) {
      for (let k = 1; k < profile.length; k++) {
        for (let s = 0; s < sides; s++) {
          const quad = [point(k - 1, s), point(k - 1, s + 1), point(k, s + 1), point(k, s)];
          if (profile[k - 1][0] < 1e-4) quad.splice(0, 1);
          else if (profile[k][0] < 1e-4) quad.splice(2, 1);
          this.face(quad);
        }
      }
      return this;
    }
    // A sharp turn of the profile gets its own row of normals, so that a rim stays crisp.
    for (let k = 1; k < profile.length; k++) {
      const dr = profile[k][0] - profile[k - 1][0];
      const dy = profile[k][1] - profile[k - 1][1];
      const slope = (from: number, to: number): readonly [number, number] => {
        const r = profile[to]?.[0] ?? 0;
        const y = profile[to]?.[1] ?? 0;
        const l = Math.hypot(y - profile[from][1], r - profile[from][0]) || 1;
        return [(y - profile[from][1]) / l, -(r - profile[from][0]) / l];
      };
      const len = Math.hypot(dr, dy) || 1;
      const own: readonly [number, number] = [dy / len, -dr / len];
      const soften = (other: readonly [number, number] | null): readonly [number, number] => {
        if (!other || own[0] * other[0] + own[1] * other[1] < 0.5) return own;
        const x = own[0] + other[0];
        const y = own[1] + other[1];
        const l = Math.hypot(x, y) || 1;
        return [x / l, y / l];
      };
      const low = soften(k > 1 ? slope(k - 2, k - 1) : null);
      const high = soften(k < profile.length - 1 ? slope(k, k + 1) : null);
      const rows = [low, high].map((nr, r) =>
        Array.from({ length: sides + 1 }, (_, s) => {
          const a = spin + (s / sides) * Math.PI * 2;
          const v = point(k - 1 + r, s);
          return this.vertex(v[0], v[1], v[2], Math.sin(a) * nr[0], nr[1], Math.cos(a) * nr[0], c);
        }),
      );
      for (let s = 0; s < sides; s++) {
        this.i.push(rows[0][s], rows[0][s + 1], rows[1][s + 1], rows[0][s], rows[1][s + 1], rows[1][s]);
      }
    }
    return this;
  }

  /** A cylinder or a cone, closed at both ends. */
  cylinder(r0: number, r1: number, h: number, sides = 10, options: TurnOptions = {}): this {
    return this.lathe([[0, 0], [r0, 0], [r1, h], ...(r1 > 0 ? [[0, h] as const] : [])], sides, options);
  }

  /** A ball, squashed and dented at will. */
  ball(rx: number, ry = rx, rz = rx, options: { detail?: number; rough?: number; flat?: boolean; light?: number; under?: number; shape?: (v: Vec3) => number } = {}): this {
    const { detail = 1, rough = 0, flat = false, light = 1, under = 1, shape } = options;
    const { points, faces } = sphere(plain && !flat ? (detail > 1 ? detail - 1 : Math.max(rx, ry, rz) < 0.06 ? 0 : detail) : detail);
    const c = this.shade(light);
    const seed = this.random() * 100;
    const at = points.map((v): Vec3 => {
      const k = (shape ? shape(v) : 1) + rough * (Math.sin(v[0] * 5.1 + seed) * Math.sin(v[1] * 4.3 + seed * 1.7) + Math.sin(v[2] * 5.7 + seed * 0.6) * 0.6);
      return [v[0] * rx * k, v[1] * ry * k, v[2] * rz * k];
    });
    const tone = (y: number): readonly [number, number, number] => {
      const k = lerp(under, 1, (y + 1) / 2);
      return [c[0] * k, c[1] * k, c[2] * k];
    };
    if (flat) {
      for (const [a, b, d] of faces) this.face([at[a], at[b], at[d]], 1, tone((points[a][1] + points[b][1] + points[d][1]) / 3).map((x) => x * (1 + (this.random() - 0.5) * 0.08)) as unknown as Vec3);
      return this;
    }
    const ids = points.map((v, k) => {
      const nrm = unit([v[0] / rx, v[1] / ry, v[2] / rz]);
      return this.vertex(at[k][0], at[k][1], at[k][2], nrm[0], nrm[1], nrm[2], tone(v[1]));
    });
    for (const [a, b, d] of faces) this.i.push(ids[a], ids[b], ids[d]);
    return this;
  }

  /** A branch, a rope, a handle: a round section carried along a path. */
  tube(path: readonly Vec3[], radius: number | readonly number[], around = 6): this {
    const sides = plain ? Math.max(3, Math.round(around * 0.6)) : around;
    const c = this.shade();
    const rows: number[][] = [];
    let side: Vec3 = [1, 0, 0];
    path.forEach((v, k) => {
      const dir = unit(sub(path[Math.min(path.length - 1, k + 1)], path[Math.max(0, k - 1)]));
      side = unit(cross(Math.abs(dir[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], dir));
      const up = cross(dir, side);
      const r = typeof radius === 'number' ? radius : radius[k];
      rows.push(
        Array.from({ length: sides + 1 }, (_, s) => {
          const a = (s / sides) * Math.PI * 2;
          const x = Math.cos(a);
          const y = Math.sin(a);
          const nrm: Vec3 = [side[0] * x + up[0] * y, side[1] * x + up[1] * y, side[2] * x + up[2] * y];
          return this.vertex(v[0] + nrm[0] * r, v[1] + nrm[1] * r, v[2] + nrm[2] * r, nrm[0], nrm[1], nrm[2], c);
        }),
      );
    });
    for (let k = 1; k < rows.length; k++) {
      for (let s = 0; s < sides; s++) this.i.push(rows[k - 1][s], rows[k - 1][s + 1], rows[k][s + 1], rows[k - 1][s], rows[k][s + 1], rows[k][s]);
    }
    return this;
  }

  /** A flat outline pushed along z, centred: a gable, a wheel's rim, a blade. */
  slab(outline: ReadonlyArray<readonly [number, number]>, depth: number): this {
    const front = outline.map(([x, y]): Vec3 => [x, y, depth / 2]);
    const back = outline.map(([x, y]): Vec3 => [x, y, -depth / 2]);
    const c = this.shade();
    this.face(front, 1, c);
    this.face([...back].reverse(), 1, c);
    for (let k = 0; k < outline.length; k++) {
      const j = (k + 1) % outline.length;
      this.face([front[k], back[k], back[j], front[j]], 1, c);
    }
    return this;
  }

  /**
   * One leaf of a foliage: a small kite laid over its neighbours like a scale,
   * its tip lifted and a little hanging. Its normals follow the crown rather
   * than the leaf, so that hundreds of them are lit as one soft mass.
   */
  leaf(at: Vec3, out: Vec3, size: number, light: number, sway: number, width = 0.34): this {
    const r = this.random;
    const any = unit(cross(out, unit([r() - 0.5, r() - 0.5, r() - 0.5])));
    const lift = 0.25 + r() * 0.75;
    const axis = unit([any[0] + out[0] * lift, any[1] + out[1] * lift - 0.25, any[2] + out[2] * lift]);
    const side = unit(cross(axis, [out[0] + (r() - 0.5) * 0.9, out[1] + (r() - 0.5) * 0.9, out[2] + (r() - 0.5) * 0.9]));
    const c = this.shade(light);
    if (plain) {
      this.spared = !this.spared;
      if (this.spared) return this;
      size *= 1.42;
    }
    const tip: Vec3 = [at[0] + axis[0] * size, at[1] + axis[1] * size, at[2] + axis[2] * size];
    const mid: Vec3 = [at[0] + axis[0] * size * 0.38, at[1] + axis[1] * size * 0.38 + size * 0.09, at[2] + axis[2] * size * 0.38];
    const w = size * width;
    const v = [at, [mid[0] + side[0] * w, mid[1] + side[1] * w, mid[2] + side[2] * w] as Vec3, tip, [mid[0] - side[0] * w, mid[1] - side[1] * w, mid[2] - side[2] * w] as Vec3];
    const ids = v.map((q) => this.vertex(q[0], q[1], q[2], out[0], out[1], out[2], c, sway));
    this.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3], ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
    return this;
  }

  /** A frond, a petal, a feather: a long kite that starts at `at`, runs along `dir` and droops by `droop`; lit from `up`. */
  blade(at: Vec3, dir: Vec3, length: number, width: number, up: Vec3, light = 1, sway = this.stuff.sway, droop = 0): this {
    const d = unit(dir);
    const side = unit(cross(Math.abs(d[1]) > 0.95 ? [1, 0, 0] : up, d));
    const c = this.shade(light);
    const tone: Vec3 = [c[0] * 1.14, c[1] * 1.14, c[2] * 1.14];
    const mid: Vec3 = [at[0] + d[0] * length * 0.45, at[1] + d[1] * length * 0.45 - droop * 0.25, at[2] + d[2] * length * 0.45];
    const tip: Vec3 = [at[0] + d[0] * length, at[1] + d[1] * length - droop, at[2] + d[2] * length];
    const w = width / 2;
    const n = unit(up);
    const ids = [
      this.vertex(at[0], at[1], at[2], n[0], n[1], n[2], c, sway),
      this.vertex(mid[0] + side[0] * w, mid[1] + side[1] * w - width * 0.15, mid[2] + side[2] * w, n[0], n[1], n[2], c, sway),
      this.vertex(tip[0], tip[1], tip[2], n[0], n[1], n[2], tone, sway),
      this.vertex(mid[0] - side[0] * w, mid[1] - side[1] * w - width * 0.15, mid[2] - side[2] * w, n[0], n[1], n[2], c, sway),
    ];
    this.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3], ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
    return this;
  }

  /** Everything done: works out how open to the sky each vertex is, and packs it all. `ao` 0 leaves it out. */
  build(ao = 0.75): MeshData {
    const count = this.p.length / 3;
    const pos = new Float32Array(this.p);
    const nrm = new Int8Array(count * 4);
    const col = new Uint8Array(count * 4);
    const mat = new Uint8Array(count * 4);
    let radius = 0;
    let top = 0;
    for (let k = 0; k < count; k++) {
      for (let a = 0; a < 3; a++) {
        nrm[k * 4 + a] = Math.round(this.n[k * 3 + a] * 127);
        col[k * 4 + a] = Math.max(0, Math.min(255, Math.round(this.c[k * 3 + a])));
      }
      col[k * 4 + 3] = 255;
      mat[k * 4] = Math.round(this.m[k * 4] * 255);
      mat[k * 4 + 1] = Math.round(this.m[k * 4 + 1] * 255);
      mat[k * 4 + 2] = this.m[k * 4 + 2] * 85;
      mat[k * 4 + 3] = this.m[k * 4 + 3] * 127;
      radius = Math.max(radius, Math.hypot(pos[k * 3], pos[k * 3 + 2]));
      top = Math.max(top, pos[k * 3 + 1]);
    }
    const mesh: MeshData = { pos, nrm, col, mat, idx: new Uint32Array(this.i), radius, top };
    if (ao > 0) occlude(mesh, ao);
    return mesh;
  }
}

/** Points and faces of a ball cut finer and finer from an icosahedron; kept, since every bush asks for the same ones. */
const spheres = new Map<number, { points: Vec3[]; faces: Array<[number, number, number]> }>();
export function sphere(detail: number): { points: Vec3[]; faces: Array<[number, number, number]> } {
  const known = spheres.get(detail);
  if (known) return known;
  const g = (1 + Math.sqrt(5)) / 2;
  const points: Vec3[] = ([[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]] as Vec3[]).map(unit);
  let faces: Array<[number, number, number]> = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < detail; d++) {
    const cut = new Map<number, number>();
    const middle = (a: number, b: number): number => {
      const key = Math.min(a, b) * 65536 + Math.max(a, b);
      let id = cut.get(key);
      if (id === undefined) {
        id = points.push(unit([points[a][0] + points[b][0], points[a][1] + points[b][1], points[a][2] + points[b][2]])) - 1;
        cut.set(key, id);
      }
      return id;
    };
    faces = faces.flatMap(([a, b, c]) => {
      const x = middle(a, b);
      const y = middle(b, c);
      const z = middle(c, a);
      return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]] as Array<[number, number, number]>;
    });
  }
  const out = { points, faces };
  spheres.set(detail, out);
  return out;
}

const CELLS = 26;
/** Directions looked into from each vertex, spread over a ball. */
const LOOK: readonly Vec3[] = Array.from({ length: 22 }, (_, k) => {
  const y = 1 - ((k + 0.5) / 22) * 2;
  const a = k * 2.39996;
  const r = Math.sqrt(1 - y * y);
  return [Math.cos(a) * r, y, Math.sin(a) * r] as Vec3;
});

/**
 * How hidden each vertex is, once and for all: the mesh is dropped into a
 * coarse grid of cells and each vertex looks around it. This is what darkens
 * the inside of a porch, the underside of the eaves and the heart of a crown.
 */
function occlude(mesh: MeshData, strength: number): void {
  const { pos, nrm, col, idx } = mesh;
  const lo = [Infinity, 0, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < pos.length; k++) {
    lo[k % 3] = Math.min(lo[k % 3], pos[k]);
    hi[k % 3] = Math.max(hi[k % 3], pos[k]);
  }
  const cell = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / (CELLS - 2) || 1;
  const grid = new Uint8Array(CELLS * CELLS * CELLS);
  const slot = (x: number, y: number, z: number): number => {
    const i = Math.floor((x - lo[0]) / cell) + 1;
    const j = Math.floor((y - lo[1]) / cell) + 1;
    const k = Math.floor((z - lo[2]) / cell) + 1;
    return i < 0 || j < 0 || k < 0 || i >= CELLS || j >= CELLS || k >= CELLS ? -1 : (j * CELLS + k) * CELLS + i;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
    const span = Math.max(Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]), Math.hypot(pos[a] - pos[c], pos[a + 1] - pos[c + 1], pos[a + 2] - pos[c + 2]));
    const n = Math.min(24, Math.ceil(span / cell) + 1);
    for (let u = 0; u <= n; u++) {
      for (let v = 0; v <= n - u; v++) {
        const f = u / n;
        const g = v / n;
        const s = slot(pos[a] + (pos[b] - pos[a]) * f + (pos[c] - pos[a]) * g, pos[a + 1] + (pos[b + 1] - pos[a + 1]) * f + (pos[c + 1] - pos[a + 1]) * g, pos[a + 2] + (pos[b + 2] - pos[a + 2]) * f + (pos[c + 2] - pos[a + 2]) * g);
        if (s >= 0) grid[s] = 1;
      }
    }
  }
  const reach = CELLS * 0.42;
  for (let k = 0; k < pos.length / 3; k++) {
    const nx = nrm[k * 4] / 127;
    const ny = nrm[k * 4 + 1] / 127;
    const nz = nrm[k * 4 + 2] / 127;
    let seen = 0;
    let all = 0;
    for (const d of LOOK) {
      const facing = d[0] * nx + d[1] * ny + d[2] * nz;
      if (facing <= 0.08) continue;
      const weight = facing;
      all += weight;
      let open = 1;
      for (let s = 1.9; s < reach; s += 1) {
        const x = pos[k * 3] + (d[0] * s + nx * 0.6) * cell;
        const y = pos[k * 3 + 1] + (d[1] * s + ny * 0.6) * cell;
        const z = pos[k * 3 + 2] + (d[2] * s + nz * 0.6) * cell;
        // The ground hides too.
        if (y < 0) {
          open = Math.min(1, 0.35 + s / reach);
          break;
        }
        const g = slot(x, y, z);
        if (g < 0) break;
        if (grid[g]) {
          open = (s / reach) * 0.8;
          break;
        }
      }
      seen += weight * open;
    }
    const value = all > 0 ? seen / all : 1;
    col[k * 4 + 3] = Math.round(255 * lerp(1, Math.min(1, value * 1.12), strength));
  }
}
