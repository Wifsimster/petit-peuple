import { describe, expect, it } from 'vitest';
import { parseDirection } from '../src/llm/mind';
import { AXES, AXIS_STAGES } from '../src/sim/axes';
import { SKILL_IDS } from '../src/sim/catalog';
import { ENCOURAGE_COST, TENSION_GAP, advanceAxis, backboneIdea, civLines, echoOf, encourage, laggingAxis, markedLevel, resolveAxis, stepAt, syncAxes, tension, tickCiv } from '../src/sim/civ';
import { deserialize, serialize } from '../src/sim/save';
import { addIdeas, createGame, proposeFallback, proposeQuest } from '../src/sim/sim';
import type { GameEvent, GameState } from '../src/sim/types';

function literate(seed = 3): GameState {
  const state = createGame(seed);
  state.known = [...SKILL_IDS];
  syncAxes(state, true);
  return state;
}

describe('the axes of a civilisation', () => {
  it('start at nothing, and follow what is known', () => {
    const state = createGame(1);
    expect(AXES.every((a) => state.civ.levels[a] === 0)).toBe(true);
    state.known.push(...AXIS_STAGES.technology[0]!.marks);
    syncAxes(state);
    expect(state.civ.levels.technology).toBe(markedLevel('technology', (id) => state.known.includes(id)));
    expect(state.civ.levels.technology).toBeGreaterThan(0);
    expect(state.log.some((l) => l.text.includes(AXIS_STAGES.technology[0]!.name))).toBe(true);
  });

  it('have reached every stage tied to a skill once everything is known', () => {
    const state = literate();
    for (const axis of AXES) {
      const marked = AXIS_STAGES[axis].filter((s) => s.marks.length).length;
      expect(state.civ.levels[axis], axis).toBe(marked);
      // The stages tied to skills come first on every axis: nothing is skipped.
      expect(AXIS_STAGES[axis].slice(0, marked).every((s) => s.marks.length > 0), axis).toBe(true);
    }
  });

  it('take a step when the people achieve something of their own', () => {
    const state = literate();
    const before = state.civ.levels.economy;
    expect(proposeQuest(state, { name: 'Jetons de cuivre', desc: 'De petits disques pour payer.', effect: 'storage', by: 'llm', axis: 'economy' })).toBe(true);
    expect(state.quest?.axis).toBe('economy');
    addIdeas(state, 1e7, [] as GameEvent[]);
    expect(state.civ.levels.economy).toBe(before + 1);
    const step = stepAt(state, 'economy', before)!;
    expect(step.name).toBe('Jetons de cuivre');
    expect(echoOf(step)?.name).toBe(AXIS_STAGES.economy[before]!.name);
  });

  it('send an undertaking without an axis to the one left behind', () => {
    const state = literate();
    const behind = laggingAxis(state);
    expect(resolveAxis(state, 'nonsense')).toBe(behind);
    expect(resolveAxis(state, 'science')).toBe('science');
    proposeQuest(state, { name: 'Chose neuve', desc: 'Une idée sans étiquette.', effect: 'ideas', by: 'llm' });
    expect(state.quest?.axis).toBe(behind);
  });

  it('follow the record when nobody leads, one axis after the other', () => {
    const state = literate();
    const idea = backboneIdea(state)!;
    expect(idea.name).toBe(AXIS_STAGES[idea.axis!][state.civ.levels[idea.axis!]]!.name);
    const names: string[] = [];
    for (let i = 0; i < 16; i++) {
      state.quest = null;
      const stage = backboneIdea(state)!;
      names.push(stage.name);
      advanceAxis(state, stage);
    }
    expect(new Set(names).size).toBe(16);
    const levels = AXES.map((a) => state.civ.levels[a]);
    expect(Math.max(...levels) - Math.min(...levels)).toBeLessThanOrEqual(2);
    // The game's own choice of direction is that same stage.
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
    // Before writing the people follow the record: there is nothing to steer yet.
    expect(encourage(createGame(2), 'culture').ok).toBe(false);
  });

  it('worry aloud about an axis left far behind', () => {
    const state = literate();
    expect(tension(state)).toBeNull();
    const behind = laggingAxis(state);
    for (const axis of AXES) if (axis !== behind) state.civ.levels[axis] = state.civ.levels[behind] + TENSION_GAP;
    expect(tension(state)).toBe(behind);
    state.time = 30 * 240;
    const chat = state.chat.length;
    tickCiv(state);
    expect(state.chat.length).toBe(chat + 1);
    tickCiv(state);
    expect(state.chat.length).toBe(chat + 1);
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
    expect(mended.civ.steps).toEqual([]);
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
    expect(topic.fact?.when).toContain('Dans notre histoire');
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

  it('never loads a save as led by a mind', () => {
    const state = ready();
    state.led = true;
    expect(deserialize(serialize(state))!.led).toBeUndefined();
  });
});
