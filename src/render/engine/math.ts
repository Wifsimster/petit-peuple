/** The little linear algebra the engine needs: column-major 4×4 matrices for the camera, 3×4 rows for what stands in the world. */

export type Mat4 = Float32Array;
/** Three rows of four: rotation and scale, then the translation at the end of each row. */
export type Affine = [number, number, number, number, number, number, number, number, number, number, number, number];
export type Vec3 = readonly [number, number, number];

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** One step towards `to`, and never past it: a value that overshoots comes back the next time, and shakes for ever. */
export const approach = (from: number, to: number, step: number): number => from + clamp(to - from, -step, step);
export const lerp = (a: number, b: number, f: number): number => a + (b - a) * f;
export const smoothstep = (from: number, to: number, v: number): number => {
  const x = clamp((v - from) / (to - from), 0, 1);
  return x * x * (3 - 2 * x);
};
/** How far to go towards a target in `dt` seconds, whatever the frame rate. */
export const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** Stable pseudo-random value in [0, 1) for a pair of numbers, so decoration never flickers. */
export function hash(x: number, y: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** A small seeded generator, for shapes that must come out the same every time. */
export function dice(seed: number): () => number {
  let s = (seed * 2654435761) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function unit(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

export function perspective(fov: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fov / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function ortho(half: number, near: number, far: number): Mat4 {
  const out = new Float32Array(16);
  out[0] = 1 / half;
  out[5] = 1 / half;
  out[10] = -2 / (far - near);
  out[14] = -(far + near) / (far - near);
  out[15] = 1;
  return out;
}

export function lookAt(eye: Vec3, at: Vec3, up: Vec3 = [0, 1, 0]): Mat4 {
  const z = unit(sub(eye, at));
  const x = unit(cross(up, z));
  const y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}

export function invert(m: Mat4): Mat4 {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m as unknown as number[];
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  return new Float32Array([
    (a11 * b11 - a12 * b10 + a13 * b09) * d,
    (a02 * b10 - a01 * b11 - a03 * b09) * d,
    (a31 * b05 - a32 * b04 + a33 * b03) * d,
    (a22 * b04 - a21 * b05 - a23 * b03) * d,
    (a12 * b08 - a10 * b11 - a13 * b07) * d,
    (a00 * b11 - a02 * b08 + a03 * b07) * d,
    (a32 * b02 - a30 * b05 - a33 * b01) * d,
    (a20 * b05 - a22 * b02 + a23 * b01) * d,
    (a10 * b10 - a11 * b08 + a13 * b06) * d,
    (a01 * b08 - a00 * b10 - a03 * b06) * d,
    (a30 * b04 - a31 * b02 + a33 * b00) * d,
    (a21 * b02 - a20 * b04 - a23 * b00) * d,
    (a11 * b07 - a10 * b09 - a12 * b06) * d,
    (a00 * b09 - a01 * b07 + a02 * b06) * d,
    (a31 * b01 - a30 * b03 - a32 * b00) * d,
    (a20 * b03 - a21 * b01 + a22 * b00) * d,
  ]);
}

/** A point through a 4×4 matrix, divided by its w. */
export function project(m: Mat4, x: number, y: number, z: number): [number, number, number, number] {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w, w];
}

/** The four sides of the picture, as planes whose value is a distance in tiles, and where a tall thing throws the tip of its shadow. */
export interface Framing {
  sides: Array<[number, number, number, number]>;
  cast: readonly [number, number];
}
/** Tallest thing that stands on the island, and how far one may spread from its foot. */
const TALLEST = 2.8;
const SPREAD = 1.5;

export function framing(m: Mat4, sun: Vec3): Framing {
  const sides: Framing['sides'] = [];
  for (const row of [0, 1]) {
    for (const sign of [1, -1]) {
      const p = [0, 1, 2, 3].map((k) => m[k * 4 + 3] + sign * m[k * 4 + row]) as [number, number, number, number];
      const l = Math.hypot(p[0], p[1], p[2]) || 1;
      sides.push([p[0] / l, p[1] / l, p[2] / l, p[3] / l]);
    }
  }
  const far = TALLEST / Math.max(0.2, sun[1]);
  return { sides, cast: [-sun[0] * far, -sun[2] * far] };
}

/** False when nothing of what stands there shows, not even its shadow. */
export function inFrame(f: Framing, x: number, y: number, z: number): boolean {
  for (const [a, b, c, d] of f.sides) {
    const foot = a * x + b * y + c * z + d;
    if (foot > -SPREAD) continue;
    if (foot + b * TALLEST > -SPREAD || foot + a * f.cast[0] + c * f.cast[1] > -SPREAD) continue;
    return false;
  }
  return true;
}

// ------------------------------------------------------------- affine

export const identity = (): Affine => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

/** `a` after `b`: what stands in `b` stands in `a`. */
export function compose(a: Affine, b: Affine): Affine {
  const out = new Array(12) as unknown as Affine;
  for (let r = 0; r < 3; r++) {
    const x = a[r * 4];
    const y = a[r * 4 + 1];
    const z = a[r * 4 + 2];
    for (let c = 0; c < 4; c++) out[r * 4 + c] = x * b[c] + y * b[4 + c] + z * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
  }
  return out;
}

export const translation = (x: number, y: number, z: number): Affine => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export const scaling = (x: number, y = x, z = x): Affine => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
export function rotX(a: number): Affine {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
}
export function rotY(a: number): Affine {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
}
export function rotZ(a: number): Affine {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
}

/** Stands at (x, y, z), turned by `yaw`, sized by `s` (and `sy` for its height). */
export function placed(x: number, y: number, z: number, yaw = 0, s = 1, sy = s): Affine {
  const c = Math.cos(yaw);
  const n = Math.sin(yaw);
  return [c * s, 0, n * s, x, 0, sy, 0, y, -n * s, 0, c * s, z];
}

export const chain = (...m: Affine[]): Affine => m.reduce(compose);
