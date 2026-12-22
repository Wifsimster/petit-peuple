import type { Vec3 } from '../engine/math';
import { Builder, type MeshData } from '../engine/mesh';

/** Where they live and what they eat from: hearth, huts, houses of one to three floors, granary, fields. */

export const WOOD = '#9a6d45';
export const WOOD_DARK = '#74502f';
export const WOOD_PALE = '#c79a66';
export const STONE = '#b3aca0';
export const STRAW = '#dcb765';
const GLASS = '#8ecbe0';

// ------------------------------------------------------------ parts

/** A roof of laid tiles (or bundles of straw) over a triangular loft. The ridge runs along x. */
export function gable(b: Builder, w: number, d: number, rise: number, over: number, style: { cover: string; tint?: 0 | 1 | 2; thatch?: boolean; rows?: number; cols?: number; loft?: string }): void {
  const half = d / 2;
  const slope = Math.atan2(rise, half);
  const len = Math.hypot(half, rise) + over;
  const wide = w + over * 1.6;
  const thatch = style.thatch ?? false;
  const rows = style.rows ?? (thatch ? 4 : 7);
  const cols = style.cols ?? Math.max(5, Math.round(wide / (thatch ? 0.09 : 0.13)));
  b.use(style.loft ?? WOOD_DARK, { snow: 0.2 });
  b.slab([[-half - 0.01, 0], [half + 0.01, 0], [0, rise]].map(([x, y]) => [x, y] as const), 0.001);
  b.turn(Math.PI / 2, () => b.slab([[-half, 0], [half, 0], [0, rise]], w));
  for (const side of [0, Math.PI]) {
    b.turn(side, () =>
      b.move(0, rise, 0, () =>
        b.pitch(slope, () => {
          b.use(WOOD_DARK, { snow: 0.4 }).move(0, -0.012, len / 2, () => b.box(wide - 0.03, 0.03, len - 0.02, { bevel: 0, middle: true }));
          for (let r = rows - 1; r >= 0; r--) {
            const step = len / rows;
            for (let c = 0; c < cols; c++) {
              const cw = wide / cols;
              const x = -wide / 2 + (c + 0.5) * cw;
              const jag = (b.random() - 0.5) * (thatch ? 0.09 : 0.022);
              const thick = thatch ? 0.065 : 0.028;
              b.use(style.cover, { tint: style.tint ?? 0, vary: thatch ? 0.13 : 0.11, snow: 1 });
              b.move(x, thatch ? 0.028 : 0.014, (r + 0.5) * step + jag / 2, () =>
                b.pitch(thatch ? -0.1 : -0.075, () => b.box(cw * (thatch ? 1.02 : 0.95), thick, step * 1.28 + jag, { bevel: thatch ? 0 : 0.006, middle: true })),
              );
            }
          }
          // The board that closes each end.
          b.use(thatch ? '#b98f45' : WOOD, { snow: 0.7 });
          for (const s of [-1, 1]) b.move((s * wide) / 2, -0.005, len / 2, () => b.box(0.035, thatch ? 0.1 : 0.07, len, { bevel: 0.01, middle: true }));
        }),
      ),
    );
  }
  // Along the ridge.
  b.use(thatch ? '#c79c4c' : style.cover, { tint: thatch ? 0 : (style.tint ?? 0), vary: 0.08 });
  const caps = Math.round(wide / 0.14);
  for (let c = 0; c < caps; c++) {
    b.move(-wide / 2 + ((c + 0.5) * wide) / caps, rise + (thatch ? 0.035 : 0.018), 0, () => b.box((wide / caps) * 1.06, thatch ? 0.09 : 0.055, thatch ? 0.17 : 0.1, { bevel: 0.022, middle: true }));
  }
}

/** A round roof of straw, ring over ring, on a cone that lets nothing through. */
export function thatchCone(b: Builder, radius: number, height: number, rings: number): void {
  b.use('#a88242', { snow: 0.6 }).lathe([[radius * 0.9, -0.01], [radius * 0.5, height * 0.52], [0, height * 0.96]], 14);
  for (let r = 0; r < rings; r++) {
    const f = r / rings;
    const y = height * f;
    const rad = radius * (1 - f * 0.96);
    const next = radius * (1 - ((r + 1) / rings) * 0.96);
    const len = Math.hypot(rad - next, height / rings) * 1.42;
    const lean = Math.atan2(height / rings, rad - next);
    const n = Math.max(7, Math.round(rad * 44));
    for (let k = 0; k < n; k++) {
      const jag = (b.random() - 0.5) * 0.06;
      b.use(STRAW, { vary: 0.13, snow: 1 });
      b.turn((k / n) * Math.PI * 2 + r * 0.3, () =>
        b.move(0, y + (height / rings) * 0.42, (rad + next) / 2 + 0.012, () =>
          b.pitch(lean - 0.07, () => b.box(((rad * Math.PI * 2) / n) * 1.12, 0.05, len + jag, { bevel: 0, middle: true, taperZ: 1 })),
        ),
      );
    }
  }
  b.use('#b98f45').move(0, height * 0.94, 0, () => b.lathe([[0.06, 0], [0.075, 0.04], [0.035, 0.07], [0.045, 0.11], [0, 0.15]], 8));
}

