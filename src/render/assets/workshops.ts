import type { WorkshopKind } from '../../sim/types';
import type { Vec3 } from '../engine/math';
import { Builder, type MeshData } from '../engine/mesh';
import { barrel, chimney, door, gable, logs, STONE, STRAW, thatchCone, window, WOOD, WOOD_DARK, WOOD_PALE } from './homes';
import { courses, drum } from './monuments';

/**
 * The places of every day, each told apart at a glance from high above: a
 * dome that glows, a tower on stilts, white heaps of salt, a circle of posts.
 * Most of them have no walls: what goes on inside is the whole point.
 * Roofs and cloths are tint 1, and so is the foliage of the orchard.
 */

const EARTH = '#b98d5f';
const CLAY = '#c98a5b';
const ROPE = '#d8bf8e';
const DARK = '#3b2a20';

// ------------------------------------------------------------ parts

type Look = { vary?: number; snow?: number; glow?: 0 | 1 | 2 | 3; tint?: 0 | 1 | 2; sway?: number };

/** Ground trodden bare. */
function floor(b: Builder, r: number, color = EARTH): void {
  b.use(color, { vary: 0.02, snow: 0.9 }).move(0, -0.09, 0, () => b.lathe([[r, 0], [r * 0.985, 0.1], [r * 0.94, 0.108], [0, 0.112]], 18, { rough: 0.02 }));
}
function pole(b: Builder, from: Vec3, to: Vec3, r = 0.024, color = WOOD_DARK): void {
  b.use(color, { vary: 0.06, snow: 0.4 }).tube([from, to], [r, r * 0.85], 6);
}
function bit(b: Builder, color: string, x: number, y: number, z: number, w: number, h: number, d: number, look: Look = {}, bevel = 0.01): void {
  b.use(color, look).move(x, y, z, () => b.box(w, h, d, { bevel }));
}
function lump(b: Builder, color: string, x: number, y: number, z: number, r: number, squash = 1, look: Look = {}, detail = 1): void {
  b.use(color, look).move(x, y, z, () => b.ball(r, r * squash, r, { detail }));
}
function rock(b: Builder, x: number, y: number, z: number, r: number, color = STONE): void {
  b.use(color, { vary: 0.08, snow: 0.6 }).move(x, y, z, () => b.ball(r, r * 0.75, r * 0.9, { flat: true, rough: 0.12 }));
}
/** A jar with a belly, a neck and a rim. */
function jar(b: Builder, x: number, y: number, z: number, s: number, color = '#c06f42', band = '#f1dcb4'): void {
  b.move(x, y, z, () => {
    b.use(color, { vary: 0.06, snow: 0.6 }).lathe([[s * 0.42, 0], [s * 0.92, s * 0.7], [s * 0.86, s * 1.25], [s * 0.46, s * 1.65], [s * 0.6, s * 1.9], [s * 0.44, s * 1.9], [0, s * 1.6]], 11);
    b.use(band, { vary: 0, snow: 0.2 }).move(0, s * 0.92, 0, () => b.lathe([[s * 0.93, 0], [s * 0.955, s * 0.06], [s * 0.92, s * 0.2]], 11));
  });
}
function basket(b: Builder, x: number, y: number, z: number, s: number, fill?: string): void {
  b.move(x, y, z, () => {
    b.use('#c49a5c', { vary: 0.05, snow: 0.4 }).lathe([[s * 0.62, 0], [s, s * 0.6], [s * 1.02, s * 0.95], [s * 0.88, s * 0.95], [0, s * 0.5]], 10);
    if (fill) for (let k = 0; k < 6; k++) lump(b, fill, Math.cos(k * 1.05) * s * 0.5 * (k ? 1 : 0), s * 0.95, Math.sin(k * 1.05) * s * 0.5 * (k ? 1 : 0), s * 0.32, 0.85, { vary: 0.1, snow: 0.3 }, 0);
  });
}
/** Four posts under a roof of straw: shade, and nothing to hide behind. */
function shelter(b: Builder, w: number, d: number, h: number, rise: number, roof: { tint?: 1; over?: number } = {}): void {
  for (const x of [-1, 1]) for (const z of [-1, 1]) pole(b, [(x * w) / 2, -0.12, (z * d) / 2], [(x * w) / 2, h + 0.02, (z * d) / 2], 0.032);
  for (const z of [-1, 1]) bit(b, WOOD, 0, h - 0.03, (z * d) / 2, w + 0.1, 0.045, 0.05, { snow: 0.3 });
  b.move(0, h, 0, () => gable(b, w, d, rise, roof.over ?? 0.12, roof.tint ? { cover: '#ffffff', tint: 1, rows: 5 } : { cover: STRAW, thatch: true, rows: 3 }));
}
/** A roof of one slope, high at the front and low at the back. */
function lean(b: Builder, w: number, d: number, front: number, back: number, cover = STRAW): void {
  for (const x of [-1, 1]) {
    pole(b, [(x * w) / 2, -0.12, d / 2], [(x * w) / 2, front, d / 2], 0.03);
    pole(b, [(x * w) / 2, -0.12, -d / 2], [(x * w) / 2, back, -d / 2], 0.03);
  }
  const slope = Math.atan2(front - back, d);
  const len = Math.hypot(front - back, d) + 0.22;
  b.move(0, (front + back) / 2 + 0.03, 0, () =>
    b.pitch(-slope, () => {
      bit(b, WOOD_DARK, 0, -0.02, 0, w + 0.1, 0.025, len - 0.03, { snow: 0 }, 0);
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 9; c++) {
          const cw = (w + 0.2) / 9;
          b.use(cover, { vary: 0.13, snow: 1 }).move(-(w + 0.2) / 2 + (c + 0.5) * cw, 0.03 + r * 0.004, len / 2 - (r + 0.5) * (len / 4), () => b.pitch(0.09, () => b.box(cw * 1.02, 0.055, (len / 4) * 1.25 + (b.random() - 0.5) * 0.05, { bevel: 0, middle: true })));
        }
    }),
  );
}
function fish(b: Builder, x: number, y: number, z: number, color: string, s = 1): void {
  b.move(x, y, z, () => {
    b.use(color, { vary: 0.08, snow: 0.2 }).ball(0.02 * s, 0.055 * s, 0.032 * s);
    b.move(0, -0.062 * s, 0, () => b.box(0.01, 0.034 * s, 0.05 * s, { bevel: 0, middle: true }));
  });
}
function herbs(b: Builder, x: number, y: number, z: number, color: string): void {
  b.move(x, y, z, () => {
    b.use(color, { vary: 0.12, snow: 0.3 }).lathe([[0, -0.11], [0.042, -0.085], [0.034, -0.03], [0.008, 0]], 7);
    b.use(ROPE, { snow: 0 }).move(0, -0.022, 0, () => b.ball(0.014, 0.01, 0.014, { detail: 0 }));
  });
}
function flower(b: Builder, x: number, y: number, z: number, color: string, h = 0.07): void {
  b.use('#6ea64a', { sway: 0.04, snow: 0.6 }).tube([[x, y, z], [x, y + h, z]], 0.007, 3);
  lump(b, color, x, y + h, z, 0.022, 0.7, { sway: 0.05, snow: 0.5 }, 0);
}
/** A wheel lying flat, or standing once pitched. */
function wheel(b: Builder, r: number): void {
  b.use(WOOD, { vary: 0.05, snow: 0.3 }).lathe([[r * 0.78, -0.022], [r, -0.022], [r, 0.022], [r * 0.78, 0.022], [r * 0.78, -0.022]], 14, { smooth: false });
  b.use(WOOD_PALE, { snow: 0.3 });
  for (let k = 0; k < 3; k++) b.turn((k / 3) * Math.PI, () => b.box(r * 1.62, 0.03, 0.035, { bevel: 0.006, middle: true }));
  b.use(WOOD_DARK).move(0, -0.035, 0, () => b.cylinder(0.035, 0.035, 0.07, 8));
}
function sack(b: Builder, x: number, y: number, z: number, s: number, color = '#dcc79a'): void {
  b.move(x, y, z, () => {
    b.use(color, { vary: 0.05, snow: 0.5 }).lathe([[s * 0.7, 0], [s, s * 0.35], [s * 0.86, s * 1.05], [s * 0.34, s * 1.3], [s * 0.5, s * 1.5], [0, s * 1.42]], 9);
  });
}
function fence(b: Builder, from: Vec3, to: Vec3, posts: number): void {
  const at = (f: number, y: number): Vec3 => [from[0] + (to[0] - from[0]) * f, y, from[2] + (to[2] - from[2]) * f];
  for (let k = 0; k < posts; k++) pole(b, at(k / (posts - 1), -0.12), at(k / (posts - 1), 0.25 + b.random() * 0.03), 0.024, WOOD);
  for (const y of [0.09, 0.19]) pole(b, at(-0.02, y), at(1.02, y + (b.random() - 0.5) * 0.02), 0.016, WOOD_PALE);
}
/** A plastered house of one floor, door to the street. */
function walls(b: Builder, w: number, d: number, h: number, plaster: string): void {
  bit(b, '#8f8779', 0, -0.32, 0, w + 0.03, 0.42, d + 0.03, { snow: 0.3 }, 0.02);
  for (let k = 0; k < Math.round(w / 0.14); k++) bit(b, k % 3 ? STONE : '#9c968b', -w / 2 + (k + 0.5) * (w / Math.round(w / 0.14)), -0.05, d / 2 + 0.005, 0.125, 0.15 + b.random() * 0.04, 0.05, { vary: 0.1, snow: 0.5 }, 0.015);
  bit(b, plaster, 0, 0.08, 0, w, h, d, { vary: 0.02, snow: 0.2 }, 0.01);
  for (const x of [-1, 1]) for (const z of [-1, 1]) bit(b, WOOD, (x * w) / 2, 0.06, (z * d) / 2, 0.07, h + 0.02, 0.07, { vary: 0.05, snow: 0.3 });
  bit(b, WOOD, 0, h + 0.04, 0, w + 0.06, 0.05, d + 0.06, { snow: 0.4 });
}

// ------------------------------------------------------------ places

