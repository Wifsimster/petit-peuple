import { describe, expect, it } from 'vitest';
import { MODELS } from '../src/render/assets';

/** Every model is built once, as the game would, and checked for what a graphics card would silently get wrong. */
describe('models', () => {
  it.each(Object.keys(MODELS))('%s is sound', (name) => {
    const m = MODELS[name]();
    const n = m.pos.length / 3;
    expect(n).toBeGreaterThan(0);
    expect(m.idx.length % 3).toBe(0);
    expect(m.nrm.length).toBe(n * 4);
    expect(m.col.length).toBe(n * 4);
    expect(m.mat.length).toBe(n * 4);
    expect(m.pos.every(Number.isFinite)).toBe(true);
    expect(m.idx.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(n);
    expect(m.radius).toBeLessThan(2.2);
    expect(m.top).toBeLessThan(3.2);
    // Dozens of each may stand in sight at once.
    expect(m.idx.length / 3).toBeLessThan(26000);
  });
});