function door(b: Builder, h: number, w = 0.23): void {
  b.use('#c9c0b0', { snow: 0.6 }).move(0, -0.12, 0.05, () => b.box(w + 0.13, 0.15, 0.15, { bevel: 0.015 }));
  b.use(WOOD_DARK, { snow: 0.1 }).box(w + 0.07, h + 0.045, 0.05, { bevel: 0.014 });
  for (let k = 0; k < 3; k++) b.use('#8c5a35', { vary: 0.1, snow: 0 }).move((k - 1) * (w / 3), 0.01, 0.03, () => b.box(w / 3 - 0.006, h - 0.01, 0.02, { bevel: 0.006 }));
  b.use('#5b5f63', { snow: 0 }).move(w * 0.28, h * 0.48, 0.055, () => b.ball(0.013));
  for (const y of [0.22, 0.75]) b.move(-w * 0.12, h * y, 0.052, () => b.box(w * 0.7, 0.016, 0.006, { bevel: 0 }));
}

function window(b: Builder, w: number, h: number, shutters: boolean, blooms: boolean): void {
  b.use(WOOD_DARK, { snow: 0.2 }).box(w + 0.05, h + 0.05, 0.035, { bevel: 0.01, middle: true });
  b.use(GLASS, { glow: 1, snow: 0, vary: 0 }).move(0, 0, 0.012, () => b.box(w, h, 0.022, { bevel: 0, middle: true }));
  b.use('#e9dcc4', { snow: 0.2 }).move(0, 0, 0.022, () => {
    b.box(0.014, h, 0.014, { bevel: 0, middle: true });
    b.box(w, 0.014, 0.014, { bevel: 0, middle: true });
  });
  if (shutters) {
    for (const s of [-1, 1]) {
      b.use('#ffffff', { tint: 2, vary: 0.05, snow: 0.1 }).move(s * (w * 0.75 + 0.02), 0, 0.012, () => b.box(w * 0.46, h + 0.03, 0.022, { bevel: 0.006, middle: true }));
    }
  }
  if (blooms) {
    b.use(WOOD).move(0, -h / 2 - 0.05, 0.05, () => b.box(w + 0.05, 0.05, 0.07, { bevel: 0.01, middle: true }));
    const colours = ['#ff7fa8', '#ffe066', '#ff6b4a', '#ffffff'];
    for (let k = 0; k < 6; k++) {
      const x = -w / 2 + ((k + 0.5) * w) / 6;
      b.use('#6ea64a', { sway: 0.02, snow: 0.6 }).move(x, -h / 2 - 0.015, 0.055, () => b.ball(0.026, 0.022, 0.024, { detail: 0 }));
      b.use(colours[Math.floor(b.random() * 4)], { sway: 0.02, snow: 0.6 }).move(x + 0.004, -h / 2 + 0.006, 0.064, () => b.ball(0.017, 0.015, 0.017, { detail: 0 }));
    }
  }
}

function chimney(b: Builder, h: number): void {
  for (let k = 0; k < Math.ceil(h / 0.075); k++) b.use(k % 2 ? '#a49b8d' : '#b8ae9d', { vary: 0.08 }).move(0, k * 0.075, 0, () => b.box(0.155, 0.074, 0.155, { bevel: 0.012 }));
  b.use('#c4bbab').move(0, h, 0, () => b.box(0.2, 0.045, 0.2, { bevel: 0.012 }));
  b.use('#b8623f').move(0, h + 0.04, 0, () => b.lathe([[0.05, 0], [0.042, 0.07], [0.05, 0.075], [0.03, 0.075]], 8));
}

function barrel(b: Builder, s = 1): void {
  b.size(s, s, s, () => {
    b.use(WOOD, { vary: 0.08 }).lathe([[0, 0], [0.068, 0], [0.083, 0.06], [0.083, 0.12], [0.068, 0.18], [0.058, 0.18], [0.058, 0.165], [0, 0.165]], 10, { smooth: false });
    b.use('#6b7075', { snow: 0.3 });
    for (const y of [0.04, 0.135]) b.move(0, y, 0, () => b.lathe([[0.08, 0], [0.087, 0.002], [0.087, 0.018], [0.08, 0.02]], 10));
  });
}

