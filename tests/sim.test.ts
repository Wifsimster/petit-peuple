import { VILLAGE } from '../src/sim/ranks';
import { describe, expect, it } from 'vitest';
import { AXIS_STAGES } from '../src/sim/axes';
import { ERAS, FALLBACK_DIRECTIONS, SKILLS, SKILL_IDS, TOOL_IDS, TOOLS } from '../src/sim/catalog';
import { applyCommunion, applyIntent, sanctuaryListener } from '../src/sim/creator';
import {
  CRAFTS,
  CRAFT_AFTER,
  KEEPER_AFTER,
  MEMORY_SIZE,
  TRAITS,
  TRAIT_IDS,
  WORK_KINDS,
  childrenOf,
  countWork,
  keeper,
  parentsOf,
  partnerOf,
  remember,
  siblingsOf,
  of,
} from '../src/sim/people';
import {
  COLD_LENGTH,
  CUDDLE_CURE,
  ELDER_AGE,
  MANNA_CURE,
  MOURNING,
  PASSING_AGE,
  PASSING_FLOOR,
  PASSING_GAP,
  elderQuota,
  eldersHelp,
  passOn,
  passingCandidate,
  startHappening,
  troubled,
} from '../src/sim/life';
import { CHRONICLE_MAX, COLONY_FLOOR, COLONY_MAX_POP, FALLBACK_WORKS } from '../src/sim/history';
import { localDaughter } from '../src/sim/realm';
import { deserialize, fastForward, serialize } from '../src/sim/save';
import { DAY_LENGTH, HAPPENINGS, HAPPENING_KINDS, SEASONS, SEASON_IDS, SEASON_LENGTH, YEAR_LENGTH, climate, seasonOf, yearNumber } from '../src/sim/seasons';
import {
  ADULT_AGE,
  MASTERY_PRICE,
  averageMood,
  createGame,
  dayNumber,
  inspirationRate,
  manna,
  winterNeed,
  foundBelief,
  giveTool,
  inventionCount,
  namePeople,
  nameRank,
  needsBelief,
  needsName,
  sanctuary,
  whisper,
  whisperCost,
  housing,
  knows,
  mindStage,
  needsDirection,
  pet,
  REBUILD_COST,
  proposeFallback,
  proposeQuest,
  skillStatus,
  step,
  stockCap,
  teach,
  villageRadius,
  voiceLevel,
} from '../src/sim/sim';
import type { GameEvent, GameState, Settler } from '../src/sim/types';
import { WORKSHOPS, isWorkshop } from '../src/sim/workshops';
import { tileAt, walkable } from '../src/sim/world';

const DT = 1 / 30;

function run(state: GameState, seconds: number, each?: (state: GameState, events: GameEvent[]) => void): void {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    step(state, DT, events);
    if (each) each(state, events);
    events.length = 0;
  }
}

/** Hours of play in coarse steps, for the tests that need a village with a past. */
function grow(state: GameState, seconds: number, each?: (state: GameState, events: GameEvent[]) => void): void {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 10); i++) {
    step(state, 0.1, events);
    if (each) each(state, events);
    events.length = 0;
  }
}

/** The great steps a creator in a hurry teaches first. */
const GREAT_STEPS: readonly string[] = ['forage', 'stone_tools', 'fire', 'farming', 'wheel', 'writing'];

/** A patient creator: teaches and gives whatever is possible as soon as it can be paid. */
/** Within reach, and where our own history had it: the tests' creators follow history, peoples need not. */
function historyAllows(state: GameState, id: (typeof SKILL_IDS)[number]): boolean {
  return skillStatus(state, id) === 'available' && SKILLS[id].history.every((h) => knows(state, h));
}

function generous(state: GameState, events: GameEvent[]): void {
  for (const id of SKILL_IDS) {
    if (GREAT_STEPS.includes(id) && historyAllows(state, id)) teach(state, id, events);
  }
  for (const id of TOOL_IDS) {
    if (state.inspiration > TOOLS[id].inspirationCost + 80) giveTool(state, id, events);
  }
}

/** A creator in a hurry, for tests that need a grown village within the hour: teaches everything up to the end of the Neolithic. */
function lavish(state: GameState, events: GameEvent[]): void {
  for (const id of SKILL_IDS) {
    if (SKILLS[id].era < 4 && historyAllows(state, id)) teach(state, id, events);
  }
  for (const id of TOOL_IDS) giveTool(state, id, events);
}

function checkSane(state: GameState): void {
  for (const res of ['food', 'wood', 'stone'] as const) {
    expect(Number.isFinite(state.stock[res])).toBe(true);
    expect(state.stock[res]).toBeGreaterThanOrEqual(0);
  }
  expect(state.inspiration).toBeGreaterThanOrEqual(0);
  for (const s of state.settlers) {
    expect(Number.isFinite(s.x) && Number.isFinite(s.y)).toBe(true);
    const tile = tileAt(state, Math.round(s.x), Math.round(s.y));
    expect(tile && walkable(tile)).toBe(true);
    expect(s.hunger).toBeGreaterThanOrEqual(0);
    expect(s.hunger).toBeLessThanOrEqual(100);
    expect(s.mood).toBeGreaterThanOrEqual(0);
    expect(s.mood).toBeLessThanOrEqual(100);
  }
}

describe('a new world', () => {
  it('starts with a couple who know nothing and pray for food', () => {
    const state = createGame(1);
    expect(state.settlers).toHaveLength(2);
    expect(state.known).toEqual([]);
    expect(state.prayers.map((p) => p.id)).toContain('hungry');
  });

  it('is the same world for the same seed', () => {
    const a = createGame(42);
    const b = createGame(42);
    run(a, 60);
    run(b, 60);
    expect(serialize(a)).toBe(serialize(b));
    expect(serialize(createGame(43))).not.toBe(serialize(createGame(42)));
  });

  it.each([1, 2, 3, 7, 99, 12345])('seed %i gives the first lessons something to work with', (seed) => {
    const state = createGame(seed);
    const near = (kind: string): number =>
      state.tiles.filter((t, i) => {
        const x = i % state.w;
        const y = Math.floor(i / state.w);
        return t.node?.kind === kind && Math.hypot(x - state.camp.x, y - state.camp.y) < 9;
      }).length;
    expect(near('bush')).toBeGreaterThanOrEqual(5);
    expect(near('tree')).toBeGreaterThanOrEqual(4);
    expect(near('rock')).toBeGreaterThanOrEqual(2);
  });
});

describe('without their creator', () => {
  it('they find how to feed themselves, and nobody dies', () => {
    const state = createGame(5);
    run(state, 600);
    expect(state.settlers).toHaveLength(2);
    // Nothing is kept from them: even the first gesture, they work out alone.
    expect(knows(state, 'forage')).toBe(true);
    expect(knows(state, 'gather_wood')).toBe(true);
    checkSane(state);
  });
});

