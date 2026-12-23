import type { Vec3 } from '../engine/math';
import { Builder, type MeshData } from '../engine/mesh';
import { STRAW, WOOD_DARK, WOOD_PALE } from './homes';

/**
 * The little people, in loose parts moved every frame: legs swing from the
 * hip, fold at the knee and roll on the foot, arms from the shoulder, the head from the neck. Each part has its
 * joint at the origin; a grown-up is one unit tall before being scaled.
 *
 * Tint 1 is the cloth (or the hair, for hair), tint 2 the skin.
 */

/** Where the joints are, on a grown-up. */
export const HIP = 0.25;
export const SHOULDER: Vec3 = [0.125, 0.2, 0];
export const NECK = 0.25;
/** From the hip down to the knee, and from there to the ankle. */
export const THIGH = 0.115;
export const SHIN = 0.085;
/** The foot, seen from the ankle: how far down and ahead its middle is, and its half-sizes. */
export const SOLE = { drop: 0.018, ahead: 0.02, thick: 0.034, long: 0.08 } as const;
/** Middle of the skull above the neck, and its half-sizes. */
const SKULL: Vec3 = [0, 0.205, 0.004];
const HEAD: Vec3 = [0.225, 0.208, 0.21];

export const torso = (v: number): MeshData => {
  const b = new Builder(701 + v);
  const cloth = { tint: 1 as const, vary: 0, snow: 0.15 };
  if (v === 0) {
    // A plain tunic, belted.
    b.use('#ffffff', cloth).lathe([[0, -0.03], [0.15, -0.055], [0.158, -0.045], [0.122, 0.07], [0.124, 0.14], [0.112, 0.2], [0.07, 0.245], [0, 0.255]], 14);
    b.use('#7a5236', { snow: 0 }).move(0, 0.052, 0, () => b.lathe([[0.129, 0], [0.133, 0.004], [0.13, 0.034], [0.122, 0.036]], 14));
    b.use('#e8c15a', { snow: 0 }).move(0, 0.069, 0.13, () => b.box(0.036, 0.032, 0.012, { bevel: 0.004, middle: true }));
  } else if (v === 1) {
    // A longer dress with a pale apron.
    b.use('#ffffff', cloth).lathe([[0, -0.1], [0.175, -0.125], [0.183, -0.112], [0.118, 0.07], [0.12, 0.14], [0.11, 0.2], [0.07, 0.245], [0, 0.255]], 14);
    b.use('#fff3dd', { snow: 0.1 });
    for (let k = -3; k <= 3; k++) {
      const a0 = (k - 0.5) * 0.2;
      const a1 = (k + 0.5) * 0.2;
      const at = (a: number, r: number, y: number): Vec3 => [Math.sin(a) * r, y, Math.cos(a) * r];
      b.face([at(a0, 0.184, -0.095), at(a1, 0.184, -0.095), at(a1, 0.128, 0.07), at(a0, 0.128, 0.07)]);
    }
    b.move(0, 0.062, 0, () => b.lathe([[0.123, 0], [0.128, 0.004], [0.126, 0.022], [0.12, 0.025]], 14));
  } else {
    // A short coat, open on a shirt, with a pouch.
    b.use('#fff3dd', { snow: 0 }).lathe([[0, 0], [0.112, 0.01], [0.112, 0.18], [0.07, 0.24], [0, 0.25]], 12);
    b.use('#ffffff', cloth);
    for (let k = 0; k < 13; k++) {
      const a0 = 0.36 + (k / 13) * (Math.PI * 2 - 0.72);
      const a1 = 0.36 + ((k + 1) / 13) * (Math.PI * 2 - 0.72);
      const ring: ReadonlyArray<readonly [number, number]> = [[0.156, -0.06], [0.126, 0.07], [0.127, 0.15], [0.114, 0.2], [0.075, 0.245]];
      for (let r = 1; r < ring.length; r++) {
        const at = (a: number, q: readonly [number, number]): Vec3 => [Math.sin(a) * q[0], q[1], Math.cos(a) * q[0]];
        b.face([at(a0, ring[r - 1]), at(a1, ring[r - 1]), at(a1, ring[r]), at(a0, ring[r])]);
        b.face([at(a0, ring[r]), at(a1, ring[r]), at(a1, ring[r - 1]), at(a0, ring[r - 1])], 0.7);
      }
    }
    b.use('#8a5f3c', { snow: 0 }).move(-0.115, -0.005, 0.065, () => b.turn(-0.9, () => b.box(0.075, 0.07, 0.04, { bevel: 0.012 })));
  }
  b.use('#ffffff', { tint: 2, vary: 0, snow: 0 }).move(0, 0.225, 0, () => b.lathe([[0.055, 0], [0.05, 0.06], [0, 0.065]], 9));
  return b.build(0.45);
};
export const arm = (): MeshData => {
  const b = new Builder(711);
  b.use('#ffffff', { tint: 1, vary: 0, snow: 0.1 }).tube([[0, 0.012, 0], [0.012, -0.07, 0], [0.012, -0.135, 0.008]], [0.044, 0.043, 0.05], 9);
  b.move(0, 0.012, 0, () => b.ball(0.044));
  b.use('#fff3dd', { snow: 0 }).tube([[0.012, -0.132, 0.008], [0.012, -0.146, 0.009]], [0.05, 0.048], 9);
  b.use('#ffffff', { tint: 2, vary: 0, snow: 0 }).move(0.012, -0.172, 0.011, () => b.ball(0.038, 0.041, 0.04, { detail: 2 }));
  b.move(-0.012, -0.163, 0.04, () => b.ball(0.014, 0.018, 0.014));
  return b.build(0.2);
};
/** Where a tool is held, along the arm. */
export const HAND: Vec3 = [0.012, -0.172, 0.02];
const TROUSERS = '#7b5c46';
const BOOT = '#4f3a2c';
export const thigh = (): MeshData => {
  const b = new Builder(712);
  b.use(TROUSERS, { vary: 0, snow: 0 }).tube([[0, 0.03, 0], [0, -THIGH * 0.5, 0], [0, -THIGH, 0]], [0.062, 0.057, 0.053], 9);
  return b.build(0.2);
};
/** From the knee down to the ankle, with the top of the boot. */
export const shin = (): MeshData => {
  const b = new Builder(713);
  b.use(TROUSERS, { vary: 0, snow: 0 }).ball(0.053);
  b.tube([[0, 0, 0], [0, -0.05, 0]], [0.053, 0.05], 9);
  b.use(BOOT, { vary: 0.02, snow: 0.2 }).tube([[0, -0.03, 0], [0, -SHIN, 0]], [0.057, 0.052], 9);
  return b.build(0.2);
};
export const foot = (): MeshData => {
  const b = new Builder(714);
  b.use(BOOT, { vary: 0.02, snow: 0.2 }).ball(0.05, 0.045, 0.05);
  b.move(0, -SOLE.drop, SOLE.ahead, () => b.ball(0.055, SOLE.thick, SOLE.long, { detail: 2 }));
  return b.build(0.2);
};

