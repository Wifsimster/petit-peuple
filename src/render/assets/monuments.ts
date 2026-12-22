import type { Vec3 } from '../engine/math';
import { Builder, type MeshData } from '../engine/mesh';
import { barrel, door, gable, STONE, STRAW, window, WOOD, WOOD_DARK, WOOD_PALE } from './homes';

/** What they raise together: the sanctuary in its three ages, and the nine shapes of a building of their own. */

const PALE = '#e6dcc8';
const SLATE = '#5f7f99';

/** Courses of cut stone around a square or round body, one block at a time. */
function courses(b: Builder, w: number, d: number, h: number, options: { row?: number; stone?: string; other?: string; block?: number; taper?: number } = {}): void {
  const { row = 0.13, stone = STONE, other = '#a39b8e', block = 0.2, taper = 1 } = options;
  const rows = Math.max(1, Math.round(h / row));
  const rh = h / rows;
  b.use('#8d8578', { snow: 0.4 }).box(w - 0.03, h, d - 0.03, { bevel: 0.01, taper });
  for (let r = 0; r < rows; r++) {
    const k = 1 + (taper - 1) * ((r + 0.5) / rows);
    for (const [len, turn, off] of [[w * k, 0, d * k], [w * k, Math.PI, d * k], [d * k, Math.PI / 2, w * k], [d * k, -Math.PI / 2, w * k]] as const) {
      b.turn(turn, () => {
        const n = Math.max(1, Math.round(len / block));
        for (let c = 0; c < n; c++) {
          const shift = r % 2 ? 0.5 : 0;
          if (shift && c === n - 1) continue;
          const x = -len / 2 + ((c + 0.5 + shift) * len) / n;
          b.use((c * 7 + r * 3) % 5 < 2 ? other : stone, { vary: 0.07, snow: 0.6 }).move(x, r * rh + 0.002, off / 2 - 0.012, () => b.box((len / n) * 0.965, rh * 0.94, 0.035, { bevel: 0.012 }));
        }
      });
    }
  }
}
function drum(b: Builder, r0: number, r1: number, h: number, rows: number, sides: number): void {
  b.use('#8d8578', { snow: 0.4 }).lathe([[r0 - 0.015, 0], [r1 - 0.015, h]], sides);
  for (let r = 0; r < rows; r++) {
    const rad = r0 + ((r1 - r0) * (r + 0.5)) / rows;
    const rh = h / rows;
    for (let k = 0; k < sides; k++) {
      b.use((k * 5 + r * 3) % 7 < 3 ? '#a59d90' : STONE, { vary: 0.08, snow: 0.6 }).turn(((k + (r % 2) * 0.5) / sides) * Math.PI * 2, () => b.move(0, r * rh, rad - 0.022, () => b.box(((rad * Math.PI * 2) / sides) * 0.96, rh * 0.94, 0.05, { bevel: 0.012 })));
    }
  }
}
export { courses, drum };

function column(b: Builder, r: number, h: number): void {
  b.use(PALE, { vary: 0.02 }).box(r * 3, 0.05, r * 3, { bevel: 0.01 });
  b.use('#efe6d4', { vary: 0.02 }).move(0, 0.05, 0, () => b.lathe([[r * 1.25, 0], [r * 1.25, 0.02], [r, 0.04], [r * 1.02, h * 0.4], [r * 0.86, h - 0.12], [r * 1.15, h - 0.07]], 12));
  b.use(PALE, { vary: 0.02 }).move(0, h - 0.04, 0, () => b.box(r * 2.9, 0.045, r * 2.9, { bevel: 0.01 }));
}

function ember(b: Builder, y: number, r: number): void {
  b.use('#6d6a68').move(0, y, 0, () => b.lathe([[r * 0.35, 0], [r * 0.3, 0.05], [r * 0.9, 0.11], [r, 0.16], [r * 0.82, 0.16], [r * 0.7, 0.12], [0, 0.12]], 12));
  for (let k = 0; k < 5; k++) b.use('#ff8a2e', { glow: 2, snow: 0 }).move(Math.cos(k * 1.26) * r * 0.4, y + 0.13, Math.sin(k * 1.26) * r * 0.4, () => b.ball(r * 0.2, r * 0.13, r * 0.2, { detail: 0 }));
}

// ---------------------------------------------------------- sanctuary