describe('teaching', () => {
  it('foraging feeds them', () => {
    const state = createGame(3);
    const events: GameEvent[] = [];
    expect(teach(state, 'forage', events)).toEqual({ ok: true });
    expect(events.some((e) => e.type === 'learn')).toBe(true);
    run(state, 120);
    expect(state.stock.food).toBeGreaterThan(0);
    expect(Math.min(...state.settlers.map((s) => s.hunger))).toBeGreaterThan(20);
    checkSane(state);
  });

  it('has the settlers rebuild the old huts as houses, one at a time, once masonry is learnt', () => {
    const state = createGame(3);
    const events: GameEvent[] = [];
    state.known.push('shelter', 'sewing', 'gather_wood', 'gather_stone', 'farming');
    state.inspiration = 10_000;
    for (const [dx, dy] of [[2, 0], [0, 2]] as const) {
      const b = { id: state.nextId++, kind: 'hut' as const, x: state.camp.x + dx, y: state.camp.y + dy, progress: 1, fuel: 0, growth: 0 };
      state.buildings.push(b);
      tileAt(state, b.x, b.y)!.building = b.id;
    }
    const roofs = state.buildings.length;

    expect(teach(state, 'masonry', events)).toEqual({ ok: true });
    // Knowing how is not having done it: the huts still stand.
    expect(state.buildings.filter((b) => b.kind === 'hut')).toHaveLength(2);
    // No fields to lay out first in this test.
    state.known = state.known.filter((id) => id !== 'farming');
    state.stock.wood = state.stock.stone = 30;
    for (let i = 0; i < 20 && !state.buildings.some((b) => b.renewal); i++) step(state, 0.1, events);
    // One site at a time, paid for, with part of the old hut still up.
    const sites = state.buildings.filter((b) => b.renewal === 'rebuild');
    expect(sites).toHaveLength(1);
    expect(sites[0]!.kind).toBe('house');
    expect(sites[0]!.progress).toBeGreaterThan(0);
    expect(sites[0]!.progress).toBeLessThan(1);
    expect(state.stock.stone).toBe(30 - REBUILD_COST.stone);
    expect(state.buildings.filter((b) => b.kind === 'hut' && b.progress >= 1)).toHaveLength(1);

    state.stock.food = 500;
    for (let i = 0; i < 6000 && state.buildings.some((b) => b.kind === 'hut' || b.progress < 1); i++) {
      state.stock.wood = state.stock.stone = 30;
      state.stock.food = 500;
      step(state, 0.1, events);
    }
    expect(state.buildings.filter((b) => b.kind === 'hut')).toHaveLength(0);
    expect(state.buildings.filter((b) => b.kind === 'house' && b.progress >= 1).length).toBeGreaterThanOrEqual(2);
    expect(state.buildings.length).toBeGreaterThanOrEqual(roofs);
    expect(state.buildings.every((b) => b.renewal === undefined || b.progress < 1)).toBe(true);
    expect(state.log.some((l) => l.text.startsWith('Reconstruction terminée'))).toBe(true);
  });

  it('has the settlers move a field left in the middle of the houses', () => {
    const state = createGame(3);
    state.known.push('shelter', 'farming', 'gather_wood');
    const add = (kind: 'hut' | 'farm', dx: number, dy: number) => {
      const b = { id: state.nextId++, kind, x: state.camp.x + dx, y: state.camp.y + dy, progress: 1, fuel: 0, growth: 1 };
      state.buildings.push(b);
      tileAt(state, b.x, b.y)!.building = b.id;
      return b;
    };
    const old = add('farm', 2, 0);
    for (const [dx, dy] of [[-2, -2], [0, -2], [2, -2], [-2, 0], [-2, 2], [0, 2], [2, 2]] as const) add('hut', dx, dy);
    for (const [dx, dy] of [[6, 0], [6, 2], [6, -2]] as const) add('farm', dx, dy);
    const ring = (b: { x: number; y: number }) => Math.max(Math.abs(b.x - state.camp.x), Math.abs(b.y - state.camp.y));
    for (let i = 0; i < 6000 && state.buildings.includes(old); i++) {
      state.stock.wood = 30;
      state.stock.food = 500;
      step(state, 0.1, []);
    }
    // The old field is gone, its ground is free again, and every field now lies beyond the houses.
    expect(state.buildings).not.toContain(old);
    expect(tileAt(state, old.x, old.y)!.building).toBeNull();
    for (const f of state.buildings.filter((b) => b.kind === 'farm')) expect(ring(f)).toBeGreaterThan(villageRadius(state));
    expect(state.log.some((l) => l.text.startsWith('Le champ a été déplacé'))).toBe(true);
  });

  it('pushes the fields out as the village fills up, and builds over the ones it has grown around', () => {
    const state = createGame(3);
    state.known.push('shelter', 'farming');
    state.stock.wood = 10_000;
    const add = (kind: 'hut' | 'farm', dx: number, dy: number) => {
      const b = { id: state.nextId++, kind, x: state.camp.x + dx, y: state.camp.y + dy, progress: 1, fuel: 0, growth: 1 };
      state.buildings.push(b);
      tileAt(state, b.x, b.y)!.building = b.id;
      return b;
    };
    const small = villageRadius(state);
    const old = add('farm', 2, 0);
    for (const [dx, dy] of [[-2, -2], [0, -2], [2, -2], [-2, 0], [-2, 2], [0, 2], [2, 2]] as const) add('hut', dx, dy);
    expect(villageRadius(state)).toBeGreaterThan(small);

    // Roofs for all but one: the next hut takes the old field at the foot of the camp…
    while (state.settlers.length < 15) state.settlers.push({ ...structuredClone(state.settlers[0]!), id: state.nextId++ });
    for (let i = 0; i < 20 && old.kind === 'farm'; i++) step(state, 0.1, []);
    expect(old.kind).toBe('hut');
    expect(old.progress).toBe(0);
    // …and the field is sown again beyond the houses.
    old.progress = 1;
    for (let i = 0; i < 20 && !state.buildings.some((b) => b.kind === 'farm'); i++) step(state, 0.1, []);
    const ring = (b: { x: number; y: number }) => Math.max(Math.abs(b.x - state.camp.x), Math.abs(b.y - state.camp.y));
    const fields = state.buildings.filter((b) => b.kind === 'farm');
    expect(fields.length).toBeGreaterThan(0);
    for (const f of fields) expect(ring(f)).toBeGreaterThan(villageRadius(state));
  });

  it('refuses what is known, too early, or too expensive', () => {
    const state = createGame(3);
    const events: GameEvent[] = [];
    teach(state, 'forage', events);
    expect(teach(state, 'forage', events)).toEqual({ ok: false, reason: 'known' });
    // Only the step before on the same lever is required.
    expect(teach(state, 'husbandry', events)).toMatchObject({ ok: false, reason: 'locked', missing: ['farming'] });
    expect(teach(state, 'writing', events)).toMatchObject({ ok: false, reason: 'locked', missing: ['tokens'] });
    state.inspiration = 0;
    expect(teach(state, 'gather_wood', events)).toMatchObject({ ok: false, reason: 'inspiration' });
    expect(knows(state, 'gather_wood')).toBe(false);
  });

  it('petting gives a little inspiration, not too often', () => {
    const state = createGame(3);
    const events: GameEvent[] = [];
    const id = state.settlers[0]!.id;
    const before = state.inspiration;
    expect(pet(state, id, events)).toBe(true);
    expect(pet(state, id, events)).toBe(false);
    expect(state.inspiration).toBe(before + 1);
  });
});

describe('the record of the first ages', () => {
  it('lists knowledge in chronological order, each with its date and evidence', () => {
    let era = 0;
    for (const id of SKILL_IDS) {
      const def = SKILLS[id];
      expect(def.era, id).toBeGreaterThanOrEqual(era);
      era = def.era;
      expect(ERAS[def.era], id).toBeDefined();
      expect(def.date.length, id).toBeGreaterThan(3);
      expect(def.fact.length, id).toBeGreaterThan(30);
    }
  });

  it('never says history found something before what it stood on', () => {
    for (const id of SKILL_IDS) {
      for (const r of SKILLS[id].history) {
        expect(SKILL_IDS.indexOf(r), `${id} needs ${r}`).toBeLessThan(SKILL_IDS.indexOf(id));
      }
    }
  });

  it('puts stone tools before fire, pottery and granaries before farming, tokens before writing', () => {
    const at = (id: (typeof SKILL_IDS)[number]): number => SKILL_IDS.indexOf(id);
    expect(at('stone_tools')).toBeLessThan(at('fire'));
    expect(SKILLS.fire.history).toContain('stone_tools');
    expect(SKILLS.farming.history).toEqual(expect.arrayContaining(['storage', 'speech']));
    expect(at('pottery')).toBeLessThan(at('farming'));
    expect(at('storage')).toBeLessThan(at('farming'));
    expect(at('symbols')).toBeLessThan(at('tally'));
    expect(at('tally')).toBeLessThan(at('tokens'));
    expect(at('tokens')).toBeLessThan(at('writing'));
    expect(at('writing')).toBeLessThan(at('alphabet'));
  });

  it('gives them a voice in three steps: cries, single words, speech', () => {
    const state = createGame(3);
    const events: GameEvent[] = [];
    expect(voiceLevel(state)).toBe(0);
    teach(state, 'forage', events);
    expect(state.settlers.some((s) => s.say?.text === 'Oh ! Oh ! 🍓')).toBe(true);
    state.inspiration = 200;
    teach(state, 'protolanguage', events);
    expect(voiceLevel(state)).toBe(1);
    teach(state, 'speech', events);
    expect(voiceLevel(state)).toBe(2);
    teach(state, 'gather_wood', events);
    expect(state.settlers.some((s) => s.say?.text === SKILLS.gather_wood.eureka)).toBe(true);
  });

  it('names the ages by their milestones', () => {
    const state = createGame(3);
    expect(mindStage(state)).toBe(0);
    state.known.push('fire');
    expect(mindStage(state)).toBe(1);
    state.known.push('farming');
    expect(mindStage(state)).toBe(2);
    state.known.push('writing');
    expect(mindStage(state)).toBe(2);
    state.rank = VILLAGE;
    expect(mindStage(state)).toBe(3);
  });
});