function logs(b: Builder, n: number): void {
  for (let k = 0; k < n; k++) {
    const row = k < Math.ceil(n * 0.6) ? 0 : 1;
    const x = (row ? k - Math.ceil(n * 0.6) + 0.5 : k) * 0.075;
    b.move(x, 0.035 + row * 0.065, 0, () =>
      b.pitch(Math.PI / 2, () => {
        b.use('#8a6446', { vary: 0.1 }).move(0, -0.11, 0, () => b.cylinder(0.036, 0.036, 0.22, 7));
        b.use('#e0b987', { vary: 0.05 }).move(0, 0.111, 0, () => b.lathe([[0.03, 0], [0, 0.002]], 7));
      }),
    );
  }
}
export { barrel, chimney, door, logs, window };

// ------------------------------------------------------------- hearth

export const campfire = (): MeshData => {
  const b = new Builder(201);
  b.use('#4a403a', { snow: 0 }).move(0, -0.03, 0, () => b.lathe([[0.27, 0], [0.24, 0.045], [0, 0.05]], 14));
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    b.use(k % 3 ? '#a8a49c' : '#8f8b84', { vary: 0.1, snow: 0.2 }).move(Math.cos(a) * 0.25, 0.015, Math.sin(a) * 0.25, () => b.turn(k, () => b.ball(0.065, 0.055, 0.055, { detail: 1, rough: 0.12, flat: true })));
  }
  for (let k = 0; k < 5; k++) {
    const a = k * 1.257 + 0.3;
    b.use('#6b4a31', { snow: 0 }).tube([[Math.cos(a) * 0.19, 0.0, Math.sin(a) * 0.19], [Math.cos(a) * -0.03, 0.22, Math.sin(a) * -0.03]], [0.032, 0.024], 6);
  }
  for (let k = 0; k < 6; k++) b.use(k % 2 ? '#ff6a1f' : '#c93a12', { glow: 2, snow: 0 }).move((b.random() - 0.5) * 0.2, 0.02, (b.random() - 0.5) * 0.2, () => b.ball(0.026, 0.018, 0.024, { detail: 0 }));
  // Logs to sit on.
  for (const a of [0.5, 2.5, 4.5]) {
    b.turn(a, () =>
      b.move(0, 0.05, 0.58, () =>
        b.roll(Math.PI / 2, () => {
          b.use('#94694a', { vary: 0.06 }).move(0, -0.2, 0, () => b.cylinder(0.06, 0.055, 0.4, 8));
          b.use('#e0b987').move(0, 0.201, 0, () => b.lathe([[0.05, 0], [0, 0.002]], 8));
        }),
      ),
    );
  }
  return b.build(0.7);
};

/** The pot over the fire, once they cook. */
export const cookpot = (): MeshData => {
  const b = new Builder(202);
  for (let k = 0; k < 3; k++) {
    const a = k * 2.094;
    b.use(WOOD_DARK, { snow: 0.5 }).tube([[Math.cos(a) * 0.3, -0.02, Math.sin(a) * 0.3], [Math.cos(a) * -0.02, 0.62, Math.sin(a) * -0.02]], [0.017, 0.013], 5);
  }
  b.use('#6d5a44', { snow: 0 }).tube([[0, 0.58, 0], [0, 0.42, 0]], 0.006, 4);
  b.use('#7d4a34', { snow: 0.2 }).move(0, 0.27, 0, () => b.lathe([[0, 0], [0.07, 0.012], [0.1, 0.07], [0.085, 0.13], [0.095, 0.145], [0.075, 0.145], [0.07, 0.12], [0, 0.12]], 11));
  return b.build(0.5);
};

