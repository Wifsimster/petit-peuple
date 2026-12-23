import { unit, type Vec3 } from '../engine/math';
import { Builder, mix, type MeshData } from '../engine/mesh';

/** What grows, and what was there before anyone: trees, bushes, stones, flowers, reeds. Crowns wear the season as a tint. */

type Lobe = readonly [x: number, y: number, z: number, r: number, squash?: number];

const BARK = '#8a6446';
const BIRCH = '#e9e2d4';

/** A crown: a dark heart for each lobe, then leaves by the hundred, lit as one soft mass, paler towards the sky. */
function crown(b: Builder, lobes: readonly Lobe[], leaves: number, size: number, sway: number): void {
  const r = b.random;
  let low = Infinity;
  let high = -Infinity;
  let area = 0;
  const middle: [number, number, number] = [0, 0, 0];
  for (const [x, y, z, rad, squash = 1] of lobes) {
    low = Math.min(low, y - rad * squash);
    high = Math.max(high, y + rad * squash);
    area += rad * rad;
    middle[0] += x / lobes.length;
    middle[1] += y / lobes.length;
    middle[2] += z / lobes.length;
  }
  for (const [x, y, z, rad, squash = 1] of lobes) {
    b.use('#6c7a70', { tint: 1, sway, vary: 0.03, snow: 0.6 });
    b.move(x, y, z, () => b.ball(rad * 0.84, rad * 0.84 * squash, rad * 0.84, { detail: 1, under: 0.62 }));
  }
  for (const [x, y, z, rad, squash = 1] of lobes) {
    const n = Math.round((leaves * rad * rad) / area);
    for (let k = 0; k < n; k++) {
      const up = 1 - 1.75 * r();
      const a = r() * Math.PI * 2;
      const flat = Math.sqrt(1 - up * up);
      const d: Vec3 = [Math.cos(a) * flat, up, Math.sin(a) * flat];
      const at: Vec3 = [x + d[0] * rad * 0.92, y + d[1] * rad * squash * 0.92, z + d[2] * rad * 0.92];
      // Leaves buried in another lobe would never be seen.
      if (lobes.some(([u, v, w, s, q = 1]) => (u !== x || v !== y || w !== z) && ((at[0] - u) / s) ** 2 + ((at[1] - v) / (s * q)) ** 2 + ((at[2] - w) / s) ** 2 < 0.6)) continue;
      const whole = unit([at[0] - middle[0], at[1] - middle[1], at[2] - middle[2]]);
      const out = unit([d[0] + whole[0] * 0.7, d[1] + whole[1] * 0.7 + 0.18, d[2] + whole[2] * 0.7]);
      const h = (at[1] - low) / (high - low);
      // Cooler below, warmer where the sun falls.
      b.use(mix('#c6dce6', '#fffde2', Math.max(0, Math.min(1, h))), { tint: 1, sway, vary: 0.1, snow: 0.95 });
      b.leaf(at, out, size * (0.75 + r() * 0.5), 0.58 + 0.42 * h + (r() - 0.5) * 0.14, sway * (0.85 + 0.3 * h));
    }
  }
}

