import { describe, expect, it } from 'vitest';
import { emptyLore, type Lore } from '../src/save/lore';
import type { RunRecord } from '../src/sim/run';
import { album, ledBy, perils, standing } from '../src/ui/lore';

const record = (over: Partial<RunRecord> = {}): RunRecord => ({ model: 'qwen', models: ['qwen'], rank: 2, known: 22, own: 6, help: { lessons: 3, gifts: 1, manna: 0, ideas: 0 }, choices: 10, silences: 0, refusals: 0, first: [], ...over });

const memory = (): Lore => ({
  ...emptyLore(),
  worlds: 4,
  toll: { cold: 3, war: 9 },
  best: { days: 80, peak: 40 },
  falls: [
    { people: 'Les Premiers', days: 10, peak: 4, cause: 'hunger', at: 1 },
    { people: 'Ceux du Vent', days: 80, peak: 40, cause: 'war', at: 2, epitaph: 'On a voulu parler.', record: record() },
  ],
  lessons: [
    { text: 'Le froid tue.', cause: 'cold', by: 'game', people: 'Les Premiers', day: 6 },
    { text: 'Garder du bois.', cause: 'cold', by: 'llm', people: 'Un autre', day: 9 },
    { text: 'Trois abris.', cause: 'cold', by: 'game', people: 'Un autre', day: 9 },
    { text: 'Veiller sur la colline.', cause: 'war', by: 'llm', people: 'Ceux du Vent', day: 80 },
  ],
});

describe('the memory of the worlds', () => {
  it('gives each people its page, the last one first', () => {
    const [vent, first] = album(memory());
    expect(vent).toMatchObject({ people: 'Ceux du Vent', rank: 'Hameau', share: 100, epitaph: 'On a voulu parler.', lesson: 'Veiller sur la colline.' });
    // From before records were kept: only what is known for sure is said.
    expect(first).toMatchObject({ people: 'Les Premiers', rank: null, led: null, epitaph: null, lesson: null });
    expect(first?.share).toBeGreaterThan(9);
    expect(first?.share).toBeLessThan(15);
    expect(album(emptyLore())).toEqual([]);
  });

  it('says who led them, and how much they were helped', () => {
    expect(ledBy(record())).toBe('mené par qwen · 22 savoirs · 6 œuvres · 4 coups de pouce');
    expect(ledBy(record({ models: ['qwen', 'llama', 'gemma'], own: 1, help: { lessons: 1, gifts: 0, manna: 0, ideas: 0 } }))).toBe('mené par qwen et 2 autres · 22 savoirs · 1 œuvre · 1 coup de pouce');
    expect(ledBy(record({ model: null, models: [], own: 0, help: { lessons: 0, gifts: 0, manna: 0, ideas: 0 } }))).toBe('sans esprit pour les mener · 22 savoirs · sans coup de pouce');
  });

  it('sorts what took them, with their own conclusions before the plain facts', () => {
    const [war, cold, ...rest] = perils(memory());
    expect(war).toMatchObject({ cause: 'war', dead: 9 });
    expect(cold?.lessons.map((l) => l.text)).toEqual(['Garder du bois.', 'Trois abris.', 'Le froid tue.']);
    expect(rest).toEqual([]);
    expect(perils(emptyLore())).toEqual([]);
  });

  it('measures the people of today against those before', () => {
    expect(standing(50, memory())).toBe('Encore 31 jours pour vivre plus longtemps que tous les autres (Ceux du Vent).');
    expect(standing(80, memory())).toContain('Encore 1 jour ');
    expect(standing(81, memory())).toBe('Aucun peuple n’a vécu aussi longtemps.');
    expect(standing(3, emptyLore())).toContain('premier peuple');
  });
});