/** The hollow a boot leaves, tint 1. */
export const print = (): MeshData => {
  const b = new Builder(719);
  b.use('#ffffff', { tint: 1, vary: 0, snow: 0 }).move(0, 0, 0.026, () => b.ball(0.046, 0.004, 0.05, { detail: 2 }));
  b.move(0, 0, -0.042, () => b.ball(0.036, 0.004, 0.032, { detail: 2 }));
  return b.build(0);
};

export const head = (): MeshData => {
  const b = new Builder(713);
  b.use('#ffffff', { tint: 2, vary: 0, snow: 0 }).move(SKULL[0], SKULL[1], SKULL[2], () => b.ball(HEAD[0], HEAD[1], HEAD[2], { detail: 3, shape: (v) => 1 + (v[1] < 0 ? 0.045 * -v[1] * Math.max(0, v[2]) : 0) }));
  for (const s of [-1, 1]) b.move(s * 0.222, 0.19, -0.005, () => b.ball(0.03, 0.042, 0.032));
  b.use('#ffd9c4', { tint: 2, vary: 0, snow: 0 }).move(0, 0.172, 0.215, () => b.ball(0.02, 0.017, 0.017));
  b.use('#ff9c8a', { tint: 2, vary: 0, snow: 0 });
  for (const s of [-1, 1]) b.move(s * 0.128, 0.142, 0.168, () => b.turn(s * 0.65, () => b.ball(0.034, 0.022, 0.012)));
  return b.build(0.15);
};