/** A trunk that spreads at its foot, and the branches winter lays bare. */
function skeleton(b: Builder, height: number, girth: number, spread: number, bark: string, lean: number): void {
  const r = b.random;
  const bent = (f: number): Vec3 => [Math.sin(f * 2.2) * lean, f * height, Math.cos(f * 1.7) * lean - lean];
  b.use(bark, { sway: 0, snow: 0.5 });
  b.tube([[0, -0.12, 0], [0, 0.03, 0], bent(0.12), bent(0.35), bent(0.62), bent(0.85)], [girth * 2, girth * 1.55, girth * 1.05, girth * 0.88, girth * 0.7, girth * 0.4], 8);
  // Roots.
  for (let k = 0; k < 4; k++) {
    const a = k * 1.6 + r();
    b.tube([[Math.cos(a) * girth * 0.6, 0.09, Math.sin(a) * girth * 0.6], [Math.cos(a) * girth * 2.4, -0.03, Math.sin(a) * girth * 2.4]], [girth * 0.62, girth * 0.25], 5);
  }
  for (let k = 0; k < 8; k++) {
    const f = 0.42 + (k / 8) * 0.45;
    const from = bent(f);
    const a = k * 2.4 + r() * 0.6;
    const reach = spread * (1.05 - f * 0.45) * (0.8 + r() * 0.35);
    const rise = 0.28 + r() * 0.22;
    const elbow: Vec3 = [from[0] + Math.cos(a) * reach * 0.5, from[1] + rise * 0.45, from[2] + Math.sin(a) * reach * 0.5];
    const tip: Vec3 = [from[0] + Math.cos(a) * reach, from[1] + rise, from[2] + Math.sin(a) * reach];
    b.use(bark, { sway: 0.05, snow: 0.9 });
    b.tube([from, elbow, tip], [girth * 0.42, girth * 0.3, girth * 0.1], 5);
    for (const s of [-1, 1]) {
      const c = a + s * (0.5 + r() * 0.4);
      b.tube([elbow, [elbow[0] + Math.cos(c) * reach * 0.42, elbow[1] + 0.13 + r() * 0.12, elbow[2] + Math.sin(c) * reach * 0.42]], [girth * 0.24, girth * 0.07], 4);
    }
  }
}

const OAKS: ReadonlyArray<readonly Lobe[]> = [
  [[0, 1.08, 0, 0.47, 0.86], [0.34, 0.9, 0.1, 0.33, 0.85], [-0.33, 0.93, 0.13, 0.35, 0.85], [0.03, 0.9, -0.34, 0.33, 0.85], [0.02, 0.86, 0.34, 0.3, 0.85], [0.08, 1.38, -0.04, 0.29, 0.9]],
  [[0.05, 1.18, 0, 0.42, 0.95], [-0.3, 0.98, -0.1, 0.36, 0.85], [0.33, 0.95, 0.14, 0.32, 0.85], [0.0, 0.88, 0.3, 0.28], [-0.12, 1.45, 0.05, 0.28, 0.9]],
  [[0, 1.0, 0, 0.52, 0.76], [0.42, 0.88, -0.08, 0.33, 0.8], [-0.4, 0.86, 0.1, 0.35, 0.8], [0.1, 0.84, 0.38, 0.31, 0.8], [-0.08, 0.86, -0.4, 0.31, 0.8], [0.12, 1.24, 0.06, 0.34, 0.75]],
];

export const oakCrown = (v: number): MeshData => {
  const b = new Builder(11 + v);
  crown(b, OAKS[v], 760, 0.15, 0.13);
  return b.build(0.55);
};
export const oakTrunk = (v: number): MeshData => {
  const b = new Builder(21 + v);
  skeleton(b, 1.25, 0.075, 0.55, BARK, 0.05 + v * 0.02);
  return b.build(0.5);
};

const BIRCHES: ReadonlyArray<readonly Lobe[]> = [
  [[0, 1.15, 0, 0.32, 1.25], [0.12, 0.88, 0.1, 0.25, 1.1], [-0.13, 0.94, -0.08, 0.26, 1.1], [0.02, 1.58, 0, 0.22, 1.2]],
  [[0.03, 1.28, 0, 0.3, 1.3], [-0.12, 0.98, 0.1, 0.26, 1.15], [0.13, 1.02, -0.1, 0.25, 1.15], [0, 1.74, 0.02, 0.19, 1.25]],
];
export const birchCrown = (v: number): MeshData => {
  const b = new Builder(31 + v);
  crown(b, BIRCHES[v], 520, 0.115, 0.17);
  return b.build(0.5);
};
export const birchTrunk = (v: number): MeshData => {
  const b = new Builder(41 + v);
  skeleton(b, 1.6, 0.048, 0.32, BIRCH, 0.04);
  // The dark marks every birch wears.
  b.use('#4d4640', { snow: 0.3 });
  for (let k = 0; k < 9; k++) b.move(0, 0.12 + k * 0.1, 0, () => b.turn(k * 2.3, () => b.move(0, 0, 0.047 - k * 0.0012, () => b.box(0.045, 0.014, 0.014, { bevel: 0 }))));
  return b.build(0.5);
};