/** 0: an altar of raw stones; 1: a ring of standing stones; 2: a small temple. */
export const shrine = (tier: number): MeshData => {
  const b = new Builder(501 + tier);
  if (tier === 0) {
    b.use('#a29b8f').move(0, -0.08, 0, () => b.lathe([[0.44, 0], [0.43, 0.1], [0, 0.115]], 11, { smooth: false, rough: 0.05 }));
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      b.use(k % 2 ? '#b8b1a5' : '#9d968a', { vary: 0.08 }).move(Math.cos(a) * 0.4, 0.02, Math.sin(a) * 0.4, () => b.ball(0.07, 0.06, 0.065, { flat: true, rough: 0.1 }));
    }
    b.use('#c2bbae', { vary: 0.05 }).move(0, 0.03, -0.05, () => b.box(0.17, 0.24, 0.15, { bevel: 0.03, taper: 0.9 }));
    b.move(0, 0.25, -0.05, () => b.turn(0.14, () => b.box(0.42, 0.075, 0.27, { bevel: 0.025 })));
    b.use('#b3ab9e').move(0, 0.05, -0.32, () => b.pitch(-0.05, () => b.box(0.25, 0.62, 0.12, { bevel: 0.05, taper: 0.7 })));
    // A sun cut into the upright stone.
    b.use('#e9b64c', { snow: 0 }).move(0, 0.45, -0.272, () => {
      b.pitch(Math.PI / 2, () => b.lathe([[0.05, 0], [0.05, 0.012], [0, 0.014]], 14));
      for (let k = 0; k < 8; k++) b.roll((k / 8) * Math.PI * 2, () => b.move(0, 0.075, 0, () => b.box(0.014, 0.035, 0.012, { bevel: 0, middle: true })));
    });
    // Offerings.
    b.use('#8a5a3a').move(-0.11, 0.325, 0, () => b.lathe([[0.03, 0], [0.055, 0.035], [0.045, 0.035], [0, 0.015]], 9));
    for (let k = 0; k < 4; k++) b.use('#d8344a').move(-0.11 + Math.cos(k * 1.6) * 0.022, 0.355, Math.sin(k * 1.6) * 0.022, () => b.ball(0.018, 0.018, 0.018, { detail: 0 }));
    b.use('#f4ead2').move(0.12, 0.325, 0.02, () => b.cylinder(0.018, 0.018, 0.06, 7));
    b.use('#ffc46a', { glow: 2, snow: 0 }).move(0.12, 0.4, 0.02, () => b.ball(0.011, 0.022, 0.011, { detail: 0 }));
  } else if (tier === 1) {
    b.use('#aaa294').move(0, -0.08, 0, () => b.lathe([[0.62, 0], [0.6, 0.1], [0, 0.11]], 18));
    for (let k = 0; k < 18; k++) b.use(k % 3 ? '#bdb5a7' : '#a49c8e', { vary: 0.07 }).turn((k / 18) * Math.PI * 2, () => b.move(0, -0.03, 0.55, () => b.box(0.18, 0.075, 0.13, { bevel: 0.02 })));
    for (let k = 0; k < 7; k++) {
      const a = Math.PI + (k - 3) * 0.72;
      b.turn(a, () =>
        b.move(0, -0.04, 0.5, () => {
          b.use(k % 2 ? '#b0a899' : '#9f988b', { vary: 0.05 });
          b.pitch((b.random() - 0.5) * 0.1, () => b.box(0.17 + b.random() * 0.04, 0.58 + b.random() * 0.16, 0.12, { bevel: 0.045, taper: 0.82 }));
          b.use('#7fa356', { vary: 0.1 });
          for (let m = 0; m < 3; m++) b.move((b.random() - 0.5) * 0.12, 0.04 + b.random() * 0.12, 0.055, () => b.ball(0.035, 0.028, 0.018, { detail: 0 }));
        }),
      );
    }
    // Two of them carry a third.
    for (const s of [-1, 1]) b.use('#aba394').move(s * 0.2, 0, -0.18, () => b.box(0.15, 0.74, 0.15, { bevel: 0.04, taper: 0.9 }));
    b.use('#bbb3a5').move(0, 0.73, -0.18, () => b.roll(0.02, () => b.box(0.66, 0.15, 0.2, { bevel: 0.045 })));
    b.use('#c6beb0').move(0, 0.02, 0.08, () => b.box(0.34, 0.17, 0.22, { bevel: 0.03 }));
    b.move(0, 0.17, 0.08, () => ember(b, 0, 0.1));
    b.use('#f0c14e', { glow: 3, snow: 0 }).move(0, 0.52, -0.1, () => b.pitch(Math.PI / 2, () => b.lathe([[0.075, 0], [0.075, 0.015], [0, 0.02]], 16)));
    b.use('#7a5a3c').tube([[0, 0.74, -0.1], [0, 0.59, -0.095]], 0.006, 4);
  } else {
    for (let k = 0; k < 3; k++) b.use(k % 2 ? '#d8cdb8' : PALE, { vary: 0.02 }).move(0, -0.14 + k * 0.075, 0, () => b.box(1.3 - k * 0.13, k ? 0.08 : 0.16, 1.24 - k * 0.13, { bevel: 0.014 }));
    b.move(0, 0.085, 0, () => {
      b.use('#f1e8d6', { vary: 0.02 }).move(0, 0, -0.14, () => b.box(0.62, 0.62, 0.54, { bevel: 0.01 }));
      for (const x of [-0.4, -0.135, 0.135, 0.4]) b.move(x, 0, 0.4, () => column(b, 0.05, 0.64));
      for (const x of [-0.4, 0.4]) for (const z of [0.07, -0.4]) b.move(x, 0, z, () => column(b, 0.05, 0.64));
      b.use('#3b3030', { glow: 1, snow: 0, vary: 0 }).move(0, 0, 0.135, () => b.box(0.22, 0.44, 0.02, { bevel: 0 }));
      b.use('#d9b45a').move(0, 0.44, 0.14, () => b.box(0.3, 0.035, 0.03, { bevel: 0.008 }));
      b.use('#e9dfca', { vary: 0.02 }).move(0, 0.64, 0, () => b.box(1.02, 0.11, 1.0, { bevel: 0.012 }));
      for (let k = 0; k < 9; k++) b.use('#4f86a6').move(-0.42 + k * 0.105, 0.665, 0.5, () => b.box(0.05, 0.055, 0.012, { bevel: 0.004 }));
      b.move(0, 0.75, 0, () => b.turn(Math.PI / 2, () => gable(b, 0.98, 1.0, 0.27, 0.06, { cover: '#d08a4c', rows: 5, loft: '#f1e8d6' })));
      b.use('#f3c74d', { glow: 3, snow: 0 }).move(0, 0.84, 0.505, () => b.pitch(Math.PI / 2, () => b.lathe([[0.07, 0], [0.07, 0.012], [0, 0.018]], 16)));
      b.use('#f3c74d').move(0, 1.06, 0.48, () => b.ball(0.035, 0.05, 0.035));
    });
    for (const s of [-1, 1]) b.move(s * 0.5, 0.0, 0.56, () => ember(b, 0, 0.08));
  }
  return b.build();
};

// ---------------------------------------------------- the nine shapes

/** Where the fire burns in a sanctuary, and how strong. */
export const shrineFire = (tier: number): ReadonlyArray<{ at: Vec3; size: number }> =>
  tier === 0 ? [] : tier === 1 ? [{ at: [0, 0.3, 0.08], size: 0.13 }] : [{ at: [-0.5, 0.14, 0.56], size: 0.1 }, { at: [0.5, 0.14, 0.56], size: 0.1 }];

