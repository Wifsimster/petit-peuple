import type { Vec3 } from '../engine/math';
import { Builder, type MeshData } from '../engine/mesh';
import { barrel, chimney, gable, logs, STONE, STRAW, window, WOOD, WOOD_DARK, WOOD_PALE } from './homes';
import { courses, drum } from './monuments';

/** Everything around the buildings: walls and lanterns, boats and carts, stores, beasts, and the far roofs of a great city. */

// -------------------------------------------------------------- walls

/** One tile of palisade along x: sharpened trunks, two rails behind. */
export const palisade = (): MeshData => {
  const b = new Builder(601);
  for (let k = 0; k < 9; k++) {
    const h = 0.62 + b.random() * 0.08;
    b.use(k % 2 ? '#a57a50' : '#946a43', { vary: 0.1 }).move(-0.444 + k * 0.111, -0.25, (b.random() - 0.5) * 0.02, () => b.lathe([[0.056, 0], [0.053, h + 0.13], [0, h + 0.27]], 7));
  }
  b.use(WOOD_DARK);
  for (const y of [0.12, 0.42]) b.move(0, y, -0.06, () => b.box(1.02, 0.045, 0.035, { bevel: 0.008, middle: true }));
  return b.build(0.6);
};
export const palisadeGate = (): MeshData => {
  const b = new Builder(602);
  for (const s of [-1, 1]) {
    b.use('#8d643f').move(s * 0.4, -0.25, 0, () => b.lathe([[0.075, 0], [0.07, 1.12], [0, 1.24]], 8));
    b.move(s * 0.49, -0.25, 0, () => b.lathe([[0.056, 0], [0.053, 0.78], [0, 0.92]], 7));
    b.use(WOOD, { vary: 0.08 }).move(s * 0.4, 0.03, 0.17, () => b.turn(s * 1.15, () => { for (let k = 0; k < 4; k++) b.move(s * (0.03 + k * 0.075) * 0.9, 0, 0, () => b.box(0.07, 0.52, 0.03, { bevel: 0.008 })); }));
  }
  b.use(WOOD).move(0, 0.8, 0, () => b.box(1.02, 0.075, 0.1, { bevel: 0.016, middle: true }));
  b.use('#e4572e', { sway: 0.03 }).move(0, 0.6, 0.02, () => b.slab([[-0.11, 0.16], [-0.11, -0.05], [0, -0.13], [0.11, -0.05], [0.11, 0.16]], 0.01));
  return b.build(0.5);
};
const merlons = (b: Builder, y: number): void => {
  for (let k = 0; k < 4; k++) b.use(k % 2 ? '#c2bbae' : STONE, { vary: 0.06 }).move(-0.375 + k * 0.25, y, 0.085, () => b.box(0.145, 0.13, 0.1, { bevel: 0.014 }));
};
export const wall = (): MeshData => {
  const b = new Builder(603);
  b.move(0, -0.3, 0, () => courses(b, 1.0, 0.27, 1.0, { block: 0.2, row: 0.125 }));
  b.use('#c2bbae').move(0, 0.7, 0, () => b.box(1.0, 0.045, 0.33, { bevel: 0.01 }));
  merlons(b, 0.74);
  return b.build(0.6);
};
export const wallGate = (): MeshData => {
  const b = new Builder(604);
  for (const s of [-1, 1]) b.move(s * 0.4, -0.3, 0, () => courses(b, 0.22, 0.42, 1.32, { block: 0.14, row: 0.12 }));
  // A round arch of dressed stones.
  for (let k = 0; k < 9; k++) {
    const a = ((k + 0.5) / 9) * Math.PI;
    b.use(k % 2 ? '#cfc7b8' : '#bcb4a6', { vary: 0.05 }).move(Math.cos(a) * 0.33, 0.58 + Math.sin(a) * 0.27, 0, () => b.roll(a - Math.PI / 2, () => b.box(0.115, 0.11, 0.44, { bevel: 0.012, middle: true })));
  }
  b.use(STONE).move(0, 0.9, 0, () => b.box(1.02, 0.16, 0.42, { bevel: 0.012 }));
  b.move(0, 1.05, 0.06, () => merlons(b, 0));
  b.use('#e4572e', { sway: 0.03 }).move(0, 0.88, 0.225, () => b.slab([[-0.1, 0.14], [-0.1, -0.1], [0, -0.19], [0.1, -0.1], [0.1, 0.14]], 0.012));
  b.use('#f3c74d', { sway: 0.03 }).move(0, 0.9, 0.235, () => b.slab([[-0.04, 0], [0, -0.055], [0.04, 0], [0, 0.055]], 0.008));
  b.use('#ffd27a', { glow: 3, snow: 0 });
  for (const s of [-1, 1]) b.move(s * 0.4, 0.5, 0.235, () => b.box(0.05, 0.08, 0.05, { bevel: 0.01 }));
  return b.build(0.6);
};
export const wallTower = (): MeshData => {
  const b = new Builder(605);
  b.move(0, -0.3, 0, () => drum(b, 0.31, 0.27, 1.35, 10, 11));
  b.use('#c2bbae').move(0, 1.04, 0, () => b.lathe([[0.27, 0], [0.34, 0.05], [0.34, 0.09], [0, 0.095]], 14));
  for (let k = 0; k < 8; k++) b.use(k % 2 ? '#c2bbae' : STONE).turn((k / 8) * Math.PI * 2, () => b.move(0, 1.12, 0.29, () => b.box(0.12, 0.13, 0.08, { bevel: 0.012 })));
  for (let k = 0; k < 4; k++) b.turn((k / 4) * Math.PI * 2 + 0.4, () => b.move(0, 0.62, 0.288, () => window(b, 0.055, 0.16, false, false)));
  b.use(WOOD_DARK);
  for (let k = 0; k < 4; k++) b.turn((k / 4) * Math.PI * 2 + 0.4, () => b.move(0, 1.1, 0.2, () => b.box(0.035, 0.36, 0.035, { bevel: 0 })));
  b.move(0, 1.44, 0, () => {
    b.use('#8f4a35').lathe([[0.34, -0.02], [0, 0.42]], 12);
    for (let r = 0; r < 6; r++) {
      const rad = 0.37 * (1 - r / 6) + 0.01;
      const n = Math.max(6, Math.round(rad * 38));
      for (let k = 0; k < n; k++) b.use('#b5533a', { vary: 0.12 }).turn(((k + (r % 2) / 2) / n) * Math.PI * 2, () => b.move(0, (r / 6) * 0.44 + 0.02, rad - 0.03, () => b.pitch(0.87, () => b.box(((rad * 6.28) / n) * 0.98, 0.022, 0.13, { bevel: 0.004, middle: true }))));
    }
    b.use(WOOD_DARK).tube([[0, 0.4, 0], [0, 0.68, 0]], 0.01, 5);
  });
  return b.build(0.6);
};
/** A long flag; tint 1. Flies towards +x from its pole at the origin. */
export const pennant = (): MeshData => {
  const b = new Builder(606);
  b.use('#ffffff', { tint: 1, sway: 0.12 });
  b.slab([[0, 0.09], [0, -0.09], [0.32, 0]], 0.008);
  return b.build(0);
};