/** Blossoms scattered over a crown, for the few weeks of spring. */
export const blossoms = (kind: 'oak' | 'birch', v: number): MeshData => {
  const b = new Builder(51 + v);
  const lobes = (kind === 'oak' ? OAKS : BIRCHES)[v];
  const r = b.random;
  b.use('#ffffff', { tint: 1, sway: 0.14, vary: 0.06, snow: 0.4 });
  for (let k = 0; k < 95; k++) {
    const [x, y, z, rad, squash = 1] = lobes[Math.floor(r() * lobes.length)];
    const up = 1 - 1.5 * r();
    const a = r() * Math.PI * 2;
    const flat = Math.sqrt(1 - up * up);
    const d: Vec3 = [Math.cos(a) * flat, up, Math.sin(a) * flat];
    b.leaf([x + d[0] * rad * 1.02, y + d[1] * rad * squash * 1.02, z + d[2] * rad * 1.02], d, 0.085, 0.95 + r() * 0.15, 0.14, 0.5);
  }
  return b.build(0);
};

/** A pine: drooping fronds tier over tier, dark at heart, pale at the tips. */
export const pineCrown = (v: number): MeshData => {
  const b = new Builder(61 + v);
  const r = b.random;
  const tall = 1.75 + v * 0.22;
  const tiers = 7 + v;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    const y = 0.42 + f * (tall - 0.42);
    const rad = (0.58 - v * 0.05) * (1 - f) ** 0.86 + 0.07;
    b.use('#6d6d6d', { tint: 1, sway: 0.03 + f * 0.09, vary: 0.03, snow: 0.5 });
    b.move(0, y - 0.1, 0, () => b.lathe([[rad * 0.72, 0], [rad * 0.3, 0.17], [0, 0.32]], 8));
    const n = Math.round(9 + (1 - f) * 11);
    b.use('#ffffff', { tint: 1, vary: 0.09, snow: 1 });
    for (const row of [0, 1]) {
      for (let k = 0; k < n; k++) {
        const a = ((k + row * 0.5) / n) * Math.PI * 2 + t * 0.7 + (r() - 0.5) * 0.15;
        const from = rad * (row ? 0.12 : 0.34);
        const len = rad * (row ? 0.62 : 0.78) * (0.85 + r() * 0.3);
        const dir: Vec3 = [Math.cos(a), row ? -0.16 : -0.42, Math.sin(a)];
        b.blade([Math.cos(a) * from, y + (row ? 0.12 : 0.02), Math.sin(a) * from], dir, len, 0.17 * (0.6 + rad), [Math.cos(a) * 0.62, 0.78, Math.sin(a) * 0.62], 0.62 + f * 0.28 + row * 0.12 + (r() - 0.5) * 0.1, 0.04 + f * 0.1, len * 0.22);
      }
    }
  }
  return b.build(0.5);
};
export const pineTrunk = (v: number): MeshData => {
  const b = new Builder(71 + v);
  b.use('#7a5a42', { snow: 0.3 });
  b.tube([[0, -0.12, 0], [0, 0.04, 0], [0, 0.2, 0], [0, 1.2, 0]], [0.13, 0.1, 0.07, 0.04], 8);
  for (let k = 0; k < 5; k++) {
    const a = k * 1.3;
    b.tube([[Math.cos(a) * 0.04, 0.07, Math.sin(a) * 0.04], [Math.cos(a) * 0.17, -0.03, Math.sin(a) * 0.17]], [0.045, 0.015], 5);
  }
  return b.build(0.5);
};