/** Points on the front of the head, a hair above the skin. */
const onFace = (x: number, y: number, lift = 0.004): Vec3 => {
  const u = x / HEAD[0];
  const v = (y - SKULL[1]) / HEAD[1];
  return [x, y, SKULL[2] + Math.sqrt(Math.max(0, 1 - u * u - v * v)) * HEAD[2] + lift];
};
export const eyes = (open: boolean): MeshData => {
  const b = new Builder(714);
  for (const s of [-1, 1]) {
    const at = onFace(s * 0.077, 0.198);
    if (open) {
      b.use('#2c1d18', { vary: 0, snow: 0 }).move(at[0], at[1], at[2] - 0.006, () => b.turn(s * 0.36, () => b.ball(0.022, 0.031, 0.012, { detail: 2 })));
      b.use('#ffffff', { vary: 0, snow: 0 }).move(at[0] + 0.007, at[1] + 0.012, at[2] + 0.005, () => b.ball(0.0075, 0.0085, 0.004));
    } else {
      b.use('#2c1d18', { vary: 0, snow: 0 }).tube([-1, -0.4, 0.4, 1].map((k) => onFace(s * 0.077 + k * 0.026, 0.192 - (1 - k * k) * 0.011)), 0.0055, 4);
    }
    b.use('#4a3226', { vary: 0, snow: 0 }).tube([-1, 0, 1].map((k) => onFace(s * 0.08 + k * 0.022, 0.25 + (1 - k * k) * 0.007 - s * k * 0.004)), 0.0055, 4);
  }
  return b.build(0);
};
export const mouth = (mood: 'smile' | 'sad' | 'talk'): MeshData => {
  const b = new Builder(715);
  b.use('#7a2f2a', { vary: 0, snow: 0 });
  if (mood === 'talk') {
    const at = onFace(0, 0.112);
    b.move(at[0], at[1], at[2] - 0.004, () => b.pitch(0.35, () => b.ball(0.026, 0.021, 0.009, { detail: 2 })));
    b.use('#ff8f86', { vary: 0, snow: 0 }).move(at[0], at[1] - 0.009, at[2] - 0.001, () => b.pitch(0.35, () => b.ball(0.016, 0.009, 0.008)));
  } else {
    const bend = mood === 'smile' ? -0.017 : 0.014;
    b.tube([-1, -0.5, 0, 0.5, 1].map((k) => onFace(k * 0.036, 0.119 + (1 - k * k) * bend + (mood === 'sad' ? -0.012 : 0))), 0.006, 4);
  }
  return b.build(0);
};
export const redNose = (): MeshData => {
  const b = new Builder(716);
  b.use('#ff5a4a', { vary: 0, snow: 0 }).move(0, 0.172, 0.22, () => b.ball(0.025, 0.021, 0.02));
  return b.build(0);
};