describe('a long game with a generous creator', () => {
  const state = createGame(2026);
  const seen = new Set<string>();
  const learnt: string[] = [];
  grow(state, 10 * 3600, (s, events) => {
    generous(s, events);
    for (const e of events) {
      seen.add(e.type);
      if (e.type === 'learn') learnt.push(e.skill);
    }
  });

  it('stays sane', () => checkSane(state));

  it('learns everything', () => {
    expect(SKILL_IDS.filter((id) => !knows(state, id))).toEqual([]);
  });

  it('discovers speech before symbols, and symbols before writing', () => {
    const at = (id: string): number => learnt.indexOf(id);
    expect(at('protolanguage')).toBeLessThan(at('speech'));
    expect(at('speech')).toBeLessThan(at('symbols'));
    expect(at('symbols')).toBeLessThan(at('writing'));
    expect(at('writing')).toBeLessThan(at('alphabet'));
  });

  it('builds a village and grows', () => {
    const kinds = new Set(state.buildings.filter((b) => b.progress >= 1).map((b) => b.kind));
    expect([...kinds].filter((k) => !isWorkshop(k)).sort()).toEqual(['campfire', 'farm', 'granary', 'house', 'monument', 'shrine']);
    expect(state.settlers.length).toBeGreaterThan(8);
    expect(housing(state)).toBeGreaterThanOrEqual(state.settlers.length);
    expect(seen.has('birth') && seen.has('built') && seen.has('heart')).toBe(true);
  });

  it('keeps everyone fed and rather happy', () => {
    const hungry = state.settlers.filter((s) => s.hunger < 10).length;
    expect(hungry).toBe(0);
    expect(state.settlers.reduce((a, s) => a + s.mood, 0) / state.settlers.length).toBeGreaterThan(55);
  });

  it('is made of families, where children take after their parents most of the time', () => {
    const born = state.settlers.filter((s) => s.parents);
    expect(born.length).toBeGreaterThan(15);
    const like = born.filter((c) => parentsOf(state, c).some((p) => p.trait === c.trait)).length;
    expect(like / born.length).toBeGreaterThan(0.4);
    expect(new Set(state.settlers.map((s) => s.trait)).size).toBeGreaterThan(3);
    expect(state.settlers.filter((s) => s.craft).length).toBeGreaterThan(3);
    for (const s of state.settlers) expect(s.memory.length).toBeLessThanOrEqual(MEMORY_SIZE);
  });

  it('then goes its own way, even with nobody to lead', () => {
    expect(seen.has('invent')).toBe(true);
    expect(state.inventions.length).toBeGreaterThan(0);
    // Left to itself, the game follows the record: the first invention is a stage of one of the eight axes.
    const first = state.inventions[0]!;
    expect(first.by).toBe('game');
    expect(first.axis && AXIS_STAGES[first.axis].some((s) => s.name === first.name && !s.marks.length)).toBe(true);
    expect(FALLBACK_DIRECTIONS.some((d) => d.name === first.name)).toBe(false);
  });

  it('builds what it planned, keeps customs and annals, all without an LLM', () => {
    const built = state.buildings.filter((b) => b.kind === 'monument' && b.progress >= 1);
    expect(built.length).toBeGreaterThan(0);
    expect(built[0]!.monument).toMatchObject({ name: FALLBACK_WORKS[0]!.name, shape: FALLBACK_WORKS[0]!.shape, by: 'game' });
    expect(state.customs.some((c) => c.by === 'game')).toBe(true);
    const kinds = new Set(state.chronicle.map((a) => a.kind));
    for (const kind of ['age', 'invention', 'monument', 'custom'] as const) expect(kinds.has(kind), kind).toBe(true);
    expect(state.chronicle.length).toBeLessThanOrEqual(CHRONICLE_MAX);
    // Nothing was ever handed to a model: every line is the plain fact.
    expect(state.chronicle.every((a) => a.text === undefined && a.fact.length > 8)).toBe(true);
    expect(state.era).toBeGreaterThan(0);
  });

  it('founds a second village that trades, and the first one stays large', () => {
    const colony = localDaughter(state)!;
    expect(colony).not.toBeNull();
    expect(colony.by).toBe('game');
    expect(seen.has('colony') && seen.has('trade')).toBe(true);
    expect(colony.trades).toBeGreaterThan(0);
    expect(colony.pop).toBeGreaterThanOrEqual(colony.founders.length);
    expect(colony.pop).toBeLessThanOrEqual(COLONY_MAX_POP);
    expect(state.settlers.length).toBeGreaterThanOrEqual(COLONY_FLOOR);
    expect(state.chronicle.some((a) => a.kind === 'colony')).toBe(true);
  });
});

describe('choosing their own way', () => {
  const ready = (): GameState => {
    const state = createGame(11);
    state.known.push(...SKILL_IDS);
    return state;
  };

  it('is not asked before history begins', () => {
    const state = createGame(11);
    expect(needsDirection(state)).toBe(false);
    state.known.push(...SKILL_IDS.filter((id) => id !== 'alphabet'));
    expect(needsDirection(state)).toBe(false); // the catalogue still has something for them
  });

  it('accepts a direction, pursues it, and gains its effect', () => {
    const state = ready();
    expect(needsDirection(state)).toBe(true);
    const cap = stockCap(state);
    expect(proposeQuest(state, { name: '  Cité   des   jarres ', desc: 'Un quartier entier pour les réserves.', effect: 'storage', by: 'llm' })).toBe(true);
    // Nothing is left to learn: an invention is an evening's story, not one more line on a list.
    expect(state.quest).toMatchObject({ name: 'Cité des jarres', cost: 350 * MASTERY_PRICE });
    expect(needsDirection(state)).toBe(false);
    expect(proposeQuest(state, { name: 'Autre', desc: 'Autre chose.', effect: 'mood', by: 'llm' })).toBe(false);
    const { progress } = state.quest!;
    run(state, 5 * 60);
    expect(state.quest!.progress).toBeGreaterThan(progress);
    state.quest!.progress = state.quest!.cost - 5;
    run(state, 5 * 60);
    expect(state.inventions.map((i) => i.name)).toContain('Cité des jarres');
    expect(stockCap(state)).toBeGreaterThanOrEqual(cap + 30);
  });

  it('refuses repeats and things already in the record', () => {
    const state = ready();
    state.inventions.push({ name: 'Voile', desc: 'x', effect: 'carry', by: 'llm' });
    expect(proposeQuest(state, { name: 'voile', desc: 'Encore.', effect: 'carry', by: 'llm' })).toBe(false);
    expect(proposeQuest(state, { name: 'Écriture', desc: 'Déjà.', effect: 'ideas', by: 'llm' })).toBe(false);
    expect(proposeQuest(state, { name: 'x', desc: 'Trop court.', effect: 'ideas', by: 'llm' })).toBe(false);
  });

  it('never runs out of directions on its own', () => {
    const state = ready();
    for (let i = 0; i < 30; i++) {
      proposeFallback(state);
      expect(state.quest, `round ${i}`).not.toBeNull();
      state.inventions.push({ name: state.quest!.name, desc: '', effect: state.quest!.effect, by: 'game' });
      state.quest = null;
    }
    expect(new Set(state.inventions.map((i) => i.name)).size).toBe(30);
  });
});

describe('saving', () => {
  it('resumes exactly where it stopped', () => {
    const a = createGame(8);
    const events: GameEvent[] = [];
    teach(a, 'forage', events);
    run(a, 200);
    const b = deserialize(serialize(a));
    expect(b).not.toBeNull();
    run(a, 200);
    run(b!, 200);
    expect(serialize(b!)).toBe(serialize(a));
  });

  it('rejects what is not a save', () => {
    expect(deserialize('nope')).toBeNull();
    expect(deserialize('{"version":2}')).toBeNull();
    expect(deserialize('{"version":1,"w":2,"h":2,"tiles":[]}')).toBeNull();
  });

  it('drops knowledge this build does not have', () => {
    const state = createGame(8);
    state.known.push('telepathy' as never);
    expect(deserialize(serialize(state))!.known).toEqual([]);
  });
});

describe('belief, name and whispered ideas', () => {
  it('finds a belief and a name by itself when nobody speaks for them, and renames itself as it grows', () => {
    const state = createGame(11);
    expect(needsName(state)).toBe(false);
    state.inspiration = 1e6;
    grow(state, 330 * 60, generous);
    expect(sanctuary(state)).not.toBeNull();
    expect(state.belief?.by).toBe('game');
    expect(state.people?.rank).toBe(4);
    expect(nameRank(state)).toBe(4);
    expect(state.formerNames.length).toBe(3);
    expect(new Set([...state.formerNames, state.people!.name]).size).toBe(4);
    checkSane(state);
  });

  it('lets them name themselves in their own words, once per step of their story', () => {
    const state = createGame(12);
    expect(namePeople(state, 'Trop tôt', 'llm')).toBe(false);
    state.known.push('protolanguage');
    expect(namePeople(state, 'Ba-Ba.', 'llm')).toBe(true);
    expect(state.people).toEqual({ name: 'Ba-Ba', rank: 1, by: 'llm' });
    expect(namePeople(state, 'Autre', 'llm')).toBe(false);
    state.known.push('speech');
    expect(namePeople(state, 'ba-ba', 'llm')).toBe(false);
    expect(namePeople(state, 'Ceux de la Rive', 'llm')).toBe(true);
    expect(state.formerNames).toEqual(['Ba-Ba']);
  });

  it('spreads a whispered idea from mouth to mouth until it becomes a custom', () => {
    const state = createGame(13);
    const events: GameEvent[] = [];
    const idea = { name: 'Repas partagé', desc: 'On mange tous ensemble.', effect: 'mood', by: 'creator' } as const;
    expect(whisper(state, idea, state.settlers[0]!.id, events)).toEqual({ ok: false, reason: 'closed' });
    state.inspiration = 1e6;
    grow(state, 150 * 60, generous);
    expect(needsBelief(state)).toBe(false);
    expect(foundBelief(state, { name: 'Autre', desc: 'x', by: 'llm' })).toBe(false);
    state.inspiration = 10;
    expect(whisper(state, idea, state.settlers[0]!.id, events)).toMatchObject({ ok: false, reason: 'inspiration' });
    state.inspiration = 100;
    const cost = whisperCost(state);
    expect(applyCommunion(state, { target: null, reply: '', idea }, state.settlers[0]!.id, events)).toBe('sown');
    expect(state.inspiration).toBeCloseTo(100 - cost);
    expect(state.notion?.holders).toEqual([state.settlers[0]!.id]);
    expect(state.chat.some((l) => l.kind === 'system' && l.text.includes('Repas partagé'))).toBe(true);
    expect(applyCommunion(state, { target: null, reply: '', idea: { ...idea, name: 'Autre idée' } }, state.settlers[0]!.id, events)).toBe('busy');
    run(state, 20 * 60);
    expect(state.notion).toBeNull();
    expect(state.customs.map((c) => c.name)).toEqual(['Repas partagé']);
    expect(inventionCount(state, 'mood')).toBe(state.inventions.filter((i) => i.effect === 'mood').length + 0.5);
    expect(whisperCost(state)).toBeGreaterThan(cost);
    state.inspiration = 200;
    expect(whisper(state, idea, state.settlers[0]!.id, events)).toEqual({ ok: false, reason: 'known' });
    const back = deserialize(serialize(state))!;
    expect(back.customs).toEqual(state.customs);
    expect(back.belief).toEqual(state.belief);
    expect(back.people).toEqual(state.people);
  });
});

