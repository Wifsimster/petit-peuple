import { describe, expect, it } from 'vitest';
import { parseDirection } from '../src/llm/mind';
import { AXES, AXIS_STAGES } from '../src/sim/axes';
import { SKILL_IDS } from '../src/sim/catalog';
import { ENCOURAGE_COST, SKILL_AXIS, advanceAxis, backboneIdea, civLines, encourage, laggingAxis, leanings, resolveAxis, syncAxes } from '../src/sim/civ';
import { deserialize, serialize } from '../src/sim/save';
import { addIdeas, createGame, proposeFallback, proposeQuest } from '../src/sim/sim';
import type { GameEvent, GameState } from '../src/sim/types';

function literate(seed = 3): GameState {
  const state = createGame(seed);
  state.known = [...SKILL_IDS];
  syncAxes(state);
  return state;
}

describe('the axes of a civilisation', () => {
  it('start at nothing, and count what the people come to know', () => {
    const state = createGame(1);
    expect(AXES.every((a) => state.civ.levels[a] === 0)).toBe(true);
    state.known.push('stone_tools', 'ritual');
    syncAxes(state);
    expect(state.civ.levels[SKILL_AXIS.stone_tools]).toBe(1);
    expect(state.civ.levels.religion).toBe(1);
    expect(state.civ.steps.map((s) => s.skill)).toEqual(['stone_tools', 'ritual']);
    syncAxes(state);
    expect(state.civ.steps).toHaveLength(2);
  });

  it('are a portrait with no end: every skill is a step, and nothing caps an axis', () => {
    const state = literate();
    expect(AXES.reduce((n, a) => n + state.civ.levels[a], 0)).toBe(SKILL_IDS.length);
    for (let i = 0; i < 30; i++) advanceAxis(state, { name: `Chant ${i}`, desc: 'x', by: 'llm', axis: 'culture' });
    expect(state.civ.levels.culture).toBeGreaterThan(30);
    expect(leanings(state)).toEqual(['culture']);
  });

  it('take a step when the people achieve something of their own', () => {
    const state = literate();
    const before = state.civ.levels.economy;
    expect(proposeQuest(state, { name: 'Jetons de cuivre', desc: 'De petits disques pour payer.', effect: 'storage', by: 'llm', axis: 'economy' })).toBe(true);
    expect(state.quest?.axis).toBe('economy');
    addIdeas(state, 1e7, [] as GameEvent[]);
    expect(state.civ.levels.economy).toBe(before + 1);
    const step = state.civ.steps[state.civ.steps.length - 1]!;
    expect(step.name).toBe('Jetons de cuivre');
    expect(step.index).toBe(before);
    expect(step.skill).toBeUndefined();
  });

  it('send an undertaking without an axis to the least trodden one', () => {
    const state = literate();
    const behind = laggingAxis(state);
    expect(resolveAxis(state, 'nonsense')).toBe(behind);
    expect(resolveAxis(state, 'science')).toBe('science');
    proposeQuest(state, { name: 'Chose neuve', desc: 'Une idée sans étiquette.', effect: 'ideas', by: 'llm' });
    expect(state.quest?.axis).toBe(behind);
  });

  it('borrow from the record when nobody leads, never twice the same thing', () => {
    const state = literate();
    const names: string[] = [];
    for (let i = 0; i < 16; i++) {
      const stage = backboneIdea(state)!;
      expect(AXIS_STAGES[stage.axis!].some((s) => s.name === stage.name && !s.marks.length)).toBe(true);
      names.push(stage.name);
      advanceAxis(state, stage);
    }
    expect(new Set(names).size).toBe(16);
    // The game's own choice of direction is one of those.
    const fresh = literate();
    fresh.works = [{ name: 'a', desc: 'b', effect: 'ideas', by: 'game', shape: 'tower' }, { name: 'c', desc: 'd', effect: 'ideas', by: 'game', shape: 'tower' }];
    proposeFallback(fresh);
    expect(fresh.quest?.axis).toBeDefined();
  });

  it('let the creator encourage an axis, for a price', () => {
    const state = literate();
    state.inspiration = ENCOURAGE_COST - 1;
    expect(encourage(state, 'culture').ok).toBe(false);
    state.inspiration = ENCOURAGE_COST;
    expect(encourage(state, 'culture').ok).toBe(true);
    expect(state.inspiration).toBe(0);
    expect(resolveAxis(state, 'science')).toBe('culture');
    expect(civLines(state)).toContain('"culture"');
    advanceAxis(state, { name: 'Chants gravés', desc: 'x', by: 'llm', axis: 'culture' });
    expect(state.civ.wish).toBeNull();
    // From the first day: the creator may draw their eye before they know anything.
    const young = createGame(2);
    young.inspiration = ENCOURAGE_COST;
    expect(encourage(young, 'culture').ok).toBe(true);
  });

  it('survive a save, and mend an old one', () => {
    const state = literate();
    advanceAxis(state, { name: 'Conseil des anciens', desc: 'x', by: 'llm', axis: 'politics' });
    const back = deserialize(serialize(state))!;
    expect(back.civ).toEqual(state.civ);
    const old = JSON.parse(serialize(state)) as Record<string, unknown>;
    delete old.civ;
    const mended = deserialize(JSON.stringify(old))!;
    expect(mended.civ.levels.politics).toBe(state.civ.levels.politics - 1);
    expect(mended.civ.steps.every((s) => s.skill)).toBe(true);
    expect(mended.civ.steps).toHaveLength(SKILL_IDS.length);
  });

  it('are read from what the model answers', () => {
    expect(parseDirection('{"kind":"invention","name":"Monnaie","desc":"Des pièces frappées.","effect":"storage","axis":"economy"}')?.axis).toBe('economy');
    expect(parseDirection('{"kind":"custom","name":"Conseil","desc":"Les anciens décident.","effect":"mood","axe":"Politique"}')?.axis).toBe('politics');
    expect(parseDirection('{"name":"Truc","desc":"Une chose.","effect":"mood","axis":"n\'importe quoi"}')?.axis).toBeUndefined();
  });
});