export const tower = (): MeshData => {
  const b = new Builder(511);
  b.use('#9a9284').move(0, -0.3, 0, () => b.lathe([[0.5, 0], [0.47, 0.32], [0.42, 0.36]], 14));
  b.move(0, 0.03, 0, () => drum(b, 0.42, 0.31, 1.5, 11, 14));
  b.move(0, 0, 0.4, () => door(b, 0.42, 0.22));
  for (const [a, y] of [[0.5, 0.75], [-0.8, 1.05], [2.4, 0.7], [3.6, 1.15], [0, 1.2]] as const) b.turn(a, () => b.move(0, y, 0.405 - y * 0.072, () => window(b, 0.09, 0.16, false, false)));
  // A gallery to walk around, on brackets.
  b.use(WOOD_DARK);
  for (let k = 0; k < 10; k++) b.turn((k / 10) * Math.PI * 2, () => b.move(0, 1.45, 0.35, () => b.pitch(0.75, () => b.box(0.04, 0.2, 0.04, { bevel: 0.006, middle: true }))));
  b.use(WOOD, { vary: 0.05 }).move(0, 1.52, 0, () => b.lathe([[0.3, 0], [0.47, 0.01], [0.47, 0.05], [0.28, 0.055]], 20));
  b.use(WOOD_PALE);
  for (let k = 0; k < 16; k++) b.turn((k / 16) * Math.PI * 2, () => b.move(0, 1.57, 0.445, () => b.box(0.025, 0.16, 0.025, { bevel: 0 })));
  b.use(WOOD).move(0, 1.72, 0, () => b.lathe([[0.43, 0], [0.465, 0], [0.465, 0.028], [0.43, 0.028]], 20));
  // The room up there, all windows, and its tall hat of slates.
  b.use('#efe0c4', { vary: 0.02 }).move(0, 1.56, 0, () => b.lathe([[0.27, 0], [0.27, 0.42]], 8, { smooth: false }));
  for (let k = 0; k < 8; k++) b.turn(((k + 0.5) / 8) * Math.PI * 2, () => b.move(0, 1.8, 0.255, () => window(b, 0.12, 0.19, false, false)));
  b.move(0, 1.96, 0, () => {
    const rows = 9;
    b.use('#4b6478', { snow: 0.5 }).lathe([[0.38, -0.02], [0.17, 0.32], [0, 0.78]], 12);
    for (let r = 0; r < rows; r++) {
      const f = r / rows;
      const rad = 0.41 * (1 - f) ** 1.25 + 0.012;
      const n = Math.max(6, Math.round(rad * 40));
      for (let k = 0; k < n; k++) b.use(SLATE, { vary: 0.12 }).turn(((k + (r % 2) * 0.5) / n) * Math.PI * 2, () => b.move(0, f * 0.78 + 0.02, rad - 0.018, () => b.pitch(0.95 + f * 0.35, () => b.box(((rad * 6.283) / n) * 0.98, 0.02, 0.15 - f * 0.05, { bevel: 0.004, middle: true }))));
    }
    b.use('#e8b84a').move(0, 0.76, 0, () => b.lathe([[0.014, 0], [0.014, 0.1], [0.035, 0.13], [0.014, 0.165], [0.004, 0.27], [0, 0.27]], 8));
  });
  // A spyglass on its stand.
  b.move(0.36, 1.58, 0.2, () => {
    b.use('#6d5a44').cylinder(0.012, 0.01, 0.15, 5);
    b.move(0, 0.16, 0, () => b.turn(1.0, () => b.pitch(1.15, () => b.use('#d9a441').move(0, -0.08, 0, () => b.lathe([[0.018, 0], [0.018, 0.09], [0.026, 0.09], [0.026, 0.19], [0, 0.19]], 9)))));
  });
  return b.build();
};