describe('each settler is someone', () => {
  it('gives everyone a character, the same for the same seed, and two different ones to the first couple', () => {
    for (const seed of [1, 2, 3, 7, 99, 12345]) {
      const [a, b] = createGame(seed).settlers;
      expect(TRAIT_IDS).toContain(a!.trait);
      expect(TRAIT_IDS).toContain(b!.trait);
      expect(a!.trait).not.toBe(b!.trait);
      expect(createGame(seed).settlers.map((s) => s.trait)).toEqual([a!.trait, b!.trait]);
      expect(a).toMatchObject({ craft: null, parents: null, partner: null, memory: [] });
    }
    expect(new Set([1, 2, 3, 7, 99, 12345, 4, 5, 6, 8].flatMap((seed) => createGame(seed).settlers.map((s) => s.trait))).size).toBeGreaterThan(3);
  });

  it('describes every character and craft, with effects that stay small', () => {
    expect(TRAIT_IDS).toHaveLength(8);
    for (const id of TRAIT_IDS) {
      const def = TRAITS[id];
      expect(def.label.length && def.emoji.length && def.desc.length && def.bonus.length, id).toBeGreaterThan(0);
      for (const lines of def.quips) expect(lines.length, id).toBeGreaterThan(0);
      const { work, hardship, ...rest } = def.effect;
      for (const v of [...Object.values(work ?? {}), ...Object.values(rest)]) {
        expect(v, id).toBeGreaterThan(1);
        expect(v, id).toBeLessThanOrEqual(2);
      }
      if (hardship !== undefined) expect(hardship).toBeGreaterThan(0.5);
    }
    for (const kind of WORK_KINDS) expect(CRAFTS[kind].title.length, kind).toBeGreaterThan(3);
  });

  it('keeps character, craft, family and memory in the save', () => {
    const state = createGame(21);
    const [a, b] = state.settlers as [GameState['settlers'][number], GameState['settlers'][number]];
    a.craft = 'wood';
    a.work.wood = 14;
    a.partner = b.id;
    remember(state, a, 'Un câlin du créateur');
    const back = deserialize(serialize(state))!;
    expect(back.settlers[0]).toMatchObject({ trait: a.trait, craft: 'wood', partner: b.id, memory: ['Un câlin du créateur'] });
    expect(back.settlers[0]!.work.wood).toBe(14);
  });

  it('loads a save from before all this, without disturbing the world', () => {
    const state = createGame(21);
    run(state, 30);
    const old = JSON.parse(serialize(state)) as { settlers: Array<Record<string, unknown>> };
    for (const s of old.settlers) for (const key of ['trait', 'craft', 'work', 'parents', 'partner', 'memory']) delete s[key];
    const rng = state.rng;
    const back = deserialize(JSON.stringify(old))!;
    expect(back.rng).toBe(rng);
    for (const s of back.settlers) {
      expect(TRAIT_IDS).toContain(s.trait);
      expect(s).toMatchObject({ craft: null, parents: null, partner: null, memory: [] });
      expect(Object.keys(s.work).sort()).toEqual([...WORK_KINDS].sort());
    }
    expect(back.settlers[0]!.trait).not.toBe(back.settlers[1]!.trait);
    // The same old save always gives the same people.
    expect(deserialize(JSON.stringify(old))!.settlers.map((s) => s.trait)).toEqual(back.settlers.map((s) => s.trait));
    run(back, 120, generous);
    checkSane(back);
  });

  it('remembers only a few things, the freshest last', () => {
    const state = createGame(3);
    const s = state.settlers[0]!;
    for (let i = 0; i < 12; i++) remember(state, s, `Souvenir ${i}`);
    expect(s.memory).toHaveLength(MEMORY_SIZE);
    expect(s.memory.at(-1)).toBe('Souvenir 11');
    remember(state, s, 'Souvenir 9');
    expect(s.memory).toHaveLength(MEMORY_SIZE);
    expect(s.memory.at(-1)).toBe('Souvenir 9');
    expect(s.memory.filter((m) => m === 'Souvenir 9')).toHaveLength(1);
    remember(state, s, 'x'.repeat(500));
    expect(s.memory.at(-1)!.length).toBeLessThanOrEqual(90);
    remember(state, s, '   ');
    expect(s.memory).toHaveLength(MEMORY_SIZE);
  });

  it('remembers a cuddle, a lesson and the creator’s words', () => {
    const state = createGame(3);
    const [a, b] = state.settlers as [GameState['settlers'][number], GameState['settlers'][number]];
    const events: GameEvent[] = [];
    pet(state, a.id, events);
    pet(state, a.id, events);
    expect(a.memory).toEqual(['Un câlin du créateur']);
    expect(applyIntent(state, { target: { type: 'skill', id: 'forage' }, reply: '' }, events, { speakerId: b.id, said: 'Cueillez !' })).toBe('taught');
    expect(b.memory).toEqual(['Leçon du créateur : Cueillette']);
    expect(b.say).not.toBeNull();
    expect(applyIntent(state, { target: null, reply: '' }, events, { speakerId: b.id, said: 'Je  suis fier de vous' })).toBe('chat');
    expect(b.memory.at(-1)).toBe('Le créateur lui a dit : « Je suis fier de vous »');
    expect(state.log.at(-1)!.text.startsWith(`${b.name} : `)).toBe(true);
  });

  it('lets a craft emerge from what they do, and does not change it lightly', () => {
    const s = createGame(3).settlers[0]!;
    for (let i = 0; i < CRAFT_AFTER - 1; i++) expect(countWork(s, 'wood')).toBe(false);
    expect(s.craft).toBeNull();
    expect(countWork(s, 'wood')).toBe(true);
    expect(s.craft).toBe('wood');
    for (let i = 0; i < CRAFT_AFTER; i++) countWork(s, 'stone');
    expect(s.craft).toBe('wood'); // as much stone as wood: not enough to change who they are
    for (let i = 0; i < CRAFT_AFTER; i++) countWork(s, 'stone');
    expect(s.craft).toBe('stone');
  });

  it('gives working adults a craft in a real game, and tells the village', () => {
    const state = createGame(3);
    const events: GameEvent[] = [];
    teach(state, 'forage', events);
    run(state, 400);
    const crafted = state.settlers.filter((s) => s.craft !== null);
    expect(crafted.length).toBeGreaterThan(0);
    expect(crafted[0]!.craft).toBe('forage');
    expect(crafted[0]!.work.forage).toBeGreaterThanOrEqual(CRAFT_AFTER);
    expect(state.log.some((l) => l.text.includes(CRAFTS.forage.title))).toBe(true);
    checkSane(state);
  });
});

describe('families', () => {
  const state = createGame(2026);
  state.inspiration = 1e6;
  let firstBirth: string[][] | null = null;
  grow(state, 220 * 60, (s, events) => {
    generous(s, events);
    if (!firstBirth && events.some((e) => e.type === 'birth')) firstBirth = s.settlers.slice(0, 2).map((p) => [...p.memory]);
  });
  const born = state.settlers.filter((s) => s.parents);

  it('records both parents of every child, and makes them a couple', () => {
    expect(born.length).toBeGreaterThan(3);
    // Besides the first two, some come from elsewhere: otherwise everyone would be siblings.
    // They may be the more numerous in the first hours, before their children found families in turn.
    const alone = state.settlers.filter((s) => !s.parents).length;
    expect(alone).toBeGreaterThan(1);
    expect(alone).toBeLessThanOrEqual(born.length * 2);
    for (const child of born) {
      const parents = parentsOf(state, child);
      expect(parents).toHaveLength(2);
      const [a, b] = parents as [GameState['settlers'][number], GameState['settlers'][number]];
      expect(a.id).not.toBe(b.id);
      expect(a.id).toBeLessThan(child.id);
      expect(childrenOf(state, a)).toContain(child);
      expect(childrenOf(state, b)).toContain(child);
      expect(partnerOf(state, a)).toBe(b);
      expect(childrenOf(state, a).filter((c) => c.parents!.includes(b.id)).length).toBeLessThanOrEqual(3);
    }
    expect(new Set(born.map((c) => [...c.parents!].sort().join('+'))).size).toBeGreaterThan(1);
  });

  it('starts with the first couple, who remember the birth', () => {
    const [a, b] = state.settlers as [GameState['settlers'][number], GameState['settlers'][number]];
    const first = born[0]!;
    expect(first.parents).toEqual([a.id, b.id]);
    expect(partnerOf(state, a)).toBe(b);
    expect(partnerOf(state, b)).toBe(a);
    const line = `La naissance ${of(first.name)}, son enfant`;
    expect(firstBirth).toEqual([[line], [line]].map((m) => expect.arrayContaining(m)));
  });

  it('knows brothers and sisters, and never pairs close kin when founding a family', () => {
    const [a] = state.settlers;
    const kids = childrenOf(state, a!);
    if (kids.length > 1) expect(siblingsOf(state, kids[0]!)).toContain(kids[1]);
    expect(siblingsOf(state, a!)).toEqual([]);
    for (const s of state.settlers) {
      const partner = partnerOf(state, s);
      if (!partner) continue;
      expect(partnerOf(state, partner)).toBe(s);
      expect(s.parents?.includes(partner.id) ?? false).toBe(false);
      if (s.parents && partner.parents) expect(s.parents.some((id) => partner.parents!.includes(id))).toBe(false);
    }
  });

  it('leaves children without a craft', () => {
    for (const c of born) if (c.age < ADULT_AGE) expect(c.craft).toBeNull();
  });

  it('gives the sanctuary a voice: whoever answers there most often', () => {
    expect(sanctuary(state)).not.toBeNull();
    expect(keeper(state)).toBeNull();
    const events: GameEvent[] = [];
    const listener = sanctuaryListener(state)!;
    for (let i = 0; i < KEEPER_AFTER; i++) {
      applyCommunion(state, { target: null, reply: 'Oui ?', idea: null }, listener.id, events, 'Bonjour vous');
    }
    expect(keeper(state)).toBe(listener);
    expect(listener.memory).toContain('Le créateur lui a dit : « Bonjour vous »');
    expect(state.chat.some((l) => l.text.includes('voix du sanctuaire'))).toBe(true);
    const other = state.settlers.find((s) => s !== listener)!;
    for (let i = 0; i < KEEPER_AFTER + 1; i++) applyCommunion(state, { target: null, reply: 'Oui ?', idea: null }, other.id, events);
    expect(keeper(state)).toBe(other);
    expect(listener.craft).not.toBe('shrine');
    expect(state.settlers.filter((s) => s.craft === 'shrine')).toHaveLength(1);
  });
});