// ------------------------------------------------------------- street

/** A stall under its cloth (tint 1). */
export const stall = (v: number): MeshData => {
  const b = new Builder(611 + v);
  for (const x of [-0.27, 0.27]) for (const z of [-0.17, 0.17]) b.use(WOOD).move(x, -0.05, z, () => b.box(0.035, z > 0 ? 0.5 : 0.62, 0.035, { bevel: 0.006 }));
  b.move(0, 0.53, 0.02, () =>
    b.pitch(0.28, () => {
      for (let s = 0; s < 7; s++) {
        b.use('#fff6e3', { tint: s % 2 ? 0 : 1, vary: 0.02, sway: 0.004 }).move(-0.3 + s * 0.1, 0, 0, () => b.box(0.1, 0.016, 0.52, { bevel: 0, middle: true }));
        b.use('#fff6e3', { tint: s % 2 ? 0 : 1, vary: 0.02, sway: 0.012 }).move(-0.3 + s * 0.1, -0.035, 0.258, () => b.slab([[-0.05, 0.035], [-0.05, -0.02], [0, -0.05], [0.05, -0.02], [0.05, 0.035]], 0.01));
      }
    }),
  );
  b.use(WOOD_PALE, { vary: 0.08 }).box(0.56, 0.19, 0.3, { bevel: 0.012 });
  const goods = [['#e2483d', '#8fbf45', '#f0a53a'], ['#d9a5e0', '#ffd95a', '#ff8fb0'], ['#c98f5a', '#8a6f4d', '#e8c78a']][v];
  for (let k = 0; k < 3; k++) {
    b.move(-0.18 + k * 0.18, 0.19, 0.03, () => {
      b.use('#a87a4c').lathe([[0.06, 0], [0.078, 0.05], [0.068, 0.05], [0, 0.03]], 9);
      for (let g = 0; g < 7; g++) b.use(goods[k], { vary: 0.1 }).move(Math.cos(g * 1.05) * (g ? 0.036 : 0), 0.05 + (g ? 0 : 0.02), Math.sin(g * 1.05) * (g ? 0.036 : 0), () => b.ball(0.023, 0.021, 0.023, { detail: 0 }));
    });
  }
  return b.build(0.6);
};
export const lamp = (): MeshData => {
  const b = new Builder(615);
  b.use(STONE).move(0, -0.08, 0, () => b.lathe([[0.065, 0], [0.055, 0.12], [0, 0.125]], 8, { smooth: false }));
  b.use(WOOD_DARK).move(0, 0, 0, () => b.lathe([[0.024, 0], [0.018, 0.58], [0, 0.585]], 7));
  b.tube([[0, 0.54, 0], [0.07, 0.58, 0], [0.12, 0.55, 0]], 0.011, 5);
  b.use('#4a4640').move(0.12, 0.51, 0, () => b.lathe([[0.045, 0], [0.012, 0.035], [0, 0.04]], 8));
  b.use('#ffd27a', { glow: 3, snow: 0 }).move(0.12, 0.425, 0, () => b.lathe([[0.02, 0], [0.036, 0.02], [0.036, 0.07], [0.026, 0.085]], 8));
  return b.build(0.4);
};
export const lampLight: Vec3 = [0.12, 0.46, 0];
export const bench = (): MeshData => {
  const b = new Builder(616);
  b.use(WOOD_PALE, { vary: 0.06 });
  for (const z of [-0.035, 0.035]) b.move(0, 0.12, z, () => b.box(0.38, 0.025, 0.062, { bevel: 0.007 }));
  b.use(WOOD_DARK);
  for (const x of [-0.14, 0.14]) b.move(x, -0.03, 0, () => b.box(0.035, 0.155, 0.12, { bevel: 0.008 }));
  return b.build(0.5);
};
export const sign = (): MeshData => {
  const b = new Builder(617);
  b.use(WOOD_DARK).tube([[0, -0.05, 0], [0, 0.5, 0]], 0.02, 6);
  b.use(WOOD_PALE, { vary: 0.05 }).move(0.07, 0.4, 0.022, () => b.slab([[-0.14, 0.05], [-0.14, -0.05], [0.1, -0.05], [0.16, 0], [0.1, 0.05]], 0.022));
  b.move(-0.05, 0.28, 0.022, () => b.turn(0.4, () => b.slab([[0.13, 0.045], [-0.09, 0.045], [-0.14, 0], [-0.09, -0.045], [0.13, -0.045]], 0.022)));
  return b.build(0.4);
};

// -------------------------------------------------------------- stores