const DRAW: Record<WorkshopKind, (b: Builder) => void> = {
  knap(b) {
    floor(b, 0.56, '#c4a27a');
    rock(b, -0.02, 0.06, -0.1, 0.2, '#a29b8f');
    bit(b, '#b9b1a4', 0, 0.16, -0.1, 0.3, 0.05, 0.24, { vary: 0.03 }, 0.02);
    rock(b, 0.26, 0.05, 0.16, 0.12, '#8d8f94');
    for (let k = 0; k < 7; k++) rock(b, -0.36 + (k % 3) * 0.09, 0.03 + (k > 4 ? 0.07 : 0), 0.14 + Math.floor(k / 3) * 0.08, 0.055, k % 2 ? '#6f7680' : '#8a8176');
    for (let k = 0; k < 26; k++) {
      const a = b.random() * 6.28;
      const r = 0.14 + b.random() * 0.34;
      b.use(['#5f6872', '#8b939b', '#c3b8a4'][k % 3] as string, { vary: 0.1, snow: 0.3 }).move(0.12 + Math.cos(a) * r * 0.8, 0.026, 0.1 + Math.sin(a) * r * 0.8, () => b.turn(a * 3, () => b.pitch(0.2, () => b.slab([[-0.022, 0], [0.024, -0.008], [0.006, 0.026]], 0.008))));
    }
    // A hide against the wind.
    for (const x of [-0.34, 0.34]) pole(b, [x, -0.1, -0.42], [x * 0.94, 0.52, -0.34], 0.022);
    pole(b, [-0.4, 0.49, -0.345], [0.4, 0.49, -0.345], 0.016);
    b.use('#c08a5c', { vary: 0.04, snow: 0.4 }).move(0, 0.27, -0.375, () => b.pitch(0.13, () => b.slab([[-0.32, -0.22], [0.3, -0.24], [0.34, 0.05], [0.31, 0.22], [-0.31, 0.22], [-0.35, 0.02]], 0.014)));
    lump(b, '#8a5a38', 0.1, 0.33, -0.355, 0.05, 1.2, { snow: 0 });
    lump(b, '#8a5a38', -0.12, 0.22, -0.375, 0.035, 1, { snow: 0 });
  },

  rack(b) {
    floor(b, 0.5);
    for (const x of [-0.42, 0.42]) {
      pole(b, [x, -0.12, -0.2], [x, 0.74, 0], 0.028);
      pole(b, [x, -0.12, 0.2], [x, 0.74, 0], 0.028);
    }
    pole(b, [-0.52, 0.7, 0], [0.52, 0.7, 0], 0.022, WOOD_PALE);
    for (const z of [-0.13, 0.13]) pole(b, [-0.47, 0.4, z], [0.47, 0.4, z], 0.016, WOOD_PALE);
    for (let k = 0; k < 7; k++) fish(b, -0.36 + k * 0.06, 0.63, 0, k % 2 ? '#c9d3da' : '#e0a56a', 1.15);
    for (let k = 0; k < 5; k++) herbs(b, 0.1 + k * 0.075, 0.69, 0, ['#7fae52', '#b58ad0', '#8fbf5a', '#e3c84f', '#7fae52'][k] as string);
    for (let k = 0; k < 6; k++) herbs(b, -0.38 + k * 0.15, 0.39, k % 2 ? 0.13 : -0.13, ['#c7b56a', '#7fae52', '#c96a4a'][k % 3] as string);
    basket(b, 0.3, 0.02, 0.34, 0.1, '#c7b56a');
    // A strip of cloth to tell where the wind comes from.
    b.use('#e4572e', { sway: 0.08, snow: 0.2 }).move(-0.44, 0.76, 0, () => b.slab([[0, 0], [0.02, 0.1], [0.24, 0.07], [0.19, 0.03]], 0.008));
  },

  woodshed(b) {
    for (const x of [-0.46, 0, 0.46]) pole(b, [x, -0.12, -0.26], [x, 0.5, -0.26], 0.03);
    for (let k = 0; k < 5; k++) bit(b, k % 2 ? WOOD : '#a87b50', 0, 0.02 + k * 0.095, -0.28, 0.98, 0.09, 0.03, { vary: 0.08, snow: 0.2 });
    const ends = ['#e6c08e', '#dcae78', '#efd0a4'];
    for (let row = 0; row < 5; row++) {
      const n = 10 - (row > 3 ? 4 : 0);
      for (let k = 0; k < n; k++) {
        const x = -0.41 + k * 0.088 + (row % 2) * 0.03;
        b.move(x, 0.045 + row * 0.078, -0.03, () =>
          b.pitch(Math.PI / 2, () => {
            b.use('#8a6446', { vary: 0.12, snow: 0.3 }).move(0, -0.18, 0, () => b.cylinder(0.041, 0.041, 0.36, 7));
            b.use(ends[(k + row) % 3] as string, { vary: 0.05, snow: 0 }).move(0, 0.181, 0, () => b.lathe([[0.034, 0], [0, 0.002]], 7));
          }),
        );
      }
    }
    b.move(0, 0.12, 0, () => shelter(b, 1.0, 0.56, 0.46, 0.26));
    // The block, and what is left to split.
    b.use('#8a6446', { snow: 0.4 }).move(0.34, -0.02, 0.42, () => b.cylinder(0.085, 0.08, 0.15, 9));
    b.use('#e6c08e', { snow: 0.3 }).move(0.34, 0.131, 0.42, () => b.lathe([[0.072, 0], [0, 0.002]], 9));
    b.move(-0.3, 0, 0.44, () => b.turn(0.5, () => logs(b, 3)));
  },

  ancestors(b) {
    b.use('#8fb463', { vary: 0.03, snow: 1 }).move(0, -0.07, 0, () => b.lathe([[0.56, 0], [0.54, 0.09], [0.4, 0.115], [0, 0.13]], 20));
    for (let k = 0; k < 15; k++) if (k !== 0 && k !== 14) b.turn((k / 15) * 6.283 + 0.2, () => rock(b, 0, 0.03, 0.54, 0.062, k % 2 ? '#c2bbae' : '#a8a196'));
    const stones = [[-0.3, -0.12, 0.26], [-0.1, -0.24, 0.33], [0.14, -0.22, 0.28], [0.32, -0.06, 0.24], [0.02, 0.02, 0.2]] as const;
    stones.forEach(([x, z, h], k) => {
      b.move(x, 0.02, z, () =>
        b.turn((k - 2) * -0.16, () => {
          b.pitch((k % 3) * 0.05 - 0.05, () => {
            bit(b, k % 2 ? '#b9b2a6' : '#a9a297', 0, 0, 0, 0.15, h, 0.07, { vary: 0.04, snow: 0.8 }, 0.035);
            lump(b, '#e9b64c', 0, h * 0.68, 0.035, 0.026, 1, { snow: 0 });
          });
          flower(b, -0.06, 0.02, 0.08, ['#ff8fb0', '#ffe066', '#ffffff', '#8fb7ff', '#ff8a5c'][k] as string);
          flower(b, 0.05, 0.02, 0.09, ['#ffffff', '#b48ae0', '#ffe066', '#ff8fb0', '#8fb7ff'][k] as string, 0.05);
        }),
      );
    });
    for (let k = 0; k < 14; k++) flower(b, Math.cos(k * 2.4) * (0.2 + (k % 4) * 0.08), 0.03, 0.18 + Math.sin(k * 2.4) * 0.16, ['#ffffff', '#ffe066', '#ff8fb0', '#b48ae0'][k % 4] as string, 0.04 + (k % 3) * 0.014);
    // A small light that never goes out.
    b.use('#8f8779', { snow: 0.5 }).move(0.0, 0.03, 0.3, () => b.lathe([[0.05, 0], [0.035, 0.05], [0.06, 0.07], [0.05, 0.085], [0, 0.08]], 9));
    lump(b, '#ffc46a', 0, 0.13, 0.3, 0.022, 1.5, { glow: 2, snow: 0 }, 0);
  },

  lookout(b) {
    const top = 1.12;
    for (const x of [-1, 1]) for (const z of [-1, 1]) pole(b, [x * 0.38, -0.2, z * 0.38], [x * 0.24, top + 0.52, z * 0.24], 0.034);
    for (const s of [-1, 1]) {
      pole(b, [-0.36, 0.1, s * 0.36], [0.3, 0.72, s * 0.3], 0.018, WOOD);
      pole(b, [s * 0.36, 0.1, 0.36], [s * 0.3, 0.72, -0.3], 0.018, WOOD);
    }
    for (let k = 0; k < 7; k++) bit(b, k % 2 ? WOOD_PALE : '#b98a58', 0, top, -0.3 + k * 0.1, 0.72, 0.035, 0.095, { vary: 0.07, snow: 0.8 }, 0.006);
    for (const [x0, z0, x1, z1] of [[-0.34, 0.34, -0.34, -0.34], [0.34, 0.34, 0.34, -0.34], [-0.34, -0.34, 0.34, -0.34], [0.12, 0.34, 0.34, 0.34]] as const) for (const y of [0.13, 0.24]) pole(b, [x0, top + y, z0], [x1, top + y, z1], 0.015, WOOD_PALE);
    b.move(0, top + 0.5, 0, () => thatchCone(b, 0.52, 0.4, 4));
    // The ladder.
    for (const x of [-0.18, 0.02]) pole(b, [x, -0.05, 0.66], [x, top + 0.18, 0.34], 0.02, WOOD);
    for (let k = 0; k < 8; k++) pole(b, [-0.2, 0.08 + k * 0.14, 0.63 - k * 0.0365], [0.04, 0.08 + k * 0.14, 0.63 - k * 0.0365], 0.013, WOOD_PALE);
    for (const [x, z] of [[-0.38, 0.38], [0.38, 0.38], [-0.38, -0.38], [0.38, -0.38]] as const) rock(b, x, 0, z, 0.085);
    b.use('#ffffff', { tint: 1, vary: 0.02, snow: 0.2, sway: 0.1 }).move(0, top + 1.0, 0, () => b.slab([[0.01, 0], [0.01, 0.13], [0.3, 0.075]], 0.008));
    b.use('#ffd27a', { glow: 3, snow: 0 }).move(0.24, top + 0.36, 0.26, () => b.box(0.05, 0.07, 0.05, { bevel: 0.01 }));
  },

  tannery(b) {
    floor(b, 0.58);
    const hide = (x: number, z: number, yaw: number, color: string, spot: string): void => {
      b.move(x, 0, z, () =>
        b.turn(yaw, () => {
          for (const s of [-1, 1]) pole(b, [s * 0.2, -0.1, 0.05], [s * 0.19, 0.66, -0.06], 0.02);
          for (const y of [0.1, 0.6]) pole(b, [-0.25, y, 0.03 - y * 0.12], [0.25, y, 0.03 - y * 0.12], 0.016, WOOD);
          b.move(0, 0.35, -0.012, () =>
            b.pitch(0.15, () => {
              b.use(color, { vary: 0.03, snow: 0.3 }).slab([[-0.1, -0.2], [0, -0.17], [0.1, -0.2], [0.15, -0.13], [0.11, 0], [0.16, 0.12], [0.09, 0.19], [0, 0.16], [-0.09, 0.19], [-0.16, 0.12], [-0.11, 0], [-0.15, -0.13]], 0.014);
              for (const [px, py, r] of [[0.03, 0.05, 0.05], [-0.05, -0.06, 0.035]] as const) b.use(spot, { snow: 0 }).move(px, py, 0.008, () => b.ball(r, r, 0.006, { detail: 1 }));
              b.use(ROPE, { snow: 0 });
              for (const [px, py, qx, qy] of [[0.15, -0.13, 0.2, -0.18], [-0.15, -0.13, -0.2, -0.18], [0.16, 0.12, 0.19, 0.18], [-0.16, 0.12, -0.19, 0.18]] as const) b.tube([[px, py, 0], [qx, qy, 0]], 0.006, 3);
            }),
          );
        }),
      );
    };
    hide(-0.26, 0.08, 0.35, '#c98f5f', '#f4e6cf');
    hide(0.28, -0.02, -0.3, '#8d5f41', '#d9b48a');
    lean(b, 0.86, 0.34, 0.66, 0.5);
    // The vat everyone walks around.
    b.use(WOOD, { vary: 0.06 }).move(0.05, -0.02, 0.36, () => b.lathe([[0.13, 0], [0.16, 0.17], [0.135, 0.17], [0.13, 0.13]], 12, { smooth: false }));
    b.use('#6b4a2c', { snow: 0 }).move(0.05, 0.105, 0.36, () => b.lathe([[0.14, 0], [0, 0.004]], 12));
    pole(b, [0.05, 0.05, 0.36], [0.22, 0.4, 0.42], 0.013, WOOD_PALE);
    b.move(0.42, 0.02, 0.36, () => b.turn(0.4, () => { bit(b, '#d9b48a', 0, 0, 0, 0.18, 0.03, 0.15, { snow: 0.5 }); bit(b, '#a5714b', 0.01, 0.03, 0, 0.17, 0.03, 0.14, { snow: 0.6 }); bit(b, '#efe0c6', 0, 0.06, 0.01, 0.16, 0.03, 0.13); }));
  },

  healer(b) {
    b.use('#a39a8c', { snow: 0.6 });
    for (let k = 1; k < 14; k++) b.turn((k / 14) * 6.283, () => b.move(0, -0.02, 0.4, () => b.ball(0.065, 0.055, 0.055, { rough: 0.12, flat: true })));
    b.use('#e9dcc0', { vary: 0.02, snow: 0.2 }).move(0, -0.08, 0, () => b.lathe([[0.37, 0], [0.38, 0.14], [0.36, 0.5]], 16));
    b.use('#7fae52', { vary: 0.03, snow: 0 }).move(0, 0.1, 0, () => b.lathe([[0.378, 0], [0.386, 0.02], [0.374, 0.05]], 16));
    bit(b, DARK, 0, 0, 0.345, 0.21, 0.34, 0.05, { glow: 1, snow: 0, vary: 0 }, 0);
    for (const s of [-1, 1]) pole(b, [s * 0.125, -0.05, 0.375], [s * 0.115, 0.38, 0.365], 0.02);
    pole(b, [-0.16, 0.36, 0.37], [0.16, 0.36, 0.37], 0.02);
    b.move(0, 0.4, 0, () => thatchCone(b, 0.58, 0.52, 5));
    // Bundles hang all around under the eaves.
    const colours = ['#7fae52', '#b58ad0', '#e3c84f', '#5f9a58', '#d98aa8', '#8fbf5a'];
    for (let k = 0; k < 12; k++) b.turn(0.42 + (k / 12) * 5.6, () => herbs(b, 0, 0.42, 0.47, colours[k % 6] as string));
    // A tisane, always warm.
    b.move(0.4, 0, 0.34, () => {
      for (let k = 0; k < 3; k++) rock(b, Math.cos(k * 2.1) * 0.08, 0.02, Math.sin(k * 2.1) * 0.08, 0.05, '#8f8b84');
      lump(b, '#ff8a2e', 0, 0.02, 0, 0.045, 0.5, { glow: 2, snow: 0 }, 0);
      jar(b, 0, 0.06, 0, 0.075, '#7d4a34', '#a9b38a');
    });
    b.use('#a9a297', { snow: 0.6 }).move(-0.4, 0, 0.32, () => b.lathe([[0.06, 0], [0.085, 0.1], [0.065, 0.1], [0.04, 0.05], [0, 0.045]], 10));
    pole(b, [-0.4, 0.05, 0.32], [-0.33, 0.22, 0.34], 0.017, WOOD_PALE);
    for (let k = 0; k < 8; k++) flower(b, -0.5 + (k % 4) * 0.05, -0.01, 0.02 + Math.floor(k / 4) * 0.08, colours[(k + 1) % 6] as string, 0.08);
  },

  smokehouse(b) {
    for (const [x, z] of [[-0.3, -0.28], [0.3, -0.28], [-0.3, 0.26], [0.3, 0.26]] as const) rock(b, x, -0.01, z, 0.1, '#8f8779');
    for (const [len, turn, off] of [[0.62, 0, 0.56], [0.62, Math.PI, 0.56], [0.56, Math.PI / 2, 0.62], [0.56, -Math.PI / 2, 0.62]] as const) b.turn(turn, () => { for (let k = 0; k < 6; k++) bit(b, ['#6b4a31', '#7d583a', '#5f4029'][k % 3] as string, -len / 2 + (k + 0.5) * (len / 6), -0.06, off / 2 - 0.015, len / 6 - 0.006, 0.74, 0.035, { vary: 0.08, snow: 0.2 }, 0.006); });
    bit(b, DARK, 0, 0, 0.275, 0.2, 0.42, 0.02, { snow: 0, vary: 0 }, 0);
    bit(b, '#ff7a2a', 0, 0.01, 0.288, 0.13, 0.05, 0.01, { glow: 2, snow: 0 }, 0);
    b.move(0, 0.66, 0, () => gable(b, 0.66, 0.6, 0.42, 0.1, { cover: '#8a6446', rows: 5, loft: '#6b4a31' }));
    bit(b, '#5f4029', 0, 1.06, 0, 0.26, 0.09, 0.13, { snow: 0.4 });
    bit(b, '#8a6446', 0, 1.15, 0, 0.36, 0.03, 0.22, { snow: 1 });
    // What went in white hangs there golden.
    for (const x of [-0.52, 0.52]) pole(b, [x, -0.1, 0.42], [x, 0.56, 0.42], 0.022);
    pole(b, [-0.58, 0.53, 0.42], [0.58, 0.53, 0.42], 0.016, WOOD_PALE);
    for (let k = 0; k < 11; k++) if (Math.abs(k - 5) > 1) fish(b, -0.46 + k * 0.092, 0.44, 0.42, k % 2 ? '#d98e3c' : '#b9682a', 1.25);
    b.move(-0.46, 0, 0.1, () => b.turn(1.5, () => logs(b, 4)));
  },

  playground(b) {
    floor(b, 0.6, '#d8bd8c');
    // The swing.
    for (const x of [-0.42, 0.14]) for (const s of [-1, 1]) pole(b, [x, -0.1, -0.2 + s * 0.17], [x, 0.76, -0.2], 0.026);
    pole(b, [-0.5, 0.74, -0.2], [0.22, 0.74, -0.2], 0.027);
    b.use(ROPE, { snow: 0 });
    for (const x of [-0.22, -0.06]) b.tube([[x, 0.73, -0.2], [x, 0.26, -0.08]], 0.009, 4);
    bit(b, '#e4572e', -0.14, 0.235, -0.08, 0.22, 0.026, 0.1, { snow: 0.6 });
    // The plank that goes up when the other one goes down.
    b.use('#8a6446').move(0.3, 0.04, 0.26, () => b.roll(0, () => b.pitch(Math.PI / 2, () => b.move(0, -0.08, 0, () => b.cylinder(0.065, 0.065, 0.16, 9)))));
    b.move(0.3, 0.125, 0.26, () => b.roll(0.2, () => { bit(b, '#4f86c6', 0, 0, 0, 0.62, 0.028, 0.1, { snow: 0.7 }); for (const s of [-1, 1]) pole(b, [s * 0.21, 0.02, 0], [s * 0.21, 0.1, 0], 0.012, WOOD_DARK); }));
    // Sand, a pail, a castle already falling down.
    b.use('#efd9a0', { vary: 0.03, snow: 0.9 }).move(-0.3, 0.01, 0.28, () => b.lathe([[0.2, 0], [0.13, 0.045], [0, 0.07]], 12, { rough: 0.06 }));
    for (const [x, z] of [[-0.35, 0.24], [-0.24, 0.27], [-0.3, 0.34]] as const) b.use('#e3c888').move(x, 0.045, z, () => b.lathe([[0.04, 0], [0.032, 0.06], [0, 0.06]], 8));
    b.use('#e8a93a', { snow: 0.5 }).move(-0.14, 0.03, 0.4, () => b.lathe([[0.03, 0], [0.045, 0.07], [0.036, 0.07], [0, 0.05]], 9));
    // A log to walk along with the arms out.
    b.move(0.38, 0.05, -0.28, () => b.turn(0.5, () => b.pitch(Math.PI / 2, () => { b.use('#94694a', { vary: 0.06 }).move(0, -0.24, 0, () => b.cylinder(0.055, 0.05, 0.48, 8)); b.use('#e0b987').move(0, 0.241, 0, () => b.lathe([[0.043, 0], [0, 0.002]], 8)); })));
    lump(b, '#76b041', 0.04, 0.06, 0.44, 0.05, 1, { snow: 0.6 });
  },

  dancefloor(b) {
    b.use('#c99a68', { vary: 0.02, snow: 0.9 }).move(0, -0.09, 0, () => b.lathe([[0.64, 0], [0.63, 0.1], [0.6, 0.115], [0, 0.118]], 24));
    for (const [r, c] of [[0.45, '#e4572e'], [0.27, '#f3e6cd']] as const) b.use(c, { snow: 0.6 }).move(0, 0.022, 0, () => b.lathe([[r, 0], [r, 0.012], [r - 0.045, 0.013], [r - 0.045, 0]], 24));
    b.use('#f3c74d', { snow: 0.6 }).move(0, 0.024, 0, () => b.lathe([[0.1, 0], [0.1, 0.01], [0, 0.012]], 16));
    const n = 7;
    const at = (k: number): readonly [number, number] => [Math.sin((k / n) * 6.283 + 0.45) * 0.6, Math.cos((k / n) * 6.283 + 0.45) * 0.6];
    const flags = ['#e4572e', '#f3c74d', '#4f86c6', '#76b041', '#e77fa1'];
    for (let k = 0; k < n; k++) {
      const [x, z] = at(k);
      const [u, v] = at(k + 1);
      pole(b, [x, -0.1, z], [x, 0.72, z], 0.022, WOOD);
      lump(b, flags[k % 5] as string, x, 0.75, z, 0.032, 1, { snow: 0.5 });
      if (k === n - 1) continue; // the way in stays open
      const mid = (f: number): Vec3 => [x + (u - x) * f, 0.68 - Math.sin(f * Math.PI) * 0.12, z + (v - z) * f];
      b.use(ROPE, { snow: 0 }).tube([mid(0), mid(0.25), mid(0.5), mid(0.75), mid(1)], 0.007, 3);
      for (let q = 1; q < 6; q++) {
        const m = mid(q / 6);
        b.use(flags[(k + q) % 5] as string, { sway: 0.05, snow: 0.2 }).move(m[0], m[1], m[2], () => b.turn(Math.atan2(-(v - z), u - x), () => b.slab([[-0.035, 0], [0.035, 0], [0, -0.075]], 0.006)));
      }
    }
    b.move(-0.36, 0.03, -0.3, () => { b.use('#8a4a34', { snow: 0.3 }).lathe([[0.075, 0], [0.1, 0.1], [0.085, 0.19]], 12); b.use('#f1dcae', { snow: 0.6 }).move(0, 0.19, 0, () => b.lathe([[0.088, -0.02], [0.09, 0.004], [0, 0.008]], 12)); });
  },

  oven(b) {
    courses(b, 0.84, 0.72, 0.24, { row: 0.12, block: 0.15 });
    b.move(-0.02, 0.24, -0.04, () => {
      b.use('#d09468', { vary: 0.03, snow: 0.7 }).ball(0.35, 0.36, 0.33, { detail: 2, under: 0.9 });
      for (let k = 0; k < 9; k++) b.turn(k * 0.7 + 0.5, () => b.move(0, 0.14 + (k % 3) * 0.07, 0.315 - (k % 3) * 0.045, () => rock(b, 0, 0, 0, 0.05, '#b9795a')));
      // The mouth, and the light in it.
      b.move(0, 0, 0.29, () => {
        b.use('#a49b8d', { snow: 0.3 });
        for (let k = 0; k < 7; k++) { const a = (k / 6) * Math.PI; b.move(Math.cos(a) * 0.135, 0.03 + Math.sin(a) * 0.145, 0.01, () => b.roll(a - Math.PI / 2, () => b.box(0.075, 0.05, 0.09, { bevel: 0.012, middle: true }))); }
        b.use('#2a1c15', { snow: 0, vary: 0 }).move(0, 0, 0.02, () => b.slab([[-0.11, 0], [0.11, 0], [0.1, 0.09], [0, 0.145], [-0.1, 0.09]], 0.03));
        b.use('#ff8a2e', { glow: 2, snow: 0 }).move(0, 0.03, 0.036, () => b.ball(0.075, 0.03, 0.012, { detail: 1 }));
      });
      b.move(0.0, 0.31, -0.1, () => chimney(b, 0.2));
    });
    // Out of the oven, on a plank, and one already bitten into.
    bit(b, WOOD_PALE, 0.02, 0.25, 0.42, 0.62, 0.03, 0.16, { snow: 0.4 });
    for (const s of [-1, 1]) pole(b, [s * 0.26 + 0.02, -0.05, 0.42], [s * 0.26 + 0.02, 0.25, 0.42], 0.018);
    for (let k = 0; k < 5; k++) b.use(k % 2 ? '#d99a4a' : '#c67f34', { vary: 0.05, snow: 0.1 }).move(-0.2 + k * 0.11, 0.3, 0.42, () => b.ball(0.05, 0.03, 0.05, { detail: 1 }));
    pole(b, [0.52, -0.05, 0.28], [0.42, 0.72, 0.1], 0.014, WOOD_PALE);
    b.move(0.415, 0.72, 0.09, () => b.box(0.1, 0.14, 0.014, { bevel: 0.005 }));
    b.move(-0.52, 0, 0.2, () => b.turn(1.2, () => logs(b, 4)));
    sack(b, 0.5, -0.02, -0.18, 0.1);
  },

  potter(b) {
    floor(b, 0.6);
    b.move(-0.12, 0, -0.1, () => {
      shelter(b, 0.86, 0.46, 0.76, 0.24, { over: 0.08 });
      const colours = ['#c06f42', '#b5583a', '#d9a066', '#8a5a42', '#e2c08a'];
      for (const y of [0.1, 0.33]) {
        bit(b, WOOD, 0, y, -0.14, 0.82, 0.03, 0.18, { snow: 0.2 });
        for (let k = 0; k < 6; k++) jar(b, -0.34 + k * 0.136, y + 0.03, -0.14, 0.044 + ((k * 7 + y * 10) % 3) * 0.008, colours[(k + (y > 0.2 ? 2 : 0)) % 5] as string, k % 2 ? '#f1dcb4' : '#5f86a6');
      }
      // The wheel.
      b.use(WOOD, { snow: 0.3 }).move(0.12, 0, 0.16, () => b.lathe([[0.04, 0], [0.035, 0.12], [0.13, 0.13], [0.13, 0.155], [0, 0.156]], 14));
      jar(b, 0.12, 0.155, 0.16, 0.05, '#b9805a', '#b9805a');
      lump(b, '#a5714b', -0.24, 0.03, 0.18, 0.09, 0.7, { snow: 0.3 });
    });
    // The kiln.
    b.move(0.42, 0, 0.18, () => {
      b.use(CLAY, { vary: 0.04, snow: 0.6 }).move(0, -0.05, 0, () => b.lathe([[0.2, 0], [0.21, 0.16], [0.15, 0.36], [0.085, 0.46], [0.065, 0.46], [0, 0.4]], 12, { rough: 0.02 }));
      bit(b, '#2a1c15', 0, 0.0, 0.17, 0.12, 0.11, 0.06, { snow: 0, vary: 0 }, 0.02);
      lump(b, '#ff7a2a', 0, 0.03, 0.205, 0.04, 0.6, { glow: 2, snow: 0 }, 0);
      b.use('#a5653f').move(0, 0.12, 0, () => b.lathe([[0.206, 0], [0.214, 0.02], [0.2, 0.045]], 12));
    });
    jar(b, 0.22, 0, 0.46, 0.085, '#b5583a', '#f6e6c8');
    jar(b, 0.05, 0, 0.5, 0.06, '#d9a066', '#5f86a6');
  },

  boatyard(b) {
    b.use('#e6d2a0', { vary: 0.03, snow: 0.9 }).move(0, -0.09, 0, () => b.lathe([[0.62, 0], [0.6, 0.1], [0, 0.11]], 16, { rough: 0.03 }));
    // The boat, still half a tree.
    b.move(0, 0.24, 0.04, () =>
      b.turn(1.2, () => {
        b.size(1, 0.82, 1, () => b.use('#a8744a', { vary: 0.04, snow: 0.3 }).tube([[0, 0.05, -0.62], [0, 0, -0.45], [0, -0.02, -0.15], [0, -0.02, 0.2], [0, 0.01, 0.46], [0, 0.07, 0.62]], [0.02, 0.095, 0.128, 0.128, 0.09, 0.02], 10));
        b.use('#d8a86e', { vary: 0.02, snow: 0.5 }).move(0, 0.068, 0, () => b.ball(0.106, 0.03, 0.47, { detail: 2 }));
        b.use('#7b4f30', { snow: 0.4 }).move(0, 0.086, 0.02, () => b.ball(0.078, 0.022, 0.36, { detail: 2 }));
        for (const z of [-0.18, 0.2]) bit(b, WOOD_PALE, 0, 0.09, z, 0.2, 0.02, 0.05, { snow: 0.5 }, 0.004);
      }),
    );
    for (const s of [-1, 1]) b.turn(1.2, () => b.move(0, 0, s * 0.3 + 0.03, () => { for (const x of [-1, 1]) pole(b, [x * 0.2, -0.1, 0], [-x * 0.08, 0.24, 0], 0.024); }));
    // The mast of the yard, with a sail to mend.
    pole(b, [-0.42, -0.15, -0.34], [-0.36, 1.05, -0.3], 0.03);
    pole(b, [-0.62, 0.92, -0.34], [0.12, 0.98, -0.26], 0.018, WOOD_PALE);
    b.use('#ffffff', { tint: 1, vary: 0.02, sway: 0.04, snow: 0.3 }).move(-0.24, 0.62, -0.3, () => b.turn(-0.1, () => b.slab([[-0.33, 0.29], [0.33, 0.32], [0.26, -0.18], [0, -0.26], [-0.25, -0.18]], 0.012)));
    for (let k = 0; k < 16; k++) b.use('#ecca92', { vary: 0.08, snow: 0.3 }).move(Math.cos(k * 2.4) * (0.1 + (k % 5) * 0.08), 0.026, 0.18 + Math.sin(k * 2.4) * 0.22, () => b.turn(k, () => b.box(0.05, 0.008, 0.018, { bevel: 0 })));
    b.move(0.42, 0.01, 0.36, () => b.turn(0.8, () => logs(b, 3)));
    basket(b, 0.46, 0, -0.18, 0.09, '#d8bf8e');
  },

  pen(b) {
    b.use('#a99a5c', { vary: 0.03, snow: 0.9 }).move(0, -0.08, 0, () => b.lathe([[0.66, 0], [0.64, 0.09], [0, 0.095]], 14, { rough: 0.03 }));
    fence(b, [-0.54, 0, -0.54], [0.54, 0, -0.54], 5);
    fence(b, [-0.54, 0, -0.54], [-0.54, 0, 0.54], 5);
    fence(b, [0.54, 0, -0.54], [0.54, 0, 0.54], 5);
    fence(b, [-0.54, 0, 0.54], [-0.16, 0, 0.54], 3);
    fence(b, [0.2, 0, 0.54], [0.54, 0, 0.54], 3);
    // The gate, open: they know where home is.
    fence(b, [0.2, 0, 0.54], [0.32, 0, 0.82], 2);
    b.move(-0.3, 0, -0.34, () => { bit(b, WOOD, 0, 0, 0, 0.42, 0.11, 0.16, { vary: 0.05, snow: 0.3 }); bit(b, '#d8bf5a', 0, 0.08, 0, 0.36, 0.05, 0.11, { vary: 0.1, snow: 0.6 }); });
    b.use(STRAW, { vary: 0.1 }).move(0.32, 0, -0.32, () => b.lathe([[0.17, 0], [0.18, 0.1], [0.1, 0.26], [0, 0.32]], 10, { rough: 0.07 }));
    pole(b, [0.32, 0, -0.32], [0.33, 0.44, -0.31], 0.012);
  },

  mill(b) {
    floor(b, 0.62, '#cbb088');
    shelter(b, 1.06, 0.56, 0.74, 0.28, { tint: 1, over: 0.08 });
    bit(b, CLAY, 0, -0.02, -0.08, 0.98, 0.17, 0.3, { vary: 0.03, snow: 0.2 }, 0.03);
    for (let k = 0; k < 4; k++) {
      const x = -0.36 + k * 0.24;
      b.move(x, 0.15, -0.06, () =>
        b.pitch(0.1, () => {
          bit(b, '#8d8f94', 0, 0, 0, 0.17, 0.05, 0.25, { vary: 0.05, snow: 0.2 }, 0.02);
          b.use('#f6efdc', { snow: 0 }).move(0, 0.05, 0.02, () => b.ball(0.055, 0.012, 0.085, { detail: 1 }));
          b.move(0, 0.075, -0.05 + (k % 2) * 0.07, () => b.roll(Math.PI / 2, () => b.use('#a7a9ad', { snow: 0.2 }).move(0, -0.08, 0, () => b.cylinder(0.026, 0.026, 0.16, 7))));
        }),
      );
    }
    sack(b, -0.46, -0.02, 0.26, 0.11);
    sack(b, -0.28, -0.02, 0.34, 0.095, '#e6d5ad');
    basket(b, 0.42, 0, 0.32, 0.1, '#e8c65a');
    basket(b, 0.2, 0, 0.36, 0.075, '#f6efdc');
    for (let k = 0; k < 4; k++) herbs(b, -0.3 + k * 0.2, 0.72, 0.28, '#e0be55');
  },

  commons(b) {
    const w = 1.2;
    const d = 0.86;
    walls(b, w, d, 0.5, '#f0dcc0');
    // A painted band all around: hands, suns, waves.
    for (let k = 0; k < 9; k++) b.use(['#e4572e', '#4f86c6', '#e8a93a'][k % 3] as string, { snow: 0 }).move(-0.52 + k * 0.13, 0.5, d / 2 + 0.006, () => b.roll(k % 2 ? 0.78 : 0, () => b.box(0.055, 0.055, 0.012, { bevel: 0.004, middle: true })));
    b.move(0, 0.58, 0, () => gable(b, w, d, 0.62, 0.17, { cover: '#ffffff', tint: 1, loft: '#e6cda6' }));
    for (const s of [-1, 1]) b.move(s * 0.13, 0.03, d / 2 + 0.012, () => door(b, 0.41, 0.24));
    for (const s of [-1, 1]) b.move(s * 0.44, 0.33, d / 2 + 0.012, () => window(b, 0.15, 0.17, false, true));
    // Two carved posts, and a bench under each window.
    for (const s of [-1, 1]) {
      pole(b, [s * 0.32, -0.1, 0.62], [s * 0.32, 0.72, 0.62], 0.04, WOOD);
      for (let k = 0; k < 4; k++) lump(b, ['#e4572e', '#f3c74d', '#4f86c6', '#f3c74d'][k] as string, s * 0.32, 0.16 + k * 0.15, 0.62, 0.05, 0.45, { snow: 0.2 });
      bit(b, WOOD_PALE, s * 0.52, 0.1, 0.56, 0.24, 0.03, 0.1, { snow: 0.7 });
      for (const q of [-1, 1]) bit(b, WOOD_DARK, s * 0.52 + q * 0.09, -0.04, 0.56, 0.03, 0.14, 0.08);
    }
    bit(b, WOOD, 0, 0.7, 0.62, 0.8, 0.05, 0.05, { snow: 0.7 });
    b.use('#f3c74d', { glow: 3, snow: 0 }).move(0, 0.66, 0.62, () => b.box(0.06, 0.08, 0.06, { bevel: 0.012, middle: true }));
    b.move(-0.38, 0.86, -0.12, () => chimney(b, 0.36));
  },

  orchard(b) {
    b.use('#97b765', { vary: 0.03, snow: 1 }).move(0, -0.08, 0, () => b.lathe([[0.66, 0], [0.64, 0.09], [0, 0.1]], 18, { rough: 0.03 }));
    const tree = (x: number, z: number, s: number, k: number): void => {
      b.move(x, 0, z, () => {
        b.use('#8a6446', { vary: 0.05, snow: 0.2 }).tube([[0, -0.1, 0], [0.01, 0.16 * s, 0], [-0.01, 0.34 * s, 0.01]], [0.036, 0.028, 0.02], 6);
        for (const [dx, dy, dz, r] of [[0, 0.44, 0, 0.17], [0.09, 0.37, 0.05, 0.12], [-0.1, 0.38, 0.02, 0.125], [0.01, 0.36, -0.1, 0.12], [-0.02, 0.36, 0.1, 0.12]] as const) {
          b.use('#ffffff', { tint: 1, sway: 0.05, vary: 0.07 }).move(dx * s, dy * s, dz * s, () => b.ball(r * s, r * s * 0.86, r * s, { detail: 1, rough: 0.08, under: 0.72 }));
        }
        for (let f = 0; f < 9; f++) {
          const a = f * 2.4 + k;
          const y = 0.3 + (f % 4) * 0.06;
          b.use('#ffffff', { tint: 2, sway: 0.05, snow: 0.3 }).move(Math.cos(a) * 0.17 * s, y * s, Math.sin(a) * 0.17 * s, () => b.ball(0.03, 0.03, 0.03, { detail: 1 }));
        }
      });
    };
    tree(-0.33, -0.3, 1.0, 0);
    tree(0.32, -0.33, 1.1, 1);
    tree(-0.34, 0.3, 0.95, 2);
    tree(0.36, 0.26, 0.85, 3);
    for (const x of [-0.05, 0.06]) pole(b, [x, -0.02, 0.1], [x * 0.7, 0.62, -0.16], 0.014, WOOD_PALE);
    for (let k = 0; k < 5; k++) pole(b, [-0.055, 0.08 + k * 0.11, 0.066 - k * 0.045], [0.06, 0.08 + k * 0.11, 0.066 - k * 0.045], 0.009, WOOD_PALE);
    basket(b, 0.02, 0.01, 0.38, 0.1, '#d8344a');
  },

  well(b) {
    floor(b, 0.5, '#bdb3a2');
    for (let k = 0; k < 12; k++) b.turn((k / 12) * 6.283, () => rock(b, 0, 0.0, 0.46, 0.055, k % 2 ? '#b8b1a5' : '#9d968a'));
    b.move(0, -0.05, 0, () => drum(b, 0.29, 0.27, 0.32, 3, 12));
    b.use('#c9c1b3', { vary: 0.05 }).move(0, 0.27, 0, () => b.lathe([[0.2, 0], [0.3, 0], [0.3, 0.045], [0.2, 0.045], [0.2, -0.02]], 14, { smooth: false }));
    b.use('#3f8fb0', { snow: 0, vary: 0 }).move(0, 0.16, 0, () => b.lathe([[0.21, 0], [0, 0.002]], 14));
    for (const s of [-1, 1]) pole(b, [s * 0.31, -0.1, 0], [s * 0.31, 0.78, 0], 0.03);
    pole(b, [-0.38, 0.62, 0], [0.42, 0.62, 0], 0.03, WOOD);
    b.use(ROPE, { snow: 0 }).move(0, 0.62, 0, () => b.roll(Math.PI / 2, () => b.move(0, -0.06, 0, () => b.cylinder(0.042, 0.042, 0.12, 9))));
    b.use(ROPE, { snow: 0 }).tube([[0, 0.6, 0.03], [0, 0.42, 0.03]], 0.008, 4);
    b.use('#9a6b42', { vary: 0.05, snow: 0.3 }).move(0, 0.31, 0.03, () => b.lathe([[0.05, 0], [0.07, 0.11], [0.058, 0.11], [0, 0.08]], 10));
    pole(b, [0.42, 0.62, 0], [0.42, 0.5, 0.05], 0.014);
    b.move(0, 0.76, 0, () => gable(b, 0.66, 0.46, 0.26, 0.09, { cover: '#ffffff', tint: 1, rows: 4 }));
    jar(b, 0.4, 0, 0.32, 0.075, '#b5583a', '#f6e6c8');
  },

  saltworks(b) {
    b.use('#e0cfa4', { vary: 0.03, snow: 0.8 }).move(0, -0.09, 0, () => b.lathe([[0.7, 0], [0.68, 0.1], [0, 0.105]], 14, { rough: 0.03 }));
    const pans = ['#7fc4d6', '#a8dbe2', '#d8eef0', '#f4f8f6'];
    [[-0.29, -0.26], [0.27, -0.26], [-0.29, 0.22], [0.27, 0.22]].forEach(([x, z], k) => {
      b.move(x as number, 0, z as number, () => {
        for (const [dx, dz, w, d] of [[0, -0.21, 0.5, 0.05], [0, 0.21, 0.5, 0.05], [-0.235, 0, 0.05, 0.42], [0.235, 0, 0.05, 0.42]] as const) bit(b, '#c2a377', dx, -0.03, dz, w, 0.1, d, { vary: 0.05, snow: 0.6 }, 0.018);
        bit(b, pans[k] as string, 0, 0, 0, 0.44, 0.035, 0.38, { snow: 0.2, vary: 0 }, 0);
        if (k > 1) for (let q = 0; q < 7; q++) lump(b, '#ffffff', -0.15 + (q % 4) * 0.1, 0.035, -0.1 + Math.floor(q / 4) * 0.16, 0.03, 0.4, { snow: 0 }, 0);
      });
    });
    // White heaps, as bright as snow.
    for (const [x, z, r] of [[0.3, 0.24, 0.13], [0.16, 0.3, 0.085], [-0.28, 0.2, 0.09]] as const) b.use('#fdfdfb', { vary: 0.01, snow: 0 }).move(x, 0.03, z, () => b.lathe([[r, 0], [r * 0.5, r * 0.75], [0, r * 1.2]], 10, { rough: 0.04 }));
    pole(b, [-0.02, 0.0, 0.42], [-0.12, 0.56, 0.02], 0.014, WOOD_PALE);
    b.move(-0.02, 0.02, 0.44, () => b.box(0.24, 0.05, 0.02, { bevel: 0.004 }));
    sack(b, 0.56, -0.02, -0.02, 0.085, '#efe6d0');
    sack(b, 0.55, -0.02, 0.18, 0.075, '#efe6d0');
  },

  weaver(b) {
    floor(b, 0.58);
    shelter(b, 0.98, 0.5, 0.86, 0.24, { over: 0.08 });
    // The loom, with the day's work on it.
    for (const x of [-0.36, 0.06]) pole(b, [x, -0.05, 0.02], [x, 0.66, -0.12], 0.026, WOOD);
    pole(b, [-0.42, 0.62, -0.11], [0.12, 0.62, -0.11], 0.024, WOOD_PALE);
    b.move(-0.15, 0.42, -0.07, () =>
      b.pitch(0.2, () => {
        ['#e4572e', '#f6e6c8', '#4f86c6', '#f3c74d', '#f6e6c8', '#a56cc1'].forEach((c, k) => bit(b, c, 0, 0.16 - k * 0.045, 0, 0.36, 0.047, 0.016, { snow: 0, vary: 0.03 }, 0.003));
        b.use('#efe3c6', { snow: 0 });
        for (let k = 0; k < 10; k++) b.tube([[-0.17 + k * 0.038, -0.07, 0], [-0.17 + k * 0.038, -0.34, 0]], 0.006, 3);
        for (let k = 0; k < 5; k++) lump(b, '#b9805a', -0.15 + k * 0.076, -0.35, 0, 0.026, 1, { snow: 0 });
      }),
    );
    // Hanks of wool, drying in the wind.
    const wool = ['#e4572e', '#4f86c6', '#f3c74d', '#76b041', '#a56cc1', '#e77fa1'];
    pole(b, [-0.5, 0.64, 0.3], [0.5, 0.64, 0.3], 0.012, WOOD_PALE);
    for (let k = 0; k < 7; k++) b.use(wool[k % 6] as string, { vary: 0.06, snow: 0.2, sway: 0.02 }).move(-0.4 + k * 0.133, 0.53, 0.3, () => b.lathe([[0, -0.11], [0.036, -0.08], [0.026, 0.05], [0.012, 0.11]], 7));
    basket(b, 0.32, 0, 0.12, 0.12);
    for (let k = 0; k < 5; k++) lump(b, wool[k] as string, 0.32 + Math.cos(k * 1.26) * 0.06, 0.12 + (k === 0 ? 0.05 : 0), 0.12 + Math.sin(k * 1.26) * 0.06, 0.05, 1, { snow: 0.2 });
    bit(b, WOOD, -0.15, 0.1, 0.24, 0.26, 0.03, 0.11, { snow: 0.3 });
    for (const s of [-1, 1]) bit(b, WOOD_DARK, -0.15 + s * 0.1, -0.02, 0.24, 0.025, 0.12, 0.09);
  },

  brickyard(b) {
    floor(b, 0.68, '#caa274');
    const brick = (x: number, y: number, z: number, k: number, turn = 0): void => {
      b.move(x, y, z, () => b.turn(turn, () => bit(b, k % 3 ? '#c78353' : '#b8703f', 0, 0, 0, 0.12, 0.05, 0.065, { vary: 0.07, snow: 0.7 }, 0.008)));
    };
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) brick(-0.5 + c * 0.145, 0.02, 0.06 + r * 0.11, r + c, (b.random() - 0.5) * 0.12);
    // A wall of them, waiting for a house.
    for (let r = 0; r < 6; r++) for (let c = 0; c < 6 - (r > 3 ? r - 3 : 0); c++) for (const z of [0, 0.075]) brick(-0.44 + c * 0.125 + (r % 2) * 0.05, 0.02 + r * 0.052, -0.42 + z, r * 2 + c);
    b.use('#8a5f3c', { snow: 0.3, vary: 0.02 }).move(0.42, 0.01, -0.26, () => b.lathe([[0.2, 0], [0.19, 0.035], [0.155, 0.04], [0, 0.03]], 13, { rough: 0.05 }));
    for (let k = 0; k < 8; k++) b.use(STRAW, { vary: 0.1, snow: 0.4 }).move(0.42 + Math.cos(k * 2.2) * 0.1, 0.045, -0.26 + Math.sin(k * 2.2) * 0.1, () => b.turn(k, () => b.box(0.08, 0.008, 0.01, { bevel: 0 })));
    pole(b, [0.38, 0.02, -0.2], [0.56, 0.5, -0.12], 0.015, WOOD_PALE);
    // The mould, empty for once.
    b.move(0.48, 0.02, 0.24, () => b.turn(0.4, () => { for (const [x, z, w, d] of [[0, -0.05, 0.19, 0.02], [0, 0.05, 0.19, 0.02], [-0.085, 0, 0.02, 0.1], [0.085, 0, 0.02, 0.1]] as const) bit(b, WOOD_PALE, x, 0, z, w, 0.065, d, { snow: 0.3 }, 0.004); }));
    b.move(0.44, 0, 0.48, () => b.turn(0.2, () => b.use(STRAW, { vary: 0.1 }).lathe([[0.12, 0], [0.13, 0.06], [0.07, 0.15], [0, 0.18]], 9, { rough: 0.08 })));
  },

  brewery(b) {
    floor(b, 0.62);
    lean(b, 1.02, 0.56, 0.78, 0.56);
    for (let k = 0; k < 6; k++) bit(b, k % 2 ? WOOD : '#a87b50', -0.42 + k * 0.17, -0.05, -0.3, 0.16, 0.6, 0.03, { vary: 0.07, snow: 0.2 });
    // Three great jars that never keep quiet.
    for (const [x, s] of [[-0.33, 0.16], [0, 0.175], [0.33, 0.155]] as const) {
      jar(b, x, -0.02, -0.06, s, '#b9794c', x ? '#f1dcb4' : '#e4572e');
      for (let k = 0; k < 5; k++) lump(b, '#fff6df', x + Math.cos(k * 1.26) * s * 0.34, s * 1.92 + (k === 0 ? 0.02 : 0), -0.06 + Math.sin(k * 1.26) * s * 0.34, s * 0.3, 0.7, { snow: 0 });
    }
    // The vat over its fire.
    b.move(0.26, 0, 0.36, () => {
      for (let k = 0; k < 5; k++) rock(b, Math.cos(k * 1.26) * 0.13, 0.02, Math.sin(k * 1.26) * 0.13, 0.055, '#8f8b84');
      lump(b, '#ff7a2a', 0, 0.02, 0.02, 0.075, 0.4, { glow: 2, snow: 0 }, 0);
      b.use('#9c5f3c', { vary: 0.04, snow: 0.3 }).move(0, 0.06, 0, () => b.lathe([[0.07, 0], [0.155, 0.09], [0.16, 0.16], [0.135, 0.16], [0.13, 0.12]], 13));
      b.use('#d9a24a', { snow: 0 }).move(0, 0.185, 0, () => b.lathe([[0.138, 0], [0, 0.006]], 13));
      pole(b, [0.02, 0.16, 0], [0.16, 0.42, 0.06], 0.012, WOOD_PALE);
    });
    b.move(-0.3, 0, 0.38, () => barrel(b, 1.05));
    basket(b, -0.08, 0, 0.42, 0.095, '#e8c65a');
    for (let k = 0; k < 5; k++) herbs(b, -0.4 + k * 0.2, 0.76, 0.28, '#8fae4a');
  },

  apiary(b) {
    b.use('#97b765', { vary: 0.03, snow: 1 }).move(0, -0.08, 0, () => b.lathe([[0.6, 0], [0.58, 0.09], [0, 0.1]], 16, { rough: 0.03 }));
    for (let k = 0; k < 5; k++) {
      const a = Math.PI + (k - 2) * 0.62;
      b.move(Math.sin(a) * 0.42, 0, Math.cos(a) * 0.42 + 0.05, () =>
        b.turn((k - 2) * 0.35, () => {
          bit(b, WOOD, 0, 0.14, 0, 0.27, 0.03, 0.25, { snow: 0.4 });
          for (const [x, z] of [[-0.1, -0.09], [0.1, -0.09], [-0.1, 0.09], [0.1, 0.09]] as const) bit(b, WOOD_DARK, x, -0.06, z, 0.03, 0.21, 0.03);
          for (let r = 0; r < 6; r++) b.use(r % 2 ? '#e2bb62' : '#cfa04a', { vary: 0.04, snow: r > 3 ? 1 : 0.4 }).move(0, 0.17 + r * 0.043, 0, () => b.lathe([[0.118 - r * r * 0.0036, 0], [0.126 - r * r * 0.0036, 0.022], [Math.max(0.01, 0.118 - (r + 1) * (r + 1) * 0.0036), 0.046]], 12));
          b.use('#3b2a20', { snow: 0 }).move(0, 0.205, 0.115, () => b.ball(0.028, 0.018, 0.014, { detail: 1 }));
        }),
      );
    }
    const blooms = ['#ff8fb0', '#ffe066', '#ffffff', '#b48ae0', '#ff8a5c', '#8fb7ff'];
    for (let k = 0; k < 34; k++) flower(b, Math.cos(k * 2.4) * (0.08 + (k % 6) * 0.075), 0, 0.2 + Math.sin(k * 2.4) * (0.06 + (k % 5) * 0.06), blooms[k % 6] as string, 0.06 + (k % 4) * 0.02);
    jar(b, 0.48, 0, 0.26, 0.06, '#e0a24c', '#f6e6c8');
  },

  suncircle(b) {
    b.use('#c6a878', { vary: 0.02, snow: 0.9 }).move(0, -0.09, 0, () => b.lathe([[0.72, 0], [0.7, 0.1], [0.62, 0.112], [0.55, 0.1], [0, 0.104]], 26));
    const n = 22;
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * 6.283;
      // Two doors, where the sun rises and sets on the shortest day.
      if (Math.abs(Math.cos(a) - 0.82) < 0.1) continue;
      const tall = 0.44 + (k % 3) * 0.05;
      pole(b, [Math.sin(a) * 0.62, -0.1, Math.cos(a) * 0.62], [Math.sin(a) * 0.62, tall, Math.cos(a) * 0.62], 0.034, k % 2 ? '#a9794c' : '#8f6540');
      b.use('#e4572e', { snow: 0.3 }).move(Math.sin(a) * 0.62, tall - 0.07, Math.cos(a) * 0.62, () => b.lathe([[0.034, 0], [0.036, 0.015], [0.033, 0.035]], 7));
    }
    for (const a of [-0.61, 0.61]) for (const s of [-1, 1]) {
      const q = a + s * 0.17;
      pole(b, [Math.sin(q) * 0.62, -0.1, Math.cos(q) * 0.62], [Math.sin(q) * 0.62, 0.78, Math.cos(q) * 0.62], 0.045, WOOD);
    }
    for (const a of [-0.61, 0.61]) pole(b, [Math.sin(a - 0.24) * 0.62, 0.76, Math.cos(a - 0.24) * 0.62], [Math.sin(a + 0.24) * 0.62, 0.76, Math.cos(a + 0.24) * 0.62], 0.036, WOOD);
    // The sun itself, on its stone.
    b.use('#bdb5a7', { vary: 0.04 }).move(0, -0.02, 0, () => b.box(0.24, 0.16, 0.2, { bevel: 0.04, taper: 0.85 }));
    pole(b, [0, 0.1, 0], [0, 0.62, 0], 0.024);
    b.use('#f3c74d', { glow: 3, snow: 0 }).move(0, 0.68, 0, () => { b.pitch(Math.PI / 2, () => b.lathe([[0, -0.016], [0.13, -0.014], [0.13, 0.014], [0, 0.018]], 18)); for (let k = 0; k < 10; k++) b.roll((k / 10) * 6.283, () => b.move(0, 0.175, 0, () => b.box(0.026, 0.06, 0.018, { bevel: 0.004, middle: true }))); });
    for (let k = 0; k < 8; k++) rock(b, Math.sin(k * 0.785) * 0.34, 0.02, Math.cos(k * 0.785) * 0.34, 0.035, '#d6cfc0');
  },

  washhouse(b) {
    b.use('#cfc4ae', { vary: 0.03, snow: 0.8 }).move(0, -0.09, 0, () => b.lathe([[0.64, 0], [0.62, 0.1], [0, 0.105]], 14, { rough: 0.03 }));
    // A long basin of flat stones.
    b.move(0, 0, 0.1, () => {
      for (const [x, z, w, d] of [[0, -0.19, 0.86, 0.12], [0, 0.19, 0.86, 0.12], [-0.4, 0, 0.12, 0.3], [0.4, 0, 0.12, 0.3]] as const) for (let k = 0; k < (w > 0.5 ? 5 : 2); k++) bit(b, k % 2 ? '#b8b1a5' : '#a29b8f', w > 0.5 ? x - w / 2 + (k + 0.5) * (w / 5) : x, -0.02, w > 0.5 ? z : -0.08 + k * 0.16, w > 0.5 ? w / 5 - 0.008 : w, 0.14, w > 0.5 ? d : 0.15, { vary: 0.05, snow: 0.6 }, 0.02);
      bit(b, '#74c4dc', 0, 0.02, 0, 0.72, 0.065, 0.28, { snow: 0, vary: 0 }, 0);
      for (let k = 0; k < 9; k++) lump(b, '#ffffff', -0.28 + (k % 5) * 0.13, 0.092, -0.06 + (k % 3) * 0.06, 0.028 + (k % 2) * 0.012, 0.5, { snow: 0 }, 1);
      b.use('#e4572e', { vary: 0.02, snow: 0.2 }).move(-0.2, 0.125, 0.19, () => b.pitch(0.15, () => b.box(0.17, 0.02, 0.14, { bevel: 0.008 })));
    });
    lean(b, 0.94, 0.4, 0.74, 0.6, '#c98a5a');
    // The line, and the whole village on it.
    for (const x of [-0.56, 0.56]) pole(b, [x, -0.1, 0.46], [x, 0.62, 0.46], 0.02, WOOD);
    b.use(ROPE, { snow: 0 }).tube([[-0.56, 0.6, 0.46], [-0.2, 0.55, 0.46], [0.2, 0.55, 0.46], [0.56, 0.6, 0.46]], 0.007, 3);
    ['#4f86c6', '#f6e6c8', '#e8a93a', '#ffffff', '#76b041', '#e77fa1'].forEach((c, k) => b.use(c, { sway: 0.06, vary: 0.02, snow: 0.2 }).move(-0.43 + k * 0.172, 0.46, 0.46, () => (k % 2 ? b.box(0.13, 0.17, 0.012, { bevel: 0.004, middle: true }) : b.slab([[-0.09, 0.09], [0.09, 0.09], [0.09, 0.03], [0.05, 0.03], [0.055, -0.1], [-0.055, -0.1], [-0.05, 0.03], [-0.09, 0.03]], 0.012))));
  },

  press(b) {
    floor(b, 0.62);
    // The vat one climbs into.
    b.move(-0.12, 0, 0.06, () => {
      b.use(STONE, { vary: 0.03, snow: 0.5 }).move(0, -0.05, 0, () => b.lathe([[0.37, 0], [0.39, 0.24], [0.32, 0.25], [0.31, 0.16]], 16, { smooth: false }));
      for (let k = 0; k < 16; k++) b.turn((k / 16) * 6.283, () => bit(b, k % 3 ? '#c2bbae' : '#a8a196', 0, 0.02 + (k % 2) * 0.09, 0.375, 0.13, 0.085, 0.03, { vary: 0.05, snow: 0.4 }, 0.012));
      b.use('#7a2f5c', { snow: 0, vary: 0.02 }).move(0, 0.135, 0, () => b.lathe([[0.32, 0], [0, 0.006]], 16));
      for (let k = 0; k < 22; k++) lump(b, k % 3 ? '#6b2a66' : '#8d3b78', Math.cos(k * 2.4) * 0.055 * Math.sqrt(k), 0.145, Math.sin(k * 2.4) * 0.055 * Math.sqrt(k), 0.034, 0.7, { snow: 0, vary: 0.1 }, 0);
      bit(b, '#a8a196', 0.0, 0.0, 0.46, 0.13, 0.07, 0.16, { snow: 0.5 });
      // A rail, for balance.
      for (const s of [-1, 1]) pole(b, [s * 0.36, 0.1, -0.2], [s * 0.36, 0.66, -0.2], 0.022);
      pole(b, [-0.42, 0.64, -0.2], [0.42, 0.64, -0.2], 0.02, WOOD_PALE);
      for (let k = 0; k < 5; k++) { const x = -0.28 + k * 0.14; for (let q = 0; q < 6; q++) lump(b, '#7d3a7a', x + ((q % 3) - 1) * 0.02, 0.6 - Math.floor(q / 2) * 0.035, -0.2 + (q % 2) * 0.03, 0.022, 1, { snow: 0.2 }, 0); lump(b, '#76a944', x, 0.635, -0.19, 0.045, 0.3, { snow: 0.4 }, 0); }
    });
    jar(b, 0.44, -0.02, 0.24, 0.115, '#b5583a', '#7a2f5c');
    jar(b, 0.46, -0.02, -0.08, 0.1, '#c98a5b', '#7a2f5c');
    basket(b, 0.24, 0, 0.44, 0.115, '#7d3a7a');
  },

  stable(b) {
    const w = 1.1;
    for (const x of [-1, 0, 1]) for (const z of [-0.34, 0.34]) if (!(x === 0 && z < 0)) pole(b, [(x * w) / 2, -0.15, z], [(x * w) / 2, 0.74, z], 0.038);
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) bit(b, k % 2 ? '#a5764a' : WOOD, (s * w) / 2, -0.02 + k * 0.115, 0, 0.035, 0.108, 0.66, { vary: 0.07, snow: 0.2 });
    for (let k = 0; k < 6; k++) bit(b, k % 2 ? '#a5764a' : WOOD, 0, -0.02 + k * 0.105, -0.34, w, 0.1, 0.035, { vary: 0.07, snow: 0.2 });
    b.use('#d9bd6a', { vary: 0.08, snow: 0.3 }).move(0, -0.03, 0, () => b.box(1.02, 0.06, 0.62, { bevel: 0.02 }));
    b.move(0, 0.72, -0.04, () => gable(b, w + 0.04, 0.68, 0.36, 0.09, { cover: STRAW, thatch: true, loft: '#a5764a' }));
    for (const [x0, x1] of [[-0.55, 0], [0, 0.55]] as const) pole(b, [x0, 0.2, 0.36], [x1, 0.2, 0.36], 0.018, WOOD_PALE);
    const ox = (x: number, hide: string, face: string): void => {
      b.move(x, 0, 0.1, () => {
        b.use(hide, { vary: 0.03, snow: 0 }).move(0, 0.3, -0.02, () => b.ball(0.13, 0.13, 0.22, { detail: 2 }));
        for (const [dx, dz] of [[-0.07, 0.1], [0.07, 0.1], [-0.07, -0.14], [0.07, -0.14]] as const) pole(b, [dx, 0, dz], [dx, 0.24, dz], 0.032, hide);
        b.move(0, 0.37, 0.27, () => {
          b.use(hide, { vary: 0.02, snow: 0 }).ball(0.085, 0.09, 0.1, { detail: 2 });
          b.use(face, { snow: 0 }).move(0, -0.035, 0.075, () => b.ball(0.062, 0.05, 0.05, { detail: 2 }));
          for (const s of [-1, 1]) {
            b.use('#efe3c6', { snow: 0 }).tube([[s * 0.06, 0.06, 0], [s * 0.14, 0.09, 0.01], [s * 0.15, 0.16, 0.02]], [0.02, 0.015, 0.005], 6);
            b.use(hide, { snow: 0 }).move(s * 0.11, 0.03, -0.005, () => b.ball(0.045, 0.022, 0.02));
            b.use('#2e2320', { snow: 0 }).move(s * 0.052, 0.022, 0.078, () => b.ball(0.012));
            b.move(s * 0.024, -0.035, 0.122, () => b.ball(0.009));
          }
        });
      });
    };
    ox(-0.27, '#a8673c', '#e9d3b4');
    ox(0.27, '#efe6d8', '#d8a58c');
    b.use(STRAW, { vary: 0.1 }).move(0.46, 0, 0.54, () => b.lathe([[0.14, 0], [0.15, 0.08], [0.08, 0.2], [0, 0.24]], 9, { rough: 0.08 }));
    bit(b, WOOD, -0.3, 0, 0.52, 0.34, 0.1, 0.13, { snow: 0.3 });
    bit(b, '#74c4dc', -0.3, 0.075, 0.52, 0.29, 0.03, 0.085, { snow: 0, vary: 0 }, 0);
  },

  cartwright(b) {
    floor(b, 0.64, '#d2ad7c');
    b.move(-0.06, 0, -0.14, () => shelter(b, 0.94, 0.48, 0.68, 0.28, { tint: 1 }));
    // Wheels of every size, against the posts.
    for (const [x, z, r, a] of [[-0.42, 0.14, 0.2, 0.25], [-0.16, 0.15, 0.15, 0.3], [0.42, -0.02, 0.18, 0.2]] as const) b.move(x, r * 0.96, z, () => b.pitch(Math.PI / 2 - a, () => wheel(b, r)));
    // A cart being born: an axle, two wheels, and the idea of a bed.
    b.move(0.14, 0.15, 0.36, () => {
      b.use(WOOD_DARK).roll(Math.PI / 2, () => b.move(0, -0.27, 0, () => b.cylinder(0.022, 0.022, 0.54, 7)));
      for (const s of [-1, 1]) b.move(s * 0.25, 0, 0, () => b.roll(Math.PI / 2, () => wheel(b, 0.155)));
      bit(b, WOOD_PALE, 0, 0.02, 0, 0.36, 0.03, 0.34, { snow: 0.6 });
      for (const x of [-0.12, 0.12]) pole(b, [x, 0.03, 0.12], [x * 0.5, -0.1, 0.42], 0.015, WOOD);
    });
    bit(b, WOOD, -0.1, 0.24, -0.16, 0.6, 0.045, 0.2, { snow: 0.2 });
    for (const x of [-0.36, 0.16]) for (const z of [-0.23, -0.09]) bit(b, WOOD_DARK, x, -0.04, z, 0.04, 0.28, 0.04);
    b.move(-0.12, 0.31, -0.16, () => wheel(b, 0.1));
    b.use('#c3cad1', { snow: 0 }).move(0.12, 0.29, -0.14, () => b.turn(0.6, () => b.box(0.14, 0.012, 0.035, { bevel: 0 })));
    for (let k = 0; k < 20; k++) b.use('#efcf98', { vary: 0.08, snow: 0.3 }).move(-0.1 + Math.cos(k * 2.4) * (0.08 + (k % 6) * 0.07), 0.026, 0.12 + Math.sin(k * 2.4) * 0.18, () => b.turn(k, () => b.box(0.045, 0.01, 0.016, { bevel: 0 })));
    b.move(-0.5, 0, 0.42, () => b.turn(0.4, () => logs(b, 3)));
  },

  foundry(b) {
    floor(b, 0.62, '#a88a6a');
    // The furnace, thick at the foot, with its chimney.
    b.move(-0.14, 0, -0.14, () => {
      b.move(0, -0.06, 0, () => drum(b, 0.36, 0.26, 0.52, 4, 12));
      b.use('#a5653f', { vary: 0.03, snow: 0.5 }).move(0, 0.45, 0, () => b.lathe([[0.27, 0], [0.2, 0.14], [0.13, 0.26], [0.115, 0.56], [0.14, 0.58], [0.14, 0.63], [0.095, 0.63], [0.09, 0.5]], 12));
      b.move(0, 0.02, 0.33, () => {
        b.use('#6d6a68', { snow: 0.2 });
        for (let k = 0; k < 7; k++) { const a = (k / 6) * Math.PI; b.move(Math.cos(a) * 0.125, 0.09 + Math.sin(a) * 0.13, 0.015, () => b.roll(a - Math.PI / 2, () => b.box(0.075, 0.05, 0.08, { bevel: 0.01, middle: true }))); }
        b.use('#ffb03a', { glow: 2, snow: 0, vary: 0 }).move(0, 0, 0.005, () => b.slab([[-0.1, 0], [0.1, 0], [0.09, 0.14], [0, 0.2], [-0.09, 0.14]], 0.04));
      });
      // What ran out of it.
      b.use('#ff7a2a', { glow: 2, snow: 0 }).tube([[0, 0.03, 0.36], [0.02, 0.025, 0.46], [0.08, 0.022, 0.52]], [0.022, 0.018, 0.026], 5);
    });
    // Moulds, and the copper that sleeps in them.
    for (let k = 0; k < 4; k++) { bit(b, '#8d8f94', 0.2 + (k % 2) * 0.16, 0.01, 0.34 + Math.floor(k / 2) * 0.12, 0.13, 0.05, 0.09, { snow: 0.4 }); bit(b, '#d98445', 0.2 + (k % 2) * 0.16, 0.055, 0.34 + Math.floor(k / 2) * 0.12, 0.09, 0.01, 0.05, { snow: 0.1 }, 0.003); }
    // The anvil on its stump.
    b.use('#8a6446', { snow: 0.3 }).move(0.38, -0.02, 0.06, () => b.cylinder(0.095, 0.085, 0.19, 9));
    bit(b, '#565d64', 0.38, 0.17, 0.06, 0.2, 0.07, 0.1, { snow: 0.3 }, 0.015);
    // Green stones: everything comes from there.
    for (let k = 0; k < 6; k++) rock(b, 0.36 + Math.cos(k * 1.2) * 0.09, 0.02 + (k === 0 ? 0.06 : 0), -0.3 + Math.sin(k * 1.2) * 0.08, 0.06, k % 2 ? '#4fa98a' : '#3d8a72');
    lump(b, '#2e2a28', -0.46, 0.02, 0.26, 0.11, 0.6, { snow: 0.6 });
    lump(b, '#3b3634', -0.38, 0.02, 0.36, 0.07, 0.6, { snow: 0.6 });
    // The skin that breathes.
    b.use('#8d5f41', { vary: 0.03, snow: 0.3 }).move(0.17, 0.08, -0.12, () => b.ball(0.1, 0.085, 0.13, { detail: 2 }));
    pole(b, [0.1, 0.08, -0.12], [-0.02, 0.08, -0.13], 0.02, '#6d6a68');
  },

  archive(b) {
    const w = 1.06;
    const d = 0.8;
    bit(b, '#d8cdb8', 0, -0.3, 0, w + 0.14, 0.36, d + 0.14, { vary: 0.02, snow: 0.6 }, 0.02);
    b.move(0, 0.06, 0, () => courses(b, w, d, 0.66, { row: 0.13, block: 0.2, stone: '#e0cfae', other: '#d2bd98' }));
    // Two wide bays, open on the shelves.
    for (const s of [-1, 1]) {
      b.move(s * 0.31, 0.16, d / 2 + 0.005, () => {
        bit(b, DARK, 0, 0, 0, 0.32, 0.4, 0.03, { glow: 1, snow: 0, vary: 0 }, 0);
        for (let r = 0; r < 3; r++) {
          bit(b, WOOD, 0, r * 0.13, 0.025, 0.32, 0.02, 0.05, { snow: 0.1 }, 0.003);
          for (let k = 0; k < 6; k++) bit(b, ['#d9b98c', '#c9a06e', '#e6cda6'][(k + r) % 3] as string, -0.125 + k * 0.05, r * 0.13 + 0.02, 0.03, 0.036, 0.075 + ((k * 5 + r) % 3) * 0.01, 0.03, { snow: 0, vary: 0.05 }, 0.008);
        }
        for (const q of [-1, 1]) bit(b, '#4f7fa3', q * 0.175, -0.02, 0.02, 0.035, 0.45, 0.05, { snow: 0.1 });
        bit(b, '#4f7fa3', 0, 0.42, 0.02, 0.4, 0.045, 0.06, { snow: 0.4 });
      });
    }
    b.move(0, 0.06, d / 2 + 0.01, () => door(b, 0.42, 0.18));
    for (const s of [-1, 1]) b.turn((s * Math.PI) / 2, () => b.move(0, 0.42, w / 2 + 0.01, () => window(b, 0.16, 0.18, false, false)));
    // A flat roof with a rim, and a small dome over the oldest ones.
    bit(b, '#e9dcc0', 0, 0.72, 0, w + 0.08, 0.06, d + 0.08, { vary: 0.02, snow: 1 });
    for (const [x, z, ww, dd] of [[0, d / 2, w + 0.1, 0.07], [0, -d / 2, w + 0.1, 0.07], [-w / 2, 0, 0.07, d], [w / 2, 0, 0.07, d]] as const) bit(b, '#d2bd98', x, 0.76, z, ww, 0.1, dd, { snow: 0.9 });
    for (let k = 0; k < 9; k++) bit(b, k % 2 ? '#4f7fa3' : '#e8a93a', -0.44 + k * 0.11, 0.73, d / 2 + 0.05, 0.05, 0.05, 0.014, { snow: 0.1 }, 0.004);
    b.use('#ffffff', { tint: 1, vary: 0.04 }).move(0, 0.78, -0.05, () => b.lathe([[0.24, 0], [0.235, 0.05], [0.18, 0.18], [0.07, 0.26], [0, 0.28]], 14));
    lump(b, '#f3c74d', 0, 1.09, -0.05, 0.035, 1.3, { snow: 0.2 });
    for (let k = 0; k < 4; k++) bit(b, '#d9b98c', 0.44, 0.06 + k * 0.03, 0.53, 0.13 - k * 0.012, 0.028, 0.09, { snow: 0.3, vary: 0.06 });
  },

  schoolhouse(b) {
    const w = 0.92;
    const d = 0.74;
    walls(b, w, d, 0.46, '#f8ecd2');
    b.move(0, 0.54, 0, () => gable(b, w, d, 0.46, 0.13, { cover: '#ffffff', tint: 1, loft: '#f0dcc0' }));
    b.move(-0.2, 0.04, d / 2 + 0.012, () => door(b, 0.39, 0.2));
    b.move(0.2, 0.31, d / 2 + 0.012, () => window(b, 0.26, 0.18, true, true));
    for (const s of [-1, 1]) b.turn((s * Math.PI) / 2, () => b.move(0, 0.31, w / 2 + 0.012, () => window(b, 0.2, 0.17, false, false)));
    // The bell that says it is time, or that it is over.
    b.move(0, 0.98, 0, () => {
      for (const s of [-1, 1]) bit(b, WOOD, s * 0.11, -0.02, 0, 0.035, 0.24, 0.05);
      b.move(0, 0.2, 0, () => gable(b, 0.28, 0.2, 0.11, 0.04, { cover: '#ffffff', tint: 1, rows: 2, cols: 3 }));
      b.use('#e0a83a', { snow: 0 }).move(0, 0.05, 0, () => b.lathe([[0.062, 0], [0.05, 0.03], [0.036, 0.09], [0.014, 0.115], [0, 0.118]], 11));
      lump(b, '#8a6a2a', 0, 0.045, 0, 0.018, 1, { snow: 0 }, 0);
    });
    // Lessons in the open: a slab with the first signs, and benches cut too high.
    b.move(0.52, 0, 0.44, () => b.turn(-0.7, () => { for (const s of [-1, 1]) pole(b, [s * 0.13, -0.08, 0.02], [s * 0.12, 0.42, -0.05], 0.016); b.move(0, 0.3, 0, () => b.pitch(-0.12, () => { bit(b, '#d9b98c', 0, -0.1, 0, 0.32, 0.22, 0.025, { snow: 0.2 }, 0.012); b.use('#8a4a34', { snow: 0 }); for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) b.move(-0.11 + k * 0.073, 0.075 - r * 0.062, 0.015, () => b.roll((k * 3 + r * 5) % 4 * 0.78, () => b.box(0.036, 0.011, 0.006, { bevel: 0, middle: true }))); })); }));
    for (const z of [0.52, 0.68]) { bit(b, WOOD_PALE, 0.08, 0.08, z, 0.38, 0.026, 0.085, { snow: 0.7 }); for (const s of [-1, 1]) bit(b, WOOD_DARK, 0.08 + s * 0.15, -0.05, z, 0.025, 0.13, 0.07); }
  },

  guesthouse(b) {
    const w = 1.14;
    const d = 0.8;
    walls(b, w, d, 0.48, '#f3e2c4');
    // A storey of beds, with a gallery to look at the road from.
    bit(b, '#f6ead2', 0, 0.58, -0.08, w, 0.4, d - 0.16, { vary: 0.02, snow: 0.2 });
    for (const x of [-1, 0, 1]) bit(b, WOOD, (x * w) / 2, 0.56, d / 2 - 0.16, 0.06, 0.44, 0.06, { snow: 0.2 });
    bit(b, WOOD_PALE, 0, 0.55, d / 2 + 0.03, w + 0.06, 0.035, 0.3, { snow: 0.7 });
    for (let k = 0; k < 13; k++) bit(b, WOOD, -w / 2 + (k * w) / 12, 0.58, d / 2 + 0.16, 0.022, 0.14, 0.022, { snow: 0.2 }, 0);
    bit(b, WOOD, 0, 0.71, d / 2 + 0.16, w + 0.04, 0.03, 0.035, { snow: 0.8 });
    for (const x of [-1, 1]) pole(b, [(x * w) / 2, -0.1, d / 2 + 0.16], [(x * w) / 2, 1.0, d / 2 + 0.16], 0.026);
    b.move(0, 0.98, 0.04, () => gable(b, w, d + 0.16, 0.44, 0.12, { cover: '#ffffff', tint: 1, loft: '#f0dcc0' }));
    b.move(0, 0.04, d / 2 + 0.012, () => door(b, 0.41, 0.24));
    for (const s of [-1, 1]) b.move(s * 0.36, 0.3, d / 2 + 0.012, () => window(b, 0.16, 0.18, true, true));
    for (const s of [-1, 0, 1]) b.move(s * 0.34, 0.79, d / 2 - 0.15, () => window(b, 0.13, 0.18, false, false));
    // Blankets airing on the rail: someone is expected.
    for (const [x, c, q] of [[-0.36, '#4f86c6', '#f6e6c8'], [0.0, '#e4572e', '#f3c74d'], [0.36, '#76b041', '#f6e6c8']] as const) { bit(b, c, x, 0.52, d / 2 + 0.182, 0.17, 0.21, 0.016, { snow: 0.2, sway: 0.01 }, 0.004); bit(b, q, x, 0.56, d / 2 + 0.192, 0.172, 0.03, 0.006, { snow: 0 }, 0); }
    // A lantern that stays lit until the last traveller.
    pole(b, [0.62, -0.1, 0.62], [0.62, 0.62, 0.62], 0.024, WOOD);
    pole(b, [0.62, 0.58, 0.62], [0.48, 0.6, 0.62], 0.014, WOOD);
    b.use('#ffd27a', { glow: 3, snow: 0 }).move(0.49, 0.47, 0.62, () => b.box(0.07, 0.1, 0.07, { bevel: 0.014 }));
    b.move(-0.42, 1.06, -0.12, () => chimney(b, 0.34));
  },

  baths(b) {
    const w = 1.24;
    const d = 1.02;
    // Steps up, then steps down into the water.
    bit(b, '#c98a63', 0, -0.2, 0, w + 0.12, 0.26, d + 0.12, { vary: 0.02, snow: 0.6 }, 0.02);
    for (const [x, z, ww, dd] of [[0, -(d / 2 - 0.11), w, 0.22], [0, d / 2 - 0.11, w, 0.22], [-(w / 2 - 0.12), 0, 0.24, d - 0.4], [w / 2 - 0.12, 0, 0.24, d - 0.4]] as const) {
      bit(b, '#b8714a', x, 0.04, z, ww, 0.1, dd, { vary: 0.02, snow: 0.6 }, 0.012);
      const long = ww > dd;
      const n = Math.round((long ? ww : dd) / 0.13);
      for (let k = 0; k < n; k++) bit(b, k % 2 ? '#d29468' : '#c27f55', long ? x - ww / 2 + (k + 0.5) * (ww / n) : x, 0.135, long ? z : z - dd / 2 + (k + 0.5) * (dd / n), long ? ww / n - 0.008 : ww - 0.01, 0.022, long ? dd - 0.01 : dd / n - 0.008, { vary: 0.05, snow: 0.8 }, 0.006);
    }
    bit(b, '#4fb3cf', 0, 0.04, 0, w - 0.46, 0.055, d - 0.42, { snow: 0, vary: 0 }, 0);
    bit(b, '#8fd8e4', -0.12, 0.092, -0.08, 0.26, 0.006, 0.05, { snow: 0, vary: 0 }, 0);
    bit(b, '#8fd8e4', 0.14, 0.092, 0.12, 0.2, 0.006, 0.04, { snow: 0, vary: 0 }, 0);
    bit(b, '#d29468', 0, 0.07, d / 2 - 0.27, 0.34, 0.05, 0.12, { snow: 0.4 });
    // Shade at the back, on four brick pillars.
    for (const x of [-0.5, -0.17, 0.17, 0.5]) bit(b, '#c27f55', x, 0.15, -d / 2 + 0.11, 0.1, 0.52, 0.1, { vary: 0.04, snow: 0.3 }, 0.014);
    bit(b, WOOD, 0, 0.66, -d / 2 + 0.11, w, 0.05, 0.13, { snow: 0.3 });
    b.move(0, 0.7, -d / 2 + 0.1, () => gable(b, w, 0.34, 0.16, 0.08, { cover: '#ffffff', tint: 1, rows: 3 }));
    for (const [x, c] of [[-0.33, '#f6e6c8'], [0, '#4f86c6'], [0.33, '#e77fa1']] as const) b.use(c, { sway: 0.03, snow: 0.1 }).move(x, 0.5, -d / 2 + 0.17, () => b.box(0.16, 0.26, 0.012, { bevel: 0.004, middle: true }));
    jar(b, 0.5, 0.155, 0.4, 0.075, '#b5583a', '#8fd8e4');
    jar(b, -0.5, 0.155, 0.4, 0.06, '#c98a5b', '#f6e6c8');
    for (let k = 0; k < 3; k++) bit(b, ['#f6e6c8', '#e8a93a', '#ffffff'][k] as string, -0.5, 0.155 + k * 0.035, -0.05, 0.15, 0.034, 0.12, { snow: 0.3 });
  },
};