export const market = (): MeshData => {
  const b = new Builder(512);
  b.use('#c9bda6', { vary: 0.03 }).move(0, -0.2, 0, () => b.box(1.42, 0.24, 1.2, { bevel: 0.02 }));
  for (let x = 0; x < 6; x++) for (let z = 0; z < 5; z++) b.use((x + z) % 2 ? '#d8ccb4' : '#c4b79f', { vary: 0.05 }).move(-0.58 + x * 0.232, 0.03, -0.47 + z * 0.235, () => b.box(0.222, 0.022, 0.225, { bevel: 0.006 }));
  // Two aisles of posts under one wide roof.
  for (const x of [-0.56, 0, 0.56]) {
    for (const z of [-0.45, 0.45]) {
      b.use(WOOD).move(x, 0.04, z, () => b.box(0.075, 0.66, 0.075, { bevel: 0.014 }));
      b.use(STONE).move(x, 0.03, z, () => b.box(0.13, 0.1, 0.13, { bevel: 0.02 }));
      for (const s of [-1, 1]) if (Math.abs(x + s * 0.2) < 0.7) b.use(WOOD_DARK).move(x + s * 0.09, 0.61, z, () => b.roll(-s * 0.78, () => b.box(0.035, 0.24, 0.035, { bevel: 0.006, middle: true })));
    }
  }
  for (const z of [-0.45, 0.45]) b.use(WOOD).move(0, 0.68, z, () => b.box(1.3, 0.07, 0.08, { bevel: 0.012 }));
  b.move(0, 0.74, 0, () => gable(b, 1.3, 1.06, 0.42, 0.13, { cover: '#cf6a42', rows: 6, loft: WOOD_PALE }));
  // Awnings on the street side, striped, one per trade.
  const cloth = [['#e4572e', '#fff3dd'], ['#3f8fb5', '#fff3dd'], ['#e8a93a', '#fff3dd']] as const;
  [-0.4, 0.0, 0.4].forEach((x, k) => {
    b.move(x, 0.62, 0.6, () =>
      b.pitch(0.42, () => {
        for (let s = 0; s < 5; s++) b.use(cloth[k][s % 2], { vary: 0.02, sway: 0.004 }).move(-0.146 + s * 0.073, 0, 0, () => b.box(0.073, 0.014, 0.34, { bevel: 0, middle: true }));
        for (let s = 0; s < 5; s++) b.use(cloth[k][s % 2], { vary: 0.02, sway: 0.01 }).move(-0.146 + s * 0.073, -0.028, 0.168, () => b.box(0.073, 0.05, 0.01, { bevel: 0, middle: true }));
      }),
    );
    b.move(x, 0.05, 0.42, () => {
      b.use(WOOD_PALE, { vary: 0.08 }).box(0.36, 0.2, 0.2, { bevel: 0.012 });
      b.move(0, 0.2, 0.02, () =>
        b.pitch(0.22, () => {
          b.use('#a87a4c').box(0.35, 0.035, 0.2, { bevel: 0.006 });
          const goods = [['#e2483d', '#f0a53a', '#8fbf45'], ['#9fc9d8', '#7fb0c4', '#c2dbe2'], ['#f2d16b', '#d58b3e', '#b3543a']][k];
          for (let g = 0; g < 18; g++) b.use(goods[Math.floor(g / 6)], { vary: 0.08 }).move(-0.14 + (g % 6) * 0.055, 0.05, -0.06 + Math.floor(g / 6) * 0.06, () => b.ball(0.026, k === 1 ? 0.014 : 0.024, k === 1 ? 0.034 : 0.026, { detail: 0 }));
        }),
      );
    });
  });
  for (const [x, z] of [[-0.66, 0.42], [0.68, 0.36]] as const) b.move(x, 0.03, z, () => barrel(b, 1));
  for (const [x, z, c] of [[0.3, -0.2, '#dcc39a'], [0.42, -0.3, '#d2b582'], [-0.3, -0.25, '#dcc39a']] as const) b.use(c).move(x, 0.05, z, () => b.lathe([[0, 0], [0.09, 0], [0.11, 0.08], [0.08, 0.17], [0.03, 0.2], [0.05, 0.24], [0, 0.23]], 9));
  b.use('#ffd27a', { glow: 3, snow: 0 });
  for (const x of [-0.28, 0.28]) b.move(x, 0.6, 0.47, () => b.lathe([[0.02, 0], [0.032, 0.02], [0.032, 0.06], [0.012, 0.08]], 7));
  return b.build();
};

export const forge = (): MeshData => {
  const b = new Builder(513);
  b.use('#8d8578').move(0, -0.3, 0, () => b.box(1.24, 0.34, 1.0, { bevel: 0.02 }));
  b.move(-0.02, 0.03, -0.24, () => courses(b, 1.12, 0.46, 0.6, { block: 0.19 }));
  b.move(-0.36, 0.03, 0.12, () => courses(b, 0.44, 0.5, 0.6, { block: 0.17 }));
  for (const x of [0.02, 0.55]) b.use(WOOD).move(x, 0.03, 0.42, () => b.box(0.08, 0.6, 0.08, { bevel: 0.014 }));
  b.use(WOOD).move(0.1, 0.6, 0.42, () => b.box(1.12, 0.07, 0.09, { bevel: 0.012 }));
  b.move(0, 0.66, 0, () => gable(b, 1.18, 0.98, 0.4, 0.1, { cover: '#6d7f8e', rows: 6, loft: WOOD }));
  // The hearth, always hot, and its great chimney.
  b.move(0.2, 0.03, -0.02, () => {
    courses(b, 0.4, 0.26, 0.26, { block: 0.13, row: 0.09, stone: '#a39687' });
    b.use('#3a2c28', { snow: 0 }).move(0, 0.262, 0, () => b.box(0.32, 0.02, 0.2, { bevel: 0 }));
    for (let k = 0; k < 14; k++) b.use(k % 3 ? '#ff7a1f' : '#ffb13b', { glow: 2, snow: 0 }).move(-0.12 + b.random() * 0.24, 0.285, -0.07 + b.random() * 0.14, () => b.ball(0.026, 0.018, 0.024, { detail: 0 }));
  });
  b.move(-0.34, 0.5, -0.1, () => {
    courses(b, 0.32, 0.32, 1.02, { block: 0.16, row: 0.105, taper: 0.8, stone: '#aa7a62', other: '#96664f' });
    b.use('#6f6a66').move(0, 1.02, 0, () => b.box(0.3, 0.05, 0.3, { bevel: 0.012 }));
  });
  // Anvil on its block, trough, wheel, and what hangs to be sold.
  b.move(0.33, 0.03, 0.27, () => {
    b.use('#8a6446').cylinder(0.085, 0.08, 0.13, 9);
    b.use('#5a6068', { snow: 0.5 }).move(0, 0.13, 0, () => {
      b.box(0.075, 0.05, 0.06, { bevel: 0.01 });
      b.move(0, 0.05, 0, () => b.box(0.17, 0.045, 0.075, { bevel: 0.012 }));
      b.move(-0.115, 0.075, 0, () => b.roll(Math.PI / 2, () => b.lathe([[0.024, -0.03], [0, 0.07]], 7)));
    });
  });
  b.move(-0.02, 0.03, 0.55, () => {
    b.use(WOOD_DARK).box(0.3, 0.13, 0.16, { bevel: 0.012 });
    b.use('#5fa9bd', { snow: 0 }).move(0, 0.122, 0, () => b.box(0.25, 0.012, 0.11, { bevel: 0 }));
  });
  b.move(-0.36, 0.42, 0.38, () => {
    b.use('#5a6068', { snow: 0.3 });
    for (const [x, l] of [[-0.12, 0.2], [0, 0.16], [0.12, 0.2]] as const) b.move(x, -0.1, 0.02, () => b.box(0.022, l, 0.014, { bevel: 0.004, middle: true }));
    b.use('#c6ccd2').move(-0.12, 0.02, 0.022, () => b.box(0.07, 0.05, 0.012, { bevel: 0.004, middle: true }));
    b.move(0.12, 0.02, 0.022, () => b.box(0.09, 0.035, 0.03, { bevel: 0.006, middle: true }));
  });
  b.move(0.56, 0.02, 0.56, () => barrel(b, 0.9));
  return b.build();
};
export const forgeFire: Vec3 = [0.2, 0.31, -0.02];
export const forgeFlue: Vec3 = [-0.34, 1.6, -0.1];