/** Eight ways to wear one's hair. */
export const hair = (v: number): MeshData => {
  const b = new Builder(721 + v);
  const stuff = { tint: 1 as const, vary: 0.02, snow: 0.35 };
  b.use('#ffffff', stuff);
  /** A cap over the skull, kept off the face below `brow`. */
  const cap = (grow: number, brow: number, nape: number): void => {
    b.move(SKULL[0], SKULL[1] + 0.012, SKULL[2] - 0.012, () =>
      b.ball(HEAD[0] * grow, HEAD[1] * grow, HEAD[2] * grow, {
        detail: 3,
        shape: (n) => {
          const front = n[2] > 0.12 ? (n[1] < brow + n[0] * 0.18 ? 0.84 : 1) : 1;
          const low = n[1] < nape ? 0.86 : 1;
          return Math.min(front, low) * (1 + Math.sin(Math.atan2(n[0], n[2]) * 13) * 0.012);
        },
      }),
    );
  };
  const lock = (path: Vec3[], r: number[]): void => void b.tube(path, r, 7);
  if (v === 0) {
    cap(1.08, 0.42, -0.35);
    for (let k = 0; k < 3; k++) lock([[0.02 - k * 0.03, 0.4, 0.05], [0.04 - k * 0.045, 0.45, 0.03], [0.07 - k * 0.07, 0.465, -0.01]], [0.03, 0.022, 0.003]);
  } else if (v === 1) {
    cap(1.1, 0.4, -0.95);
    for (const s of [-1, 1]) b.move(s * 0.205, 0.13, 0.02, () => b.ball(0.05, 0.12, 0.09, { detail: 2 }));
    b.move(0, 0.12, -0.13, () => b.ball(0.2, 0.13, 0.1, { detail: 2 }));
  } else if (v === 2) {
    cap(1.07, 0.45, -0.4);
    b.use('#e4572e', { snow: 0 }).move(0, 0.33, -0.2, () => b.ball(0.036));
    b.use('#ffffff', stuff);
    lock([[0, 0.33, -0.2], [0, 0.31, -0.3], [0, 0.18, -0.33], [0, 0.06, -0.29]], [0.045, 0.065, 0.055, 0.006]);
  } else if (v === 3) {
    cap(1.07, 0.46, -0.45);
    b.move(0, 0.44, -0.06, () => b.ball(0.085, 0.075, 0.085, { detail: 2, shape: (n) => 1 + Math.sin(Math.atan2(n[0], n[2]) * 6 + n[1] * 5) * 0.04 }));
  } else if (v === 4) {
    cap(1.02, 0.45, -0.5);
    for (let k = 0; k < 34; k++) {
      const y = 1 - (k / 34) * 1.35;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const a = k * 2.4;
      const z = Math.cos(a) * r;
      if (z > 0.35 && y < 0.5) continue;
      b.move(Math.sin(a) * r * 0.225, 0.22 + y * 0.21, z * 0.215 - 0.01, () => b.ball(0.056, 0.054, 0.056, { detail: 1 }));
    }
  } else if (v === 5) {
    cap(1.09, 0.4, -0.95);
    b.move(0, 0.06, -0.13, () => b.ball(0.185, 0.25, 0.09, { detail: 2 }));
    for (const s of [-1, 1]) lock([[s * 0.2, 0.28, 0.06], [s * 0.225, 0.12, 0.06], [s * 0.19, -0.06, 0.03]], [0.04, 0.045, 0.006]);
  } else if (v === 6) {
    cap(1.05, 0.44, -0.35);
    for (let k = 0; k < 12; k++) {
      const a = k * 2.4;
      const y = 0.95 - (k / 12) * 0.75;
      const r = Math.sqrt(1 - y * y);
      const n: Vec3 = [Math.sin(a) * r, y, Math.cos(a) * r];
      if (n[2] > 0.6 && y < 0.6) continue;
      lock([[n[0] * 0.19, 0.21 + n[1] * 0.18, n[2] * 0.18], [n[0] * 0.29, 0.23 + n[1] * 0.28, n[2] * 0.27 - 0.02]], [0.065, 0.004]);
    }
  } else {
    cap(1.07, 0.42, -0.5);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 5; k++) b.move(s * (0.225 + k * 0.006), 0.13 - k * 0.055, 0.03 + k * 0.012, () => b.ball(0.042 - k * 0.003, 0.036, 0.042 - k * 0.003));
      b.use('#f3c74d', { snow: 0 }).move(s * 0.25, -0.125, 0.08, () => b.ball(0.024));
      b.use('#ffffff', stuff);
    }
  }
  return b.build(0.2);
};
export const beard = (): MeshData => {
  const b = new Builder(731);
  b.use('#ffffff', { tint: 1, vary: 0.02, snow: 0 }).move(0, 0.055, 0.12, () => b.ball(0.13, 0.12, 0.1, { detail: 2, shape: (n) => 1 + Math.sin(n[0] * 14) * 0.03 - Math.max(0, n[1]) * 0.35 }));
  for (const s of [-1, 1]) b.move(s * 0.042, 0.135, 0.205, () => b.roll(s * -0.35, () => b.ball(0.046, 0.018, 0.02)));
  return b.build(0);
};

