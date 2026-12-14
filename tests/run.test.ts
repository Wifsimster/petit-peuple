import { expect, it } from 'vitest';
import { absorb, emptyLore, parseLore } from '../src/save/lore';
import { IDEA_STEPS, LESSON_STEPS, LEVERS, SKILLS, SKILL_IDS, leverOf } from '../src/sim/catalog';
import { compareModels, mainModel, mindLed, noteModel, runRecord } from '../src/sim/run';
import { deserialize, serialize } from '../src/sim/save';
import { addTrails, applyChoice, chooseResearch, createGame, lessonCost, manna, researchCost, researchGoal, researchable, step, teach } from '../src/sim/sim';
import type { GameEvent } from '../src/sim/types';

const fresh = (seed = 1) => {
  const state = createGame(seed);
  state.known = [];
  state.research = { id: null, progress: 0 };
  return state;
};

it('puts every skill on exactly one lever, and requires nothing but the step before it', () => {
  const steps = LEVERS.flatMap((l) => l.steps);
  expect([...steps].sort()).toEqual([...SKILL_IDS].sort());
  for (const lever of LEVERS) {
    lever.steps.forEach((id, i) => {
      expect(SKILLS[id].requires, id).toEqual(i ? [lever.steps[i - 1]] : []);
      expect(leverOf(id)).toEqual({ lever, step: i });
    });
  }
  // From the first day, the first step of every lever is within reach: the order is theirs.
  expect(researchable(fresh()).sort()).toEqual(LEVERS.map((l) => l.steps[0]!).sort());
});

it('prices a discovery by how many came before it, never by which one it is', () => {
  const state = fresh(2);
  expect(researchCost(state)).toBe(IDEA_STEPS[0]);
  expect(lessonCost(state)).toBe(LESSON_STEPS[0]);
  state.known = ['forage', 'gather_wood', 'fire'];
  const cost = researchCost(state);
  expect(cost).toBe(IDEA_STEPS[3]);
  for (const id of ['ritual', 'farming', 'symbols'] as const) {
    const s = structuredClone(state);
    expect(chooseResearch(s, id, 'game')).toBe(true);
    expect(researchGoal(s)).toBe(cost);
  }
  // The steps climb: later discoveries are dearer, whichever they are.
  for (let i = 1; i < IDEA_STEPS.length; i++) expect(IDEA_STEPS[i]!).toBeGreaterThanOrEqual(IDEA_STEPS[i - 1]!);
});

it('applies what the mind chose, and tells it why when it cannot', () => {
  const state = fresh(3);
  expect(applyChoice(state, null)).toBe(false);
  expect(state.run).toMatchObject({ silences: 1, refusals: 0 });
  expect(state.run.refusal).toContain('illisible');
  expect(applyChoice(state, { learn: { id: 'cooking', why: '' } })).toBe(false);
  expect(state.run.refusals).toBe(1);
  expect(state.run.refusal).toContain('cooking');
  expect(applyChoice(state, { discover: { trails: [{ name: 'La flamme', desc: 'Pas encore.', skill: 'cooking' }], choose: 'La flamme', why: '' } })).toBe(false);
  expect(state.run.refusal).toContain('« La flamme »');
  // Nobody fixed it in its place: no research, no undertaking.
  expect(state.research.id).toBeNull();
  expect(state.quest).toBeNull();
  expect(applyChoice(state, { discover: { trails: [{ name: 'Le feu qui dort', desc: 'Garder la braise.', skill: 'fire' }], choose: 'Le feu qui dort', why: 'Ils ont froid.' } })).toBe(true);
  expect(state.research.id).toBe('fire');
  expect(state.run.choices).toBe(1);
  expect(state.run.refusal).toBeUndefined();
});

it('never chooses in place of a mind that led them: they wait instead', () => {
  const led = fresh(4);
  noteModel(led, 'small-model', 1);
  expect(mindLed(led)).toBe(true);
  // The mind stays silent for minutes: nothing is chosen for them.
  for (let i = 0; i < 300; i++) step(led, 1, []);
  expect(led.research.id).toBeNull();
  expect(led.ideas).toBeGreaterThan(0);
  // A world nobody leads (the robots that measure the pace) still moves on alone.
  const alone = fresh(4);
  step(alone, 1.01, []);
  expect(alone.research.id).not.toBeNull();
});

it('counts every help of the creator and which models led them', () => {
  const state = fresh(5);
  state.inspiration = 999;
  const events: GameEvent[] = [];
  expect(teach(state, 'forage', events).ok).toBe(true);
  expect(manna(state, events).ok).toBe(true);
  expect(state.run.help).toEqual({ lessons: 1, gifts: 0, manna: 1, ideas: 0 });
  noteModel(state, 'a', 10);
  noteModel(state, 'b', 30);
  noteModel(state, 'a', 5);
  expect(mainModel(state.run)).toBe('b');
  addTrails(state, [{ name: 'Le bois mort', desc: 'Ramasser les branches.', skill: 'gather_wood' }]);
  state.known.push('gather_wood');
  state.trails.found.gather_wood = state.trails.open.shift()!;
  expect(runRecord(state)).toMatchObject({ model: 'b', models: ['a', 'b'], known: 2, first: ['Cueillette', 'Le bois mort'], help: { lessons: 1, manna: 1 } });
  // The sheet survives a save; a save from before it gets a clean one.
  expect(deserialize(serialize(state))!.run.models).toEqual({ a: 15, b: 30 });
  const old = JSON.parse(serialize(state));
  delete old.run;
  expect(deserialize(JSON.stringify(old))!.run).toMatchObject({ models: {}, choices: 0, bestRank: 0 });
});

it('keeps the record of a fallen people and compares the minds that led them', () => {
  const lore = emptyLore();
  const record = (model: string, choices: number, lessons = 0) => ({ ...runRecord(fresh()), model, models: [model], choices, refusals: 1, help: { lessons, gifts: 0, manna: 0, ideas: 0 } });
  absorb(lore, [
    { kind: 'fall', cause: 'hunger', text: 'compté 6 âmes', day: 10, people: 'Les Uns', record: record('small', 3) },
    { kind: 'fall', cause: 'cold', text: 'compté 12 âmes', day: 40, people: 'Les Autres', record: record('large', 9, 4) },
    { kind: 'fall', cause: 'cold', text: 'compté 9 âmes', day: 30, people: 'Les Troisièmes', record: record('large', 7) },
    { kind: 'fall', cause: 'hunger', text: 'compté 3 âmes', day: 5, people: 'Les Anciens' },
  ]);
  const back = parseLore(JSON.stringify(lore));
  expect(back.falls[1]!.record).toMatchObject({ model: 'large', choices: 9 });
  expect(back.falls[3]!.record).toBeUndefined();
  const rows = compareModels(back.falls);
  expect(rows.map((r) => r.model)).toEqual(['large', 'small']);
  expect(rows[0]).toMatchObject({ peoples: 2, bestDays: 40, medianDays: 35, peak: 12, help: 2 });
  expect(rows[0]!.reliability).toBeCloseTo(16 / 18);
});