export const hall = (): MeshData => {
  const b = new Builder(514);
  b.use('#9a9284').move(0, -0.3, 0, () => b.box(1.56, 0.36, 1.2, { bevel: 0.02 }));
  b.move(0, 0.05, 0, () => courses(b, 1.48, 1.1, 0.34, { block: 0.24, row: 0.17 }));
  b.use('#f2e2c4', { vary: 0.02 }).move(0, 0.38, 0, () => b.box(1.42, 0.5, 1.04, { bevel: 0.01 }));
  for (const s of [0, Math.PI]) {
    b.turn(s, () => {
      for (let k = 0; k < 7; k++) b.use(WOOD).move(-0.69 + k * 0.23, 0.38, 0.525, () => b.box(0.06, 0.5, 0.05, { bevel: 0.01 }));
      b.use(WOOD).move(0, 0.38, 0.527, () => b.box(1.46, 0.05, 0.05, { bevel: 0.01 }));
      b.move(0, 0.85, 0.527, () => b.box(1.46, 0.055, 0.06, { bevel: 0.01 }));
      for (const x of [-0.575, -0.345, 0.345, 0.575]) b.move(x, 0.63, 0.53, () => window(b, 0.12, 0.26, false, false));
    });
  }
  b.move(0, 0.88, 0, () => gable(b, 1.44, 1.06, 0.74, 0.16, { cover: '#b5533a', rows: 10, cols: 15, loft: '#f2e2c4' }));
  // Crossed horns at both ends of the ridge.
  for (const s of [-1, 1]) for (const z of [-1, 1]) b.use(WOOD_PALE).move(s * 0.86, 1.6, 0, () => b.pitch(z * 0.75, () => b.box(0.045, 0.42, 0.05, { bevel: 0.012 })));
  // A porch in front, with a wide door and two banners.
  b.move(0, 0, 0.62, () => {
    b.use('#c9bda6').move(0, -0.2, 0.05, () => b.box(0.66, 0.23, 0.42, { bevel: 0.02 }));
    b.move(0, -0.26, 0.28, () => b.box(0.52, 0.22, 0.14, { bevel: 0.02 }));
    for (const s of [-1, 1]) b.use(WOOD).move(s * 0.25, 0.03, 0.2, () => b.box(0.075, 0.62, 0.075, { bevel: 0.014 }));
    b.move(0, 0.65, -0.02, () => b.turn(Math.PI / 2, () => gable(b, 0.52, 0.56, 0.3, 0.07, { cover: '#b5533a', rows: 4, loft: WOOD_PALE })));
  });
  b.move(0, 0.03, 0.545, () => {
    b.use(WOOD_DARK).box(0.38, 0.56, 0.05, { bevel: 0.014 });
    for (const s of [-1, 1]) {
      b.use('#8c5a35').move(s * 0.083, 0.01, 0.016, () => b.box(0.155, 0.52, 0.035, { bevel: 0.01 }));
      b.use('#3f4449').move(s * 0.03, 0.26, 0.045, () => b.ball(0.016));
    }
  });
  for (const s of [-1, 1]) {
    b.use('#e4572e', { sway: 0.012, vary: 0.02 }).move(s * 0.46, 0.58, 0.565, () => b.slab([[-0.065, 0.26], [-0.065, -0.12], [0, -0.19], [0.065, -0.12], [0.065, 0.26]], 0.01));
    b.use('#f3c74d', { sway: 0.012 }).move(s * 0.46, 0.66, 0.574, () => b.slab([[-0.035, 0], [0, -0.05], [0.035, 0], [0, 0.05]], 0.008));
    b.use('#ffd27a', { glow: 3, snow: 0 }).move(s * 0.24, 0.48, 0.6, () => b.box(0.05, 0.075, 0.05, { bevel: 0.01 }));
  }
  return b.build();
};

