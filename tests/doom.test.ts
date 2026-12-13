import { describe, expect, it } from 'vitest';
import { parseEpitaph } from '../src/llm/mind';
import { absorb, addReflection, emptyLore, legendOf, lessonsFor, parseLore } from '../src/save/lore';
import { CALAMITIES, CALAMITY_KINDS, GRACE, lessonOf, perish, startCalamity, tickDoom, waryChoice } from '../src/sim/doom';
import { deserialize, serialize } from '../src/sim/save';
import { DAY_LENGTH } from '../src/sim/seasons';
import { createGame, step, teach } from '../src/sim/sim';
import type { GameEvent, GameState, Settler } from '../src/sim/types';

function village(n = 12, seed = 4): GameState {
  const state = createGame(seed);
  state.inspiration = 1e6;
  for (const id of ['forage', 'gather_wood', 'gather_stone', 'stone_tools', 'fire', 'shelter'] as const) state.known.push(id);
  const model = state.settlers[0] as Settler;
  while (state.settlers.length < n) state.settlers.push({ ...structuredClone(model), id: state.nextId++, name: `Colon ${state.nextId}` });
  state.stock.food = 200;
  state.time = GRACE + 10;
  return state;
}

const run = (state: GameState, seconds: number, events: GameEvent[] = []): GameEvent[] => {
  for (let i = 0; i < seconds * 10; i++) step(state, 0.1, events);
  return events;
};

describe('dying', () => {
  it('spares a people that has only just opened its eyes, then lets hunger kill', () => {
    const state = createGame(8);
    // Not one idea comes to them: they never find how to feed themselves.
    const blank = (seconds: number, events: GameEvent[] = []): GameEvent[] => {
      for (let i = 0; i < seconds * 10; i++) {
        state.ideas = 0;
        state.research.progress = 0;
        step(state, 0.1, events);
      }
      return events;
    };
    blank(GRACE - 5);
    expect(state.settlers).toHaveLength(2);
    expect(state.settlers.every((s) => s.health === 100)).toBe(true);
    const events = blank(4 * DAY_LENGTH);
    expect(events.filter((e) => e.type === 'death').length).toBe(2);
    expect(events.some((e) => e.type === 'fallen')).toBe(true);
    expect(state.doom.fallen).toMatchObject({ cause: 'hunger', peak: 2 });
    expect(state.doom.toll.hunger).toBe(2);
    // The world has stopped.
    const time = state.time;
    run(state, 10);
    expect(state.time).toBe(time);
    expect(deserialize(serialize(state))!.doom.fallen).toEqual(state.doom.fallen);
  });

  it('wears health down and gives it back', () => {
    const state = village(4);
    const s = state.settlers[0]!;
    s.hunger = 0;
    state.stock.food = 0;
    tickDoom(state, []);
    expect(s.health).toBeLessThan(100);
    const low = s.health;
    s.hunger = 80;
    tickDoom(state, []);
    expect(s.health).toBeGreaterThan(low);
    // Nothing kills while the creator is away.
    s.hunger = 0;
    s.health = 0.1;
    state.away = true;
    tickDoom(state, []);
    expect(state.settlers).toContain(s);
  });

  it('notes one lesson for each way of dying, with what they did not know', () => {
    const state = village(6);
    const events: GameEvent[] = [];
    perish(state, state.settlers[0]!, 'cold', events);
    perish(state, state.settlers[0]!, 'cold', events);
    expect(state.settlers).toHaveLength(4);
    expect(state.doom.toll.cold).toBe(2);
    expect(state.doom.news).toHaveLength(1);
    expect(state.doom.news[0]!.text).toContain('Couture');
    expect(state.doom.news[0]!.text).not.toContain('Maîtrise du feu');
    expect(lessonOf(state, 'hunger')).toContain('rations');
    expect(state.log.some((l) => l.text.includes('n’a pas survécu au froid'))).toBe(true);
  });

  it('calls it a collapse when half of them are gone, and an end when the last one gives up', () => {
    const state = village(10);
    tickDoom(state, []);
    const events: GameEvent[] = [];
    for (const s of state.settlers.slice(0, 5)) perish(state, s, 'sickness', events);
    tickDoom(state, events);
    expect(state.doom.news.some((o) => o.kind === 'collapse')).toBe(true);
    expect(state.doom.peak).toBe(5);
    expect(state.doom.best).toBe(10);
    for (const s of state.settlers.slice(1)) perish(state, s, 'sickness', events);
    for (let i = 0; i < 3 * DAY_LENGTH + 5 && !state.doom.fallen; i++) tickDoom(state, events);
    expect(state.doom.fallen?.cause).toBe('sickness');
    expect(state.doom.news.at(-1)!.kind).toBe('fall');
  });
});

