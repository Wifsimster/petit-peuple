import type { Speciality } from '../sim/types';
import { pose, someone } from './folk';
import { ink, type Look } from './engine/gl';
import { compose, dice, hash, placed, rotX, scaling, translation, type Affine } from './engine/math';
import { BIRCHES, LOADS, OAK, PINES, ROOF, SHUTTERS } from './scene';
import type { Shelf } from './studio';

/**
 * What stands and travels on the world map: small arrangements of the island's
 * own models, for the studio to photograph. A place seen from afar and the same
 * place seen from its square are built of the same houses.
 */

export type Pose = (shelf: Shelf) => void;

/** Half the width of a place of each rank, in tiles; it is shallower than it is wide, as the map shows it from the south. */
const REACH = [1.15, 1.55, 1.9, 2.3, 2.8, 3.3, 4, 4.7, 5.6] as const;
const FLAT = 0.62;
/** How high its roofs go. */
const RISE = [1, 1.1, 1.1, 1.4, 1.5, 2.3, 2.5, 2.7, 2.8] as const;
const level = (rank: number): number => Math.max(0, Math.min(REACH.length - 1, rank));

/** The room a place takes around its foot, in tiles of ground (`x`, `z`) and of height (`y`). */
export const roomOf = (rank: number): { x: number; y: number; z: number } => ({ x: REACH[level(rank)] + 0.6, y: RISE[level(rank)], z: REACH[level(rank)] * FLAT + 0.55 });

/** The roofs a trade is known by, so that a place tells from afar what it lives on. */
const ROOF_OF: Record<Speciality, string> = { fishers: '#6d8fb4', farmers: '#d9a04c', woodcutters: '#5f9f8e', quarriers: '#8b93a6', artisans: '#b8553f', scholars: '#8d7ab8' };

const TREES = 21;
/** A tree of the map: `kind` picks its species, its shape and its shade. */
export function tree(kind: number, season: number): Pose {
  const k = kind % TREES;
  if (k < 6) return (s) => (s.batch(`pineTrunk${k % 2}`).add(placed(0, 0, 0, k)), s.batch(`pine${k % 2}`).add(placed(0, 0, 0, k), { a: ink(PINES[k % 3]) }));
  const birch = k < 12;
  const v = k % (birch ? 2 : 3);
  const name = birch ? 'birch' : 'oak';
  const at = placed(0, 0, 0, k * 1.7);
  return (s) => {
    s.batch(`${name}Trunk${v}`).add(at);
    // In winter most have lost their leaves, but a wood of bare trunks would vanish from the map.
    if (season < 3 || k % 3) s.batch(`${name}${v}`).add(at, { a: ink((birch ? BIRCHES : OAK)[season][Math.floor(k / 3) % 3]) });
  };
}
export const TREE_KINDS = { pine: [0, 6], birch: [6, 12], oak: [12, TREES] } as const;

export const rock = (kind: number): Pose => (s) => s.batch(`rock${kind % 3}`).add(placed(0, 0, 0, kind * 2.1));

/** A few plots of wheat, a tree or a haystack at their corner. */
export function plots(kind: number, season: number): Pose {
  return (s) => {
    for (let k = 0; k < 6; k++) {
      const x = (k % 3) - 1;
      const z = Math.floor(k / 3) - 0.5;
      const at = placed(x, 0, z, hash(k, kind) < 0.5 ? 0 : Math.PI);
      if (hash(k + 3, kind) < 0.16) {
        if (k === 0) s.batch('haystack').add(at);
        continue;
      }
      s.batch('field').add(at);
      if (season === 3) continue;
      // From this far the rows close up: a field is a patch of gold, not of earth with straws on it.
      if (hash(k, kind + 9) < 0.78) {
        const ears = season === 0 ? { a: ink('#7fbb47'), b: ink('#aedb62') } : season === 1 ? { a: ink('#d9b13f'), b: ink('#ffdb62') } : { a: ink('#b98f45'), b: ink('#dcb464') };
        for (const [dx, dz] of [[0, 0], [0.12, 0.09], [-0.1, -0.1], [0.05, -0.16]]) s.batch('wheat').add(placed(x + dx, 0.02, z + dz, dx * 9, 1.02), ears);
      } else s.batch('cabbages').add(at);
    }
  };
}