export const library = (): MeshData => {
  const b = new Builder(515);
  for (let k = 0; k < 3; k++) b.use(k % 2 ? '#d6cab2' : PALE, { vary: 0.02 }).move(0, k ? -0.03 + k * 0.05 : -0.25, k * -0.04, () => b.box(1.3 - k * 0.08, k ? 0.055 : 0.27, 1.16 - k * 0.09, { bevel: 0.012 }));
  b.use('#f3ead8', { vary: 0.02 }).move(0, 0.12, -0.12, () => b.box(1.02, 0.66, 0.72, { bevel: 0.012 }));
  for (const s of [-1, 1]) b.turn((s * Math.PI) / 2, () => { for (const x of [-0.15, 0.12, 0.38]) b.move(x * s, 0.44, 0.514, () => window(b, 0.12, 0.34, false, false)); });
  for (const x of [-0.39, -0.13, 0.13, 0.39]) b.move(x, 0.12, 0.36, () => column(b, 0.046, 0.64));
  b.use('#3d3431', { glow: 1, snow: 0, vary: 0 }).move(0, 0.12, 0.245, () => b.box(0.2, 0.42, 0.015, { bevel: 0 }));
  b.use('#7a5236').move(0, 0.12, 0.248, () => { for (const s of [-1, 1]) b.move(s * 0.115, 0, 0, () => b.box(0.03, 0.45, 0.03, { bevel: 0.006 })); b.move(0, 0.44, 0, () => b.box(0.27, 0.035, 0.035, { bevel: 0.006 })); });
  for (const s of [-1, 1]) b.move(s * 0.29, 0.44, 0.245, () => window(b, 0.12, 0.3, false, false));
  b.use('#e6dac2', { vary: 0.02 }).move(0, 0.76, 0.0, () => b.box(1.12, 0.1, 0.98, { bevel: 0.012 }));
  // A pediment with an open book, then a dome.
  b.use('#efe4ce').move(0, 0.86, 0.4, () => b.slab([[-0.54, 0], [0.54, 0], [0, 0.22]], 0.14));
  b.use('#4f86a6').move(0, 0.925, 0.476, () => { for (const s of [-1, 1]) b.turn(-s * 0.35, () => b.move(s * 0.05, 0, 0, () => b.box(0.1, 0.075, 0.014, { bevel: 0.003, middle: true }))); });
  b.use('#e6dac2').move(0, 0.86, -0.1, () => b.lathe([[0.4, 0], [0.4, 0.13], [0.42, 0.15], [0.37, 0.16]], 20));
  b.move(0, 1.01, -0.1, () => {
    const dome: Array<readonly [number, number]> = Array.from({ length: 9 }, (_, k) => [Math.cos((k / 8) * (Math.PI / 2)) * 0.37, Math.sin((k / 8) * (Math.PI / 2)) * 0.34] as const);
    b.use('#5aa39a', { vary: 0.02 }).lathe(dome, 20);
    for (let k = 0; k < 10; k++) b.use('#4c8f87').turn((k / 10) * Math.PI * 2, () => b.tube(dome.map(([r, y]) => [0, y, r] as Vec3), 0.012, 4));
    b.use('#e8b84a').move(0, 0.33, 0, () => b.lathe([[0.05, 0], [0.05, 0.04], [0.02, 0.06], [0.035, 0.1], [0, 0.16]], 9));
  });
  for (const s of [-1, 1]) b.move(s * 0.56, 0.02, 0.52, () => { b.use('#8c6a4a').lathe([[0.05, 0], [0.075, 0.1], [0.06, 0.1], [0, 0.085]], 9); b.use('#6fa84f', { sway: 0.03, vary: 0.1 }).move(0, 0.2, 0, () => b.ball(0.085, 0.12, 0.085, { rough: 0.08 })); });
  b.use('#ffd27a', { glow: 3, snow: 0 });
  for (const s of [-1, 1]) b.move(s * 0.15, 0.6, 0.27, () => b.box(0.04, 0.065, 0.04, { bevel: 0.008 }));
  return b.build();
};

export const well = (): MeshData => {
  const b = new Builder(516);
  b.use('#bdb29c').move(0, -0.12, 0, () => b.lathe([[0.52, 0], [0.5, 0.14], [0, 0.145]], 20));
  for (let r = 0; r < 2; r++) for (let k = 0; k < 10 + r * 6; k++) b.use((k + r) % 3 ? '#cbc0aa' : '#b3a893', { vary: 0.06 }).turn((k / (10 + r * 6)) * Math.PI * 2, () => b.move(0, 0.005, 0.33 + r * 0.12, () => b.box(0.17 + r * 0.01, 0.035, 0.112, { bevel: 0.012 })));
  drum(b, 0.27, 0.26, 0.26, 3, 11);
  b.use('#c9c0b0').move(0, 0.255, 0, () => b.lathe([[0.19, 0], [0.3, 0], [0.3, 0.045], [0.19, 0.045], [0.19, -0.1]], 16));
  b.use('#2f6f86', { snow: 0 }).move(0, 0.14, 0, () => b.lathe([[0.2, 0], [0, 0.002]], 16));
  for (const s of [-1, 1]) {
    b.use(WOOD).move(s * 0.25, 0.2, 0, () => b.box(0.065, 0.6, 0.075, { bevel: 0.012 }));
    b.use(WOOD_DARK).move(s * 0.16, 0.72, 0, () => b.roll(s * 0.75, () => b.box(0.035, 0.22, 0.04, { bevel: 0.006, middle: true })));
  }
  b.use(WOOD_DARK).move(-0.32, 0.6, 0, () => b.roll(-Math.PI / 2, () => b.cylinder(0.034, 0.034, 0.64, 8)));
  b.use('#c9a26c').move(-0.07, 0.6, 0, () => b.roll(-Math.PI / 2, () => b.lathe([[0.03, 0], [0.052, 0.01], [0.055, 0.07], [0.052, 0.13], [0.03, 0.14]], 9)));
  b.use('#6b7075').tube([[0.34, 0.6, 0], [0.38, 0.6, 0], [0.38, 0.5, 0.05], [0.44, 0.5, 0.05]], 0.011, 5);
  b.use('#c9a26c').tube([[0, 0.55, 0.045], [0, 0.41, 0.045]], 0.007, 4);
  b.move(0, 0.8, 0, () => gable(b, 0.58, 0.5, 0.26, 0.08, { cover: STRAW, thatch: true, rows: 3, loft: WOOD_PALE }));
  // The bucket on the rim, a full one beside.
  for (const [x, y, z] of [[0, 0.3, 0.05], [0.36, 0.03, 0.26]] as const) {
    b.move(x, y, z, () => {
      b.use(WOOD, { vary: 0.08 }).lathe([[0, 0], [0.045, 0], [0.06, 0.1], [0.05, 0.1], [0.048, 0.085], [0, 0.085]], 9);
      b.use('#6b7075').move(0, 0.06, 0, () => b.lathe([[0.052, 0], [0.058, 0.001], [0.059, 0.015], [0.053, 0.015]], 9));
      b.tube([[-0.057, 0.09, 0], [-0.035, 0.145, 0], [0.035, 0.145, 0], [0.057, 0.09, 0]], 0.005, 4);
    });
  }
  return b.build();
};

