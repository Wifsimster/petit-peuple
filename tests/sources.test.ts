import { describe, expect, it } from 'vitest';
import { SKILL_IDS } from '../src/sim/catalog';
import { SOURCES } from '../src/sim/sources';

describe('the source of each knowledge card', () => {
  it('exists for every skill, with a label and a web address', () => {
    for (const id of SKILL_IDS) {
      const source = SOURCES[id];
      expect(source, id).toBeDefined();
      expect(source.label.trim().length, id).toBeGreaterThan(3);
      expect(source.url, id).toMatch(/^https?:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/);
      expect(['http:', 'https:'], id).toContain(new URL(source.url).protocol);
    }
  });

  it('names no skill that does not exist', () => {
    expect(Object.keys(SOURCES).filter((id) => !(SKILL_IDS as readonly string[]).includes(id))).toEqual([]);
  });
});