export const hut = (v: number): MeshData => {
  const b = new Builder(211 + v);
  b.use('#a39a8c', { snow: 0.6 });
  for (let k = 0; k < 15; k++) {
    const a = (k / 15) * Math.PI * 2;
    if (Math.abs(a) < 0.3 || a > 6.0) continue;
    b.move(Math.sin(a) * 0.45, -0.02, Math.cos(a) * 0.45, () => b.ball(0.07, 0.06, 0.06, { detail: 1, rough: 0.12, flat: true }));
  }
  // Wattle: upright stakes and withies woven between them.
  b.use('#c89f68', { vary: 0.02, snow: 0.2 }).move(0, -0.08, 0, () => b.lathe([[0.4, 0], [0.42, 0.16], [0.41, 0.46]], 18));
  for (let row = 0; row < 7; row++) {
    b.use(row % 2 ? '#b98f58' : '#d2ab74', { vary: 0.06, snow: 0.2 });
    const y = 0.03 + row * 0.052;
    for (let k = 0; k < 18; k++) {
      if (k === 0 || k === 17) continue;
      const a0 = (k / 18) * Math.PI * 2;
      const a1 = ((k + 1) / 18) * Math.PI * 2;
      const r = 0.425 + ((k + row) % 2 ? 0.014 : -0.004);
      b.tube([[Math.sin(a0) * r, y, Math.cos(a0) * r], [Math.sin(a1) * r, y, Math.cos(a1) * r]], 0.022, 4);
    }
  }
  b.use(WOOD_DARK, { snow: 0.2 });
  for (let k = 0; k < 9; k++) {
    const a = ((k + 0.5) / 9) * Math.PI * 2;
    b.tube([[Math.sin(a) * 0.45, -0.05, Math.cos(a) * 0.45], [Math.sin(a) * 0.43, 0.42, Math.cos(a) * 0.43]], 0.02, 5);
  }
  // The way in: a frame, a dark warmth inside, a hide drawn aside.
  b.move(0, 0, 0.41, () => {
    b.use('#3b2a20', { glow: 1, snow: 0, vary: 0 }).box(0.24, 0.37, 0.05, { bevel: 0 });
    b.use(WOOD_DARK, { snow: 0.4 });
    for (const s of [-1, 1]) b.tube([[s * 0.14, -0.05, 0.03], [s * 0.125, 0.4, 0.02]], 0.024, 6);
    b.tube([[-0.18, 0.385, 0.03], [0.18, 0.385, 0.03]], 0.024, 6);
    b.use(['#b77c4e', '#9c6a4a', '#c08a5c'][v], { snow: 0.1 }).face([[-0.13, 0.37, 0.045], [-0.12, 0.05, 0.08], [-0.03, 0.12, 0.065], [0.01, 0.37, 0.045]]);
  });
  b.move(0, 0.36, 0, () => thatchCone(b, 0.64, 0.62 + v * 0.05, 5));
  if (v === 0) b.move(0.5, 0, 0.28, () => barrel(b, 0.85));
  else if (v === 1) b.move(0.42, 0, 0.34, () => b.turn(0.9, () => logs(b, 5)));
  else {
    // A hide stretched to dry.
    b.move(-0.52, 0, 0.3, () =>
      b.turn(-0.7, () => {
        b.use(WOOD_DARK);
        for (const s of [-1, 1]) b.tube([[s * 0.13, -0.03, 0], [s * 0.12, 0.38, -0.04]], 0.012, 5);
        for (const y of [0.08, 0.34]) b.tube([[-0.16, y, 0], [0.16, y, 0]], 0.01, 5);
        b.use('#caa27a').slab([[-0.09, 0.12], [0.08, 0.11], [0.11, 0.2], [0.08, 0.31], [-0.08, 0.32], [-0.11, 0.22]], 0.012);
      }),
    );
  }
  return b.build();
};

// ------------------------------------------------------------- houses

const WALL_H = 0.52;
/** Height of the eaves of a house, floor by floor; the smoke and the signs want to know. */
export const eaves = (floors: number): number => 0.08 + floors * WALL_H;

/**
 * A house of stone, plaster and timber. `v` picks one of its plans: gable to
 * the street, eaves to the street with a dormer, or with a wing.
 * Roof is tint 1, shutters tint 2.
 */
