import { describe, expect, it } from 'vitest';
import { fluffData, TUFT } from '../src/render/assets/fluff';
import { Parting, Veil, type Tuft } from '../src/render/veil';
import { createGame } from '../src/sim/sim';
import type { GameState } from '../src/sim/types';

const FRAME = 1 / 60;
const dry = (): boolean => false;
const flat = (): number => 0;

/** A people on its first morning, with a small clearing in the middle of the clouds. */
const morning = (): { state: GameState; veil: Veil } => {
  const state = createGame(7);
  const veil = new Veil();
  veil.lay(state, dry, flat);
  veil.tick(state, FRAME);
  return { state, veil };
};
/** Someone sees everything around a place. */
const see = (state: GameState, x: number, y: number, far: number): number[] => {
  const found: number[] = [];
  for (let i = 0; i < state.seen.length; i++) {
    if (state.seen[i] || Math.hypot((i % state.w) - x, Math.floor(i / state.w) - y) > far) continue;
    state.seen[i] = 1;
    state.fog--;
    found.push(i);
  }
  return found;
};
const tuftsOf = (veil: Veil, tile: number): Tuft[] => {
  const out: Tuft[] = [];
  for (const b of veil.banks) if (b.tile === tile) veil.tufts(b, (t) => void out.push(t));
  return out;
};

describe('the clouds over what nobody has seen', () => {
  it('cover every tile nobody has seen, and none that is known', () => {
    const { state, veil } = morning();
    const under = new Set(veil.banks.map((b) => b.tile));
    state.seen.forEach((seen, i) => expect(under.has(i), `tile ${i}`).toBe(!seen));
    expect(veil.banks.some((b) => b.tile < 0)).toBe(true);
  });

  it('go from the nearest to the farthest, and all of them within a few seconds', () => {
    const { state, veil } = morning();
    const who = state.settlers[0];
    for (const s of state.settlers) Object.assign(s, { x: who.x, y: who.y });
    const found = see(state, who.x, who.y, 13);
    expect(found.length).toBeGreaterThan(40);
    const when = new Map<number, number>();
    let t = 0;
    for (; t < 12 && when.size < found.length; t += FRAME) {
      const before = Float32Array.from(veil.cleared);
      veil.tick(state, FRAME);
      for (const i of found) {
        expect(veil.cleared[i]).toBeGreaterThanOrEqual(before[i]);
        // It draws back: at no frame does a whole tile open at once.
        expect(veil.cleared[i] - before[i]).toBeLessThan(0.05);
        if (veil.cleared[i] >= 1 && !when.has(i)) when.set(i, t);
      }
    }
    expect(when.size).toBe(found.length);
    const far = (i: number): number => Math.min(...state.settlers.map((s) => Math.hypot((i % state.w) - s.x, Math.floor(i / state.w) - s.y)));
    const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
    const by = [...found].sort((a, b) => far(a) - far(b));
    const third = Math.floor(by.length / 3);
    expect(mean(by.slice(-third).map((i) => when.get(i) as number))).toBeGreaterThan(mean(by.slice(0, third).map((i) => when.get(i) as number)) + 0.25);
    for (let k = 0; k < 3 / FRAME; k++) veil.tick(state, FRAME);
    expect(veil.banks.some((b) => found.includes(b.tile))).toBe(false);
  });

  it('are pushed away from whoever comes, coming apart on the way', () => {
    const { state, veil } = morning();
    const who = state.settlers[0];
    for (const s of state.settlers) Object.assign(s, { x: who.x, y: who.y });
    const [tile] = see(state, who.x - 7, who.y, 1.5);
    const first = tuftsOf(veil, tile);
    let last = first[0];
    let most = 0;
    for (let t = 0; t < 8; t += FRAME) {
      veil.tick(state, FRAME);
      const now = tuftsOf(veil, tile);
      if (now.length === 0) break;
      most = Math.max(most, now.length);
      expect(now[0].gone).toBeGreaterThanOrEqual(last.gone);
      expect(now[0].size).toBeGreaterThanOrEqual(last.size - 0.02);
      last = now[0];
    }
    expect(last.gone).toBeGreaterThan(0.95);
    expect(most).toBeGreaterThan(first.length);
    // They stand to its east: the cloud goes west, whatever the wind says.
    expect(last.x).toBeLessThan(first[0].x - 0.4);
  });

  it('do not move as long as nothing is found', () => {
    const { state, veil } = morning();
    const all = (): string => JSON.stringify(veil.banks.map((b) => { const l: Tuft[] = []; veil.tufts(b, (t) => void l.push(t)); return l; }));
    for (let k = 0; k < 90; k++) veil.tick(state, FRAME);
    const before = all();
    // Uneven frames, as on a busy machine: this is what made them shake once.
    for (let k = 0; k < 120; k++) veil.tick(state, [0.004, 0.031, 0.016, 0.05][k % 4]);
    expect(all()).toBe(before);
  });

  it('are gone for good, the ring around the island too, once everything has been seen', () => {
    const { state, veil } = morning();
    see(state, state.camp.x, state.camp.y, 99);
    state.mapped = true;
    for (let t = 0; t < 10; t += FRAME) veil.tick(state, FRAME);
    expect(veil.banks).toHaveLength(0);
    const into = new Uint8Array(state.w * state.h * 4).fill(9);
    veil.paint(into);
    for (let i = 0; i < state.w * state.h; i++) expect(into[i * 4]).toBe(0);
  });

  it('never lie over a village that was already known', () => {
    const state = createGame(11);
    state.seen.fill(1);
    state.mapped = true;
    const veil = new Veil();
    veil.lay(state, dry, flat);
    expect(veil.banks).toHaveLength(0);
  });
});