describe('explaining a line of the journal', () => {
  it('finds what the line names, the most precise name first', async () => {
    const { topicOf } = await import('../src/ui/explain');
    const state = literate();
    expect(topicOf(state, 'Ils ont découvert seuls : 🗨️ Protolangage !')?.kind).toBe('Savoir');
    expect(topicOf(state, 'Ils ont découvert seuls : Ramassage des pierres !')?.title).toBe('Ramassage des pierres');
    expect(topicOf(state, 'Tu leur offres : 🧺 Paniers tressés.')?.kind).toBe('Outil offert');
    expect(topicOf(state, 'Une manne tombe du ciel : de quoi manger pour tout le monde.')?.title).toBe('Manne');
    expect(topicOf(state, 'Luce a trouvé sa place : Œil des buissons.')).toBeNull();
    proposeQuest(state, { name: 'Jetons de cuivre', desc: 'De petits disques pour payer.', effect: 'storage', by: 'llm', axis: 'economy' });
    addIdeas(state, 1e7, [] as GameEvent[]);
    const topic = topicOf(state, 'Ils ont inventé : Jetons de cuivre !')!;
    expect(topic.kind).toContain('Invention');
    const skill = topicOf(state, 'Ils ont découvert seuls : Protolangage !')!;
    expect(skill.fact?.source?.url).toMatch(/^https?:/);
  });
});