export const house = (floors: number, v: number, thatch = false): MeshData => {
  const b = new Builder(300 + floors * 10 + v + (thatch ? 100 : 0));
  const wide = v === 0 ? 0.86 : 1.02;
  const deep = v === 0 ? 0.98 : 0.8;
  const top = eaves(floors);
  const plaster = ['#f3e6cd', '#f0dcc0', '#efe3d3', '#f4e2c6'][(v + floors) % 4];

  // Fieldstones up to the knee, sunk deep enough for any slope.
  b.use('#8f8779', { snow: 0.3 }).move(0, -0.35, 0, () => b.box(wide + 0.02, 0.45, deep + 0.02, { bevel: 0.02 }));
  for (const [len, turn, off] of [[wide, 0, deep], [wide, Math.PI, deep], [deep, Math.PI / 2, wide], [deep, -Math.PI / 2, wide]] as const) {
    b.turn(turn, () => {
      const n = Math.round(len / 0.13);
      for (let k = 0; k < n; k++) {
        const x = -len / 2 + ((k + 0.5) * len) / n;
        b.use(k % 3 ? STONE : '#9c968b', { vary: 0.12, snow: 0.5 }).move(x, -0.06 + b.random() * 0.02, off / 2 + 0.005, () => b.box((len / n) * 0.96, 0.15 + b.random() * 0.05, 0.05, { bevel: 0.016 }));
      }
    });
  }
  // Walls, then the timber that holds them.
  b.use(plaster, { vary: 0.02, snow: 0.2 });
  for (let f = 0; f < floors; f++) {
    const grow = f * 0.035;
    b.move(0, 0.08 + f * WALL_H, 0, () => b.box(wide + grow, WALL_H, deep + grow, { bevel: 0.008 }));
    b.use(WOOD, { snow: 0.7 }).move(0, 0.08 + f * WALL_H - 0.02, 0, () => b.box(wide + grow + 0.05, 0.05, deep + grow + 0.05, { bevel: 0.01 }));
    b.use(plaster, { vary: 0.02, snow: 0.2 });
  }
  b.use(WOOD, { vary: 0.06, snow: 0.3 });
  for (let f = 0; f < floors; f++) {
    const grow = f * 0.035;
    const y = 0.08 + f * WALL_H;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) b.move((sx * (wide + grow)) / 2, y, (sz * (deep + grow)) / 2, () => b.box(0.07, WALL_H, 0.07, { bevel: 0.012 }));
    }
    // Braces on the sides, as carpenters like them.
    for (const [turn, len, off] of [[Math.PI / 2, deep, wide], [-Math.PI / 2, deep, wide], [Math.PI, wide, deep]] as const) {
      b.turn(turn, () =>
        b.move(0, y + WALL_H / 2, (off + grow) / 2 + 0.008, () => {
          for (const s of [-1, 1]) b.move((s * len) / 3.4, 0, 0, () => b.roll(s * 0.5, () => b.box(0.045, WALL_H * 1.02, 0.02, { bevel: 0.005, middle: true })));
          b.box(0.05, WALL_H, 0.022, { bevel: 0.005, middle: true });
        }),
      );
    }
  }
  const cover = thatch ? { cover: STRAW, thatch: true, loft: plaster } : { cover: '#ffffff', tint: 1 as const, loft: plaster };
  const grow = (floors - 1) * 0.035;
  const rise = v === 0 ? 0.62 : 0.52;
  b.move(0, top, 0, () => (v === 0 ? b.turn(Math.PI / 2, () => gable(b, deep + grow, wide + grow, rise, 0.13, cover)) : gable(b, wide + grow, deep + grow, rise, 0.13, cover)));

  const front = (deep + grow * 0) / 2;
  b.move(v === 1 ? 0.18 : v === 2 ? -0.2 : 0, 0.05, front + 0.012, () => door(b, 0.41));
  // A small roof over the door.
  b.move(v === 1 ? 0.18 : v === 2 ? -0.2 : 0, 0.52, front + 0.09, () => {
    b.use(thatch ? STRAW : '#ffffff', { tint: thatch ? 0 : 1, vary: 0.1 });
    for (let k = 0; k < 4; k++) b.move((k - 1.5) * 0.095, 0, 0, () => b.pitch(0.42, () => b.box(0.09, 0.026, 0.22, { bevel: 0.006, middle: true })));
    b.use(WOOD_DARK);
    for (const s of [-1, 1]) b.tube([[s * 0.17, -0.16, -0.08], [s * 0.17, -0.03, 0.07]], 0.012, 4);
  });
  b.use('#ffd27a', { glow: 3, snow: 0 }).move(v === 1 ? 0.36 : v === 2 ? -0.01 : 0.21, 0.36, front + 0.05, () => b.box(0.045, 0.06, 0.045, { bevel: 0.008 }));

  // Windows: beside the door, on the sides, two on each floor above.
  if (v === 1) b.move(-0.24, 0.34, front + 0.012, () => window(b, 0.17, 0.18, true, true));
  if (v === 2) b.move(0.25, 0.34, front + 0.012, () => window(b, 0.17, 0.18, true, true));
  for (const s of [-1, 1]) b.turn((s * Math.PI) / 2, () => b.move(0.02, 0.36, wide / 2 + 0.014, () => window(b, 0.15, 0.17, v !== 2, false)));
  for (let f = 1; f < floors; f++) {
    const y = 0.08 + f * WALL_H + WALL_H * 0.52;
    const out = (f * 0.035) / 2 + 0.012;
    for (const s of [-1, 1]) b.move(s * wide * 0.25, y, front + out, () => window(b, 0.15, 0.19, true, b.random() < 0.6));
    for (const s of [-1, 1]) b.turn((s * Math.PI) / 2, () => b.move(0, y, wide / 2 + out, () => window(b, 0.15, 0.18, false, b.random() < 0.3)));
    b.turn(Math.PI, () => b.move(0, y, deep / 2 + out, () => window(b, 0.15, 0.18, false, false)));
  }
  if (v === 0) b.move(0, top + 0.2, front + grow / 2 + 0.008, () => window(b, 0.14, 0.15, false, false));
  if (v === 1) {
    // A dormer: a window with a roof of its own.
    b.move(-0.2, top + 0.1, 0.24, () => {
      b.use(plaster, { vary: 0.02 }).box(0.26, 0.24, 0.3, { bevel: 0.008 });
      b.move(0, 0.13, 0.152, () => window(b, 0.13, 0.13, false, false));
      b.move(0, 0.23, -0.02, () => b.turn(Math.PI / 2, () => gable(b, 0.32, 0.27, 0.16, 0.05, { ...cover, rows: 2, cols: thatch ? 5 : 3 })));
    });
  }
  if (v === 2) {
    // A lean-to on the side, for tools and wood.
    b.move(wide / 2 + 0.15, 0, -0.04, () => {
      b.use(WOOD, { vary: 0.1 });
      for (let k = 0; k < 5; k++) b.move(0, -0.2, -0.24 + k * 0.12, () => b.box(0.28, 0.56, 0.112, { bevel: 0.01 }));
      b.move(0.0, 0.42, 0, () => b.roll(-0.42, () => {
        b.use(thatch ? STRAW : '#ffffff', { tint: thatch ? 0 : 1, vary: 0.1 });
        for (let k = 0; k < 5; k++) for (let r = 0; r < 2; r++) b.move(-0.1 + r * 0.19, 0.02 - r * 0.012, -0.27 + k * 0.135, () => b.roll(0.06, () => b.box(0.24, 0.03, 0.128, { bevel: 0.006, middle: true })));
      }));
    });
  }
  // The chimney comes out behind the ridge.
  const cx = v === 0 ? 0.2 : v === 1 ? 0.32 : 0.2;
  b.move(cx, top + 0.12, v === 0 ? -0.24 : -0.16, () => chimney(b, rise + 0.12));

  if (v === 0) b.move(-0.33, 0, front + 0.12, () => barrel(b, 0.95));
  if (v === 1) b.move(-0.52, 0, front + 0.02, () => b.turn(0, () => logs(b, 7)));
  if (v === 2) {
    b.move(0.42, 0, front + 0.13, () => barrel(b, 0.85));
    // Ivy climbs the corner.
    b.use('#6e9f48', { vary: 0.16, sway: 0.01 });
    for (let k = 0; k < 55; k++) {
      const h = b.random() ** 1.4 * top * 0.95;
      b.leaf([wide / 2 - 0.02 - b.random() * 0.2 * (1.2 - h), h, front + 0.02], [0.2, 0.15, 1], 0.07, 0.8 + b.random() * 0.3, 0.01, 0.6);
    }
  }
  return b.build();
};
/** Where the smoke leaves a house. */
export const flue = (floors: number, v: number): Vec3 => [v === 1 ? 0.32 : 0.2, eaves(floors) + (v === 0 ? 0.62 : 0.52) + 0.32, v === 0 ? -0.24 : -0.16];