export const stump = (): MeshData => {
  const b = new Builder(81);
  b.use(BARK, { snow: 0.4 }).lathe([[0.17, -0.1], [0.14, 0.03], [0.115, 0.1], [0.11, 0.19]], 11, { rough: 0.05 });
  b.use('#dcb383', { snow: 1 }).move(0, 0.19, 0, () => b.lathe([[0.11, 0], [0, 0.004]], 11, { rough: 0.05 }));
  b.use('#b98c5d', { snow: 1 });
  for (const r of [0.045, 0.078]) b.move(0, 0.193, 0, () => b.lathe([[r + 0.006, 0], [r + 0.006, 0.003], [r - 0.006, 0.003], [r - 0.006, 0]], 11));
  b.use(BARK, { snow: 0.4 });
  for (let k = 0; k < 4; k++) {
    const a = k * 1.6 + 0.4;
    b.tube([[Math.cos(a) * 0.07, 0.07, Math.sin(a) * 0.07], [Math.cos(a) * 0.25, -0.03, Math.sin(a) * 0.25]], [0.05, 0.016], 5);
  }
  b.use('#8fae4c', { snow: 0.8 }).move(0.09, 0.07, 0.08, () => b.ball(0.05, 0.03, 0.05));
  return b.build(0.6);
};

/** A shoot that comes back beside the stump, taller with every day. */
export const sprout = (): MeshData => {
  const b = new Builder(82);
  b.use('#7d9a4a', { sway: 0.1 }).tube([[0, 0, 0], [0.01, 0.12, 0], [0, 0.24, 0.01]], [0.012, 0.01, 0.005], 5);
  b.use('#ffffff', { tint: 1, vary: 0.1 });
  for (let k = 0; k < 9; k++) {
    const a = k * 2.4;
    b.blade([0, 0.08 + k * 0.018, 0], [Math.cos(a), 0.55, Math.sin(a)], 0.11, 0.055, [Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3], 0.85 + k * 0.02, 0.12, 0.02);
  }
  return b.build(0);
};

export const bush = (v: number): MeshData => {
  const b = new Builder(91 + v);
  const lobes: readonly Lobe[] = v === 0 ? [[0, 0.2, 0, 0.25, 0.85], [0.2, 0.14, 0.08, 0.18, 0.85], [-0.19, 0.15, 0.06, 0.19, 0.85], [0.02, 0.13, -0.2, 0.17, 0.85]] : [[-0.04, 0.19, 0.04, 0.23, 0.9], [0.2, 0.17, -0.05, 0.2, 0.85], [-0.17, 0.12, -0.13, 0.17, 0.85], [0.08, 0.11, 0.2, 0.16, 0.85]];
  crown(b, lobes, 330, 0.095, 0.09);
  return b.build(0.5);
};
export const twigs = (): MeshData => {
  const b = new Builder(95);
  const r = b.random;
  for (let k = 0; k < 16; k++) {
    const a = k * 2.4;
    const s = 0.12 + r() * 0.16;
    b.use('#8b715b', { sway: 0.04, snow: 1 });
    const mid: Vec3 = [Math.cos(a) * s * 0.6, 0.15 + r() * 0.06, Math.sin(a) * s * 0.6];
    b.tube([[Math.cos(a) * 0.05, -0.02, Math.sin(a) * 0.05], mid, [Math.cos(a) * s * 1.5, 0.22 + r() * 0.16, Math.sin(a) * s * 1.5]], [0.017, 0.012, 0.004], 4);
    b.tube([mid, [mid[0] + Math.cos(a + 1) * 0.1, mid[1] + 0.09, mid[2] + Math.sin(a + 1) * 0.1]], [0.01, 0.003], 4);
  }
  return b.build(0.3);
};
/** One handful of berries out of the four a bush can bear. */
export const berries = (k: number): MeshData => {
  const b = new Builder(101 + k);
  const spots: readonly Vec3[] = [[0.13, 0.33, 0.2], [-0.2, 0.28, 0.18], [0.25, 0.22, -0.12], [-0.08, 0.36, -0.15]];
  const [x, y, z] = spots[k];
  const r = b.random;
  for (let i = 0; i < 6; i++) {
    const p: Vec3 = [x + (r() - 0.5) * 0.17, y + (r() - 0.5) * 0.09, z + (r() - 0.5) * 0.17];
    b.use('#e23d5b', { sway: 0.05, snow: 0.2, vary: 0.14 }).move(...p, () => b.ball(0.033));
    b.use('#ffd9de', { sway: 0.05, snow: 0 }).move(p[0] + 0.012, p[1] + 0.02, p[2] + 0.012, () => b.ball(0.01, 0.01, 0.01, { detail: 0 }));
  }
  return b.build(0);
};