export const woodpile = (level: number): MeshData => {
  const b = new Builder(621 + level);
  const rows = level + 1;
  for (let r = 0; r < rows; r++) {
    const n = 5 - r;
    for (let k = 0; k < n; k++) {
      b.move((k - (n - 1) / 2) * 0.088, 0.04 + r * 0.075, (b.random() - 0.5) * 0.03, () =>
        b.pitch(Math.PI / 2, () => {
          b.use('#8f6745', { vary: 0.1 }).move(0, -0.18, 0, () => b.cylinder(0.044, 0.042, 0.36, 8));
          b.use('#e6c08e', { vary: 0.05 }).move(0, 0.181, 0, () => b.lathe([[0.037, 0], [0.018, 0.001]], 8));
          b.use('#cf9f6a').move(0, 0.1815, 0, () => b.lathe([[0.018, 0], [0, 0.001]], 8));
        }),
      );
    }
  }
  return b.build(0.6);
};
export const stonepile = (level: number): MeshData => {
  const b = new Builder(625 + level);
  const rows = level + 1;
  for (let r = 0; r < rows; r++) {
    const n = 4 - r;
    for (let x = 0; x < n; x++) for (let z = 0; z < (r ? 1 : 2); z++) b.use((x + z + r) % 2 ? '#b5b0a8' : '#a19c94', { vary: 0.07 }).move((x - (n - 1) / 2) * 0.12, r * 0.09, (z - (r ? 0 : 0.5)) * 0.13, () => b.turn((b.random() - 0.5) * 0.12, () => b.box(0.112, 0.088, 0.118, { bevel: 0.018 })));
  }
  return b.build(0.6);
};
export const foodpile = (level: number): MeshData => {
  const b = new Builder(629 + level);
  const spots = [[0, 0.02], [0.19, 0.06], [-0.18, 0.08], [0.09, -0.16]] as const;
  for (let k = 0; k <= level + 1; k++) {
    const [x, z] = spots[k];
    b.move(x, 0, z, () => {
      if (k === 3) {
        b.use('#dcc39a').lathe([[0, 0], [0.08, 0], [0.1, 0.07], [0.075, 0.16], [0.028, 0.19], [0.05, 0.23], [0, 0.22]], 9);
        return;
      }
      b.use('#b98a52', { vary: 0.03 }).lathe([[0.065, 0], [0.09, 0.05], [0.092, 0.075], [0.08, 0.075], [0, 0.055]], 11);
      b.use('#8f6a3c').move(0, 0.06, 0, () => b.lathe([[0.09, 0], [0.098, 0.008], [0.09, 0.018]], 11));
      const fruit = ['#d8344a', '#f0a53a', '#8fbf45'][k];
      for (let g = 0; g < 9; g++) b.use(fruit, { vary: 0.12 }).move(Math.cos(g * 0.78) * (g < 8 ? 0.05 : 0), 0.082 + (g < 8 ? 0 : 0.024), Math.sin(g * 0.78) * (g < 8 ? 0.05 : 0), () => b.ball(0.028, 0.026, 0.028, { detail: 0 }));
    });
  }
  return b.build(0.6);
};

// ------------------------------------------------------ boats and carts

/** A rowing boat with a mast; the bow towards +z, the waterline at y = 0. */
export const boat = (): MeshData => {
  const b = new Builder(631);
  const ribs = 11;
  const half = (f: number): number => Math.sin(Math.min(1, f * 1.12 + 0.12) * Math.PI) ** 0.62 * 0.17;
  const at = (k: number, s: number, up: number): Vec3 => {
    const f = k / (ribs - 1);
    const sheer = 0.07 + Math.abs(f - 0.45) ** 2 * 0.36;
    return [s * half(f) * (0.45 + 0.55 * up), -0.07 + up * (0.07 + sheer), -0.42 + f * 0.88 + up * (f > 0.9 ? 0.06 : 0)];
  };
  for (let k = 1; k < ribs; k++) {
    for (const s of [-1, 1]) {
      for (let r = 0; r < 3; r++) {
        const lo = r / 3;
        const hi = (r + 1) / 3;
        b.use(r === 2 ? '#e4572e' : r === 1 ? '#c99a63' : '#a87b4c', { vary: 0.03, snow: 0.2 });
        const quad = [at(k - 1, s, lo), at(k, s, lo), at(k, s, hi), at(k - 1, s, hi)];
        b.face(s > 0 ? [...quad].reverse() : quad);
        b.use('#8f6a42', { snow: 0.5 });
        const inside = quad.map((v): Vec3 => [v[0] * 0.92, v[1], v[2] * 0.985]);
        b.face(s > 0 ? inside : [...inside].reverse());
      }
    }
    b.use('#9c744a').face([at(k - 1, -1, 0.35), at(k, -1, 0.35), at(k, 1, 0.35), at(k - 1, 1, 0.35)]);
  }
  b.use('#7d5a3a');
  for (const s of [-1, 1]) b.tube(Array.from({ length: ribs }, (_, k) => at(k, s, 1)), 0.013, 5);
  for (const z of [-0.2, 0.12]) b.use(WOOD_PALE).move(0, 0.05, z, () => b.box(0.3, 0.018, 0.075, { bevel: 0.005 }));
  b.use(WOOD_DARK).tube([[0, -0.02, 0.02], [0, 0.72, 0.02]], [0.018, 0.011], 6);
  b.tube([[0, 0.17, 0.02], [0, 0.2, -0.36]], 0.011, 5);
  return b.build(0.5);
};
/** The boat's sail, filled by the wind; tint 1 for its stripe. */
export const sail = (): MeshData => {
  const b = new Builder(632);
  const point = (u: number, v: number): Vec3 => {
    const wide = (1 - v) * 0.37 + 0.02;
    return [Math.sin(u * Math.PI) * 0.09 * (1 - v * 0.5), 0.2 + v * 0.48 + u * (1 - v) * 0.02, 0.01 - u * wide];
  };
  for (let v = 0; v < 6; v++) {
    b.use(v === 2 || v === 3 ? '#ffffff' : '#fbf1dc', { tint: v === 2 || v === 3 ? 1 : 0, vary: 0.01, sway: 0.01, snow: 0 });
    for (let u = 0; u < 5; u++) {
      const quad = [point(u / 5, v / 6), point((u + 1) / 5, v / 6), point((u + 1) / 5, (v + 1) / 6), point(u / 5, (v + 1) / 6)];
      b.face(quad);
      b.face([...quad].reverse());
    }
  }
  return b.build(0);
};
/** A two-wheeled cart, its shafts towards +z. */
export const cart = (): MeshData => {
  const b = new Builder(633);
  b.use(WOOD_PALE, { vary: 0.08 });
  for (let k = 0; k < 5; k++) b.move(-0.13 + k * 0.065, 0.19, -0.1, () => b.box(0.06, 0.022, 0.46, { bevel: 0.005 }));
  for (const s of [-1, 1]) {
    b.use(WOOD).move(s * 0.165, 0.2, -0.1, () => b.box(0.022, 0.1, 0.46, { bevel: 0.006 }));
    b.use(WOOD_DARK).tube([[s * 0.12, 0.19, 0.1], [s * 0.1, 0.2, 0.34], [s * 0.09, 0.24, 0.6]], 0.014, 5);
  }
  b.use(WOOD);
  for (const z of [-0.33, 0.125]) b.move(0, 0.2, z, () => b.box(0.33, 0.09, 0.02, { bevel: 0.006 }));
  return b.build(0.5);
};
/** A wheel standing at x = 0, turning around the x axis. */
export const wheel = (): MeshData => {
  const b = new Builder(634);
  b.roll(Math.PI / 2, () => {
    b.use('#8a5f3c').lathe([[0.125, -0.016], [0.15, -0.016], [0.15, 0.016], [0.125, 0.016], [0.125, -0.016]], 16, { smooth: false });
    b.use('#6f4c30').lathe([[0, -0.03], [0.03, -0.03], [0.03, 0.03], [0, 0.03]], 8);
    for (let k = 0; k < 6; k++) b.use('#a87a4c').turn((k / 6) * Math.PI * 2, () => b.move(0, 0, 0.075, () => b.box(0.018, 0.016, 0.115, { bevel: 0, middle: true })));
  });
  return b.build(0.4);
};
/** What a cart or a boat carries: round goods in crates; tints 1 and 2. */
export const load = (): MeshData => {
  const b = new Builder(635);
  b.use(WOOD, { vary: 0.08 }).move(0, 0, 0.08, () => b.box(0.22, 0.09, 0.16, { bevel: 0.01 }));
  for (let k = 0; k < 8; k++) b.use('#ffffff', { tint: 1, vary: 0.08 }).move(-0.075 + (k % 4) * 0.05, 0.1, 0.045 + Math.floor(k / 4) * 0.065, () => b.ball(0.032, 0.03, 0.032, { detail: 1 }));
  b.use('#ffffff', { tint: 2, vary: 0.05 });
  for (const x of [-0.06, 0.06]) b.move(x, 0, -0.1, () => b.lathe([[0, 0], [0.055, 0], [0.066, 0.06], [0.05, 0.12], [0.02, 0.14], [0.035, 0.17], [0, 0.165]], 8));
  return b.build(0.5);
};