// ------------------------------------------------------ building site

/** Poles, planks and a ladder around whatever goes up; a unit square, one tile high. */
export const scaffold = (): MeshData => {
  const b = new Builder(401);
  b.use(WOOD_PALE, { vary: 0.08 });
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) b.tube([[x * 0.5, -0.1, z * 0.5], [x * 0.5, 1.05, z * 0.5]], 0.02, 5);
    for (const y of [0.34, 0.72]) {
      b.tube([[x * 0.52, y, -0.56], [x * 0.52, y, 0.56]], 0.014, 5);
      b.tube([[-0.56, y, x * 0.52], [0.56, y, x * 0.52]], 0.014, 5);
    }
  }
  b.use('#d8ae78', { vary: 0.1 });
  for (let k = 0; k < 3; k++) b.move(0, 0.735, 0.44 + k * 0.05, () => b.box(1.06, 0.02, 0.046, { bevel: 0.004 }));
  b.move(0.34, 0, 0.6, () =>
    b.pitch(-0.14, () => {
      b.use(WOOD);
      for (const s of [-1, 1]) b.tube([[s * 0.07, -0.05, 0], [s * 0.07, 0.86, 0]], 0.013, 5);
      for (let k = 0; k < 7; k++) b.tube([[-0.07, 0.08 + k * 0.11, 0], [0.07, 0.08 + k * 0.11, 0]], 0.01, 4);
    }),
  );
  return b.build(0.3);
};
/** What lies about a building site. */
export const materials = (): MeshData => {
  const b = new Builder(402);
  b.move(-0.1, 0, 0, () => logs(b, 6));
  for (let k = 0; k < 6; k++) b.use('#b6b0a5', { vary: 0.1 }).move(0.42 + (k % 3) * 0.1, k > 2 ? 0.075 : 0, 0.02 + (k > 2 ? 0.02 : 0), () => b.box(0.09, 0.075, 0.12, { bevel: 0.014 }));
  return b.build(0.6);
};

// ------------------------------------------------------ granary, fields