describe('the clouds of the world map', () => {
  const world = (): number[] => Array.from({ length: 400 }, (_, i) => (i % 20 < 5 ? 1 : 0));

  it('are open at once where the world was known, then part little by little from there', () => {
    const p = new Parting();
    const charted = world();
    expect(p.tick(1, charted, FRAME)).toBe(true);
    expect(Array.from(p.open)).toEqual(charted);
    expect(p.tick(1, charted, FRAME)).toBe(false);
    for (let i = 0; i < 400; i++) if (i % 20 < 12) charted[i] = 1;
    let near = 0;
    let far = 0;
    for (let t = 0; t < 12; t += FRAME) {
      const before = Float32Array.from(p.open);
      p.tick(1, charted, FRAME);
      for (let i = 0; i < 400; i++) {
        expect(p.open[i]).toBeGreaterThanOrEqual(before[i]);
        expect(p.open[i] - before[i]).toBeLessThan(0.02);
      }
      if (!near && p.open[5] >= 1) near = t;
      if (!far && p.open[11] >= 1) far = t;
    }
    expect(far).toBeGreaterThan(near + 0.8);
    expect(Array.from(p.open)).toEqual(charted);
    expect(p.tick(1, charted, FRAME)).toBe(false);
  });

  it('close again for another world, or an older save of this one', () => {
    const p = new Parting();
    const charted = world();
    p.tick(1, charted, FRAME);
    charted[3] = 0;
    expect(p.tick(1, charted, FRAME)).toBe(true);
    expect(p.open[3]).toBe(0);
    p.tick(2, new Array<number>(400).fill(0), FRAME);
    expect(Math.max(...p.open)).toBe(0);
  });
});

describe('a tuft of cloud', () => {
  const { size, data } = fluffData();

  it('fades out before the edge of its picture, so that no square ever shows', () => {
    expect(data).toHaveLength(size * size * 4);
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const [u, v] = [i % TUFT, j % TUFT];
        if (Math.min(u, v, TUFT - 1 - u, TUFT - 1 - v) < 2) expect(data[(j * size + i) * 4 + 2]).toBe(0);
      }
    }
  });

  it('is thick at heart, and differs from the three others', () => {
    const middle = (k: number): number => ((Math.floor(k / 2) * TUFT + TUFT / 2) * size + (k % 2) * TUFT + TUFT / 2) * 4;
    for (let k = 0; k < 4; k++) expect(data[middle(k) + 2]).toBeGreaterThan(150);
    const part = (k: number): string => { let s = ''; for (let j = 8; j < TUFT; j += 9) for (let i = 8; i < TUFT; i += 9) s += data[((Math.floor(k / 2) * TUFT + j) * size + (k % 2) * TUFT + i) * 4 + 2] + ','; return s; };
    expect(new Set([0, 1, 2, 3].map(part)).size).toBe(4);
  });
});