// ------------------------------------------------- a world that gently resists

const clone = (state: GameState): GameState => deserialize(serialize(state))!;

/** Nearly five hours of play with a generous creator, built once and copied by the tests that need a real village. */
let grown: GameState | null = null;
function village(): GameState {
  if (!grown) {
    grown = createGame(2026);
    grown.inspiration = 1e6;
    grow(grown, 48 * DAY_LENGTH + 30, lavish);
  }
  const state = clone(grown);
  // A fine, ordinary morning: whatever was going on is over.
  state.happening = null;
  state.inspiration = 100;
  for (const s of state.settlers) s.sick = 0;
  for (const b of state.buildings) {
    delete b.damaged;
    b.progress = 1;
  }
  return state;
}
const meanHunger = (state: GameState): number => state.settlers.reduce((a, s) => a + s.hunger, 0) / state.settlers.length;
/** Moves the clock to a given day and hour without living through the days in between. */
function jumpTo(state: GameState, day: number, phase = 0.05): void {
  state.time = (day - 1) * DAY_LENGTH + phase * DAY_LENGTH;
  state.dayMark = day;
}

describe('seasons', () => {
  it('turn in order, three days each, the same for everyone', () => {
    expect(SEASON_LENGTH).toBe(3 * DAY_LENGTH);
    expect(YEAR_LENGTH).toBe(12 * DAY_LENGTH);
    const at = (day: number): string => seasonOf({ time: (day - 1) * DAY_LENGTH + 1 });
    expect([1, 3, 4, 6, 7, 9, 10, 12, 13, 16, 25].map(at)).toEqual(['spring', 'spring', 'summer', 'summer', 'autumn', 'autumn', 'winter', 'winter', 'spring', 'summer', 'spring']);
    expect(yearNumber({ time: YEAR_LENGTH - 1 })).toBe(1);
    expect(yearNumber({ time: YEAR_LENGTH + 1 })).toBe(2);
    for (const id of SEASON_IDS) expect(SEASONS[id].name.length && SEASONS[id].emoji.length && SEASONS[id].arrival.length, id).toBeGreaterThan(0);
  });

  it('are announced in the journal as they come, deterministically, and survive a save', () => {
    const a = createGame(31);
    const b = createGame(31);
    // A people nobody teaches does not see a whole year: these two have a creator.
    a.inspiration = b.inspiration = 1e6;
    const turned: string[] = [];
    grow(a, YEAR_LENGTH + 30, (s, events) => {
      generous(s, events);
      for (const e of events) if (e.type === 'season') turned.push(e.season);
    });
    expect(turned).toEqual(['summer', 'autumn', 'winter', 'spring']);
    for (const id of ['summer', 'autumn', 'winter', 'spring'] as const) expect(a.log.some((l) => l.text.includes(SEASONS[id].arrival)), id).toBe(true);
    grow(b, YEAR_LENGTH + 30, generous);
    expect(serialize(b)).toBe(serialize(a));
    const back = clone(a);
    expect(seasonOf(back)).toBe('spring');
    expect(back.dayMark).toBe(a.dayMark);
    run(a, 120);
    run(back, 120);
    expect(serialize(back)).toBe(serialize(a));
  });

  it('wake an older save up on a quiet day, without disturbing the world', () => {
    const state = createGame(21);
    teach(state, 'forage', []);
    run(state, 5 * DAY_LENGTH + 40);
    const old = JSON.parse(serialize(state)) as Record<string, unknown> & { settlers: Array<Record<string, unknown>> };
    for (const key of ['happening', 'nextHappening', 'lastHardship', 'dayMark', 'ancestors', 'mourning', 'lastPassing', 'away']) delete old[key];
    for (const s of old.settlers) for (const key of ['sick', 'elder']) delete s[key];
    const back = deserialize(JSON.stringify(old))!;
    expect(back.rng).toBe(state.rng);
    expect(back).toMatchObject({ happening: null, lastHardship: null, ancestors: [], mourning: 0, lastPassing: 0, away: false });
    expect(back.dayMark).toBe(dayNumber(back));
    // A few quiet days before the world thinks of anything.
    expect(back.nextHappening).toBeGreaterThanOrEqual(back.time + 2 * DAY_LENGTH);
    for (const s of back.settlers) expect(s).toMatchObject({ sick: 0, elder: false });
    const lines = back.log.length;
    run(back, 20);
    // No season is announced twice, no dawn is replayed.
    expect(back.log.length).toBe(lines);
    run(back, 3 * DAY_LENGTH, generous);
    checkSane(back);
  });

  it('change what the land gives: fields, bushes and the shore', () => {
    const summer = createGame(4);
    const winter = createGame(4);
    for (const state of [summer, winter]) {
      state.known.push('forage', 'fishing', 'farming');
      const b = { id: state.nextId++, kind: 'farm' as const, x: state.camp.x + 2, y: state.camp.y, progress: 1, fuel: 0, growth: 0 };
      state.buildings.push(b);
      for (const tile of state.tiles) if (tile.node?.kind === 'bush') tile.node.amount = 0;
      // Asleep: nobody picks or reaps during the measure.
      for (const s of state.settlers) s.task = { kind: 'idle', until: 1e9 };
    }
    jumpTo(summer, 4);
    jumpTo(winter, 10);
    expect(climate(summer)).toMatchObject({ season: 'summer', warmth: 1 });
    expect(climate(winter)).toMatchObject({ season: 'winter', warmth: 2, bush: 0, farm: 0, fish: 0 });
    expect(climate(winter).appetite).toBeGreaterThan(climate(summer).appetite);
    expect(SEASONS.autumn.hoard).toBeGreaterThan(1);
    run(summer, 80);
    run(winter, 80);
    const berries = (state: GameState): number => state.tiles.reduce((n, t) => n + (t.node?.kind === 'bush' ? t.node.amount : 0), 0);
    expect(berries(summer)).toBeGreaterThan(0);
    expect(berries(winter)).toBe(0);
    expect(summer.buildings[0]!.growth).toBeGreaterThan(0.6);
    expect(winter.buildings[0]!.growth).toBe(0);
    // Hunger comes faster in the cold.
    expect(winter.settlers[0]!.hunger).toBeLessThan(summer.settlers[0]!.hunger);
  });

  it('take the last berries with the first snow, and bring them back in spring', () => {
    const state = createGame(4);
    teach(state, 'forage', []);
    const berries = (): number => state.tiles.reduce((n, t) => n + (t.node?.kind === 'bush' ? t.node.amount : 0), 0);
    jumpTo(state, 9, 0.98);
    expect(berries()).toBeGreaterThan(10);
    run(state, 10);
    expect(seasonOf(state)).toBe('winter');
    expect(berries()).toBe(0);
    jumpTo(state, 12, 0.99);
    run(state, 60);
    expect(seasonOf(state)).toBe('spring');
    expect(berries()).toBeGreaterThan(10);
  });

  it('make winter nights colder: a fire alone is no longer enough', () => {
    const cold = (day: number, known: string[], beds: boolean): boolean => {
      const state = createGame(4);
      state.known.push(...(known as never[]));
      state.buildings.push({ id: state.nextId++, kind: 'campfire', x: state.camp.x + 1, y: state.camp.y, progress: 1, fuel: 500, growth: 0 });
      if (beds) state.buildings.push({ id: state.nextId++, kind: 'hut', x: state.camp.x + 2, y: state.camp.y + 2, progress: 1, fuel: 0, growth: 0 });
      jumpTo(state, day, 0.8);
      run(state, 3);
      if (state.settlers.some((s) => s.cold)) expect(state.prayers.map((p) => p.id)).toContain('winter_cold');
      return state.settlers.some((s) => s.cold);
    };
    expect(cold(5, ['fire'], false)).toBe(false);
    expect(cold(11, ['fire'], false)).toBe(true);
    expect(cold(11, ['fire', 'shelter'], true)).toBe(false);
    expect(cold(11, ['fire', 'sewing'], false)).toBe(false);
  });

  it('colour the mood a little, even in a thriving village', () => {
    const mood = (day: number): number => {
      const state = createGame(4);
      state.known.push('symbols', 'art', 'storytelling');
      for (const s of state.settlers) {
        s.hunger = 100;
        s.task = { kind: 'idle', until: 1e9 };
      }
      jumpTo(state, day);
      run(state, 100);
      return averageMood(state);
    };
    expect(mood(1)).toBeGreaterThan(mood(10) + 4);
  });
});

