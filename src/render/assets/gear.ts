import type { ToolId } from '../../sim/tools';
import type { Vec3 } from '../engine/math';
import { Builder, type MeshData } from '../engine/mesh';
import { WOOD, WOOD_DARK, WOOD_PALE } from './homes';

/**
 * The tools themselves, in the unit of whoever holds them: a grown-up is one
 * tall. Three were already in their hands before this file (`people.tool`).
 */

/**
 * How each one is held.
 * swing: by the end of the handle, along +y, what strikes towards +z.
 * pole: by the middle, the working end down.
 * held: in front of the chest, or on the lap of whoever sits.
 * ground: it stands there, and one works in front of it.
 * shoulder: across the shoulders.
 */
export type Way = 'swing' | 'pole' | 'held' | 'ground' | 'shoulder';
export type GearId = Exclude<ToolId, 'basket' | 'axe' | 'hoe'>;
export const WAY: Record<GearId, Way> = {
  digger: 'swing', pick: 'swing', wedge: 'swing', adze: 'swing', sickle: 'swing', winnow: 'swing',
  paddle: 'pole',
  rope: 'held', scraper: 'held', lamp: 'held', needle: 'held', drill: 'held', hooks: 'held', net: 'held', drum: 'held', spindle: 'held', plumb: 'held', scale: 'held', bronze: 'held', stylus: 'held',
  sledge: 'ground', pestle: 'ground', packframe: 'ground', trap: 'ground', pot: 'ground', shaduf: 'ground', mold: 'ground', gnomon: 'ground', potwheel: 'ground', bellows: 'ground',
  yoke: 'shoulder',
};
export const GEAR_IDS = Object.keys(WAY) as GearId[];
export const isGear = (id: ToolId): id is GearId => id in WAY;

const STILL = { vary: 0.03, snow: 0 };
const ROPE = '#d8bf8e';
const FLINT = '#5f6872';
const BONE = '#efe3c6';
const BRONZE = '#d08a3c';

const at = (b: Builder, x: number, y: number, z: number, draw: () => void): void => void b.move(x, y, z, draw);
const ball = (b: Builder, color: string, x: number, y: number, z: number, r: number, squash = 1): void => {
  b.use(color, STILL).move(x, y, z, () => b.ball(r, r * squash, r, { detail: 1 }));
};
const stick = (b: Builder, color: string, path: Vec3[], r: number | number[], around = 6): void => {
  b.use(color, { vary: 0.05, snow: 0.2 }).tube(path, r, around);
};
const plank = (b: Builder, color: string, x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0.006): void => {
  b.use(color, { vary: 0.05, snow: 0.2 }).move(x, y, z, () => b.box(w, h, d, { bevel, middle: true }));
};
/** A loop of points around an axis, closed. */
const ring = (n: number, r: number, point: (c: number, s: number) => Vec3): Vec3[] => Array.from({ length: n + 1 }, (_, k) => point(Math.cos((k / n) * 6.2832) * r, Math.sin((k / n) * 6.2832) * r));
const wrap = (b: Builder, y: number, r: number, color = ROPE): void => {
  b.use(color, STILL).move(0, y, 0, () => b.lathe([[r, 0], [r + 0.005, 0.008], [r + 0.005, 0.03], [r, 0.038]], 8));
};