// ------------------------------------------------------ hamlet and yard

/** What a daughter hamlet lives from, set out by its hearth. */
export const trade = (kind: 'fishers' | 'farmers' | 'woodcutters' | 'quarriers' | 'artisans' | 'scholars'): MeshData => {
  const b = new Builder(641);
  if (kind === 'fishers') {
    b.use(WOOD);
    for (const x of [-0.24, 0.24]) b.tube([[x, -0.05, 0], [x, 0.42, 0]], 0.018, 6);
    b.tube([[-0.28, 0.39, 0], [0.28, 0.39, 0]], 0.014, 5);
    b.use('#d8c9a2', { sway: 0.03 });
    for (let k = 0; k < 9; k++) b.tube([[-0.2 + k * 0.05, 0.39, 0], [-0.2 + k * 0.05 + Math.sin(k) * 0.02, 0.12, 0.05]], 0.005, 3);
    for (let k = 0; k < 4; k++) b.tube([[-0.21, 0.33 - k * 0.06, 0.012 + k * 0.01], [0.21, 0.33 - k * 0.06, 0.012 + k * 0.01]], 0.005, 3);
    for (let k = 0; k < 4; k++) b.use(k % 2 ? '#a9c6d3' : '#d98f6a').move(-0.15 + k * 0.1, 0.27, 0.04, () => b.ball(0.018, 0.055, 0.026));
    b.move(0.36, 0, 0.12, () => barrel(b, 0.9));
  } else if (kind === 'farmers') {
    for (const [x, z, s] of [[0, 0, 1], [0.27, 0.12, 0.8]] as const) {
      b.use(STRAW, { vary: 0.05 }).move(x, -0.02, z, () => b.lathe([[0.16 * s, 0], [0.18 * s, 0.1 * s], [0.1 * s, 0.3 * s], [0, 0.38 * s]], 11, { rough: 0.05 }));
      b.use('#c79c4c', { vary: 0.15 });
      for (let k = 0; k < 26; k++) { const a = k * 2.4; const y = (k / 26) * 0.26 * s; const r = 0.17 * s * (1 - y / (0.42 * s)); b.blade([x + Math.cos(a) * r, y, z + Math.sin(a) * r], [Math.cos(a), -0.4, Math.sin(a)], 0.09, 0.02, [Math.cos(a), 0.6, Math.sin(a)], 1.05, 0.01); }
    }
    b.use(WOOD).tube([[-0.22, 0, 0.1], [-0.12, 0.44, 0.02]], 0.011, 5);
  } else if (kind === 'woodcutters') {
    b.move(-0.1, 0, 0, () => logs(b, 9));
    b.use('#94694a').move(0.38, -0.03, 0.2, () => b.cylinder(0.1, 0.095, 0.16, 10));
    b.use('#c6ccd2').move(0.38, 0.2, 0.2, () => b.box(0.1, 0.05, 0.014, { bevel: 0.004, middle: true }));
    b.use(WOOD_PALE).tube([[0.37, 0.19, 0.2], [0.52, 0.32, 0.22]], 0.01, 5);
  } else if (kind === 'quarriers') {
    for (let k = 0; k < 7; k++) b.use(k % 2 ? '#bab5ad' : '#a5a098', { vary: 0.07 }).move(-0.15 + (k % 4) * 0.13 + (k > 3 ? 0.06 : 0), k > 3 ? 0.11 : 0, k > 3 ? 0.02 : (k % 2) * 0.05, () => b.turn(k * 0.3, () => b.box(0.12, 0.11, 0.14, { bevel: 0.02 })));
    b.use(WOOD).tube([[0.36, 0, 0.12], [0.26, 0.4, 0.06]], 0.012, 5);
    b.use('#8b939b').tube([[0.14, 0.37, 0.05], [0.26, 0.41, 0.06], [0.37, 0.34, 0.07]], [0.006, 0.018, 0.006], 5);
  } else if (kind === 'artisans') {
    b.use(WOOD_PALE, { vary: 0.08 }).move(0, 0.16, 0, () => b.box(0.5, 0.03, 0.22, { bevel: 0.008 }));
    for (const x of [-0.2, 0.2]) b.use(WOOD_DARK).move(x, -0.03, 0, () => b.box(0.035, 0.2, 0.18, { bevel: 0.006 }));
    for (const [x, c, s] of [[-0.16, '#c8693c', 1], [0, '#4f86a6', 0.8], [0.15, '#d8a24a', 1.1]] as const) b.use(c).move(x, 0.19, 0, () => b.size(s, s, s, () => b.lathe([[0.03, 0], [0.06, 0.05], [0.05, 0.1], [0.026, 0.12], [0.036, 0.14], [0.026, 0.14], [0, 0.11]], 11)));
  } else {
    b.use(WOOD).move(0, -0.03, 0, () => b.lathe([[0.1, 0], [0.03, 0.05], [0.025, 0.3], [0.05, 0.33], [0, 0.335]], 8));
    b.use('#fff6e0').move(0, 0.34, 0.01, () => b.pitch(0.45, () => { for (const s of [-1, 1]) b.roll(s * 0.12, () => b.move(s * 0.075, 0, 0, () => b.box(0.145, 0.02, 0.18, { bevel: 0.004 }))); }));
    b.use('#4f86a6').move(0, 0.33, 0.01, () => b.pitch(0.45, () => b.box(0.32, 0.01, 0.2, { bevel: 0.002 })));
    for (let k = 0; k < 4; k++) b.use(['#c8693c', '#4f86a6', '#7fa356', '#d8a24a'][k]).move(0.24, k * 0.035, 0.1, () => b.turn(k * 0.4, () => b.box(0.15, 0.033, 0.11, { bevel: 0.005 })));
  }
  return b.build(0.55);
};
/** A stone for someone who rests here; its flower is tint 1. */
export const memorial = (): MeshData => {
  const b = new Builder(651);
  b.use('#c5bfb3', { vary: 0.04 }).move(0, -0.05, 0, () => b.pitch(-0.06, () => b.slab([[-0.075, 0], [0.075, 0], [0.078, 0.18], [0.05, 0.235], [0, 0.25], [-0.05, 0.235], [-0.078, 0.18]], 0.055)));
  b.use('#9d968a').move(0, 0.12, 0.022, () => b.pitch(-0.06, () => { b.box(0.07, 0.01, 0.008, { bevel: 0 }); b.move(0, -0.03, 0, () => b.box(0.05, 0.01, 0.008, { bevel: 0 })); }));
  b.use('#7fa356').move(-0.05, 0, 0.03, () => b.ball(0.04, 0.02, 0.035, { detail: 0 }));
  b.use('#6d9f46', { sway: 0.04 }).tube([[0.05, 0, 0.06], [0.055, 0.075, 0.065]], 0.006, 4);
  for (let k = 0; k < 5; k++) b.use('#ffffff', { tint: 1, sway: 0.05, snow: 0.3 }).move(0.055 + Math.cos(k * 1.257) * 0.02, 0.08, 0.065 + Math.sin(k * 1.257) * 0.02, () => b.ball(0.016, 0.01, 0.016, { detail: 0 }));
  b.use('#ffd84a', { sway: 0.05 }).move(0.055, 0.087, 0.065, () => b.ball(0.012, 0.01, 0.012, { detail: 0 }));
  return b.build(0.4);
};
/** One tile of low hedge or fence along x. */
export const fence = (): MeshData => {
  const b = new Builder(652);
  for (const x of [-0.42, 0, 0.42]) b.use(WOOD, { vary: 0.08 }).move(x, -0.08, 0, () => b.box(0.05, 0.32, 0.05, { bevel: 0.012 }));
  for (const y of [0.08, 0.17]) b.use(WOOD_PALE, { vary: 0.08 }).move(0, y, 0.012, () => b.roll((b.random() - 0.5) * 0.03, () => b.box(1.0, 0.035, 0.022, { bevel: 0.006 })));
  return b.build(0.4);
};

