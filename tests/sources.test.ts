import { describe, expect, it } from 'vitest';
import { SKILL_IDS, TOOL_IDS } from '../src/sim/catalog';
import { PLACE_SOURCES, SOURCES, TOOL_SOURCES, type Source } from '../src/sim/sources';
import { WORKSHOP_KINDS } from '../src/sim/workshops';

const ALL: Array<readonly [string, readonly string[], Record<string, Source>]> = [
  ['skill', SKILL_IDS, SOURCES],
  ['place', WORKSHOP_KINDS, PLACE_SOURCES],
  ['tool', TOOL_IDS, TOOL_SOURCES],
];

describe('the source of each knowledge card', () => {
  it.each(ALL)('exists for every %s, with a label and a web address', (_, ids, sources) => {
    for (const id of ids) {
      const source = sources[id] as Source;
      expect(source, id).toBeDefined();
      expect(source.label.trim().length, id).toBeGreaterThan(3);
      expect(source.url, id).toMatch(/^https?:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/);
      expect(['http:', 'https:'], id).toContain(new URL(source.url).protocol);
    }
  });

  it.each(ALL)('names no %s that does not exist', (_, ids, sources) => {
    expect(Object.keys(sources).filter((id) => !ids.includes(id))).toEqual([]);
  });
});