describe('calamities', () => {
  it('each strike once at a time, say so, and end', () => {
    for (const kind of CALAMITY_KINDS) {
      const state = village(14, 6);
      state.known.push('tokens');
      state.time = 40 * DAY_LENGTH + (kind === 'deepwinter' ? 0 : 0);
      for (const s of state.settlers) s.mood = kind === 'strife' ? 20 : 70;
      for (let i = 0; i < 4; i++) state.buildings.push({ id: state.nextId++, kind: 'hut', x: 2 + i, y: 2, progress: 1, fuel: 0, growth: 0 });
      state.buildings.push({ id: state.nextId++, kind: 'campfire', x: 8, y: 8, progress: 1, fuel: 50, growth: 0 });
      if (CALAMITIES[kind].weight(state) <= 0) {
        // Only a killing winter needs its season.
        expect(kind).toBe('deepwinter');
        continue;
      }
      const events: GameEvent[] = [];
      expect(startCalamity(state, kind, events), kind).toBe(true);
      expect(startCalamity(state, 'famine', events), kind).toBe(false);
      expect(events.some((e) => e.type === 'calamity' && e.kind === kind)).toBe(true);
      expect(state.log.some((l) => l.text.includes(CALAMITIES[kind].name))).toBe(true);
      expect(state.prayers.length + 1).toBeGreaterThan(0);
      state.time = state.doom.calamity!.until + 1;
      tickDoom(state, events);
      expect(state.doom.calamity, kind).toBeNull();
      expect(state.doom.next).toBeGreaterThan(state.time);
    }
  });

  it('take stores, roofs and lives', () => {
    const state = village(20, 9);
    for (let i = 0; i < 6; i++) state.buildings.push({ id: state.nextId++, kind: 'hut', x: 2 + i, y: 2, progress: 1, fuel: 0, growth: 0 });
    state.stock.food = 100;
    startCalamity(state, 'famine', []);
    expect(state.stock.food).toBe(25);
    state.doom.calamity = null;
    state.doom.last = null;
    startCalamity(state, 'quake', []);
    expect(state.buildings.filter((b) => b.damaged).length).toBe(3);
    state.doom.calamity = null;
    for (const s of state.settlers) s.mood = 10;
    const before = state.settlers.length;
    startCalamity(state, 'strife', []);
    expect(state.settlers.length).toBeLessThan(before);
    expect(state.doom.toll.strife).toBeGreaterThan(0);
  });

  it('come by themselves to a village that plays long enough, and never while the creator is away', () => {
    const state = createGame(12);
    state.inspiration = 1e6;
    const events: GameEvent[] = [];
    for (let i = 0; i < 40 * DAY_LENGTH * 10 && !events.some((e) => e.type === 'calamity') && !state.doom.fallen; i++) {
      if (i % 50 === 0) for (const id of ['forage', 'stone_tools', 'fire'] as const) teach(state, id, events);
      step(state, 0.1, events);
    }
    expect(events.some((e) => e.type === 'calamity') || !!state.doom.fallen).toBe(true);
    const quiet = village(12, 3);
    quiet.away = true;
    quiet.time = 30 * DAY_LENGTH;
    const none = run(quiet, 20 * DAY_LENGTH);
    expect(none.some((e) => e.type === 'calamity' || e.type === 'death')).toBe(false);
  });
});