export const statue = (): MeshData => {
  const b = new Builder(517);
  for (let k = 0; k < 3; k++) b.use(k % 2 ? '#cfc4ae' : '#ded3bd', { vary: 0.02 }).move(0, k ? k * 0.06 - 0.02 : -0.2, 0, () => b.lathe([[0.54 - k * 0.1, 0], [0.54 - k * 0.1, k ? 0.07 : 0.23], [0, k ? 0.075 : 0.235]], 8, { smooth: false, spin: Math.PI / 8 }));
  b.move(0, 0.16, 0, () => courses(b, 0.38, 0.38, 0.32, { block: 0.19, row: 0.16, stone: '#d5cab5', other: '#c5b9a3' }));
  b.use('#e4dac6').move(0, 0.47, 0, () => b.box(0.46, 0.06, 0.46, { bevel: 0.016 }));
  b.use('#d3a63c').move(0, 0.3, 0.205, () => b.box(0.22, 0.1, 0.014, { bevel: 0.005, middle: true }));
  // Two of them, side by side, one arm raised towards the sky.
  const bronze = '#7fb3a4';
  for (const [x, tall, lift] of [[-0.085, 1, 0], [0.09, 0.92, 1]] as const) {
    b.move(x, 0.53, 0.01, () =>
      b.size(tall, tall, tall, () => {
        b.use(bronze, { vary: 0.03 }).lathe([[0.095, 0], [0.085, 0.09], [0.06, 0.24], [0.045, 0.28], [0, 0.29]], 12);
        b.move(0, 0.375, 0, () => b.ball(0.092, 0.092, 0.088, { detail: 2 }));
        b.use('#6fa294').move(0, 0.4, -0.014, () => b.ball(0.1, 0.085, 0.096, { detail: 2, shape: (v) => (v[2] > 0.35 && v[1] < 0.35 ? 0.86 : 1) }));
        b.use(bronze);
        if (lift) b.tube([[0.05, 0.25, 0], [0.13, 0.36, 0.02], [0.15, 0.5, 0.03]], [0.03, 0.025, 0.02], 6);
        else b.tube([[-0.05, 0.25, 0], [-0.1, 0.16, 0.03], [-0.07, 0.09, 0.07]], [0.03, 0.026, 0.02], 6);
        b.tube([[lift ? -0.05 : 0.05, 0.25, 0], [lift ? -0.09 : 0.09, 0.16, 0.03]], [0.03, 0.026], 6);
      }),
    );
  }
  b.use('#f6cf57', { glow: 3, snow: 0 }).move(0.232, 1.02, 0.04, () => b.ball(0.034, 0.034, 0.034, { detail: 0, flat: true }));
  const petals = ['#ff8fb0', '#fff0a8', '#ffffff', '#ff9e6b'];
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * Math.PI * 2;
    const r = 0.42 + b.random() * 0.05;
    b.use('#7fb052', { sway: 0.02 }).move(Math.cos(a) * r, 0.07, Math.sin(a) * r, () => b.ball(0.04, 0.035, 0.04, { detail: 0 }));
    b.use(petals[k % 4], { sway: 0.02 }).move(Math.cos(a) * r, 0.11, Math.sin(a) * r, () => b.ball(0.02, 0.018, 0.02, { detail: 0 }));
  }
  return b.build();
};

export const garden = (): MeshData => {
  const b = new Builder(518);
  b.use('#d9cba9', { vary: 0.02 }).move(0, -0.1, 0, () => b.box(1.2, 0.12, 1.2, { bevel: 0.03 }));
  // Four beds bordered with stone around a small basin.
  const herbs = [['#8fbf5a', '#b78be0'], ['#7fae4c', '#ffcf4d'], ['#9cc66a', '#ff8fb0'], ['#76a852', '#ffffff']] as const;
  let k = 0;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [leaf, bloom] = herbs[k++];
      b.move(sx * 0.33, 0.0, sz * 0.33, () => {
        for (let q = 0; q < 4; q++) b.turn((q * Math.PI) / 2, () => { for (let s = 0; s < 3; s++) b.use('#bcb19d', { vary: 0.08 }).move(-0.145 + s * 0.145, 0, 0.215, () => b.box(0.138, 0.085, 0.05, { bevel: 0.014 })); });
        b.use('#6f4c33').box(0.4, 0.06, 0.4, { bevel: 0.01 });
        for (let p = 0; p < 25; p++) {
          const x = -0.15 + (p % 5) * 0.075 + (b.random() - 0.5) * 0.03;
          const z = -0.15 + Math.floor(p / 5) * 0.075 + (b.random() - 0.5) * 0.03;
          const h = 0.09 + b.random() * 0.07;
          b.use(leaf, { sway: 0.05, vary: 0.12 });
          for (let q = 0; q < 4; q++) b.blade([x, 0.055, z], [Math.cos(q * 1.6 + p) * 0.55, 1, Math.sin(q * 1.6 + p) * 0.55], h, 0.035, [Math.cos(q * 1.6 + p), 0.8, Math.sin(q * 1.6 + p)], 0.8 + b.random() * 0.25);
          if (b.random() < 0.7) b.use(bloom, { sway: 0.06 }).move(x, 0.06 + h, z, () => b.ball(0.02, 0.022, 0.02, { detail: 0 }));
        }
      });
    }
  }
  b.use('#d6cbb6').lathe([[0.17, 0], [0.18, 0.1], [0.14, 0.1], [0.13, 0.055]], 14);
  b.use('#69b9cf', { snow: 0.6 }).move(0, 0.075, 0, () => b.lathe([[0.14, 0], [0, 0.002]], 14));
  b.use('#d6cbb6').move(0, 0.05, 0, () => b.lathe([[0.04, 0], [0.025, 0.1], [0.075, 0.15], [0.065, 0.155], [0, 0.135]], 11));
  // An arch covered with roses, a bench, a beehive.
  b.move(0, 0, 0.58, () => {
    b.use('#f3ead8');
    for (const z of [-0.04, 0.04]) b.tube(Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI; return [Math.cos(a) * 0.19, 0.34 + Math.sin(a) * 0.17, z] as Vec3; }), 0.013, 5);
    for (const s of [-1, 1]) for (const z of [-0.04, 0.04]) b.tube([[s * 0.19, -0.03, z], [s * 0.19, 0.35, z]], 0.013, 5);
    for (let i = 0; i < 90; i++) {
      const f = b.random();
      const y = f < 0.3 ? f * 1.13 : f > 0.7 ? (1 - f) * 1.13 : 0.34 + Math.sin(((f - 0.3) / 0.4) * Math.PI) * 0.17;
      const x = f < 0.3 ? 0.19 : f > 0.7 ? -0.19 : Math.cos(((f - 0.3) / 0.4) * Math.PI) * 0.19;
      b.use('#6d9f46', { vary: 0.15 }).leaf([x, y, (b.random() - 0.5) * 0.1], [x * 2, 0.6, b.random() - 0.5], 0.065, 0.9, 0.02, 0.6);
      if (i % 5 === 0) b.use('#ff7f9f', { sway: 0.02 }).move(x * 1.08, y + 0.02, (b.random() - 0.5) * 0.14, () => b.ball(0.022, 0.02, 0.022, { detail: 0 }));
    }
  });
  b.move(-0.02, 0, -0.52, () => {
    b.use(WOOD_PALE).move(0, 0.12, 0, () => b.box(0.36, 0.03, 0.13, { bevel: 0.008 }));
    b.move(0, 0.2, -0.065, () => b.pitch(-0.15, () => b.box(0.36, 0.1, 0.022, { bevel: 0.008 })));
    for (const s of [-1, 1]) b.use(WOOD_DARK).move(s * 0.14, -0.02, 0, () => b.box(0.035, 0.15, 0.11, { bevel: 0.006 }));
  });
  b.move(0.53, 0, -0.5, () => {
    b.use(WOOD_DARK).box(0.17, 0.05, 0.17, { bevel: 0.01 });
    b.use(STRAW, { vary: 0.03 }).move(0, 0.05, 0, () => b.lathe(Array.from({ length: 13 }, (_, i) => [(0.085 + (i % 2) * 0.008) * Math.cos((i / 12) ** 1.6 * 1.52), i * 0.0145] as const), 12));
    b.use('#4a3424').move(0, 0.085, 0.085, () => b.ball(0.02, 0.016, 0.012));
  });
  return b.build();
};