// ------------------------------------------------- the yards of a town

/** Washing in the wind, between two poles; the cloth is tint 1 and tint 2. */
export const laundry = (): MeshData => {
  const b = new Builder(661);
  for (const s of [-1, 1]) {
    b.use(WOOD_DARK).tube([[s * 0.4, -0.08, 0], [s * 0.4, 0.5, 0]], 0.02, 6);
    b.tube([[s * 0.4, 0.47, -0.07], [s * 0.4, 0.47, 0.07]], 0.012, 5);
  }
  for (const z of [-0.055, 0.055]) {
    b.use('#e9dcc0').tube([[-0.4, 0.475, z], [0, 0.445, z], [0.4, 0.475, z]], 0.005, 4);
    const cloths: ReadonlyArray<readonly [number, number, number, 0 | 1 | 2]> = z < 0 ? [[-0.24, 0.2, 0.24, 1], [0.03, 0.15, 0.19, 0], [0.24, 0.13, 0.22, 2]] : [[-0.27, 0.12, 0.17, 0], [-0.06, 0.2, 0.25, 2], [0.2, 0.17, 0.2, 1]];
    for (const [x, w, h, tint] of cloths) {
      b.use(tint ? '#ffffff' : '#fff8ea', { tint, vary: 0.03, sway: 0.03 });
      for (let k = 0; k < 4; k++) {
        const x0 = x - w / 2 + (k / 4) * w;
        const x1 = x0 + w / 4;
        const fold = (q: number): number => z + Math.sin(q * 60) * 0.012;
        const quad: Vec3[] = [[x0, 0.455 - h, fold(x0) * 1.1], [x1, 0.455 - h, fold(x1) * 1.1], [x1, 0.455, z], [x0, 0.455, z]];
        b.face(quad).face([...quad].reverse());
      }
    }
  }
  b.use('#b98a55').move(0.3, 0, 0.24, () => b.lathe([[0.08, 0], [0.11, 0.09], [0.1, 0.09], [0, 0.06]], 10));
  b.use('#fff8ea', { vary: 0.04 }).move(0.3, 0.09, 0.24, () => b.ball(0.08, 0.04, 0.08));
  return b.build(0.4);
};
/** A stack of hay on its pole, and a fork left in it. */
export const haystack = (): MeshData => {
  const b = new Builder(662);
  const r = b.random;
  b.use('#d9b04e', { vary: 0.04 }).lathe([[0.3, -0.05], [0.33, 0.06], [0.31, 0.22], [0.2, 0.42], [0.06, 0.58], [0, 0.6]], 12, { rough: 0.05 });
  b.use('#efcb6a', { vary: 0.14, sway: 0.004 });
  for (let k = 0; k < 150; k++) {
    const y = r() ** 1.2;
    const rad = 0.32 * (1 - y ** 1.7) + 0.02;
    const a = r() * Math.PI * 2;
    b.blade([Math.cos(a) * rad, 0.03 + y * 0.53, Math.sin(a) * rad], [Math.cos(a) * 0.5, -1, Math.sin(a) * 0.5], 0.14, 0.03, [Math.cos(a), 0.7, Math.sin(a)], 0.85 + r() * 0.25, 0.004);
  }
  b.use(WOOD_DARK).tube([[0, 0.5, 0], [0, 0.72, 0]], 0.014, 5);
  b.use(WOOD_PALE).tube([[0.36, -0.02, 0.18], [0.2, 0.5, 0.08]], 0.011, 5);
  return b.build(0.5);
};
/** Three straw hives on a plank, for the bees of the orchard. */
export const hives = (): MeshData => {
  const b = new Builder(663);
  b.use(WOOD, { vary: 0.06 }).move(0, 0.12, 0, () => b.box(0.8, 0.03, 0.26, { bevel: 0.008 }));
  for (const x of [-0.33, 0.33]) for (const z of [-0.09, 0.09]) b.move(x, -0.05, z, () => b.box(0.035, 0.18, 0.035, { bevel: 0.006 }));
  for (let k = 0; k < 3; k++) {
    b.move(-0.26 + k * 0.26, 0.15, 0, () => {
      for (let q = 0; q < 6; q++) {
        const rad = 0.112 * Math.cos((q / 6) ** 1.4 * 1.35);
        b.use('#e0b45c', { vary: 0.06 }).move(0, q * 0.036, 0, () => b.lathe([[rad * 0.92, 0], [rad, 0.018], [rad * 0.9, 0.037], [0, 0.038]], 12));
      }
      b.use('#4a3524', { snow: 0 }).move(0, 0.03, 0.108, () => b.ball(0.022, 0.017, 0.01));
    });
  }
  return b.build(0.5);
};
/** What waits to be taken in: crates, a barrel, sacks, a jar. */
export const crates = (): MeshData => {
  const b = new Builder(664);
  const crate = (x: number, y: number, z: number, s: number, yaw: number): void =>
    void b.move(x, y, z, () =>
      b.turn(yaw, () => {
        b.use(WOOD, { vary: 0.05 }).box(s * 0.94, s * 0.94, s * 0.94, { bevel: 0.006 });
        b.use(WOOD_PALE, { vary: 0.08 });
        for (const h of [0.02, 0.5, 0.86]) for (let q = 0; q < 4; q++) b.turn((q * Math.PI) / 2, () => b.move(0, h * s, s * 0.48, () => b.box(s, s * 0.17, 0.014, { bevel: 0.004 })));
      }),
    );
  crate(-0.2, 0, -0.05, 0.26, 0.15);
  crate(0.1, 0, -0.14, 0.22, -0.2);
  crate(-0.14, 0.25, -0.07, 0.18, 0.5);
  b.move(0.24, 0, 0.1, () => barrel(b));
  b.use('#d8c39a', { vary: 0.04 }).move(-0.06, 0, 0.2, () => b.lathe([[0.075, 0], [0.09, 0.05], [0.075, 0.14], [0.03, 0.175], [0.045, 0.205], [0, 0.2]], 10, { rough: 0.04 }));
  return b.build(0.6);
};
/** A tub with a clipped tree, for the corners of a rich town. */
export const topiary = (): MeshData => {
  const b = new Builder(665);
  b.use('#c9794f', { vary: 0.03 }).lathe([[0.09, 0], [0.13, 0.15], [0.145, 0.15], [0.145, 0.18], [0.12, 0.18], [0, 0.16]], 12);
  b.use('#8a6446').tube([[0, 0.14, 0], [0, 0.34, 0]], 0.018, 6);
  for (const [y, rad] of [[0.42, 0.14], [0.62, 0.09]] as const) {
    b.use('#4f7f3a', { sway: 0.01 }).move(0, y, 0, () => b.ball(rad * 0.86));
    const r = b.random;
    for (let k = 0; k < 90; k++) {
      const up = 1 - 2 * r();
      const a = r() * Math.PI * 2;
      const flat = Math.sqrt(1 - up * up);
      const d: Vec3 = [Math.cos(a) * flat, up, Math.sin(a) * flat];
      b.use('#7cb04e', { sway: 0.012, vary: 0.12, snow: 0.9 }).leaf([d[0] * rad * 0.9, y + d[1] * rad * 0.9, d[2] * rad * 0.9], d, 0.055, 0.75 + (up + 1) * 0.15, 0.012);
    }
  }
  return b.build(0.4);
};

