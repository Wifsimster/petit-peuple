import { describe, expect, it } from 'vitest';
import { MODELS } from '../src/render/assets';
import { STEPS, TREE_KINDS, place, plots, rock, roomOf, tree, vessel, wagon, walkers, type Pose } from '../src/render/miniatures';
import type { Look } from '../src/render/engine/gl';
import type { Affine } from '../src/render/engine/math';
import { shores } from '../src/render/worldmap';
import { SPECIALITIES } from '../src/sim/history';
import type { Speciality } from '../src/sim/types';

const TRADES = Object.keys(SPECIALITIES) as Speciality[];

/** What a picture is made of: each model, and where it stands. */
function made(pose: Pose): Array<{ model: string; at: Affine; look?: Look }> {
  const all: Array<{ model: string; at: Affine; look?: Look }> = [];
  pose({ batch: (model) => ({ add: (at: Affine, look?: Look) => void all.push({ model, at, look }) }) });
  return all;
}
const onlyRealModels = (pose: Pose, what: string): void => {
  const all = made(pose);
  expect(all.length, what).toBeGreaterThan(0);
  for (const { model, at } of all) {
    expect(MODELS, `${what}: ${model}`).toHaveProperty([model]);
    expect([...at].every(Number.isFinite), `${what}: ${model}`).toBe(true);
  }
};

describe('miniatures of the world map', () => {
  it('builds a place of every rank and every trade out of the models of the island', () => {
    for (let rank = 0; rank < 9; rank++) for (const trade of [null, ...TRADES]) for (const seed of [0, 1]) onlyRealModels(place(rank, trade, seed), `rank ${rank}, ${trade}`);
  });

  it('draws the same place twice alike, and two neighbours apart', () => {
    const look = (seed: number): string => JSON.stringify(made(place(4, 'farmers', seed)));
    expect(look(1)).toBe(look(1));
    expect(look(1)).not.toBe(look(0));
  });

  it('makes places grow with their rank, and keeps them in the room they are given', () => {
    let last = 0;
    for (let rank = 0; rank < 9; rank++) {
      const room = roomOf(rank);
      expect(room.x).toBeGreaterThan(last);
      last = room.x;
      // Trees and goods may stand a step outside; the houses may not.
      for (const { model, at } of made(place(rank, null, 1))) if (/^(hut|cottage|house|far|hall|market)/.test(model)) expect(Math.abs(at[3]), `${model} at rank ${rank}`).toBeLessThan(room.x);
    }
  });

  it('has trees, rocks and fields for the four seasons', () => {
    for (let season = 0; season < 4; season++) {
      for (const [from, to] of Object.values(TREE_KINDS)) for (let kind = from; kind < to; kind++) onlyRealModels(tree(kind, season), `tree ${kind} in season ${season}`);
      for (let kind = 0; kind < 5; kind++) onlyRealModels(plots(kind, season), `plots ${kind} in season ${season}`);
    }
    for (let kind = 0; kind < 3; kind++) onlyRealModels(rock(kind), `rock ${kind}`);
  });

  it('sends out walkers, boats and carts', () => {
    for (let who = 0; who < 4; who++) {
      for (let step = 0; step < STEPS; step++) for (let count = 1; count <= 3; count++) onlyRealModels(walkers(who, count, step), 'walkers');
      for (const trade of TRADES) {
        onlyRealModels(vessel('#ffffff', 1, who, trade), `boat of the ${trade}`);
        onlyRealModels(wagon(trade, who, 0), `cart of the ${trade}`);
      }
      onlyRealModels(vessel('#ffffff', 2, who, null), 'boat of the pioneers');
    }
  });
});

describe('the shore', () => {
  it('knows how far every point is from it, on both sides', () => {
    const side = 41;
    const field = new Float32Array(side * side);
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) field[j * side + i] = 10 - Math.hypot(i - 20, j - 20);
    const far = shores(field, side, side, 0);
    expect(far[20 * side + 20]).toBeGreaterThan(8.5);
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const real = 10 - Math.hypot(i - 20, j - 20);
      // Counted in straight and diagonal steps, a distance is at most a tenth too long.
      expect(Math.abs(far[j * side + i] - real), `${i}, ${j}`).toBeLessThan(0.8 + Math.abs(real) * 0.1);
      if (Math.abs(real) > 0.01) expect(Math.sign(far[j * side + i]), `${i}, ${j}`).toBe(Math.sign(real));
    }
  });

  it('finds no shore in a world without one', () => {
    expect([...shores(new Float32Array(16).fill(1), 4, 4, 0)].every((d) => d > 1000)).toBe(true);
    expect([...shores(new Float32Array(16).fill(-1), 4, 4, 0)].every((d) => d < -1000)).toBe(true);
  });
});