export const place = (kind: WorkshopKind): MeshData => {
  const b = new Builder(900 + Object.keys(DRAW).indexOf(kind));
  DRAW[kind](b);
  return b.build();
};
export const PLACE_KINDS = Object.keys(DRAW) as WorkshopKind[];

/** What moves there: where the fire burns and how high, and where the smoke comes out. */
export const PLACE_LIFE: Partial<Record<WorkshopKind, { fire?: { at: Vec3; size: number }; smoke?: Vec3; steam?: Vec3 }>> = {
  healer: { fire: { at: [0.4, 0.02, 0.34], size: 0.06 }, steam: [0.4, 0.24, 0.34] },
  smokehouse: { smoke: [0, 1.2, 0] },
  oven: { fire: { at: [-0.02, 0.27, 0.27], size: 0.06 }, smoke: [-0.02, 0.8, -0.14] },
  potter: { smoke: [0.42, 0.46, 0.18] },
  commons: { smoke: [-0.38, 1.28, -0.12] },
  brewery: { fire: { at: [0.26, 0.03, 0.4], size: 0.07 }, steam: [0.26, 0.24, 0.36] },
  foundry: { fire: { at: [-0.14, 0.05, 0.2], size: 0.09 }, smoke: [-0.14, 1.12, -0.14] },
  guesthouse: { smoke: [-0.42, 1.46, -0.12] },
  baths: { steam: [0, 0.14, 0] },
};
/** How high each one reaches, for what floats above it. */
export const PLACE_TOP: Record<WorkshopKind, number> = {
  knap: 0.6, rack: 0.85, woodshed: 0.9, ancestors: 0.45, lookout: 2.1, tannery: 0.8, healer: 1.05, smokehouse: 1.3, playground: 0.85, dancefloor: 0.85, oven: 0.95, potter: 1.05,
  boatyard: 1.1, pen: 0.5, mill: 1.1, commons: 1.35, orchard: 0.75, well: 1.1, saltworks: 0.6, weaver: 1.15, brickyard: 0.6, brewery: 0.95, apiary: 0.6, suncircle: 0.95,
  washhouse: 0.85, press: 0.75, stable: 1.15, cartwright: 1.05, foundry: 1.2, archive: 1.15, schoolhouse: 1.35, guesthouse: 1.5, baths: 0.95,
};