describe('winter and what was put aside', () => {
  // The same village twice, on the first morning of its second spring: one keeps pots, tallies and a
  // granary, the other never had them. Then nobody helps either of them until the end of the next winter.
  const KEEPING = ['pottery', 'storage', 'tally', 'tokens'] as const;
  const base = createGame(2026);
  run(base, 12 * DAY_LENGTH + 1, generous);
  const winterOf = (strip: boolean): { state: GameState; hungry: number; praying: number; lowest: number; pop: number } => {
    const state = clone(base);
    // The village that keeps food was taught how, early enough to build its granary before the snow.
    if (!strip) for (const id of KEEPING) if (!knows(state, id)) state.known.push(id);
    const each = (s: GameState): void => {
      if (!strip) return;
      // A people who never learnt to keep food, and do not work it out during the test.
      s.known = s.known.filter((k) => !(KEEPING as readonly string[]).includes(k));
      if (s.research.id && (KEEPING as readonly string[]).includes(s.research.id)) s.research = { id: null, progress: 0 };
      s.buildings = s.buildings.filter((b) => {
        if (b.kind !== 'granary' && !(isWorkshop(b.kind) && WORKSHOPS[b.kind].requires.some((r) => (KEEPING as readonly string[]).includes(r)))) return true;
        s.tiles[b.y * s.w + b.x]!.building = null;
        return false;
      });
    };
    each(state);
    const pop = state.settlers.length;
    let hungry = 0;
    let praying = 0;
    let lowest = Infinity;
    let tick = 0;
    // Spring, summer, autumn, then the whole winter (days 22 to 24).
    run(state, 24 * DAY_LENGTH - state.time, (s) => {
      each(s);
      if (seasonOf(s) !== 'winter' || tick++ % 30) return;
      hungry += s.settlers.filter((x) => x.hunger < 15).length;
      if (s.prayers.some((p) => p.id === 'starving')) praying++;
      lowest = Math.min(lowest, s.stock.food);
    });
    return { state, hungry, praying, lowest, pop };
  };
  const kept = winterOf(false);
  const bare = winterOf(true);

  it('is easy for a village that knows how to keep food', () => {
    expect(stockCap(kept.state)).toBeGreaterThan(winterNeed(kept.state));
    expect(kept.lowest).toBeGreaterThan(10);
    expect(kept.praying).toBe(0);
    expect(kept.hungry).toBeLessThan(120);
  });

  it('is harder without storage: the store runs out and they call for help', () => {
    expect(stockCap(bare.state)).toBeLessThan(winterNeed(bare.state));
    expect(bare.lowest).toBeLessThan(1);
    expect(bare.praying).toBeGreaterThan(30);
    expect(bare.hungry).toBeGreaterThan(kept.hungry);
    expect(averageMood(bare.state)).toBeLessThan(averageMood(kept.state));
  });

  it('warns them in autumn, with what would help', () => {
    const state = clone(base);
    state.known = state.known.filter((k) => !(KEEPING as readonly string[]).includes(k));
    state.buildings = state.buildings.filter((b) => b.kind !== 'granary');
    state.research = { id: null, progress: 0 };
    state.stock.food = 2;
    jumpTo(state, 20, 0.3);
    run(state, 1.1);
    const prayer = state.prayers.find((p) => p.id === 'winter_soon');
    expect(prayer).toBeDefined();
    expect(prayer!.hint).toMatch(/Poterie|Greniers|manne/i);
  });

  it('never takes anyone, and spring puts everything right again', () => {
    expect(bare.state.settlers.length).toBeGreaterThanOrEqual(bare.pop);
    expect(bare.state.ancestors).toEqual([]);
    run(bare.state, 1.5 * DAY_LENGTH);
    expect(seasonOf(bare.state)).toBe('spring');
    expect(bare.state.stock.food).toBeGreaterThan(10);
    expect(meanHunger(bare.state)).toBeGreaterThan(40);
    expect(bare.state.prayers.map((p) => p.id)).not.toContain('starving');
    checkSane(bare.state);
  });

  it('is answered by a manna', () => {
    const state = clone(base);
    state.stock.food = 0;
    for (const s of state.settlers) s.hunger = 5;
    jumpTo(state, 23);
    run(state, 2);
    expect(state.prayers.find((p) => p.id === 'starving')?.hint).toContain('manne');
    state.inspiration = 100;
    expect(manna(state, [])).toEqual({ ok: true });
    expect(state.stock.food).toBeGreaterThan(0);
  });
});

describe('gentle events', () => {
  it('are described: a name, an end, a prayer and a hint each; hardships and gifts', () => {
    expect(HAPPENING_KINDS).toHaveLength(7);
    for (const kind of HAPPENING_KINDS) {
      const def = HAPPENINGS[kind];
      expect(def.name.length && def.emoji.length && def.ending.length && def.prayer.length && def.hint.length, kind).toBeGreaterThan(0);
      // Bounded: never longer than two days.
      expect(def.days, kind).toBeGreaterThan(0);
      expect(def.days, kind).toBeLessThanOrEqual(2);
    }
    expect(HAPPENING_KINDS.filter((k) => HAPPENINGS[k].hardship).sort()).toEqual(['cold', 'dry', 'frost', 'storm']);
    // No drought under the snow, no frost at the height of summer.
    expect(HAPPENINGS.dry.weights.winter).toBe(0);
    expect(HAPPENINGS.frost.weights.summer).toBe(0);
    expect(HAPPENINGS.shoal.weights.winter).toBe(0);
  });

  it.each(HAPPENING_KINDS)('%s starts, applies, leaves a prayer while it lasts, and ends', (kind) => {
    const state = village();
    const def = HAPPENINGS[kind];
    const events: GameEvent[] = [];
    const calm = climate(state);
    expect(state.happening).toBeNull();
    expect(startHappening(state, kind, events)).toBe(true);
    expect(state.happening).toMatchObject({ kind, started: state.time });
    expect(events).toContainEqual({ type: 'happening', kind });
    expect(state.log.at(-1)!.text.startsWith(def.emoji)).toBe(true);
    // One at a time.
    expect(startHappening(state, 'rainbow', events)).toBe(false);
    const now = climate(state);
    if (kind === 'dry') expect(now.bush < calm.bush && now.farm < calm.farm).toBe(true);
    if (kind === 'frost') expect(now).toMatchObject({ bush: 0, farm: 0, warmth: calm.warmth + 1 });
    if (kind === 'shoal') expect(now.fish).toBe(calm.fish * 2);
    if (kind === 'bumper') expect(now.harvest > calm.harvest && now.bush > calm.bush).toBe(true);
    if (kind === 'rainbow') expect(now.mood).toBe(calm.mood + 10);
    if (kind === 'storm') expect(state.buildings.filter((b) => b.damaged && b.progress < 1)).toHaveLength(1);
    if (kind === 'cold') expect(state.settlers.filter((s) => s.sick > 0).length).toBeGreaterThan(0);
    const pop = state.settlers.length;
    let prayed = 0;
    let seconds = 0;
    run(state, def.days * DAY_LENGTH + 5, (s) => {
      if (!s.happening) return;
      seconds++;
      const prayer = s.prayers.find((p) => p.id === `event_${kind}`);
      if (prayer && prayer.hint.length > 10) prayed++;
    });
    // The prayer is there from the first second to the last (prayers are refreshed once a second).
    expect(prayed).toBeGreaterThan(seconds - 62);
    expect(prayed).toBeGreaterThan(30);
    expect(state.happening).toBeNull();
    expect(state.prayers.some((p) => p.id.startsWith('event_'))).toBe(false);
    expect(state.log.some((l) => l.text === `${def.emoji} ${def.ending}`)).toBe(true);
    // The world then rests for a few days.
    expect(state.nextHappening).toBeGreaterThanOrEqual(state.time - 6 + 2 * DAY_LENGTH - def.days * DAY_LENGTH);
    expect(state.settlers.length).toBeGreaterThanOrEqual(pop);
    expect(state.settlers.every((s) => s.sick === 0)).toBe(true);
    checkSane(state);
  });

  it('a dry spell slows the fields, an abundance fills the baskets', () => {
    const grown = (kind: 'dry' | null): number => {
      const state = village();
      if (kind) startHappening(state, kind, []);
      for (const s of state.settlers) s.task = { kind: 'idle', until: 1e9 };
      for (const b of state.buildings) b.growth = 0;
      run(state, 30);
      return state.buildings.filter((b) => b.kind === 'farm' && b.progress >= 1).reduce((n, b) => n + b.growth, 0);
    };
    expect(grown(null)).toBeGreaterThan(0);
    expect(grown('dry')).toBeLessThan(grown(null) * 0.5);
  });

  it('a storm shakes one building, never the fire nor the sanctuary, and they put it back up themselves', () => {
    for (let i = 0; i < 12; i++) {
      const state = village();
      state.rng += i * 7919;
      expect(startHappening(state, 'storm', [])).toBe(true);
      const hit = state.buildings.filter((b) => b.damaged);
      expect(hit).toHaveLength(1);
      expect(['campfire', 'shrine', 'monument']).not.toContain(hit[0]!.kind);
      expect(hit[0]!.progress).toBeGreaterThan(0.2);
    }
    const state = village();
    const food = (state.stock.food = stockCap(state));
    startHappening(state, 'storm', []);
    const pop = state.settlers.length;
    let lost = false;
    run(state, DAY_LENGTH, (s) => {
      // Whatever a damaged granary can no longer hold is not thrown away.
      if (s.stock.food < food - 60) lost = true;
    });
    expect(lost).toBe(false);
    expect(state.buildings.some((b) => b.damaged)).toBe(false);
    expect(state.log.some((l) => l.text.startsWith('Réparation terminée'))).toBe(true);
    expect(state.happening).toBeNull();
    expect(state.settlers.length).toBeGreaterThanOrEqual(pop);
  });

  it('a cold keeps one or two at rest, is eased by a cuddle and a manna, and never gets worse', () => {
    const state = village();
    startHappening(state, 'cold', []);
    const sick = state.settlers.filter((s) => s.sick > 0);
    expect(sick.length).toBeGreaterThanOrEqual(1);
    expect(sick.length).toBeLessThanOrEqual(2);
    for (const s of sick) expect(s.sick).toBe(COLD_LENGTH);
    run(state, 1.2);
    expect(state.prayers.find((p) => p.id === 'event_cold')!.text).toContain(sick[0]!.name);
    const patient = sick[0]!;
    let before = patient.sick;
    expect(pet(state, patient.id, [])).toBe(true);
    expect(patient.sick).toBe(before - CUDDLE_CURE);
    before = patient.sick;
    state.inspiration = 100;
    manna(state, []);
    expect(patient.sick).toBe(before - MANNA_CURE);
    let last = patient.sick;
    let worked = 0;
    run(state, 30, (s) => {
      expect(patient.sick).toBeLessThanOrEqual(last);
      last = patient.sick;
      // Resting: no picking, no building.
      if (patient.sick > 0 && (patient.task.kind === 'gather' || patient.task.kind === 'build') && patient.task.phase === 'go') worked++;
      // Nobody catches it from them.
      expect(s.settlers.filter((x) => x.sick > 0).length).toBeLessThanOrEqual(sick.length);
    });
    expect(worked).toBe(0);
    run(state, COLD_LENGTH);
    expect(state.settlers.every((s) => s.sick === 0)).toBe(true);
    expect(state.happening).toBeNull();
    // A small village never has more than one of its few pairs of hands in bed.
    const small = createGame(5);
    small.known.push('forage');
    expect(startHappening(small, 'cold', [])).toBe(false);
    small.settlers.push({ ...clone(small).settlers[0]!, id: 99, name: 'Zoé' });
    expect(startHappening(small, 'cold', [])).toBe(true);
    expect(small.settlers.filter((s) => s.sick > 0)).toHaveLength(1);
  });

  it('only make sense where they can: no shoal without fishing, no storm without a roof', () => {
    const state = createGame(5);
    expect(startHappening(state, 'dry', [])).toBe(false);
    expect(startHappening(state, 'shoal', [])).toBe(false);
    expect(startHappening(state, 'storm', [])).toBe(false);
    expect(startHappening(state, 'rainbow', [])).toBe(true);
  });

  it('come on their own: seeded, rare, at dawn, one at a time, never the same hardship twice in a row', () => {
    const play = (seed: number): { kinds: string[]; state: GameState } => {
      const state = createGame(seed);
      const kinds: string[] = [];
      grow(state, 30 * DAY_LENGTH, (s, events) => {
        generous(s, events);
        for (const e of events) {
          if (e.type !== 'happening') continue;
          kinds.push(e.kind);
          // Events begin with the day.
          expect((s.time % DAY_LENGTH) / DAY_LENGTH).toBeLessThan(0.02);
        }
      });
      return { kinds, state };
    };
    const a = play(77);
    expect(play(77).kinds).toEqual(a.kinds);
    // Quiet first days, then one every few days at most.
    expect(a.kinds.length).toBeGreaterThanOrEqual(3);
    expect(a.kinds.length).toBeLessThanOrEqual(10);
    expect(new Set(a.kinds).size).toBeGreaterThan(2);
    const hard = a.kinds.filter((k) => HAPPENINGS[k as keyof typeof HAPPENINGS].hardship);
    for (let i = 1; i < hard.length; i++) expect(hard[i], `hardship ${i}`).not.toBe(hard[i - 1]);
    checkSane(a.state);
    expect(averageMood(a.state)).toBeGreaterThan(55);
  });

  it('spare a village that already struggles, and one whose creator is away', () => {
    for (const how of ['hungry', 'sad', 'mourning', 'away'] as const) {
      for (let i = 0; i < 6; i++) {
        const state = village();
        state.rng += i * 104729;
        // The world is about to think of something, at the very next dawn.
        jumpTo(state, 53 + i, 0.995);
        state.nextHappening = state.time;
        if (how === 'hungry') {
          state.stock.food = 0;
          for (const s of state.settlers) s.hunger = 5;
        } else if (how === 'sad') {
          for (const s of state.settlers) s.mood = 20;
        } else if (how === 'mourning') {
          state.mourning = state.time + 3 * DAY_LENGTH;
        }
        if (how !== 'away') expect(troubled(state), how).toBe(true);
        if (how === 'away') fastForward(state, 5);
        else run(state, 3);
        if (state.happening) expect(HAPPENINGS[state.happening.kind].hardship, `${how} ${i}: ${state.happening.kind}`).toBe(false);
      }
    }
  });
});