// ------------------------------------------------------------- beasts

export const chicken = (v: number): MeshData => {
  const b = new Builder(661 + v);
  const coat = ['#fff6e6', '#c9793f', '#5c4a42'][v];
  b.use('#e8a23a', { snow: 0 });
  for (const s of [-1, 1]) b.tube([[s * 0.02, 0, 0.012], [s * 0.02, 0.05, 0]], 0.006, 4);
  b.use(coat, { snow: 0.1 }).move(0, 0.088, -0.008, () => b.ball(0.05, 0.045, 0.066, { detail: 2, under: 0.85 }));
  b.move(0, 0.115, -0.072, () => b.pitch(-0.75, () => b.ball(0.022, 0.045, 0.02)));
  b.tube([[0, 0.1, 0.035], [0, 0.155, 0.052]], [0.032, 0.024], 7);
  b.move(0, 0.165, 0.055, () => b.ball(0.027, 0.027, 0.028));
  for (const s of [-1, 1]) b.move(s * 0.046, 0.092, -0.012, () => b.ball(0.012, 0.027, 0.044));
  b.use('#e2362c', { snow: 0 });
  for (let k = 0; k < 3; k++) b.move(0, 0.195 - Math.abs(k - 1) * 0.004, 0.038 + k * 0.014, () => b.ball(0.006, 0.013, 0.01, { detail: 0 }));
  b.move(0, 0.143, 0.077, () => b.ball(0.007, 0.012, 0.007, { detail: 0 }));
  b.use('#f2ac32', { snow: 0 }).move(0, 0.162, 0.079, () => b.pitch(Math.PI / 2, () => b.lathe([[0.01, 0], [0, 0.022]], 5)));
  b.use('#1d1612', { snow: 0 });
  for (const s of [-1, 1]) b.move(s * 0.021, 0.172, 0.07, () => b.ball(0.005, 0.006, 0.005, { detail: 0 }));
  return b.build(0.4);
};
export const sheep = (): MeshData => {
  const b = new Builder(665);
  b.use('#4c4240', { snow: 0 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.tube([[x * 0.05, 0, z * 0.075], [x * 0.05, 0.1, z * 0.07]], 0.017, 5);
  b.use('#fbf4e6', { vary: 0.03, snow: 0.3 }).move(0, 0.165, 0, () => b.ball(0.1, 0.09, 0.14, { detail: 2 }));
  for (let k = 0; k < 26; k++) {
    const y = 1 - (k / 26) * 1.7;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = k * 2.4;
    b.move(Math.cos(a) * r * 0.088, 0.17 + y * 0.078, Math.sin(a) * r * 0.125, () => b.ball(0.036, 0.034, 0.036, { detail: 1 }));
  }
  b.use('#5a4d4a', { snow: 0 }).move(0, 0.215, 0.165, () => b.pitch(0.35, () => b.ball(0.042, 0.052, 0.052, { detail: 2 })));
  for (const s of [-1, 1]) b.move(s * 0.052, 0.23, 0.15, () => b.roll(-s * 0.5, () => b.ball(0.028, 0.012, 0.016)));
  b.use('#fbf4e6').move(0, 0.262, 0.145, () => b.ball(0.036, 0.026, 0.034));
  b.use('#ffffff', { snow: 0 });
  for (const s of [-1, 1]) b.move(s * 0.026, 0.226, 0.205, () => b.ball(0.01, 0.012, 0.008));
  b.use('#1a1413', { snow: 0 });
  for (const s of [-1, 1]) b.move(s * 0.026, 0.225, 0.212, () => b.ball(0.006, 0.008, 0.005, { detail: 0 }));
  return b.build(0.5);
};
export const rabbit = (): MeshData => {
  const b = new Builder(666);
  b.use('#b39472', { vary: 0.03, snow: 0.4 }).move(0, 0.045, -0.01, () => b.ball(0.036, 0.04, 0.052, { detail: 2, under: 1.15 }));
  b.move(0, 0.085, 0.04, () => b.ball(0.028, 0.027, 0.03, { detail: 2 }));
  for (const s of [-1, 1]) b.move(s * 0.014, 0.13, 0.03, () => b.roll(-s * 0.16, () => b.ball(0.009, 0.034, 0.007)));
  b.use('#fff8ec').move(0, 0.05, -0.062, () => b.ball(0.017));
  b.use('#2a1c16', { snow: 0 });
  for (const s of [-1, 1]) b.move(s * 0.021, 0.092, 0.06, () => b.ball(0.005, 0.006, 0.005, { detail: 0 }));
  return b.build(0.3);
};
export const gull = (): MeshData => {
  const b = new Builder(667);
  b.use('#ffffff', { snow: 0 }).ball(0.028, 0.026, 0.075, { detail: 2 });
  b.move(0, 0.014, 0.07, () => b.ball(0.022, 0.02, 0.024));
  b.use('#f2ac32').move(0, 0.01, 0.092, () => b.pitch(Math.PI / 2, () => b.lathe([[0.008, 0], [0, 0.026]], 5)));
  b.use('#dfe6ec').face([[-0.02, 0, -0.06], [0.02, 0, -0.06], [0.03, 0, -0.11], [-0.03, 0, -0.11]]).face([[-0.03, 0, -0.11], [0.03, 0, -0.11], [0.02, 0, -0.06], [-0.02, 0, -0.06]]);
  return b.build(0);
};
/** A wing towards +x, hinged at the origin. */
export const gullWing = (): MeshData => {
  const b = new Builder(668);
  b.use('#cfd8e0', { snow: 0, vary: 0 });
  const pts: Vec3[] = [[0, 0, 0.03], [0.12, 0.012, 0.035], [0.12, 0.012, -0.03], [0, 0, -0.035]];
  b.face([...pts].reverse()).face(pts);
  b.use('#4f565e', { snow: 0, vary: 0 });
  const tip: Vec3[] = [[0.12, 0.012, 0.035], [0.22, 0, -0.03], [0.12, 0.012, -0.03]];
  b.face([...tip].reverse()).face(tip);
  return b.build(0);
};
/** A butterfly's wing towards +x; tint 1. */
export const flutter = (): MeshData => {
  const b = new Builder(669);
  b.use('#ffffff', { tint: 1, snow: 0, vary: 0 });
  const pts: Vec3[] = [[0, 0, 0.004], [0.03, 0, 0.034], [0.046, 0, 0.016], [0.026, 0, -0.004], [0.034, 0, -0.026], [0.012, 0, -0.028], [0, 0, -0.006]];
  b.face([...pts].reverse()).face(pts);
  return b.build(0);
};

// ------------------------------------------------- the city further off

/** Simple houses for quarters seen from afar; roofs are tint 1. */
export const farHome = (v: number): MeshData => {
  const b = new Builder(671 + v);
  const [w, d, h] = ([[0.6, 0.74, 0.62], [0.78, 0.6, 0.86], [0.56, 0.66, 1.12]] as const)[v];
  b.use('#9a9284').move(0, -0.4, 0, () => b.box(w + 0.02, 0.48, d + 0.02, { bevel: 0.015 }));
  b.use(['#f3e6cd', '#efdcc0', '#f1e3d2'][v], { vary: 0.02 }).move(0, 0.06, 0, () => b.box(w, h, d, { bevel: 0.01 }));
  b.use(WOOD);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.move((x * w) / 2, 0.06, (z * d) / 2, () => b.box(0.05, h, 0.05, { bevel: 0 }));
  for (let y = 0.44; y < h; y += 0.4) b.move(0, y, 0, () => b.box(w + 0.03, 0.04, d + 0.03, { bevel: 0 }));
  b.move(0, h + 0.06, 0, () => (v === 1 ? gable(b, w, d, 0.36, 0.08, { cover: '#ffffff', tint: 1, rows: 4, cols: 5, loft: '#efdcc0' }) : b.turn(Math.PI / 2, () => gable(b, d, w, 0.42, 0.08, { cover: '#ffffff', tint: 1, rows: 4, cols: 5, loft: '#f3e6cd' }))));
  for (const s of [0, Math.PI]) b.turn(s, () => { for (let y = 0.26; y < h; y += 0.4) for (const x of [-0.25, 0.25]) b.move(x * w, y + 0.06, d / 2 + 0.012, () => { b.use(WOOD_DARK).box(0.12, 0.17, 0.014, { bevel: 0, middle: true }); b.use('#8ecbe0', { glow: 1, snow: 0, vary: 0 }).move(0, 0, 0.006, () => b.box(0.09, 0.14, 0.012, { bevel: 0, middle: true })); }); });
  b.move(w * 0.22, h + 0.1, -d * 0.2, () => chimney(b, 0.42));
  return b.build(0.6);
};
export const farTower = (): MeshData => {
  const b = new Builder(675);
  b.use('#c9c0b0', { vary: 0.03 }).move(0, -0.4, 0, () => b.box(0.44, 2.1, 0.44, { bevel: 0.02, taper: 0.92 }));
  b.use('#aaa193');
  for (const y of [0.5, 1.1, 1.62]) b.move(0, y, 0, () => b.box(0.47, 0.05, 0.47, { bevel: 0.01 }));
  for (let s = 0; s < 4; s++) b.turn((s * Math.PI) / 2, () => { for (const y of [0.28, 0.8, 1.38]) b.move(0, y, 0.212, () => window(b, 0.1, 0.2, false, false)); });
  b.move(0, 1.68, 0, () => b.use('#ffffff', { tint: 1 }).lathe([[0.36, 0], [0.2, 0.3], [0, 0.85]], 4, { smooth: false, spin: Math.PI / 4 }));
  b.use('#e8b84a').move(0, 2.5, 0, () => b.lathe([[0.012, 0], [0.012, 0.09], [0.03, 0.12], [0, 0.2]], 7));
  return b.build(0.5);
};
export const farDome = (): MeshData => {
  const b = new Builder(676);
  b.use('#e6dcc8').move(0, -0.4, 0, () => b.box(0.98, 0.5, 0.98, { bevel: 0.02 }));
  b.use('#f3ead8', { vary: 0.02 }).move(0, 0.08, 0, () => b.box(0.84, 0.62, 0.84, { bevel: 0.014 }));
  for (let s = 0; s < 4; s++) b.turn((s * Math.PI) / 2, () => { for (const x of [-0.25, 0, 0.25]) b.move(x, 0.4, 0.425, () => window(b, 0.11, 0.3, false, false)); });
  b.use('#e6dac2').move(0, 0.7, 0, () => b.lathe([[0.44, 0], [0.44, 0.05], [0.36, 0.06], [0.36, 0.2], [0.38, 0.22]], 18));
  b.move(0, 0.92, 0, () => {
    b.use('#ffffff', { tint: 1 }).lathe(Array.from({ length: 9 }, (_, k) => [Math.cos((k / 8) * 1.5708) * 0.37, Math.sin((k / 8) * 1.5708) * 0.38] as const), 18);
    b.use('#e8b84a').move(0, 0.37, 0, () => b.lathe([[0.05, 0], [0.05, 0.05], [0.02, 0.08], [0.035, 0.12], [0, 0.2]], 8));
  });
  return b.build(0.5);
};
export const lighthouse = (): MeshData => {
  const b = new Builder(677);
  b.use('#a59d90').move(0, -0.5, 0, () => b.lathe([[0.5, 0], [0.42, 0.55], [0, 0.56]], 10, { smooth: false, rough: 0.05 }));
  for (let k = 0; k < 6; k++) {
    const r0 = 0.27 - k * 0.018;
    b.use(k % 2 ? '#e4572e' : '#fff6e8', { vary: 0.01 }).move(0, 0.05 + k * 0.28, 0, () => b.lathe([[r0, 0], [r0 - 0.018, 0.28]], 16));
  }
  b.use('#5b5f63').move(0, 1.72, 0, () => b.lathe([[0.16, 0], [0.24, 0.02], [0.24, 0.06], [0, 0.065]], 16));
  b.use('#ffe9a8', { glow: 3, snow: 0 }).move(0, 1.78, 0, () => b.lathe([[0.12, 0], [0.12, 0.22], [0, 0.225]], 10));
  b.use('#c8442c').move(0, 2.0, 0, () => b.lathe([[0.19, 0], [0.12, 0.11], [0.02, 0.17], [0.02, 0.24], [0, 0.25]], 14));
  for (const [a, y] of [[0, 0.5], [2, 0.95], [4.2, 1.35]] as const) b.turn(a, () => b.move(0, y, 0.262 - y * 0.064, () => window(b, 0.07, 0.12, false, false)));
  return b.build(0.5);
};
