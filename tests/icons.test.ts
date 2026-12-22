import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MODELS } from '../src/render/assets';
import { HATS } from '../src/render/folk';
import type { Shelf } from '../src/render/studio';
import { DRAWN, SIGNS } from '../src/ui/drawn';
import { PHOTOS, PICTURED, pose, someone } from '../src/ui/icons';

const EMOJI = /[\u2196\u2190\u2300-\u23ff\u25b6\u2600-\u27bf\u2b00-\u2bff\u{1f000}-\u{1faff}]/gu;

/** A shelf that only keeps the names of what is put on it. */
function names(posed: (shelf: Shelf) => void): string[] {
  const used: string[] = [];
  posed({ batch: (name) => (used.push(name), { add: () => undefined }) });
  return used;
}

describe('icons', () => {
  it('has a picture for every emoji the game writes', () => {
    const sources = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')).map((f) => `src/${f}`);
    const missing = new Set<string>();
    for (const file of [...sources, 'index.html']) for (const [e] of readFileSync(file, 'utf8').matchAll(EMOJI)) if (!PICTURED.includes(e)) missing.add(`${e} (${file})`);
    expect(sources.length).toBeGreaterThan(20);
    expect([...missing]).toEqual([]);
  });

  it('only photographs models that exist', () => {
    for (const [emoji, photo] of Object.entries(PHOTOS)) {
      const used = names(photo.pose);
      expect(used.length, emoji).toBeGreaterThan(0);
      for (const name of used) expect(MODELS, `${emoji}: ${name}`).toHaveProperty([name]);
    }
  });

  it('can take the portrait of anyone, whatever their trade', () => {
    for (const hat of [null, ...Object.values(HATS)])
      for (const more of [{ child: true }, { elder: true }, { sick: true, scarf: true }, { sad: true }])
        for (const name of names((shelf) => pose(shelf, [someone(3, 1, 2, 3, { hat: hat ?? null, ...more })]))) expect(MODELS).toHaveProperty([name]);
  });

  it('draws each picture once, with tags that close', () => {
    expect(new Set(PICTURED).size).toBe(Object.keys(PHOTOS).length + Object.keys(DRAWN).length + Object.keys(SIGNS).length);
    for (const [emoji, svg] of Object.entries({ ...DRAWN, ...SIGNS })) {
      expect(svg, emoji).not.toMatch(/NaN|undefined/);
      expect(svg.match(/<g[ >]/g)?.length ?? 0, emoji).toBe(svg.match(/<\/g>/g)?.length ?? 0);
      expect(svg.replace(/<\/?g[^<>]*>|<(?:path|ellipse|rect|circle)[^<>]*\/>/g, ''), emoji).toBe('');
    }
  });
});