describe('elders and ancestors', () => {
  const base = village();
  const oldest = (state: GameState): Settler[] => [...state.settlers].sort((a, b) => b.age - a.age);
  /** A village on a fine morning, where the oldest elder has lived long enough. */
  const ready = (): { state: GameState; elder: Settler } => {
    const state = village();
    state.stock.food = stockCap(state);
    for (const s of state.settlers) {
      s.hunger = 90;
      s.mood = 90;
      s.sick = 0;
    }
    const elder = oldest(state).find((s) => s.elder)!;
    elder.age = PASSING_AGE + 10;
    return { state, elder };
  };

  it('appear after a long life: the oldest few, white-haired, never a crowd', () => {
    expect(base.time).toBeGreaterThan(ELDER_AGE);
    const elders = base.settlers.filter((s) => s.elder);
    expect(elders.length).toBeGreaterThan(0);
    expect(elders.length).toBeLessThanOrEqual(elderQuota(base.settlers.length));
    expect(elderQuota(4)).toBe(0);
    expect(elderQuota(40)).toBe(8);
    for (const e of elders) expect(e.age).toBeGreaterThanOrEqual(ELDER_AGE);
    expect(oldest(base).slice(0, elders.length).every((s) => s.elder)).toBe(true);
    expect(elders.some((e) => e.memory.concat(e.diary.map((d) => d.text)).some((m) => m.includes('anciens')))).toBe(true);
    // Nobody has joined the ancestors in the first hours: a life is longer than that.
    expect(base.ancestors).toEqual([]);
    expect(PASSING_AGE).toBeGreaterThan(ELDER_AGE);
  });

  it('leave heavy work to others, unless hands are too few', () => {
    const state = clone(base);
    expect(eldersHelp(state)).toBe(false);
    let heavy = 0;
    run(state, DAY_LENGTH, (s) => {
      for (const e of s.settlers) {
        if (!e.elder) continue;
        if (e.task.kind === 'build' || (e.task.kind === 'gather' && e.task.res !== 'food')) heavy++;
      }
    });
    expect(heavy).toBe(0);
    // Everyone else falls ill at once (which the game never does): the elders roll up their sleeves.
    const few = clone(base);
    for (const s of few.settlers) if (!s.elder) s.age = 10;
    expect(eldersHelp(few)).toBe(true);
  });

  it('tell stories: more ideas for the village, and children who grow up faster near them', () => {
    const measure = (withElders: boolean): { ideas: number; age: number } => {
      const state = clone(base);
      state.research = { id: null, progress: 0 };
      state.quest = { name: 'Essai', desc: '', effect: 'mood', by: 'game', progress: 0, cost: 1e9 };
      const elder = state.settlers.find((s) => s.elder)!;
      const child = state.settlers.find((s) => !s.elder && s !== elder)!;
      child.age = 10;
      child.x = elder.x;
      child.y = elder.y;
      for (const s of state.settlers) {
        s.task = { kind: 'idle', until: 1e9 };
        s.path = [];
        if (!withElders) s.elder = false;
      }
      jumpTo(state, 57, 0.2);
      run(state, 20);
      return { ideas: state.quest!.progress, age: child.age };
    };
    const told = measure(true);
    const silent = measure(false);
    expect(told.ideas).toBeGreaterThan(silent.ideas * 1.1);
    expect(told.age - 10).toBeCloseTo((silent.age - 10) * 1.25, 1);
  });

  it('may join the ancestors only when every guard allows it', () => {
    const { state, elder } = ready();
    expect(passingCandidate(state)).toBe(elder);
    const blocked = (change: (s: GameState, e: Settler) => void): Settler | null => {
      const r = ready();
      change(r.state, r.elder);
      const candidate = passingCandidate(r.state);
      return candidate === r.elder ? candidate : null;
    };
    // Burials must be known, and the sanctuary standing.
    expect(blocked((s) => (s.known = s.known.filter((k) => k !== 'ritual')))).toBeNull();
    expect(blocked((s) => (s.buildings = s.buildings.filter((b) => b.kind !== 'shrine')))).toBeNull();
    // A long life first.
    expect(blocked((_, e) => (e.age = PASSING_AGE - 1))).toBeNull();
    expect(blocked((_, e) => (e.elder = false))).toBeNull();
    // Never while the creator is away.
    expect(blocked((s) => (s.away = true))).toBeNull();
    // Never below a safe population.
    const shrink = (size: number) => (s: GameState, e: Settler): void => {
      s.settlers = [e, ...s.settlers.filter((x) => x !== e && x.age >= ADULT_AGE).slice(0, size - 1)];
    };
    expect(blocked(shrink(PASSING_FLOOR))).toBeNull();
    expect(blocked(shrink(PASSING_FLOOR + 1))).not.toBeNull();
    // Never two close together, never during mourning.
    expect(blocked((s) => {
      s.ancestors.push({ name: 'Ada', time: s.time - PASSING_GAP + 5, tunic: 0 });
      s.lastPassing = s.time - PASSING_GAP + 5;
    })).toBeNull();
    expect(blocked((s) => (s.mourning = s.time + 10))).toBeNull();
    // Never on top of a hardship, an empty store, a cold or a broken roof.
    expect(blocked((s) => startHappening(s, 'frost', []))).toBeNull();
    expect(blocked((s) => (s.stock.food = 0))).toBeNull();
    expect(blocked((s) => (s.settlers.at(-1)!.sick = 50))).toBeNull();
    expect(blocked((s) => (s.buildings.find((b) => b.kind === 'hut' || b.kind === 'house')!.damaged = true))).toBeNull();
    expect(blocked((s) => s.settlers.forEach((x) => (x.mood = 30)))).toBeNull();
    // A gift from the sky holds nobody back.
    expect(blocked((s) => startHappening(s, 'rainbow', []))).not.toBeNull();
  });

  it('never takes the voice of the sanctuary, nor the last parent of a young child', () => {
    const a = ready();
    a.elder.craft = 'shrine';
    expect(passingCandidate(a.state)).not.toBe(a.elder);
    const b = ready();
    const child = b.state.settlers.find((s) => !s.elder && s.age < ELDER_AGE)!;
    child.age = ADULT_AGE - 20;
    const partner = b.state.settlers.find((s) => s.id === b.elder.partner);
    child.parents = [b.elder.id, partner?.id ?? -1];
    // Both parents are there: the child would not be left alone.
    if (partner) expect(passingCandidate(b.state)).toBe(b.elder);
    // Widowed, with a little one: they stay.
    b.state.settlers = b.state.settlers.filter((s) => s !== partner);
    b.elder.partner = partner?.id ?? null;
    expect(passingCandidate(b.state)).not.toBe(b.elder);
    child.age = ADULT_AGE + 1;
    expect(passingCandidate(b.state)).toBe(b.elder);
  });

  it('is a peaceful farewell: a journal line, a memory for the family, a stone, a day of sadness, then a lasting memory', () => {
    const { state, elder } = ready();
    expect(state.belief).not.toBeNull();
    const family = [...childrenOf(state, elder), ...(partnerOf(state, elder) ? [partnerOf(state, elder)!] : [])];
    expect(family.length).toBeGreaterThan(0);
    const pop = state.settlers.length;
    const faith = inspirationRate(state) / (0.5 + averageMood(state) / 100);
    const before = averageMood(state);
    const events: GameEvent[] = [];
    passOn(state, elder, events);
    expect(state.settlers).toHaveLength(pop - 1);
    expect(state.settlers).not.toContain(elder);
    expect(events).toContainEqual({ type: 'farewell', name: elder.name });
    expect(state.ancestors).toEqual([{ name: elder.name, time: state.time, tunic: elder.look.tunic, id: elder.id, look: elder.look, parents: elder.parents, elder: true }]);
    const line = state.log.at(-1)!.text;
    expect(line).toContain(`${elder.name} a rejoint les ancêtres`);
    expect(line).toContain('paisiblement');
    expect(line).toContain(state.belief!.name);
    expect(state.chat.at(-1)!.text).toBe(line);
    for (const f of family) expect(f.memory.at(-1), f.name).toContain(elder.name);
    for (const f of family) expect(f.memory.at(-1), f.name).toContain('ancêtres');
    // Those who believe feel a little closer to their creator, for good.
    const pop2 = state.settlers.length;
    expect(inspirationRate(state) / (0.5 + averageMood(state) / 100) / (0.1 + 0.03 * pop2)).toBeGreaterThan(faith / (0.1 + 0.03 * pop));
    // A day of sadness, during which nothing else befalls them.
    expect(state.mourning).toBe(state.time + MOURNING);
    expect(troubled(state)).toBe(true);
    expect(averageMood(state)).toBeLessThan(before - 10);
    for (const f of family) expect(f.mood, f.name).toBeLessThan(80);
    // No rainbow in the meantime: it would lift every heart to the brim and hide the difference.
    state.nextHappening = state.time + 10 * DAY_LENGTH;
    const calm = clone(state);
    calm.mourning = 0;
    run(state, 60);
    run(calm, 60);
    expect(averageMood(state)).toBeLessThan(averageMood(calm) - 2);
    run(state, MOURNING);
    expect(state.mourning).toBe(0);
    expect(state.log.some((l) => l.text.includes('Les larmes sèchent') && l.text.includes(elder.name))).toBe(true);
    // Sadness passes: a day later the village smiles again.
    run(state, DAY_LENGTH);
    expect(averageMood(state)).toBeGreaterThan(before - 10);
    // The stone stays, and so does the family tree of those who remain.
    const back = clone(state);
    expect(back.ancestors).toEqual(state.ancestors);
    for (const c of childrenOf(state, elder)) expect(parentsOf(state, c)).not.toContain(elder);
    checkSane(state);
  });

  it('comes at dawn, rarely, never during an absence, and the village grows back', () => {
    const { state, elder } = ready();
    // Away for two hours: they wait for their creator.
    const waiting = clone(state);
    fastForward(waiting, 2 * 3600);
    expect(waiting.ancestors).toEqual([]);
    expect(waiting.away).toBe(false);
    expect(waiting.settlers.length).toBeGreaterThanOrEqual(state.settlers.length);
    expect(waiting.settlers.some((s) => s.id === elder.id)).toBe(true);
    // With the creator there, one of these mornings.
    const pop = state.settlers.length;
    let lowest = pop;
    let when = -1;
    grow(state, 24 * DAY_LENGTH, (s, events) => {
      lowest = Math.min(lowest, s.settlers.length);
      if (events.some((e) => e.type === 'farewell') && when < 0) when = (s.time % DAY_LENGTH) / DAY_LENGTH;
    });
    expect(when).toBeGreaterThanOrEqual(0);
    expect(when).toBeLessThan(0.02);
    expect(state.ancestors.length).toBeGreaterThanOrEqual(1);
    // Rare: at most one every eight days.
    // Those a calamity took are counted apart: this is about a long life ending in peace.
    const peaceful = state.ancestors.filter((a) => !a.cause);
    expect(peaceful.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < peaceful.length; i++) {
      expect(peaceful[i]!.time - peaceful[i - 1]!.time).toBeGreaterThanOrEqual(PASSING_GAP);
    }
    expect(lowest).toBeGreaterThanOrEqual(Math.max(PASSING_FLOOR, pop - 1));
    expect(state.settlers.length).toBeGreaterThanOrEqual(pop);
    checkSane(state);
  });
});