export type Hat = 'straw' | 'cap' | 'scarf' | 'bucket' | 'helmet' | 'wreath' | 'hood' | 'felt';
export const hat = (kind: Hat): MeshData => {
  const b = new Builder(741);
  if (kind === 'straw') {
    b.use(STRAW, { vary: 0.03 }).move(0, 0.325, -0.01, () => b.pitch(-0.09, () => b.lathe([[0.2, -0.012], [0.36, -0.022], [0.365, -0.008], [0.21, 0.018], [0.19, 0.1], [0.12, 0.145], [0, 0.155]], 18)));
    b.use('#c8442c', { snow: 0.3 }).move(0, 0.338, -0.01, () => b.pitch(-0.09, () => b.lathe([[0.212, 0], [0.216, 0.004], [0.208, 0.036], [0.2, 0.038]], 18)));
  } else if (kind === 'cap') {
    // Knitted by whoever wears it: the wool is the colour of their clothes.
    b.use('#ffffff', { tint: 1, vary: 0.02 }).move(0, 0.27, -0.01, () => b.lathe([[0.226, 0], [0.24, 0.006], [0.242, 0.055], [0.225, 0.062], [0.205, 0.13], [0.13, 0.205], [0, 0.23]], 16));
    b.use('#fff1da').move(0, 0.27, -0.01, () => b.lathe([[0.232, 0], [0.25, 0.008], [0.25, 0.05], [0.235, 0.058]], 16));
    b.move(0, 0.505, -0.01, () => b.ball(0.045, 0.045, 0.045, { rough: 0.08 }));
  } else if (kind === 'felt') {
    // A woodcutter's: moss-green felt pinched in front, and a feather.
    b.use('#5f7d3c', { vary: 0.02 }).move(0, 0.31, -0.015, () => b.pitch(-0.1, () => b.lathe([[0.2, 0], [0.285, -0.005], [0.3, 0.022], [0.285, 0.026], [0.215, 0.014], [0.19, 0.1], [0.12, 0.17], [0.05, 0.2], [0, 0.2]], 16)));
    b.use('#8a5a36', { snow: 0.3 }).move(0, 0.325, -0.015, () => b.pitch(-0.1, () => b.lathe([[0.213, 0], [0.216, 0.003], [0.207, 0.032], [0.2, 0.034]], 16)));
    b.use('#e9583c', { snow: 0 });
    b.blade([0.2, 0.34, -0.02], [0.3, 1, -0.75], 0.24, 0.06, [1, 0.2, 0.2], 1, 0.01, 0.03);
  } else if (kind === 'scarf') {
    b.use('#d64545', { snow: 0.1 }).move(0, -0.012, 0.004, () => b.lathe([[0.09, 0], [0.142, 0.012], [0.146, 0.05], [0.11, 0.075], [0.07, 0.07]], 14));
    b.move(0.055, -0.07, 0.13, () => b.roll(0.12, () => b.box(0.062, 0.13, 0.026, { bevel: 0.01, middle: true })));
    b.use('#fff1da').move(0.063, -0.122, 0.131, () => b.roll(0.12, () => b.box(0.064, 0.02, 0.028, { bevel: 0.006, middle: true })));
  } else if (kind === 'bucket') {
    b.use('#4d87a8', { vary: 0.02 }).move(0, 0.31, -0.01, () => b.pitch(-0.06, () => b.lathe([[0.19, 0], [0.3, -0.05], [0.305, -0.036], [0.212, 0.026], [0.185, 0.115], [0.16, 0.13], [0, 0.135]], 16)));
    b.use('#f4e4c1').move(0, 0.334, -0.01, () => b.pitch(-0.06, () => b.lathe([[0.212, 0], [0.214, 0.003], [0.206, 0.028], [0.2, 0.03]], 16)));
  } else if (kind === 'helmet') {
    b.use('#a06a3f', { vary: 0.02 }).move(0, 0.285, -0.01, () => b.lathe([[0.232, 0], [0.24, 0.05], [0.2, 0.135], [0.11, 0.185], [0, 0.195]], 14));
    b.use('#6e4527').move(0, 0.28, -0.01, () => b.lathe([[0.235, 0], [0.247, 0.004], [0.247, 0.034], [0.235, 0.038]], 14));
    b.use('#e0b24a', { snow: 0 }).move(0, 0.3, 0.235, () => b.ball(0.022, 0.022, 0.012));
  } else if (kind === 'wreath') {
    b.move(0, 0.33, -0.01, () =>
      b.pitch(-0.1, () => {
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          b.use(k % 2 ? '#6ea64a' : ['#ff8fb0', '#ffe066', '#ffffff', '#ff8a5c'][(k / 2) % 4]).move(Math.sin(a) * 0.212, 0, Math.cos(a) * 0.205, () => b.ball(0.034, 0.028, 0.034, { detail: 1 }));
        }
      }),
    );
  } else {
    b.use('#f1e6cf', { vary: 0.02 }).move(0, 0.21, -0.02, () => b.ball(0.262, 0.262, 0.25, { detail: 3, shape: (n) => (n[2] > 0.35 && n[1] < 0.62 ? 0.8 : 1 + Math.max(0, -n[2]) * Math.max(0, n[1]) * 0.22) }));
    b.use('#d9a441').move(0, 0.21, 0.09, () => b.tube(Array.from({ length: 13 }, (_, k) => { const a = -0.62 + (k / 12) * (Math.PI + 1.24); return [Math.cos(a) * 0.226, Math.sin(a) * 0.225, 0] as Vec3; }), 0.014, 5));
  }
  return b.build(0.25);
};