export const granary = (): MeshData => {
  const b = new Builder(411);
  // Mushroom stones keep the mice out.
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      b.use(STONE, { vary: 0.08 }).move(x * 0.28, -0.2, z * 0.28, () => b.lathe([[0.075, 0], [0.05, 0.38], [0.11, 0.4], [0.1, 0.45], [0, 0.46]], 9));
    }
  }
  b.use(WOOD_DARK).move(0, 0.25, 0, () => b.box(0.8, 0.06, 0.8, { bevel: 0.015 }));
  // Staves all around, held by two hoops.
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2;
    b.use(k % 2 ? '#c9995f' : '#b98a52', { vary: 0.08, snow: 0.2 }).turn(a, () => b.move(0, 0.31, 0.36, () => b.pitch(0.06, () => b.box(0.122, 0.5, 0.045, { bevel: 0.01 }))));
  }
  b.use('#b98a52').move(0, 0.31, 0, () => b.lathe([[0.35, 0], [0.37, 0.5]], 16));
  b.use(WOOD_DARK, { snow: 0.3 });
  for (const y of [0.4, 0.7]) b.move(0, y, 0, () => b.lathe([[0.385 + (y - 0.4) * 0.09, 0], [0.4 + (y - 0.4) * 0.09, 0.005], [0.4 + (y - 0.4) * 0.09, 0.035], [0.385 + (y - 0.4) * 0.09, 0.04]], 20));
  b.move(0, 0.36, 0.385, () => {
    b.use(WOOD_DARK).box(0.24, 0.32, 0.04, { bevel: 0.01 });
    b.use('#8c5a35').move(0, 0.02, 0.012, () => b.box(0.19, 0.28, 0.035, { bevel: 0.008 }));
  });
  b.move(0, 0.79, 0, () => thatchCone(b, 0.62, 0.56, 5));
  b.move(0, 0, 0.62, () =>
    b.pitch(-0.42, () => {
      b.use(WOOD);
      for (const s of [-1, 1]) b.tube([[s * 0.08, -0.06, 0], [s * 0.08, 0.44, 0]], 0.015, 5);
      for (let k = 0; k < 4; k++) b.tube([[-0.08, 0.06 + k * 0.1, 0], [0.08, 0.06 + k * 0.1, 0]], 0.012, 4);
    }),
  );
  // Sacks and a basket of the last harvest.
  for (const [x, z, s] of [[0.4, 0.45, 1], [0.53, 0.36, 0.85], [-0.45, 0.46, 0.95]] as const) {
    b.use('#dcc39a', { vary: 0.07 }).move(x, -0.01, z, () => b.size(s, s, s, () => b.lathe([[0, 0], [0.08, 0], [0.1, 0.07], [0.075, 0.16], [0.028, 0.19], [0.05, 0.23], [0, 0.22]], 9)));
  }
  return b.build();
};

/** The bed of a field: furrows between low wattle borders. */
export const field = (): MeshData => {
  const b = new Builder(421);
  b.use('#7d5638', { vary: 0.04, snow: 0.9 }).move(0, -0.22, 0, () => b.box(0.98, 0.26, 0.98, { bevel: 0.03 }));
  for (let k = 0; k < 5; k++) {
    b.move(-0.36 + k * 0.18, 0.02, 0, () => {
      b.use('#8d6342', { vary: 0.07, snow: 1 });
      for (let s = 0; s < 5; s++) b.move(0, 0, -0.36 + s * 0.18, () => b.box(0.125, 0.065 + b.random() * 0.015, 0.19, { bevel: 0.034, taper: 0.8 }));
    });
  }
  b.use('#a07a50', { vary: 0.1 });
  for (const s of [-1, 1]) {
    b.tube([[s * 0.49, 0.045, -0.5], [s * 0.485, 0.06, 0], [s * 0.49, 0.045, 0.5]], 0.028, 5);
    b.tube([[-0.5, 0.045, s * 0.49], [0, 0.06, s * 0.485], [0.5, 0.045, s * 0.49]], 0.028, 5);
  }
  return b.build(0.6);
};