describe('choosing what to look for', () => {
  const ready = (): GameState => {
    const state = createGame(5);
    state.known.push('forage');
    return state;
  };

  it('is the game\'s business when nobody thinks for them', async () => {
    const { step, researchable } = await import('../src/sim/sim');
    const state = ready();
    const first = researchable(state)[0];
    for (let i = 0; i < 20; i++) step(state, 0.1, []);
    expect(state.research.id).toBe(first);
    expect(state.research.by).toBeUndefined();
  });

  it('waits for their own mind, then goes on without it', async () => {
    const { step, researchable, needsResearch, chooseResearch, RESEARCH_PATIENCE } = await import('../src/sim/sim');
    const state = ready();
    state.led = true;
    const options = researchable(state);
    expect(options.length).toBeGreaterThan(1);
    for (let i = 0; i < 100; i++) step(state, 0.1, []);
    expect(needsResearch(state)).toBe(true);
    // Their mind answers: the subject is theirs, with their reason, and what they had thought meanwhile counts.
    const ideas = state.ideas;
    const pick = options[options.length - 1]!;
    expect(chooseResearch(state, 'writing', 'llm', 'x')).toBe(false);
    expect(chooseResearch(state, pick, 'llm', 'Ils veulent se parler.')).toBe(true);
    expect(state.research).toMatchObject({ id: pick, by: 'llm', why: 'Ils veulent se parler.', progress: ideas });
    expect(state.log.some((l) => l.text.includes('Ils décident seuls de chercher'))).toBe(true);
    // A mind that never answers does not stop them.
    const silent = ready();
    silent.led = true;
    for (let i = 0; i < (RESEARCH_PATIENCE + 5) * 10; i++) step(silent, 0.1, []);
    expect(silent.research.id ?? silent.known.length > 1).toBeTruthy();
  });

  it('reads the subject a model chose, only from the list', async () => {
    const { parseResearch } = await import('../src/llm/mind');
    const options = ['gather_wood', 'gather_stone', 'protolanguage'] as const;
    expect(parseResearch('{"id":"gather_stone","why":"Ils veulent des outils."}', options)).toEqual({ id: 'gather_stone', why: 'Ils veulent des outils.' });
    expect(parseResearch('voici : {"id":"Protolangage","why":"Ils veulent se comprendre."}', options)?.id).toBe('protolanguage');
    expect(parseResearch('{"id":"writing","why":"x"}', options)).toBeNull();
    expect(parseResearch('rien', options)).toBeNull();
  });

  it('lets them undertake something of their own from the first day', async () => {
    const { step, undertakingPrice, atCrossroads, needsResearch } = await import('../src/sim/sim');
    const { parsePath, dreamsLine } = await import('../src/llm/mind');
    const state = ready();
    expect(atCrossroads(state)).toBe(true);
    // Before writing, a thing of their own costs about what the knowledge within reach costs.
    expect(undertakingPrice(state)).toBeLessThan(60);
    const choice = parsePath('{"kind":"custom","name":"Chant du matin","desc":"Ils saluent le soleil en chantant.","effect":"mood","axis":"culture"}', ['gather_wood']);
    expect(choice && 'idea' in choice && proposeQuest(state, { ...choice.idea, by: 'llm' })).toBe(true);
    // The game does not push a subject of its own on top of theirs.
    expect(needsResearch(state)).toBe(false);
    for (let i = 0; i < 50; i++) step(state, 0.1, []);
    expect(state.research.id).toBeNull();
    addIdeas(state, 1e6, [] as GameEvent[]);
    expect(state.customs.some((c) => c.name === 'Chant du matin')).toBe(true);
    expect(state.civ.levels.culture).toBe(1);
    // A tower asked for by people who cannot raise a hut becomes something they work out.
    expect(proposeQuest(state, { kind: 'building', shape: 'tower', name: 'Tour du ciel', desc: 'Très haute.', effect: 'ideas', by: 'llm' })).toBe(true);
    expect(state.quest?.kind).toBeUndefined();
    expect(dreamsLine(state)).toContain('Ce dont rêvent ses membres');
  });

  it('reads a path of either kind from what the model answers', async () => {
    const { parsePath } = await import('../src/llm/mind');
    const options = ['gather_wood', 'fire'] as const;
    expect(parsePath('{"kind":"learn","id":"fire","why":"Ils ont froid."}', options)).toEqual({ learn: { id: 'fire', why: 'Ils ont froid.' } });
    expect(parsePath('{"id":"gather_wood","why":"x"}', options)).toMatchObject({ learn: { id: 'gather_wood' } });
    expect(parsePath('{"kind":"learn","id":"writing"}', options)).toBeNull();
    expect(parsePath('{"kind":"invention","name":"Danse de la pluie","desc":"Ils dansent.","effect":"food"}', [])).toMatchObject({ idea: { name: 'Danse de la pluie' } });
    expect(parsePath('rien du tout', options)).toBeNull();
  });

  it('prices what they undertake by one rule, with or without writing', async () => {
    const { KNOWLEDGE_PER_UNDERTAKING, MASTERY_PRICE, UNDERTAKING_STEP, undertakingPrice } = await import('../src/sim/sim');
    const state = createGame(9);
    // On the first day, a thing of their own costs about what the knowledge within reach costs.
    expect(undertakingPrice(state)).toBe(15);
    state.known = SKILL_IDS.filter((id) => id !== 'writing');
    for (let i = 0; i < 5; i++) state.inventions.push({ name: `Avant ${i}`, desc: 'x', effect: 'mood', by: 'llm' });
    const before = undertakingPrice(state);
    state.known.push('writing');
    // Learning to write is one more piece of knowledge, not a new price list.
    expect(undertakingPrice(state)).toBeLessThanOrEqual(before * 1.1);
    // Nothing is left to learn: their own inventions are what they live with from now on, one at a time.
    const top = 350 * MASTERY_PRICE;
    expect(undertakingPrice(state)).toBe(top);
    // Beyond one undertaking for three pieces of knowledge, each costs a tenth more than the last.
    const carried = SKILL_IDS.length / KNOWLEDGE_PER_UNDERTAKING;
    for (let i = 5; i < 14; i++) state.inventions.push({ name: `Après ${i}`, desc: 'x', effect: 'mood', by: 'llm' });
    expect(undertakingPrice(state)).toBeCloseTo(top * UNDERTAKING_STEP ** (14 - carried));
  });

  it('never loads a save as led by a mind', () => {
    const state = ready();
    state.led = true;
    expect(deserialize(serialize(state))!.led).toBeUndefined();
  });
});