// ------------------------------------------------------- in their hands

export type Tool = 'hammer' | 'axe' | 'pick' | 'hoe' | 'rod' | 'cane' | 'basket' | 'broom' | 'pail';
/** Held at the origin, the handle along +y, what strikes towards +z. */
export const tool = (kind: Tool): MeshData => {
  const b = new Builder(751);
  if (kind === 'cane') {
    b.use('#8a5f3c').tube([[0, -0.2, 0], [0, 0.14, 0], [0, 0.17, 0.03], [0, 0.15, 0.06]], 0.013, 5);
    return b.build(0);
  }
  if (kind === 'broom') {
    // Held in the middle of the handle, a bundle of twigs at the bottom.
    b.use(WOOD_PALE).tube([[0, -0.3, 0], [0, 0.22, 0]], [0.013, 0.012], 6);
    b.use('#a9804a', { vary: 0.08 }).move(0, -0.46, 0, () => b.lathe([[0, 0], [0.075, 0.004], [0.06, 0.08], [0.03, 0.17], [0, 0.18]], 10, {}));
    b.use('#c8442c').move(0, -0.325, 0, () => b.lathe([[0.034, 0], [0.038, 0.012], [0.033, 0.026]], 10));
    return b.build(0.2);
  }
  if (kind === 'pail') {
    b.use('#9a6b42', { vary: 0.05 }).move(0, -0.17, 0, () => b.lathe([[0.058, 0], [0.078, 0.004], [0.094, 0.12], [0.086, 0.12], [0.08, 0.09]], 10));
    b.use('#6fb7d6', { vary: 0, snow: 0 }).move(0, -0.083, 0, () => b.lathe([[0.084, 0], [0, 0.002]], 10));
    b.use('#6e4527').move(0, -0.11, 0, () => b.lathe([[0.089, 0], [0.096, 0.004], [0.095, 0.02]], 10));
    b.tube([[-0.088, -0.055, 0], [-0.055, 0.02, 0], [0.055, 0.02, 0], [0.088, -0.055, 0]], 0.008, 5);
    return b.build(0.2);
  }
  if (kind === 'basket') {
    b.use('#c49a5c', { vary: 0.04 }).move(0, -0.13, 0, () => b.lathe([[0.055, 0], [0.085, 0.05], [0.088, 0.08], [0.076, 0.08], [0, 0.05]], 10));
    b.tube([[-0.082, -0.05, 0], [-0.05, 0.03, 0], [0.05, 0.03, 0], [0.082, -0.05, 0]], 0.009, 5);
    for (let k = 0; k < 6; k++) b.use('#d8344a').move(Math.cos(k) * 0.04, -0.055, Math.sin(k) * 0.04, () => b.ball(0.02, 0.02, 0.02, { detail: 0 }));
    return b.build(0.2);
  }
  if (kind === 'rod') {
    b.use('#b98a52').tube([[0, -0.08, 0], [0, 0.3, 0.16], [0, 0.62, 0.42], [0, 0.74, 0.62]], [0.013, 0.01, 0.007, 0.004], 5);
    return b.build(0);
  }
  const long = kind === 'hoe' ? 0.52 : kind === 'pick' ? 0.42 : kind === 'axe' ? 0.36 : 0.26;
  b.use(WOOD_PALE).tube([[0, -0.07, 0], [0, long, 0]], [0.015, 0.013], 6);
  b.use('#c3cad1', { snow: 0 });
  b.move(0, long - 0.015, 0, () => {
    if (kind === 'hammer') {
      b.use('#8b939b').box(0.05, 0.06, 0.12, { bevel: 0.01, middle: true });
    } else if (kind === 'axe') {
      b.turn(-Math.PI / 2, () => b.slab([[-0.02, 0.028], [-0.02, -0.032], [0.05, -0.05], [0.09, -0.07], [0.1, 0.005], [0.085, 0.062], [0.05, 0.034]], 0.022));
      b.use('#7d858d').box(0.034, 0.066, 0.045, { bevel: 0.006, middle: true });
    } else if (kind === 'pick') {
      b.use('#8b939b').tube([[0, -0.05, 0.17], [0, 0.005, 0.09], [0, 0.02, 0], [0, 0.005, -0.09], [0, -0.05, -0.17]], [0.004, 0.018, 0.024, 0.018, 0.004], 6);
    } else {
      b.use('#8b939b').move(0, -0.03, 0.05, () => b.pitch(0.4, () => b.box(0.1, 0.012, 0.1, { bevel: 0.003, middle: true })));
    }
  });
  return b.build(0);
};
export const carried = (res: 'food' | 'wood' | 'stone'): MeshData => {
  const b = new Builder(761);
  if (res === 'wood') {
    for (const [x, y] of [[-0.045, 0.045], [0.045, 0.045], [0, 0.118]] as const) {
      b.move(x, y, 0, () =>
        b.roll(Math.PI / 2, () => {
          b.use('#8f6745', { vary: 0.08 }).move(0, -0.2, 0, () => b.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, x], () => b.cylinder(0.043, 0.041, 0.4, 8)));
          b.use('#e6c08e').move(0, 0.201, 0, () => b.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, x], () => b.lathe([[0.037, 0], [0, 0.001]], 8)));
        }),
      );
    }
  } else if (res === 'stone') {
    b.use('#a8a39b').move(0, 0.085, 0, () => b.ball(0.125, 0.095, 0.105, { flat: true, rough: 0.1 }));
    b.use('#bdb8b0').move(0.05, 0.17, 0.01, () => b.ball(0.06, 0.05, 0.055, { flat: true, rough: 0.12 }));
  } else {
    b.use('#c49a5c', { vary: 0.03 }).lathe([[0.09, 0], [0.135, 0.07], [0.14, 0.1], [0.12, 0.1], [0, 0.07]], 12);
    b.use('#93693a').move(0, 0.085, 0, () => b.lathe([[0.138, 0], [0.148, 0.008], [0.14, 0.02]], 12));
    for (let k = 0; k < 10; k++) b.use(['#d8344a', '#f0a53a', '#c9356e'][k % 3], { vary: 0.08 }).move(Math.cos(k * 0.7) * (k ? 0.075 : 0), 0.115 + (k ? 0 : 0.035), Math.sin(k * 0.7) * (k ? 0.075 : 0), () => b.ball(0.042, 0.039, 0.042));
  }
  return b.build(0.3);
};
/** What they make for each other, held in front of the chest: big enough to be told apart from above. */
export type Held = 'flowers' | 'shells' | 'doll' | 'stick' | 'blade' | 'weave' | 'bowl' | 'cloth' | 'slab' | 'jar' | 'cart';
export const held = (kind: Held): MeshData => {
  const b = new Builder(765);
  const still = { vary: 0.03, snow: 0 };
  const ring = (n: number, r: number, draw: (k: number) => void): void => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      b.move(Math.sin(a) * r, 0.02, Math.cos(a) * r, () => draw(k));
    }
  };
  if (kind === 'flowers') {
    b.use('#6ea64a', still);
    ring(12, 0.1, () => b.ball(0.026, 0.02, 0.026, { detail: 1 }));
    ring(6, 0.104, (k) => b.use(['#ff8fb0', '#ffe066', '#ffffff', '#ff8a5c', '#b48ae0', '#ffe066'][k], still).move(0, 0.018, 0, () => b.ball(0.034, 0.024, 0.034, { detail: 1 })));
  } else if (kind === 'shells') {
    b.use('#8a6a4a', still);
    ring(14, 0.095, () => b.ball(0.01, 0.01, 0.01, { detail: 0 }));
    ring(7, 0.098, (k) => b.use(k % 2 ? '#fff1e0' : '#f6b8a6', still).ball(0.03, 0.022, 0.024, { detail: 1 }));
  } else if (kind === 'doll') {
    b.use('#b98a52', still).tube([[0, -0.02, 0], [0, 0.11, 0]], 0.022, 6);
    b.tube([[-0.075, 0.07, 0], [0.075, 0.07, 0]], 0.012, 5);
    for (const s of [-1, 1]) b.tube([[0, 0, 0], [s * 0.04, -0.07, 0]], 0.012, 5);
    b.use('#f1dcae', still).move(0, 0.145, 0, () => b.ball(0.042));
    b.use('#c8442c', still).move(0, 0.03, 0, () => b.lathe([[0.05, -0.03], [0.026, 0.055], [0, 0.056]], 8));
  } else if (kind === 'stick') {
    b.use('#efe3c6', still).roll(Math.PI / 2, () => b.tube([[0, -0.12, 0], [0, 0.12, 0]], [0.017, 0.02], 7));
    b.use('#6e4527', still);
    for (const x of [-0.05, 0, 0.05]) b.move(x, 0.017, 0, () => b.ball(0.008, 0.006, 0.008, { detail: 0 }));
  } else if (kind === 'blade') {
    b.use('#8a5f3c', still).roll(Math.PI / 2, () => b.tube([[0, -0.11, 0], [0, 0, 0]], 0.016, 6));
    b.use('#c3cad1', still).turn(Math.PI / 2, () => b.slab([[0, -0.03], [0.12, 0], [0.02, 0.032]], 0.016));
  } else if (kind === 'weave') {
    b.use('#c49a5c', { ...still, vary: 0.06 }).move(0, -0.03, 0, () => b.lathe([[0.06, 0], [0.095, 0.04], [0.1, 0.085], [0.088, 0.085], [0, 0.03]], 12));
    b.use('#93693a', still).move(0, 0.045, 0, () => b.lathe([[0.098, 0], [0.108, 0.006], [0.1, 0.018]], 12));
  } else if (kind === 'bowl') {
    b.use('#b5673f', still).move(0, -0.03, 0, () => b.lathe([[0.04, 0], [0.08, 0.03], [0.1, 0.075], [0.09, 0.075], [0.08, 0.055]], 12));
    b.use('#e0a24c', still).move(0, 0.028, 0, () => b.lathe([[0.084, 0], [0, 0.014]], 12));
    b.use('#6ea64a', still).move(0.03, 0.042, 0.01, () => b.ball(0.014, 0.006, 0.014, { detail: 0 }));
  } else if (kind === 'cloth') {
    b.use('#ffffff', { tint: 1, vary: 0.03, snow: 0 }).box(0.2, 0.035, 0.15, { bevel: 0.012 });
    b.move(0.01, 0.034, 0, () => b.box(0.18, 0.035, 0.14, { bevel: 0.012 }));
    b.use('#f3c74d', still).move(0.02, 0.071, 0.02, () => b.ball(0.03, 0.006, 0.03, { detail: 1 }));
  } else if (kind === 'slab') {
    b.use('#d9b98c', still).pitch(0.7, () => b.box(0.17, 0.028, 0.13, { bevel: 0.014, middle: true }));
    b.use('#8a4a34', still).pitch(0.7, () => {
      for (const [x, z, w] of [[-0.03, -0.03, 0.07], [0.02, 0, 0.09], [-0.02, 0.03, 0.08]] as const) b.move(x, 0.016, z, () => b.box(w, 0.006, 0.012, { middle: true }));
    });
  } else if (kind === 'jar') {
    b.use('#c06f42', still).move(0, -0.05, 0, () => b.lathe([[0.045, 0], [0.09, 0.05], [0.088, 0.1], [0.05, 0.14], [0.058, 0.165], [0.046, 0.165], [0, 0.14]], 12));
    b.use('#f6e6c8', still).move(0, 0.022, 0, () => b.lathe([[0.091, 0], [0.0935, 0.004], [0.0915, 0.018]], 12));
  } else {
    b.use('#c49a5c', still).box(0.16, 0.03, 0.1, { bevel: 0.006 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.use('#7a5236', still).move(x * 0.055, 0, z * 0.058, () => b.pitch(Math.PI / 2, () => b.cylinder(0.032, 0.032, 0.014, 9)));
  }
  return b.build(0.2);
};
/** A stick over the shoulder and a cloth tied at its end (tint 1): someone is leaving. */
export const bundle = (): MeshData => {
  const b = new Builder(771);
  b.use(WOOD_DARK).tube([[0, -0.1, 0.18], [0, 0.17, -0.26]], 0.013, 5);
  b.use('#ffffff', { tint: 1, vary: 0.02 }).move(0, 0.115, -0.27, () => b.ball(0.095, 0.085, 0.095, { detail: 2 }));
  for (const s of [-1, 1]) b.move(s * 0.035, 0.205, -0.26, () => b.roll(-s * 0.7, () => b.ball(0.016, 0.045, 0.022)));
  return b.build(0.2);
};