/** Boulders with a flat grain, moss on their backs. */
export const rock = (v: number): MeshData => {
  const b = new Builder(111 + v);
  const lumps = ([
    [[0, 0.1, 0, 0.27, 0.24], [0.24, 0.03, 0.1, 0.15, 0.13], [-0.17, 0.02, 0.19, 0.12, 0.1]],
    [[-0.05, 0.14, 0, 0.23, 0.31], [0.2, 0.05, -0.06, 0.18, 0.17], [0.02, 0.02, 0.24, 0.1, 0.09]],
    [[0.06, 0.06, 0, 0.31, 0.18], [-0.19, 0.08, -0.05, 0.17, 0.2], [0.23, 0.02, 0.21, 0.09, 0.08]],
  ] as ReadonlyArray<ReadonlyArray<readonly [number, number, number, number, number]>>)[v];
  for (const [x, y, z, r, h] of lumps) {
    b.use(b.random() > 0.5 ? '#a3a9ad' : '#949b9f', { vary: 0.1 });
    b.move(x, y, z, () => b.turn(b.random() * 6, () => b.ball(r, h, r * 0.9, { detail: 1, rough: 0.16, flat: true, under: 0.72 })));
  }
  b.use('#87a04c', { vary: 0.12 });
  for (let k = 0; k < 3; k++) b.move(lumps[0][0] + (b.random() - 0.5) * 0.22, lumps[0][1] + lumps[0][4] * 0.8, (b.random() - 0.5) * 0.22, () => b.ball(0.075, 0.032, 0.065, { detail: 1, rough: 0.15 }));
  return b.build(0.7);
};

const PETALS = ['#ffffff', '#ffd84f', '#ff8fbb', '#b58cf0', '#ff7a5a', '#8fc7ff'] as const;
/** A handful of flowers of one colour. */
export const flowers = (v: number): MeshData => {
  const b = new Builder(121 + v);
  const r = b.random;
  for (let k = 0; k < 5; k++) {
    const a = k * 2.4;
    const s = 0.05 + r() * 0.13;
    const x = Math.cos(a) * s;
    const z = Math.sin(a) * s;
    const h = 0.12 + r() * 0.08;
    b.use('#6f9f45', { sway: 0.25, snow: 0.2 }).blade([x, -0.02, z], [0.05, 1, 0.02], h + 0.02, 0.018, [0, 1, 0.3], 0.9, 0.2);
    b.blade([x, 0, z], [Math.cos(a * 3), 0.7, Math.sin(a * 3)], 0.07, 0.03, [0, 1, 0], 0.9, 0.1, 0.01);
    b.use(PETALS[v], { sway: 0.25, snow: 0.2, vary: 0.05 });
    for (let p = 0; p < 6; p++) {
      const c = (p / 6) * Math.PI * 2;
      b.blade([x, h, z], [Math.cos(c), 0.28, Math.sin(c)], 0.042, 0.034, [0, 1, 0], 1, 0.25);
    }
    b.use(v === 1 ? '#c98a2a' : '#ffcf3f', { sway: 0.25, snow: 0 }).move(x, h + 0.006, z, () => b.ball(0.013, 0.009, 0.013, { detail: 0 }));
  }
  return b.build(0);
};