/** A field's worth of crop at its full height: scaled down while it grows. Leaves are tint 1, what is reaped tint 2. */
export const wheat = (): MeshData => {
  const b = new Builder(431);
  const r = b.random;
  for (let row = 0; row < 5; row++) {
    for (let k = 0; k < 9; k++) {
      const x = -0.36 + row * 0.18 + (r() - 0.5) * 0.05;
      const z = -0.4 + k * 0.1 + (r() - 0.5) * 0.05;
      const h = 0.36 + r() * 0.09;
      b.use('#ffffff', { tint: 1, sway: 0.14, vary: 0.1, snow: 0.5 });
      for (let s = 0; s < 3; s++) {
        const a = k * 1.7 + s * 2.1;
        b.blade([x, 0, z], [Math.cos(a) * 0.18, 1, Math.sin(a) * 0.18], h, 0.022, [Math.cos(a), 0.7, Math.sin(a)], 0.8 + r() * 0.2, 0.14);
      }
      b.use('#ffffff', { tint: 2, sway: 0.16, vary: 0.09, snow: 0.6 });
      for (let s = 0; s < 3; s++) {
        const a = k * 1.7 + s * 2.1;
        const top: Vec3 = [x + Math.cos(a) * 0.18 * h, h * 0.93, z + Math.sin(a) * 0.18 * h];
        b.blade(top, [Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4], 0.115, 0.045, [Math.cos(a), 0.6, Math.sin(a)], 1, 0.17, 0.02);
        b.blade(top, [Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4], 0.115, 0.045, [-Math.sin(a), 0.6, Math.cos(a)], 0.9, 0.17, 0.02);
      }
    }
  }
  return b.build(0.35);
};
export const cabbages = (): MeshData => {
  const b = new Builder(432);
  const r = b.random;
  for (let row = 0; row < 5; row++) {
    for (let k = 0; k < 5; k++) {
      const x = -0.36 + row * 0.18;
      const z = -0.36 + k * 0.18;
      b.use('#ffffff', { tint: 1, vary: 0.08, snow: 0.8, sway: 0.02 });
      for (let s = 0; s < 8; s++) {
        const a = s * 2.4 + r();
        const out = s < 5 ? 0.45 : 1.3;
        b.blade([x, 0.02, z], [Math.cos(a), out, Math.sin(a)], s < 5 ? 0.13 : 0.1, 0.1, [Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4], s < 5 ? 0.72 : 0.95, 0.02, 0.02);
      }
      b.use('#eaf5cf', { tint: 1, snow: 0.8 }).move(x, 0.05, z, () => b.ball(0.055, 0.05, 0.055, { under: 0.6 }));
    }
  }
  return b.build(0.5);
};
export const pumpkins = (): MeshData => {
  const b = new Builder(433);
  const r = b.random;
  for (let k = 0; k < 11; k++) {
    const x = -0.36 + (k % 5) * 0.18;
    const z = -0.34 + Math.floor(k / 4) * 0.32 + (r() - 0.5) * 0.12;
    b.use('#ffffff', { tint: 1, vary: 0.12, snow: 0.8, sway: 0.05 });
    for (let s = 0; s < 6; s++) {
      const a = s * 1.05 + r();
      b.blade([x, 0.05, z], [Math.cos(a), 0.45, Math.sin(a)], 0.15, 0.11, [0, 1, 0], 0.75 + r() * 0.3, 0.05, 0.05);
    }
  }
  for (let k = 0; k < 7; k++) {
    const x = -0.33 + ((k * 3) % 5) * 0.165;
    const z = -0.32 + (k % 4) * 0.21;
    const s = 0.75 + r() * 0.5;
    b.move(x, 0.045 * s, z, () => {
      b.use('#ffffff', { tint: 2, vary: 0.08, snow: 0.8 }).ball(0.075 * s, 0.055 * s, 0.075 * s, { detail: 2, shape: (v) => 1 + 0.09 * Math.cos(Math.atan2(v[0], v[2]) * 7) * (1 - v[1] * v[1]) });
      b.use('#6d7b3a').tube([[0, 0.045 * s, 0], [0.012, 0.075 * s, 0.006]], [0.012, 0.008], 5);
    });
  }
  return b.build(0.5);
};

export const scarecrow = (): MeshData => {
  const b = new Builder(434);
  b.use(WOOD_DARK).tube([[0, -0.05, 0], [0, 0.52, 0]], 0.016, 5);
  b.tube([[-0.2, 0.38, 0], [0.2, 0.38, 0]], 0.013, 5);
  b.use('#c4543a', { sway: 0.03 }).move(0, 0.2, 0, () => b.lathe([[0.1, 0], [0.075, 0.14], [0.05, 0.2]], 8));
  for (const s of [-1, 1]) b.use('#c4543a', { sway: 0.03 }).tube([[s * 0.03, 0.385, 0], [s * 0.17, 0.375, 0]], [0.042, 0.034], 6);
  b.use(STRAW, { vary: 0.15, sway: 0.03 });
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) b.blade([s * 0.16, 0.375, 0], [s, (k - 2) * 0.3, Math.sin(k) * 0.4], 0.08, 0.014, [0, 1, 0.2], 1, 0.03);
  b.use('#e8cf96').move(0, 0.48, 0, () => b.ball(0.07));
  b.use('#3a2a22');
  for (const s of [-1, 1]) b.move(s * 0.026, 0.49, 0.064, () => b.ball(0.009, 0.009, 0.006, { detail: 0 }));
  b.use('#b98f45', { vary: 0.05 }).move(0, 0.525, 0, () => b.lathe([[0.13, 0], [0.13, 0.008], [0.06, 0.018], [0.05, 0.07], [0, 0.085]], 10));
  return b.build(0.5);
};