const HOUSES: ReadonlyArray<readonly string[]> = [
  ['hut0'],
  ['hut0', 'hut1', 'hut2'],
  ['hut0', 'hut1', 'hut2'],
  ['cottage0', 'cottage1', 'hut1', 'cottage2'],
  ['house1_0', 'house1_1', 'cottage1', 'house1_2'],
  ['house1_0', 'house2_1', 'house1_1', 'house2_0'],
  ['house2_0', 'house2_1', 'house3_0', 'house2_2', 'house1_1'],
  ['house3_0', 'house2_1', 'house3_1', 'house2_2', 'house2_0'],
  ['house3_0', 'house3_1', 'house2_1', 'house3_2', 'farHome2'],
];
/** What rises among the houses, and where: across, and towards the back. */
const LANDMARKS: ReadonlyArray<ReadonlyArray<readonly [string, number, number]>> = [
  [['campfire', 0.75, 0.55]],
  [['campfire', 0, 0.5]],
  [['campfire', 0, 0.35]],
  [['well', 0, 0.35]],
  [['market', 0, 0.45]],
  [['market', 0.1, 0.75], ['hall', 0, -0.35], ['tower', 1.45, -0.85]],
  [['market', -0.4, 1.05], ['hall', 0, -0.2], ['tower', 1.9, -1.1], ['library', -1.7, 0.1]],
  [['statue', 0, 1.3], ['hall', 0, 0.1], ['farDome', -1.7, -0.6], ['farTower', 1.75, -1.2], ['farTower', -0.6, -1.75], ['tower', 3.1, 0.1], ['library', 1.7, 0.9]],
  [['statue', 0, 1.5], ['hall', 0, 0.2], ['farDome', -1.9, -0.4], ['farDome', 2.7, 0.3], ['farTower', 1.2, -1.5], ['farTower', -0.9, -2.0], ['farTower', -3.1, -1.1], ['farTower', 3.6, -1.1], ['tower', 1.8, 1.4], ['library', -2.6, 1.3]],
];

/** A whole place of that rank, standing on the origin. `seed` tells two neighbours apart. */
export function place(rank: number, speciality: Speciality | null, seed: number): Pose {
  const n = level(rank);
  const roll = dice(seed * 977 + n * 31 + 5);
  const things: Array<{ model: string; at: Affine; look?: Look }> = [];
  const put = (model: string, x: number, z: number, yaw = 0, s = 1, look?: Look): void => void things.push({ model, at: placed(x, 0, z, yaw, s), look });
  const roof = (): Look => {
    const own = speciality ? ROOF_OF[speciality] : ROOF;
    const r = roll();
    return { a: ink(r < 0.68 ? own : r < 0.86 ? ROOF : '#d9a04c'), b: ink(SHUTTERS[Math.floor(roll() * SHUTTERS.length)]), lit: 0 };
  };
  const taken: Array<readonly [number, number, number]> = [];
  for (const [model, x, z] of LANDMARKS[n]) {
    put(model, x, z, model === 'campfire' ? 0 : 0.18, model === 'campfire' ? 0.95 : 1, { ...roof(), a: ink(model === 'farDome' ? '#5aa39a' : model.endsWith('ower') ? '#5f7f99' : ROOF) });
    taken.push([x, z, model === 'campfire' ? 0.75 : model === 'hall' ? 1.15 : 0.92]);
  }
  // Houses on staggered rows, the nearest to the square first, turned a little this way and that.
  const a = REACH[n];
  const b = a * FLAT;
  const step = n < 3 ? 1.35 : n < 6 ? 1.24 : 1.12;
  const spots: Array<[number, number]> = [];
  for (let j = -4; j <= 4; j++) for (let i = -6; i <= 6; i++) spots.push([(i + (j & 1 ? 0.5 : 0)) * step + (roll() - 0.5) * 0.22, j * step * 0.82 + (roll() - 0.5) * 0.18]);
  const free = spots.filter(([x, z]) => (x / a) ** 2 + (z / b) ** 2 < 1.02 && taken.every(([u, v, r]) => Math.hypot(x - u, z - v) > r)).sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
  const most = [1, 2, 3, 5, 9, 99, 99, 99, 99][n];
  free.slice(0, most).forEach(([x, z], k) => {
    const all = HOUSES[n];
    put(all[Math.floor(roll() * all.length)], x, z, [-0.45, 0.4, -0.12, 0.7, 0.15][k % 5] + (roll() - 0.5) * 0.2, n >= 7 && Math.hypot(x / a, z / b) < 0.55 ? 1.06 : 0.96, roof());
  });

  // A town closes itself in: stakes first, stone later. The gate looks south.
  if (n >= 5) {
    const A = a + 0.55;
    const B = b + 0.6;
    const [wall, gate] = n === 5 ? ['palisade', 'palisadeGate'] : ['wall', 'wallGate'];
    const point = (f: number): readonly [number, number] => [Math.sin(f) * A, Math.cos(f) * B];
    let f = 0;
    const cuts: number[] = [];
    // One tile of wall at a time along the oval, starting from the gate.
    while (f < Math.PI * 2 - 0.02) {
      cuts.push(f);
      f += 1 / Math.hypot(Math.cos(f) * A, Math.sin(f) * B);
    }
    cuts.forEach((from, k) => {
      const to = cuts[k + 1] ?? Math.PI * 2;
      const [x0, z0] = point(from - 0.5 / Math.hypot(Math.cos(from) * A, Math.sin(from) * B));
      const [x1, z1] = point(to - 0.5 / Math.hypot(Math.cos(to) * A, Math.sin(to) * B));
      const yaw = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2;
      put(k === 0 ? gate : wall, (x0 + x1) / 2, (z0 + z1) / 2, yaw, 1);
      if (n >= 6 && k % 4 === 2) put('wallTower', x0, z0, yaw, 0.95, { a: ink(ROOF) });
    });
  }

  // What the place lives on, at its door; then a little green around it.
  const door = n >= 5 ? b + 1.15 : b + 0.5;
  if (speciality && n > 0) {
    put(`trade:${speciality}`, -a * 0.55, door, 0.2, 1.6);
    if (speciality === 'farmers') for (const [x, z] of [[a + 0.5, 0.45], [a + 0.5, -0.55], [-a - 0.5, -0.2]] as const) if (n < 5) put('field', x, z), put('wheat', x, z, 0, 1, { a: ink('#cfae4c'), b: ink('#f6d25e') });
  }
  const green = Math.min(5, 2 + n);
  for (let k = 0; k < green; k++) {
    const f = 0.9 + k * 1.35 + roll();
    const out = n >= 5 ? 1.32 : 1.18;
    const kind = Math.floor(roll() * TREES);
    const at = placed(Math.sin(f) * a * out, 0, Math.cos(f) * b * out, roll() * 6, 0.62 + roll() * 0.2);
    tree(kind, 1)({ batch: (name) => ({ add: (_, look) => void things.push({ model: name, at, look }) }) });
  }
  return (shelf) => things.forEach((t) => shelf.batch(t.model).add(t.at, t.look));
}