export const mushrooms = (): MeshData => {
  const b = new Builder(131);
  for (const [x, z, s] of [[0, 0, 1], [0.09, 0.05, 0.65], [-0.06, 0.08, 0.5]] as const) {
    b.move(x, -0.01, z, () =>
      b.size(s, s, s, () => {
        b.use('#f3e8d4', { snow: 0.2 }).lathe([[0.024, 0], [0.018, 0.05], [0.02, 0.09]], 7);
        b.use('#d8452f').move(0, 0.08, 0, () => b.lathe([[0.02, 0], [0.065, 0.004], [0.058, 0.032], [0.03, 0.055], [0, 0.062]], 9));
        b.use('#fff3e2');
        for (let k = 0; k < 5; k++) b.move(Math.cos(k * 2.4) * 0.034, 0.124 - k * 0.001, Math.sin(k * 2.4) * 0.034, () => b.ball(0.009, 0.005, 0.009, { detail: 0 }));
      }),
    );
  }
  return b.build(0.4);
};

/** What climbs a wall nobody tends: a thicket at its foot, and an arm that goes up looking for the roof. */
export const ivy = (): MeshData => {
  const b = new Builder(83);
  crown(b, [[0, 0.1, 0.03, 0.2, 0.75], [-0.23, 0.09, 0, 0.16, 0.7], [0.22, 0.12, 0.01, 0.17, 0.75], [0.09, 0.34, -0.03, 0.15, 1.1], [-0.06, 0.55, -0.06, 0.12, 1.15], [0.03, 0.75, -0.08, 0.09, 1.1], [-0.17, 0.3, -0.03, 0.1, 1]], 360, 0.078, 0.035);
  return b.build(0.4);
};

export const fern = (): MeshData => {
  const b = new Builder(132);
  b.use('#ffffff', { tint: 1, vary: 0.1, snow: 0.8 });
  for (let k = 0; k < 11; k++) {
    const a = k * 2.4;
    const d: Vec3 = [Math.cos(a), 0.75 - (k % 3) * 0.2, Math.sin(a)];
    b.blade([0, 0, 0], d, 0.27, 0.075, [Math.cos(a) * -0.4, 1, Math.sin(a) * -0.4], 0.75 + b.random() * 0.2, 0.12, 0.1);
  }
  return b.build(0);
};

export const reeds = (): MeshData => {
  const b = new Builder(133);
  const r = b.random;
  for (let k = 0; k < 13; k++) {
    const x = (r() - 0.5) * 0.4;
    const z = (r() - 0.5) * 0.4;
    const h = 0.3 + r() * 0.28;
    b.use(k % 2 ? '#8fa758' : '#a3b266', { vary: 0.1, snow: 0.3 }).blade([x, -0.15, z], [(r() - 0.5) * 0.3, 1, (r() - 0.5) * 0.3], h + 0.15, 0.035, [0.3, 0.8, 0.3], 0.9, 0.3, 0);
    if (k % 3 === 0) b.use('#8a5a34', { sway: 0.28, snow: 0.3 }).move(x, h * 0.9, z, () => b.lathe([[0, 0], [0.018, 0.012], [0.018, 0.09], [0, 0.1]], 6));
  }
  return b.build(0);
};

export const lilypads = (): MeshData => {
  const b = new Builder(134);
  for (const [x, z, s] of [[0, 0, 0.13], [0.2, 0.09, 0.1], [-0.12, 0.18, 0.085], [0.08, -0.17, 0.09]] as const) {
    b.use('#6fae5a', { vary: 0.1, snow: 0.2 }).move(x, 0.012, z, () => b.lathe([[s, 0], [s * 0.92, 0.012], [0, 0.006]], 10));
  }
  b.use('#ff9ec4', { snow: 0 });
  for (let p = 0; p < 9; p++) b.blade([0.2, 0.02, 0.09], [Math.cos(p * 0.7), 0.9, Math.sin(p * 0.7)], 0.07, 0.035, [0, 1, 0], 1, 0);
  return b.build(0);
};