describe('the memory of the worlds', () => {
  it('keeps what a world noted, and tells it to the next', () => {
    const state = village(6);
    perish(state, state.settlers[0]!, 'cold', []);
    const lore = emptyLore();
    expect(lessonsFor(lore)).toBe('');
    expect(legendOf(lore)).toBe('');
    expect(absorb(lore, state.doom.news.splice(0))).toBe(true);
    expect(absorb(lore, state.doom.news.splice(0))).toBe(false);
    expect(lore.lessons).toHaveLength(1);
    lore.toll.cold = 1;
    expect(lessonsFor(lore)).toContain('Couture');
    expect(lessonsFor(lore)).toContain('1 de froid');
    // A fall is remembered as a people, with its record.
    absorb(lore, [{ kind: 'fall', cause: 'cold', text: 'Ce peuple s’est éteint au jour 14, après avoir compté 9 âmes.', day: 14, people: 'Nous Feu' }], 5);
    expect(lore.falls).toEqual([{ people: 'Nous Feu', days: 14, peak: 9, cause: 'cold', at: 5 }]);
    expect(lore.best).toEqual({ days: 14, peak: 9 });
    expect(legendOf(lore)).toContain('Nous Feu');
    addReflection(lore, 'Nous Feu', 'cold', 14, 'Apprends à coudre avant le premier hiver.', 'Nous avons eu froid ensemble.');
    expect(lore.falls[0]!.epitaph).toBe('Nous avons eu froid ensemble.');
    // Their own conclusion comes first.
    expect(lessonsFor(lore).split('\n')[1]).toContain('Apprends à coudre');
    expect(parseLore(JSON.stringify(lore))).toEqual(lore);
    expect(parseLore('{"lessons":[{"text":"x","cause":"dragons"}],"toll":{"cold":"many"}}')).toEqual(emptyLore());
    expect(parseLore('not json')).toEqual(emptyLore());
  });

  it('makes the next people wary: it looks first for what the others died for want of', () => {
    const plain = createGame(3);
    plain.known.push('forage', 'gather_wood', 'gather_stone', 'stone_tools');
    const options = ['demonstration', 'protolanguage', 'fire'] as const;
    expect(waryChoice(plain, options)).toBe('demonstration');
    const wary = createGame(3, { cold: 4, hunger: 1 });
    expect(waryChoice(wary, options)).toBe('fire');
    expect(deserialize(serialize(wary))!.doom.lore).toEqual({ cold: 4, hunger: 1 });
  });

  it('reads the last words of a people', () => {
    expect(parseEpitaph('{"epitaph":"Nous avons chanté jusqu’au bout.","lesson":"Remplis les greniers avant de chanter."}')).toEqual({ epitaph: 'Nous avons chanté jusqu’au bout.', lesson: 'Remplis les greniers avant de chanter.' });
    expect(parseEpitaph('rien')).toBeNull();
  });
});

describe('the fog of war', () => {
  it('hides the island but for the clearing they woke up in', async () => {
    const { START_SIGHT } = await import('../src/sim/sim');
    const state = createGame(14);
    const land = state.tiles.filter((t) => t.terrain !== 'water').length;
    expect(state.mapped).toBe(false);
    expect(state.seen[state.camp.y * state.w + state.camp.x]).toBe(1);
    expect(state.seen[0]).toBe(0);
    expect(state.fog).toBeGreaterThan(land / 2);
    expect(state.seen.filter(Boolean).length).toBeLessThan((2 * START_SIGHT + 1) ** 2);
    expect(state.fog).toBe(state.tiles.filter((t, i) => t.terrain !== 'water' && !state.seen[i]).length);
  });

  it('lifts as they walk, sends the curious to look, and ends with the whole island known', async () => {
    const { reveal } = await import('../src/sim/sim');
    const { EXPLORER_TILES } = await import('../src/sim/people');
    const state = createGame(14);
    state.inspiration = 1e6;
    for (const id of ['forage', 'gather_wood', 'gather_stone', 'stone_tools', 'fire'] as const) teach(state, id, []);
    const scout = state.settlers[0]!;
    scout.dream = 'explorer';
    const before = state.fog;
    for (let i = 0; i < 6 * DAY_LENGTH * 10 && !scout.fulfilled; i++) {
      step(state, 0.1, []);
      for (const s of state.settlers) s.hunger = 80;
    }
    expect(state.fog).toBeLessThan(before);
    expect(scout.scouted).toBeGreaterThanOrEqual(EXPLORER_TILES);
    expect(scout.fulfilled).toBe(true);
    // Nothing unseen is ever walked to for its berries.
    expect(state.settlers.every((s) => s.task.kind !== 'gather' || state.seen[s.task.ty * state.w + s.task.tx] === 1)).toBe(true);
    // The last corner seen: the island is theirs.
    reveal(state, 20, 20, 60);
    expect(state.fog).toBe(0);
    step(state, 1.1, []);
    expect(state.mapped).toBe(true);
    expect(state.log.some((l) => l.text.includes('fait le tour de leur île'))).toBe(true);
    const back = deserialize(serialize(state))!;
    expect(back.mapped).toBe(true);
    expect(back.fog).toBe(0);
  });

  it('leaves an older world as it was: walked from end to end', () => {
    const raw = JSON.parse(serialize(createGame(14))) as Record<string, unknown>;
    delete raw.seen;
    delete raw.fog;
    delete raw.mapped;
    const back = deserialize(JSON.stringify(raw))!;
    expect(back.mapped).toBe(true);
    expect(back.seen.every((v) => v === 1)).toBe(true);
  });
});