/** The trodden earth a place stands on, or its paving once it is a town: a disc around the origin, `r` across to its houses. */
export function trodden(ctx: CanvasRenderingContext2D, r: number, town: boolean, snowy: boolean): void {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.1);
  const [red, green, blue] = snowy ? [226, 228, 232] : town ? [193, 180, 158] : [205, 174, 122];
  g.addColorStop(0, `rgba(${red}, ${green}, ${blue}, 0.96)`);
  g.addColorStop(town ? 0.84 : 0.55, `rgba(${red}, ${green}, ${blue}, ${town ? 0.92 : 0.8})`);
  g.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.1, 0, Math.PI * 2);
  ctx.fill();
}

// ---------------------------------------------------------- on their way

/** Phases of a step photographed for those who walk. */
export const STEPS = 6;
/** Heading east, turned a little towards whoever looks. */
const EAST = 1.28;

const traveller = (id: number, n: number): [number, number, number] => [Math.floor(hash(id + n, 5) * 4), Math.floor(hash(id + n, 9) * 6), Math.floor(hash(id + n, 13) * 8)];

/** Pioneers in single file, bundles on their backs. */
export const walkers = (id: number, count: number, step: number): Pose => (s) =>
  pose(s, Array.from({ length: count }, (_, k) => {
    const x = ((count - 1) / 2 - k) * 0.56;
    return someone(k + 1, ...traveller(id, k), { x, z: (k % 2) * 0.08, yaw: EAST, pose: 'walk', pace: 1, stride: (step / STEPS) * Math.PI * 2 + k * 1.9, bundle: true, hat: k === 0 ? 'felt' : k === 1 ? 'straw' : null, child: k === 2 && id % 2 === 0, size: k === 2 && id % 2 === 0 ? 0.72 : 1 });
  }));

/** A boat and those it carries; the colour of its sail says why it is out. */
export function vessel(sail: string, crew: number, id: number, load: Speciality | null): Pose {
  return (s) => {
    const m = placed(0, 0.02, 0, EAST, 1.12);
    s.batch('boat').add(m);
    // A larger sail than the island's boats: it is what tells one errand from another, from far away.
    s.batch('sail').add(compose(m, compose(translation(0, -0.06, 0), scaling(1, 1.5, 1.25))), { a: ink(sail) });
    if (load) s.batch('load').add(compose(m, compose(translation(0, 0.03, -0.18), [0.8, 0, 0, 0, 0, 0.8, 0, 0, 0, 0, 0.8, 0])), { a: ink(LOADS[load][0]), b: ink(LOADS[load][1]) });
    pose(s, Array.from({ length: crew }, (_, k) => {
      const along = 0.34 - k * 0.2;
      return someone(k + 1, ...traveller(id, k), { x: Math.sin(EAST) * along, y: -0.06, z: Math.cos(EAST) * along, yaw: EAST, hat: k === 0 ? 'felt' : null, size: 0.86 });
    }));
  };
}

/** The cart of a trade route, and who pulls it. */
export const wagon = (load: Speciality, id: number, step: number): Pose => (s) => {
  const m = placed(-0.25, 0, 0, EAST);
  s.batch('cart').add(m);
  for (const side of [-1, 1]) s.batch('wheel').add(compose(m, compose(translation(side * 0.2, 0.15, -0.1), rotX((step / STEPS) * 1.6))));
  s.batch('load').add(compose(m, translation(0, 0.21, -0.1)), { a: ink(LOADS[load][0]), b: ink(LOADS[load][1]) });
  pose(s, [someone(1, ...traveller(id, 3), { x: 0.42, z: 0.12, yaw: EAST, pose: 'walk', pace: 1, stride: (step / STEPS) * Math.PI * 2, hat: 'straw' })]);
};