/** What the sea leaves: a shell, a starfish, two pebbles. */
export const shells = (): MeshData => {
  const b = new Builder(135);
  b.use('#f3d9c4', { snow: 0.5 }).move(0.06, 0.012, 0.05, () => b.ball(0.035, 0.018, 0.03));
  b.use('#e8795a', { snow: 0.5 });
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    b.move(-0.06, 0.01, -0.03, () => b.blade([0, 0, 0], [Math.cos(a), 0.06, Math.sin(a)], 0.06, 0.036, [0, 1, 0], 1, 0));
  }
  b.use('#b9b3a8').move(0.02, 0.008, -0.1, () => b.ball(0.03, 0.017, 0.024));
  b.use('#a29c94').move(0.075, 0.006, -0.07, () => b.ball(0.02, 0.012, 0.016));
  return b.build(0);
};

/** Rocks standing in the sea, worn by it. */
export const seaRock = (v: number): MeshData => {
  const b = new Builder(141 + v);
  const lumps = v === 0 ? [[0, 0, 0, 0.42, 0.62], [0.36, -0.05, 0.14, 0.25, 0.3], [-0.26, -0.06, 0.24, 0.22, 0.22]] : [[0, -0.02, 0, 0.5, 0.34], [-0.3, 0, -0.1, 0.24, 0.42], [0.35, -0.08, 0.2, 0.18, 0.2]];
  for (const [x, y, z, r, h] of lumps) {
    b.use('#8d8f92', { vary: 0.1 }).move(x, y, z, () => b.ball(r, h, r * 0.85, { detail: 1, rough: 0.2, flat: true, under: 0.55 }));
  }
  b.use('#9db35c', { vary: 0.1 }).move(0, v === 0 ? 0.55 : 0.29, 0, () => b.ball(0.2, 0.09, 0.17, { detail: 1, rough: 0.2 }));
  return b.build(0.6);
};

/** One puff of the clouds that hide what nobody has seen. */
export const cloud = (v: number, detail = 2): MeshData => {
  const b = new Builder(151 + v);
  const lobes = v === 0 ? [[0, 0.1, 0, 0.72], [0.55, 0, 0.12, 0.5], [-0.52, 0.02, 0.18, 0.54], [0.1, -0.02, 0.52, 0.48], [-0.08, 0.02, -0.5, 0.5]] : [[0.05, 0.12, 0, 0.66], [0.5, 0.04, -0.2, 0.55], [-0.45, 0.06, -0.12, 0.58], [-0.1, -0.02, 0.5, 0.52]];
  b.use('#ffffff', { vary: 0 });
  for (const [x, y, z, r] of lobes) b.move(x, y, z, () => b.ball(r, r * 0.8, r, { detail, rough: 0.05 }));
  const mesh = b.build(0);
  // One soft mass rather than balls stuck together: normals lean out from the middle.
  for (let k = 0; k < mesh.pos.length / 3; k++) {
    const n = unit([mesh.nrm[k * 4] / 127 + mesh.pos[k * 3] * 0.55, mesh.nrm[k * 4 + 1] / 127 + mesh.pos[k * 3 + 1] * 0.8, mesh.nrm[k * 4 + 2] / 127 + mesh.pos[k * 3 + 2] * 0.55]);
    for (let a = 0; a < 3; a++) mesh.nrm[k * 4 + a] = Math.round(n[a] * 127);
  }
  return mesh;
};

/** A tuft of three blades for the meadow: across, up, and which blade. */
export function tuft(): { pos: Float32Array; idx: Uint32Array } {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k < 4; k++) {
    const o = pos.length / 3;
    pos.push(-1, 0, k, 1, 0, k, -0.62, 0.55, k, 0.62, 0.55, k, 0, 1, k);
    idx.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