/**
 * A pier, its first plank on the shore at z = 0 and the rest towards +z, over
 * the water; a hut for the nets at its end.
 */
export const pier = (): MeshData => {
  const b = new Builder(519);
  const deck = 0.16;
  for (let k = 0; k < 21; k++) b.use(k % 4 ? '#c39a6b' : '#ad8458', { vary: 0.1 }).move((b.random() - 0.5) * 0.02, deck, -0.35 + k * 0.088, () => b.turn((b.random() - 0.5) * 0.03, () => b.box(0.52, 0.03, 0.08, { bevel: 0.007 })));
  for (let k = 0; k < 7; k++) b.use(k % 3 ? '#c39a6b' : '#ad8458', { vary: 0.1 }).move(0.38, deck, 1.0 + k * 0.088, () => b.box(0.34, 0.03, 0.08, { bevel: 0.007 }));
  b.use(WOOD_DARK);
  for (const x of [-0.2, 0.2]) b.move(x, deck - 0.05, 0.53, () => b.box(0.05, 0.05, 1.82, { bevel: 0.008 }));
  for (const [x, z] of [[-0.25, 0.1], [0.25, 0.1], [-0.25, 0.75], [0.25, 0.75], [-0.25, 1.4], [0.55, 1.4], [0.55, 0.97]] as const) {
    b.use('#7d5a3c').move(x, -0.75, z, () => b.lathe([[0.042, 0], [0.036, 1.08], [0.03, 1.11], [0, 1.115]], 8));
    b.use('#d9c49a').move(x, deck + 0.06, z, () => b.lathe([[0.038, 0], [0.05, 0.012], [0.038, 0.024], [0.05, 0.036], [0.038, 0.048]], 8));
  }
  b.use('#c9a26c').tube([[-0.25, deck + 0.14, 0.1], [-0.25, deck + 0.07, 0.43], [-0.25, deck + 0.14, 0.75], [-0.25, deck + 0.07, 1.08], [-0.25, deck + 0.14, 1.4]], 0.009, 4);
  // Racks where the fish dry, crates, a lantern.
  b.move(0.4, deck + 0.03, 1.28, () => {
    b.use(WOOD);
    for (const x of [-0.11, 0.11]) b.tube([[x, 0, 0], [x, 0.34, 0]], 0.012, 5);
    b.tube([[-0.13, 0.32, 0], [0.13, 0.32, 0]], 0.01, 5);
    for (let k = 0; k < 4; k++) b.use(k % 2 ? '#a9c6d3' : '#d98f6a').move(-0.08 + k * 0.053, 0.24, 0, () => b.ball(0.014, 0.05, 0.022, { detail: 1 }));
  });
  b.move(-0.13, deck + 0.03, 1.2, () => {
    b.use(WOOD_PALE, { vary: 0.08 }).box(0.16, 0.11, 0.15, { bevel: 0.01 });
    for (let k = 0; k < 6; k++) b.use('#9fc3d2', { vary: 0.08 }).move(-0.045 + (k % 3) * 0.045, 0.115, -0.03 + Math.floor(k / 3) * 0.055, () => b.ball(0.024, 0.012, 0.036, { detail: 0 }));
  });
  b.move(-0.25, deck + 0.18, 1.4, () => {
    b.use(WOOD_DARK).tube([[0, 0, 0], [0, 0.26, 0], [0.07, 0.3, 0]], 0.012, 5);
    b.use('#ffd27a', { glow: 3, snow: 0 }).move(0.075, 0.21, 0, () => b.lathe([[0.018, 0], [0.032, 0.02], [0.032, 0.06], [0.01, 0.085]], 7));
  });
  return b.build();
};