describe('what each settler longs for', () => {
  it('is theirs from birth, varied, and costs the village no dice', async () => {
    const { dreamOf, DREAM_IDS } = await import('../src/sim/people');
    const state = createGame(11);
    expect(state.settlers.every((s) => DREAM_IDS.includes(s.dream))).toBe(true);
    expect(createGame(11).settlers.map((s) => s.dream)).toEqual(state.settlers.map((s) => s.dream));
    const drawn = new Set(Array.from({ length: 200 }, (_, id) => dreamOf(11, id)));
    expect(drawn.size).toBe(DREAM_IDS.length);
  });

  it('comes true once, with a memory and a line in the journal', async () => {
    const { step } = await import('../src/sim/sim');
    const state = createGame(11);
    const s = state.settlers[0]!;
    s.dream = 'keeper';
    for (let i = 0; i < 20; i++) step(state, 0.1, []);
    expect(s.fulfilled).toBeUndefined();
    state.belief = { name: 'Le Grand Feu', desc: 'x' } as GameState['belief'];
    for (let i = 0; i < 20; i++) step(state, 0.1, []);
    expect(s.fulfilled).toBe(true);
    expect(s.memory.some((m) => m.includes('ce qui le dépasse'))).toBe(true);
    expect(state.log.filter((l) => l.text.includes('voit son rêve se réaliser') && l.text.includes(s.name))).toHaveLength(1);
  });

  it('is given to the settlers of an older save', () => {
    const state = createGame(11);
    const raw = JSON.parse(serialize(state)) as { settlers: Array<Record<string, unknown>> };
    for (const s of raw.settlers) delete s.dream;
    const back = deserialize(JSON.stringify(raw))!;
    expect(back.settlers.map((s) => s.dream)).toEqual(state.settlers.map((s) => s.dream));
  });
});