const DRAW: Record<GearId, (b: Builder) => void> = {
  // ------------------------------------------------------- by the handle

  digger(b) {
    stick(b, WOOD_PALE, [[0, -0.1, 0], [0, 0.2, 0.006], [0, 0.44, 0]], [0.017, 0.02, 0.019]);
    b.use('#3a2a22', STILL).tube([[0, 0.43, 0], [0, 0.56, 0.012]], [0.02, 0.003], 6);
    wrap(b, 0.0, 0.021, '#e4572e');
    at(b, 0, 0.12, 0, () => b.use('#a89f92', STILL).lathe([[0.02, 0], [0.05, 0.008], [0.055, 0.03], [0.045, 0.05], [0.02, 0.055]], 9));
  },
  pick(b) {
    // An antler: the beam is the handle, the brow tine does the work.
    stick(b, '#c9ab7f', [[0, -0.08, 0], [0, 0.12, 0.01], [0, 0.3, 0], [0, 0.42, -0.05], [0, 0.5, -0.13]], [0.02, 0.022, 0.026, 0.022, 0.006], 7);
    stick(b, '#e3cda4', [[0, 0.3, 0], [0, 0.34, 0.09], [0, 0.3, 0.19], [0, 0.24, 0.25]], [0.024, 0.02, 0.014, 0.004], 7);
    stick(b, '#e3cda4', [[0, 0.41, -0.045], [0, 0.49, 0.01]], [0.018, 0.004], 6);
    wrap(b, 0.0, 0.022, '#a5714b');
  },
  wedge(b) {
    stick(b, WOOD_PALE, [[0, -0.07, 0], [0, 0.27, 0]], [0.015, 0.014]);
    at(b, 0, 0.29, 0, () =>
      b.pitch(Math.PI / 2, () => {
        b.use('#8a5f3c', { vary: 0.06, snow: 0.2 }).move(0, -0.1, 0, () => b.lathe([[0.055, 0], [0.066, 0.02], [0.066, 0.18], [0.055, 0.2], [0, 0.2]], 10, { smooth: false }));
        for (const y of [-0.075, 0.05]) b.use(ROPE, STILL).move(0, y, 0, () => b.lathe([[0.066, 0], [0.071, 0.005], [0.071, 0.02], [0.066, 0.025]], 10));
      }),
    );
  },
  adze(b) {
    stick(b, WOOD_PALE, [[0, -0.08, 0], [0, 0.16, 0], [0, 0.31, -0.02], [0, 0.35, 0.03]], [0.015, 0.015, 0.018, 0.02]);
    at(b, 0, 0.35, 0.05, () => b.pitch(0.55, () => { b.use('#4fa98a', STILL).box(0.075, 0.024, 0.16, { bevel: 0.008, middle: true }); }));
    b.use(ROPE, STILL);
    for (const z of [0.02, 0.045]) at(b, 0, 0.352, z, () => b.pitch(Math.PI / 2 + 0.55, () => b.move(0, -0.01, 0, () => b.lathe([[0.03, 0], [0.036, 0.005], [0.036, 0.013], [0.03, 0.018]], 8))));
  },
  sickle(b) {
    stick(b, WOOD, [[0, -0.07, 0], [0, 0.07, 0], [0, 0.17, 0.02], [0, 0.26, 0.085], [0, 0.28, 0.18], [0, 0.23, 0.255]], [0.018, 0.017, 0.016, 0.015, 0.012, 0.005], 6);
    // Flint teeth on the inside of the curve, bright with the grass they have cut.
    for (const [y, z, a] of [[0.17, 0.05, -0.9], [0.215, 0.09, -0.5], [0.235, 0.14, 0.0], [0.215, 0.19, 0.6]] as const) at(b, 0, y, z, () => b.pitch(a, () => b.use('#dfe6ea', STILL).box(0.01, 0.03, 0.05, { bevel: 0.002, middle: true })));
    wrap(b, -0.02, 0.02, '#e8a93a');
  },
  winnow(b) {
    stick(b, WOOD_PALE, [[0, -0.12, 0], [0, 0.34, 0]], [0.014, 0.014]);
    for (const s of [-1, 0, 1]) stick(b, WOOD, [[0, 0.32, 0], [s * 0.055, 0.4, 0.01], [s * 0.075, 0.5, 0.035], [s * 0.08, 0.57, 0.075]], [0.014, 0.012, 0.01, 0.005], 5);
    wrap(b, 0.31, 0.017);
  },
  paddle(b) {
    stick(b, WOOD_PALE, [[0, 0.3, 0], [0, -0.28, 0]], [0.013, 0.014]);
    stick(b, WOOD, [[-0.045, 0.31, 0], [0.045, 0.31, 0]], 0.014);
    at(b, 0, -0.4, 0, () => {
      b.use('#c08a52', STILL).slab([[-0.02, 0.15], [-0.062, 0.05], [-0.066, -0.08], [-0.035, -0.16], [0.035, -0.16], [0.066, -0.08], [0.062, 0.05], [0.02, 0.15]], 0.018);
      b.use('#4f86c6', STILL).move(0, -0.06, 0, () => b.box(0.134, 0.035, 0.022, { bevel: 0.003, middle: true }));
      b.use('#f6e6c8', STILL).move(0, -0.015, 0, () => b.box(0.13, 0.016, 0.022, { bevel: 0.003, middle: true }));
    });
  },

  // --------------------------------------------------------- in the hands

  rope(b) {
    for (let k = 0; k < 5; k++) b.use(k % 2 ? '#e3cc9c' : ROPE, { vary: 0.05, snow: 0 }).tube(ring(16, 0.1 - (k % 2) * 0.01, (c, s) => [c, s * 0.8 + 0.01, -0.03 + k * 0.016]), 0.014, 5);
    b.use('#e4572e', STILL).move(0, -0.075, 0, () => b.box(0.05, 0.045, 0.1, { bevel: 0.01, middle: true }));
    stick(b, ROPE, [[0.02, -0.08, 0.03], [0.05, -0.14, 0.05], [0.03, -0.21, 0.05]], 0.013, 5);
  },
  scraper(b) {
    stick(b, WOOD_PALE, [[-0.14, 0, 0], [0.0, 0.006, 0]], [0.018, 0.02]);
    b.use(FLINT, STILL).pitch(-Math.PI / 2, () => b.move(0.06, 0, -0.006, () => b.slab([[-0.075, -0.03], [0.0, -0.055], [0.06, -0.045], [0.085, 0], [0.06, 0.045], [0.0, 0.055], [-0.075, 0.03]], 0.02)));
    b.use('#aeb8c0', STILL).pitch(-Math.PI / 2, () => b.move(0.062, 0, 0.006, () => b.slab([[-0.03, -0.02], [0.03, -0.028], [0.05, 0], [0.03, 0.028], [-0.03, 0.02]], 0.012)));
    at(b, -0.01, 0.003, 0, () => b.roll(Math.PI / 2, () => wrap(b, -0.02, 0.022, '#a5714b')));
  },
  lamp(b) {
    b.use('#c98a7a', STILL).move(0, -0.03, 0, () => b.lathe([[0.045, 0], [0.09, 0.02], [0.1, 0.05], [0.082, 0.052], [0.07, 0.035], [0, 0.03]], 13));
    stick(b, '#c98a7a', [[0.08, 0.0, 0], [0.2, 0.01, 0]], [0.026, 0.02]);
    b.use('#f3dfae', STILL).move(0, 0.004, 0, () => b.lathe([[0.074, 0], [0, 0.006]], 12));
    b.use('#ffc04a', { glow: 2, snow: 0 }).move(-0.03, 0.055, 0, () => b.ball(0.024, 0.05, 0.024, { detail: 1 }));
    b.use('#fff3c4', { glow: 2, snow: 0 }).move(-0.03, 0.04, 0, () => b.ball(0.013, 0.024, 0.013, { detail: 1 }));
  },
  needle(b) {
    // Bigger than life, or nobody would believe it.
    stick(b, BONE, [[-0.15, -0.02, 0.02], [0, 0.02, 0.02], [0.1, 0.046, 0.02]], [0.002, 0.009, 0.013], 6);
    b.use(BONE, STILL).move(0.125, 0.053, 0.02, () => b.tube(ring(9, 0.02, (c, s) => [c * 1.3, s, 0]), 0.007, 4));
    b.use('#e4572e', STILL).tube([[0.125, 0.053, 0.02], [0.17, -0.01, 0.03], [0.1, -0.06, 0.03], [0.02, -0.045, 0.04], [-0.03, -0.08, 0.03]], 0.006, 4);
    b.use('#f3c74d', STILL).move(-0.06, -0.055, 0, () => b.box(0.13, 0.03, 0.11, { bevel: 0.012, middle: true }));
  },
  drill(b) {
    stick(b, WOOD_PALE, [[0, -0.12, 0], [0, 0.15, 0]], 0.012);
    b.use(FLINT, STILL).tube([[0, -0.11, 0], [0, -0.17, 0]], [0.013, 0.002], 5);
    b.use('#a89f92', STILL).move(0, 0.15, 0, () => b.ball(0.035, 0.024, 0.035, { detail: 1 }));
    // The bow that makes it turn.
    stick(b, '#8a5f3c', [[-0.16, 0.0, 0.03], [-0.08, 0.045, 0.045], [0.05, 0.045, 0.045], [0.16, -0.0, 0.03]], [0.01, 0.013, 0.013, 0.01], 5);
    b.use(BONE, STILL).tube([[-0.16, 0, 0.03], [0, -0.004, 0.014], [0.16, 0, 0.03]], 0.005, 4);
    for (const y of [-0.012, 0.0, 0.012]) b.use(BONE, STILL).move(0, y - 0.004, 0, () => b.lathe([[0.012, 0], [0.018, 0.004], [0.012, 0.008]], 7));
  },
  hooks(b) {
    for (const [x, c, s] of [[-0.09, '#f6b8a6', 1], [0, BONE, 1.25], [0.09, '#cfe3e0', 0.95]] as const) {
      stick(b, c, [[x, 0.05 * s, 0], [x, -0.03 * s, 0], [x + 0.018, -0.065 * s, 0], [x + 0.045, -0.05 * s, 0], [x + 0.048, -0.015 * s, 0]], [0.008, 0.011, 0.012, 0.009, 0.002], 6);
      b.use(ROPE, STILL).tube([[x, 0.045 * s, 0], [x * 0.5, 0.11, 0]], 0.005, 4);
    }
    stick(b, WOOD, [[-0.1, 0.11, 0], [0.1, 0.11, 0]], 0.012);
  },
  net(b) {
    const v = (x: number, y: number): Vec3 => [x * (1 - y * 0.35), -0.02 - y * 0.24, 0.02 + Math.sin(y * 2.4) * 0.05 + Math.cos(x * 9) * 0.012];
    b.use('#e9dcc0', STILL);
    for (let k = -3; k <= 3; k++) {
      b.tube([v(k * 0.055, 0), v(k * 0.055 + 0.03, 0.33), v(k * 0.055 - 0.0, 0.66), v(k * 0.055 + 0.03, 1)], 0.005, 3);
      b.tube([v(k * 0.055, 0), v(k * 0.055 - 0.03, 0.33), v(k * 0.055 + 0.0, 0.66), v(k * 0.055 - 0.03, 1)], 0.005, 3);
    }
    b.use(ROPE, STILL).tube([v(-0.2, 0), v(-0.07, 0), v(0.07, 0), v(0.2, 0)], 0.011, 5);
    for (let k = 0; k < 5; k++) ball(b, k % 2 ? '#e4572e' : '#f3c74d', -0.16 + k * 0.08, -0.012, 0.03, 0.018);
    for (let k = 0; k < 5; k++) { const p = v(-0.16 + k * 0.08, 1); ball(b, '#8d8f94', p[0], p[1], p[2], 0.015); }
  },
  drum(b) {
    at(b, 0, -0.11, 0, () => {
      b.use('#a24a30', STILL).lathe([[0.08, 0], [0.105, 0.05], [0.12, 0.17], [0.112, 0.18]], 13);
      b.use('#f1dcae', STILL).move(0, 0.178, 0, () => b.lathe([[0.122, -0.022], [0.124, 0], [0.112, 0.008], [0, 0.012]], 13));
      b.use('#f3c74d', STILL).move(0, 0.06, 0, () => b.lathe([[0.107, 0], [0.112, 0.004], [0.115, 0.03], [0.109, 0.034]], 13));
      b.use(BONE, STILL);
      for (let k = 0; k < 8; k++) b.turn((k / 8) * 6.283, () => b.tube([[-0.02, 0.155, 0.12], [0, 0.03, 0.098], [0.02, 0.155, 0.12]], 0.005, 3));
    });
  },
  spindle(b) {
    stick(b, WOOD_PALE, [[0, -0.16, 0], [0, 0.13, 0]], [0.006, 0.009]);
    b.use('#c06f42', STILL).move(0, -0.115, 0, () => b.lathe([[0.012, 0], [0.05, 0.006], [0.052, 0.02], [0.012, 0.028]], 11));
    b.use('#f6efe0', STILL).move(0, -0.08, 0, () => b.lathe([[0.012, 0], [0.04, 0.035], [0.034, 0.09], [0.01, 0.13]], 9));
    b.use('#f6efe0', STILL).tube([[0, 0.12, 0], [0.05, 0.16, 0.01], [0.1, 0.12, 0]], 0.005, 4);
    ball(b, '#ffffff', 0.12, 0.1, 0, 0.05, 1.15);
    ball(b, '#f6efe0', 0.1, 0.065, 0.02, 0.035, 1);
  },
  plumb(b) {
    stick(b, WOOD, [[-0.06, 0.12, 0], [0.06, 0.12, 0]], 0.013);
    b.use(ROPE, STILL).tube([[0, 0.12, 0], [0, -0.13, 0]], 0.006, 4);
    b.use('#8d8f94', STILL).move(0, -0.21, 0, () => b.lathe([[0, 0], [0.034, 0.045], [0.036, 0.075], [0.012, 0.1], [0, 0.1]], 10));
    b.use('#e4572e', STILL).move(0, -0.15, 0, () => b.lathe([[0.037, 0], [0.04, 0.003], [0.037, 0.014]], 10));
  },
  scale(b) {
    stick(b, WOOD, [[-0.15, 0.06, 0], [0, 0.075, 0], [0.15, 0.09, 0]], [0.008, 0.013, 0.008]);
    b.use(ROPE, STILL).tube([[0, 0.075, 0], [0, 0.14, 0]], 0.007, 4);
    for (const s of [-1, 1]) {
      const top = 0.075 + s * 0.015;
      b.use(ROPE, STILL);
      for (const q of [-1, 0, 1]) b.tube([[s * 0.145, top, 0], [s * 0.145 + q * 0.045, top - 0.12, q ? 0.02 : -0.045]], 0.004, 3);
      b.use(BRONZE, STILL).move(s * 0.145, top - 0.145, 0, () => b.lathe([[0.02, 0], [0.055, 0.018], [0.058, 0.026], [0.05, 0.026], [0, 0.012]], 11));
      ball(b, s < 0 ? '#e8c65a' : '#8d8f94', s * 0.145, top - 0.112, 0, 0.028, 0.75);
    }
  },
  bronze(b) {
    // A saw: a long toothed blade, warm as honey.
    b.use(BRONZE, { vary: 0.02, snow: 0 }).move(0.05, 0, 0.0, () => b.slab([[-0.13, 0.03], [-0.13, -0.025], ...Array.from({ length: 9 }, (_, k) => [-0.115 + k * 0.032, k % 2 ? -0.045 : -0.028] as const), [0.18, -0.012], [0.18, 0.02]], 0.012));
    b.use('#8a5a38', STILL).move(-0.13, 0.002, 0, () => b.box(0.11, 0.055, 0.032, { bevel: 0.014, middle: true }));
    for (const x of [-0.155, -0.105]) ball(b, '#f3dfae', x, 0.002, 0.016, 0.009, 1);
  },
  stylus(b) {
    b.use('#d9b98c', STILL).pitch(0.75, () => b.box(0.2, 0.032, 0.15, { bevel: 0.016, middle: true }));
    b.pitch(0.75, () => {
      b.use('#8a4a34', STILL);
      for (let r = 0; r < 4; r++) for (let k = 0; k < 5 - (r === 3 ? 2 : 0); k++) at(b, -0.066 + k * 0.032, 0.018, -0.045 + r * 0.03, () => b.turn(((k * 5 + r * 3) % 4) * 0.6, () => b.slab([[-0.01, 0], [0.008, 0.006], [0.008, -0.006]], 0.004)));
    });
    stick(b, '#7fae52', [[0.05, 0.02, 0.04], [0.13, 0.15, 0.03]], [0.004, 0.011]);
  },

  // ------------------------------------------------------- on the ground

  sledge(b) {
    for (const s of [-1, 1]) {
      stick(b, '#a5714b', [[s * 0.14, 0.03, -0.32], [s * 0.14, 0.02, 0.2], [s * 0.14, 0.07, 0.31], [s * 0.14, 0.17, 0.34]], [0.018, 0.02, 0.018, 0.012]);
      for (const z of [-0.22, 0.0, 0.2]) stick(b, WOOD_DARK, [[s * 0.14, 0.03, z], [s * 0.13, 0.12, z]], 0.012, 5);
    }
    for (let k = 0; k < 7; k++) plank(b, k % 2 ? WOOD_PALE : WOOD, 0, 0.13, -0.27 + k * 0.085, 0.33, 0.022, 0.07);
    for (const [x, z, r] of [[-0.06, -0.12, 0.09], [0.07, -0.02, 0.08], [0.0, 0.09, 0.075]] as const) b.use('#a8a39b', { vary: 0.08, snow: 0.6 }).move(x, 0.19, z, () => b.ball(r, r * 0.8, r, { flat: true, rough: 0.1 }));
    b.use(ROPE, STILL).tube([[-0.14, 0.15, 0.34], [0, 0.2, 0.5], [0.14, 0.15, 0.34]], 0.01, 4);
  },
  pestle(b) {
    b.use('#a39c92', { vary: 0.05, snow: 0.3 }).lathe([[0.09, 0], [0.11, 0.02], [0.13, 0.15], [0.105, 0.155], [0.07, 0.09], [0, 0.075]], 13, { rough: 0.02 });
    b.use('#8fbf5a', STILL).move(0, 0.1, 0, () => b.lathe([[0.075, 0], [0, 0.012]], 10));
    stick(b, '#c4bdb2', [[0.0, 0.1, 0], [0.05, 0.33, -0.03]], [0.032, 0.022], 8);
  },
  packframe(b) {
    for (const s of [-1, 1]) stick(b, WOOD, [[s * 0.11, 0, 0.02], [s * 0.1, 0.42, -0.02]], [0.014, 0.012]);
    for (let k = 0; k < 5; k++) stick(b, WOOD_PALE, [[-0.12, 0.08 + k * 0.08, 0.012 - k * 0.007], [0.12, 0.08 + k * 0.08, 0.012 - k * 0.007]], 0.009, 5);
    b.use('#c49a5c', { vary: 0.05, snow: 0.3 }).move(0, 0.03, 0.09, () => b.lathe([[0.08, 0], [0.1, 0.05], [0.12, 0.26], [0.105, 0.26], [0, 0.2]], 11));
    b.use('#e4572e', { vary: 0.03, snow: 0.3 }).move(0, 0.27, 0.09, () => b.ball(0.1, 0.07, 0.1, { detail: 1 }));
    for (const s of [-1, 1]) b.use('#8d5f41', STILL).tube([[s * 0.06, 0.36, -0.02], [s * 0.075, 0.28, -0.1], [s * 0.08, 0.12, -0.01]], 0.013, 5);
    b.use('#4f86c6', { vary: 0.03, snow: 0.3 }).move(0, 0.4, 0.04, () => b.roll(Math.PI / 2, () => b.move(0, -0.13, 0, () => b.cylinder(0.05, 0.05, 0.26, 10))));
  },
  trap(b) {
    // A basket fish walk into and never out of.
    at(b, 0, 0.12, -0.24, () =>
      b.pitch(Math.PI / 2, () => {
        const profile: Array<[number, number]> = [[0.02, 0], [0.09, 0.08], [0.115, 0.22], [0.1, 0.36], [0.125, 0.44]];
        for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283; stick(b, k % 2 ? '#c49a5c' : '#b0843f', profile.map(([r, y]) => [Math.cos(a) * r, y, Math.sin(a) * r] as Vec3), 0.007, 4); }
        for (const [r, y] of profile) stick(b, '#93693a', ring(12, r, (c, s) => [c, y, s]), 0.009, 4);
      }),
    );
    b.use('#8fb8d0', STILL).move(0.01, 0.1, -0.02, () => b.ball(0.035, 0.03, 0.08, { detail: 1 }));
  },
  pot(b) {
    for (let k = 0; k < 3; k++) { const a = k * 2.09 + 0.5; b.use('#8f8b84', { vary: 0.08, snow: 0.3 }).move(Math.cos(a) * 0.1, 0.035, Math.sin(a) * 0.1, () => b.ball(0.05, 0.045, 0.05, { flat: true, rough: 0.1 })); }
    ball(b, '#ff8a2e', 0, 0.02, 0, 0.05, 0.5);
    b.use('#b5583a', STILL).move(0, 0.06, 0, () => b.lathe([[0.07, 0], [0.15, 0.07], [0.155, 0.13], [0.115, 0.19], [0.13, 0.215], [0.112, 0.215], [0.1, 0.18]], 14));
    b.use('#f1dcb4', STILL).move(0, 0.165, 0, () => b.lathe([[0.158, 0], [0.16, 0.004], [0.152, 0.02]], 14));
    b.use('#e0a24c', STILL).move(0, 0.255, 0, () => b.lathe([[0.104, 0], [0, 0.008]], 12));
    for (const [x, z, c] of [[0.03, 0.03, '#6ea64a'], [-0.04, 0.01, '#d8344a'], [0.01, -0.05, '#6ea64a']] as const) ball(b, c, x, 0.264, z, 0.017, 0.6);
    stick(b, WOOD_PALE, [[-0.03, 0.2, 0.0], [-0.09, 0.45, -0.05]], [0.018, 0.012]);
  },
  shaduf(b) {
    for (const s of [-1, 1]) stick(b, WOOD, [[s * 0.16, 0, 0], [s * 0.03, 0.78, 0]], [0.026, 0.02]);
    stick(b, WOOD_DARK, [[-0.06, 0.74, 0], [0.06, 0.74, 0]], 0.02);
    // The long arm: a stone behind, a bucket in front.
    stick(b, WOOD_PALE, [[0, 0.6, -0.42], [0, 0.78, 0], [0, 1.08, 0.62]], [0.028, 0.022, 0.012]);
    b.use('#a8a39b', { vary: 0.06, snow: 0.5 }).move(0, 0.55, -0.42, () => b.ball(0.11, 0.1, 0.1, { flat: true, rough: 0.1 }));
    b.use(ROPE, STILL).tube([[0, 1.07, 0.61], [0, 0.42, 0.61]], 0.009, 4);
    b.use('#9a6b42', { vary: 0.05, snow: 0.2 }).move(0, 0.24, 0.61, () => b.lathe([[0.055, 0], [0.085, 0.15], [0.074, 0.15], [0, 0.11]], 11));
    b.use('#74c4dc', STILL).move(0, 0.37, 0.61, () => b.lathe([[0.076, 0], [0, 0.003]], 11));
  },
  mold(b) {
    for (const [x, z, w, d] of [[0, -0.08, 0.36, 0.022], [0, 0.08, 0.36, 0.022], [-0.16, 0, 0.022, 0.15], [0, 0, 0.018, 0.15], [0.16, 0, 0.022, 0.15]] as const) plank(b, WOOD_PALE, x, 0.045, z, w, 0.09, d, 0.004);
    plank(b, '#b8703f', -0.08, 0.045, 0, 0.135, 0.075, 0.135);
    plank(b, '#c78353', -0.05, 0.035, 0.24, 0.15, 0.07, 0.1, 0.012);
    plank(b, '#c78353', 0.13, 0.035, 0.26, 0.15, 0.07, 0.1, 0.012);
    b.use('#a5653f', { vary: 0.05, snow: 0.3 }).move(0.3, 0.02, 0.05, () => b.ball(0.09, 0.05, 0.08, { detail: 1, rough: 0.08 }));
  },
  gnomon(b) {
    b.use('#bdb5a7', { vary: 0.05, snow: 0.5 }).lathe([[0.1, 0], [0.085, 0.05], [0, 0.055]], 9, { rough: 0.05 });
    const c = ['#efe3c6', '#e4572e', '#efe3c6', '#f3c74d', '#efe3c6', '#4f86c6', '#efe3c6'];
    c.forEach((color, k) => b.use(color, STILL).move(0, 0.05 + k * 0.105, 0, () => b.cylinder(0.021 - k * 0.0015, 0.02 - k * 0.0015, 0.106, 8)));
    ball(b, '#f3c74d', 0, 0.81, 0, 0.032);
    // Its shadow, and the pebbles that remember the others.
    b.use('#8a7a62', { vary: 0, snow: 0 }).move(0.17, 0.006, 0.1, () => b.turn(-0.55, () => b.box(0.3, 0.006, 0.03, { bevel: 0, middle: true })));
    for (let k = 0; k < 6; k++) { const a = -0.7 + k * 0.42; ball(b, k % 2 ? '#ffffff' : '#c9c1b3', Math.cos(a) * 0.36, 0.015, Math.sin(a) * 0.36, 0.022, 0.7); }
  },
  potwheel(b) {
    b.use(WOOD_DARK, { snow: 0.2 }).lathe([[0.07, 0], [0.05, 0.05], [0.035, 0.12]], 9);
    b.use('#c9a27a', { vary: 0.03, snow: 0.2 }).move(0, 0.12, 0, () => b.lathe([[0.19, 0], [0.2, 0.01], [0.2, 0.035], [0.19, 0.042], [0, 0.044]], 18));
    b.use('#b9704a', STILL).move(0, 0.162, 0, () => b.lathe([[0.05, 0], [0.1, 0.06], [0.095, 0.13], [0.05, 0.18], [0.062, 0.21], [0.05, 0.21], [0, 0.17]], 14));
    for (const y of [0.05, 0.09, 0.125]) b.use('#a25e3b', STILL).move(0, 0.162 + y, 0, () => b.lathe([[0.097, 0], [0.101, 0.004], [0.097, 0.009]], 14));
    ball(b, '#a5653f', 0.24, 0.04, 0.12, 0.05, 0.7);
  },
  bellows(b) {
    for (const s of [-1, 1]) {
      b.use('#c06f42', { vary: 0.04, snow: 0.2 }).move(s * 0.12, 0, 0, () => b.lathe([[0.1, 0], [0.112, 0.07], [0.1, 0.08]], 12));
      b.use('#8d5f41', STILL).move(s * 0.12, 0.08, 0, () => b.ball(0.1, s > 0 ? 0.085 : 0.035, 0.1, { detail: 2 }));
      b.use(ROPE, STILL).move(s * 0.12, 0.07, 0, () => b.lathe([[0.108, 0], [0.114, 0.006], [0.107, 0.018]], 12));
      stick(b, '#6d6a68', [[s * 0.1, 0.05, 0.08], [s * 0.05, 0.04, 0.24], [0, 0.035, 0.34]], [0.02, 0.018, 0.018]);
    }
    b.use('#8f8b84', { vary: 0.08, snow: 0.2 });
    for (let k = 0; k < 7; k++) { const a = k * 0.9; at(b, Math.cos(a) * 0.1, 0.03, 0.44 + Math.sin(a) * 0.1, () => b.ball(0.045, 0.04, 0.045, { flat: true, rough: 0.1 })); }
    b.use('#ff8a2e', { glow: 2, snow: 0 }).move(0, 0.03, 0.44, () => b.ball(0.07, 0.04, 0.07, { detail: 1 }));
  },

  // --------------------------------------------------- on the shoulders

  yoke(b) {
    stick(b, WOOD, [[-0.42, -0.02, 0], [-0.2, 0.02, 0], [0, 0.0, -0.012], [0.2, 0.02, 0], [0.42, -0.02, 0]], [0.014, 0.02, 0.026, 0.02, 0.014]);
    for (const s of [-1, 1]) {
      b.use(ROPE, STILL).tube([[s * 0.4, -0.02, 0], [s * 0.4, -0.2, 0]], 0.007, 4);
      b.tube([[s * 0.4 - 0.06, -0.3, 0], [s * 0.4, -0.2, 0], [s * 0.4 + 0.06, -0.3, 0]], 0.007, 4);
      b.use('#9a6b42', { vary: 0.05, snow: 0.2 }).move(s * 0.4, -0.42, 0, () => b.lathe([[0.05, 0], [0.076, 0.13], [0.066, 0.13], [0, 0.1]], 11));
      b.use('#74c4dc', STILL).move(s * 0.4, -0.302, 0, () => b.lathe([[0.067, 0], [0, 0.003]], 11));
    }
  },
};

export const gear = (id: GearId): MeshData => {
  const b = new Builder(1200 + GEAR_IDS.indexOf(id));
  DRAW[id](b);
  return b.build(WAY[id] === 'ground' ? 0.4 : 0.15);
};