describe('left alone for a long time', () => {
  // Three absences of two hours each, twenty days (the longest the game catches up), from four moments of a village's story.
  const stages: Array<[string, (state: GameState) => void]> = [
    ['a couple who only know how to forage', (s) => (teach(s, 'forage', []), run(s, 5 * 60))],
    ['a young village around its first fire', (s) => run(s, 15 * 60, generous)],
    ['a village of fishers in the middle of its first winter', (s) => grow(s, 60 * 60, generous)],
    ['a large farming village with elders', (s) => grow(s, 280 * 60, generous)],
  ];
  it.each(stages)('%s neither shrinks, nor starves, nor despairs', (_, prepare) => {
    const state = createGame(2026);
    prepare(state);
    const farewells = state.ancestors.length;
    const hardship = state.lastHardship;
    let pop = state.settlers.length;
    let lowMood = 100;
    let lowHunger = 100;
    let emptyDays = 0;
    const seasons = new Set<string>();
    for (let absence = 0; absence < 3; absence++) {
      // Day by day, to watch the worst moments and not only the return.
      for (let day = 0; day < 20; day++) {
        expect(fastForward(state, DAY_LENGTH)).toBe(DAY_LENGTH);
        expect(state.settlers.length, `day ${day}`).toBeGreaterThanOrEqual(pop);
        pop = state.settlers.length;
        lowMood = Math.min(lowMood, averageMood(state));
        lowHunger = Math.min(lowHunger, meanHunger(state));
        // The very first dawn only tells in what state they were left.
        if (state.stock.food < 1 && absence + day > 0) emptyDays++;
        seasons.add(seasonOf(state));
        if (state.happening) expect(HAPPENINGS[state.happening.kind].hardship).toBe(false);
      }
      checkSane(state);
      expect(state.stock.food).toBeGreaterThan(state.settlers.length);
    }
    expect(seasons.size).toBe(4);
    expect(state.settlers.length).toBeGreaterThanOrEqual(2);
    // Every discovery costs what its rank costs, whichever it is: shelter, ninth in history's order, now costs
    // what stone tools did, and a couple left alone shivers a few nights longer before their first roof.
    expect(lowMood).toBeGreaterThan(45);
    // Measured at dawn, after a night without a meal: the emptiest stomachs of the day.
    expect(lowHunger).toBeGreaterThan(12);
    expect(emptyDays).toBe(0);
    // Nobody left without a goodbye, and no hardship began with nobody to answer.
    expect(state.ancestors.length).toBe(farewells);
    expect(state.lastHardship).toBe(hardship);
    expect(state.away).toBe(false);
    console.info(`${_}: pop ${state.settlers.length}, lowest mood ${lowMood.toFixed(0)}, lowest mean hunger ${lowHunger.toFixed(0)}, food ${Math.round(state.stock.food)}/${stockCap(state)}`);
  });
});
