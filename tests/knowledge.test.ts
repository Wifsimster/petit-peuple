import { expect, it } from 'vitest';
import { parseDirection } from '../src/llm/mind';
import { knowledgeCount, knowledgeTree } from '../src/sim/knowledge';
import { AXES, AXIS_STAGES } from '../src/sim/axes';
import { pictureFor } from '../src/sim/pictures';
import type { Settler } from '../src/sim/types';
import { PICTURED } from '../src/ui/icons';
import { knowledgeMapHtml, knowledgeNowHtml, wantsTree } from '../src/ui/knowledge';
import { addIdeas, createGame, proposeQuest } from '../src/sim/sim';
import { syncAxes } from '../src/sim/civ';
import { deserialize, serialize } from '../src/sim/save';

it('grows a free branch chosen by the mind and preserves it through a save', () => {
  const state = createGame(1);
  state.known = ['gather_wood', 'fire'];
  syncAxes(state);
  const idea = parseDirection(JSON.stringify({ name: 'Braises portatives', desc: 'Garder la chaleur en voyage.', effect: 'ideas', axis: 'technology', requires: ['Maîtrise du feu'] }))!;
  expect(proposeQuest(state, idea)).toBe(true);
  expect(knowledgeTree(state).find((n) => n.name === idea.name)).toMatchObject({ status: 'researching', parents: ['Maîtrise du feu'], depth: 1 });
  addIdeas(state, 1e7, []);
  const saved = deserialize(serialize(state))!;
  expect(knowledgeTree(saved).find((n) => n.name === idea.name)).toMatchObject({ status: 'acquired', parents: ['Maîtrise du feu'] });
});

it('rejects future foundations and self-links without starting a quest', () => {
  const state = createGame(2);
  for (const requires of [['Inconnu'], ['Idée neuve']]) {
    expect(proposeQuest(state, { name: 'Idée neuve', desc: 'Une idée.', by: 'llm', effect: 'ideas', requires })).toBe(false);
    expect(state.quest).toBeNull();
  }
});

it('shows old ideas as independent roots and escapes model text', () => {
  const state = createGame(3);
  state.inventions.push({ name: '<script>', desc: '"danger"', by: 'llm', effect: 'ideas' });
  expect(knowledgeTree(state)[0]).toMatchObject({ depth: 0, parents: [] });
  // The map is the only place the tree is drawn: text, attributes and the sought node alike.
  const html = knowledgeMapHtml(state, '<script>');
  expect(html).toContain('data-know="&lt;script&gt;"');
  expect(html).toContain('title="&quot;danger&quot;"');
  expect(html).toContain(' seek"');
  expect(html).not.toContain('<script>');
  expect(html).not.toContain('"danger"');
  expect(knowledgeMapHtml(state)).not.toContain(' seek"');
});

it('counts what is theirs apart from what they still seek, from an empty tree on', () => {
  const state = createGame(4);
  // Nothing to show on the first day: the way to the tree stays hidden.
  expect(knowledgeCount(knowledgeTree(state))).toEqual({ done: 0, going: 0, open: 0 });
  state.known = ['gather_wood', 'fire'];
  state.research = { ...state.research, id: 'forage', progress: 1 };
  state.tools = ['axe'];
  const before = knowledgeCount(knowledgeTree(state));
  expect(before).toEqual({ done: 3, going: 1, open: 0 });
  // Found: the count goes up by one and nothing is counted twice.
  state.known.push('forage');
  state.research = { ...state.research, id: null, progress: 0 };
  expect(knowledgeCount(knowledgeTree(state))).toEqual({ done: before.done + 1, going: 0, open: 0 });
});

it('opens the tree on a bare S only', () => {
  const key = (key: string, held: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...held });
  expect(wantsTree(key('s'), false)).toBe(true);
  expect(wantsTree(key('S'), false)).toBe(true);
  // Ctrl+S saves, and a letter typed to the people is a letter.
  for (const held of ['ctrlKey', 'metaKey', 'altKey'] as const) expect(wantsTree(key('s', { [held]: true }), false)).toBe(false);
  expect(wantsTree(key('s'), true)).toBe(false);
  expect(wantsTree(key('a'), false)).toBe(false);
});

it('tells what they are after, who has their mind on it and what they found last', () => {
  const state = createGame(5);
  state.known = ['gather_wood', 'fire'];
  syncAxes(state);
  state.settlers[0]!.name = '<b>Zoé</b>';
  state.research = { ...state.research, id: 'forage', progress: 1, why: 'Le ventre vide.' };
  // Everyone is busy elsewhere: nobody is said to think about it.
  expect(knowledgeNowHtml(state)).toContain('Chacun est à ses tâches');
  state.settlers[0]!.task = { kind: 'life', act: 'study', phase: 'do', path: [], x: 0, y: 0, timer: 5 } as Settler['task'];
  const html = knowledgeNowHtml(state);
  expect(html).toContain('&lt;b&gt;Zoé&lt;/b&gt; y réfléchit.');
  expect(html).toContain(`data-meet="${state.settlers[0]!.id}"`);
  expect(html).toContain('Le ventre vide.');
  expect(html).not.toContain('<b>Zoé');
  // The figures move all the time: they are written in place, never by drawing the strip again.
  state.research.progress = 2;
  expect(knowledgeNowHtml(state)).toBe(html);
  // The latest find comes first.
  const found = [...html.matchAll(/<li><button type="button" data-seek="([^"]*)"/g)].map((m) => m[1]);
  expect(found).toHaveLength(2);
  expect(found).toContain('Maîtrise du feu');
  state.research = { ...state.research, id: null };
  expect(knowledgeNowHtml(state)).toContain('Ils se demandent quoi chercher');
});

it('draws the lineage as a map and sets apart what stands on nothing', () => {
  const state = createGame(6);
  state.known = ['gather_wood', 'fire'];
  syncAxes(state);
  state.inventions.push({ name: 'Jardin clos', desc: 'Des fleurs.', by: 'llm', effect: 'mood' }, { name: 'Braises portatives', desc: 'Le feu voyage.', by: 'llm', effect: 'ideas', requires: ['Maîtrise du feu'] });
  const [map, works] = knowledgeMapHtml(state).split('<section class="k-works">') as [string, string];
  expect(map).toContain('data-know="Braises portatives"');
  expect(map).not.toContain('Jardin clos');
  expect(works).toContain('data-know="Jardin clos"');
  // What carries a discovery stays on the map, even when it stands on nothing itself.
  state.inventions.push({ name: 'Bouquet du soir', desc: 'Un présent.', by: 'llm', effect: 'mood', requires: ['Jardin clos'] });
  expect(knowledgeMapHtml(state)).not.toContain('k-works');
});

it('gives each work of their own a picture its words call for', () => {
  const name = (name: string): string => pictureFor({ name });
  expect(['Fête des moissons', 'Tour des étoiles', 'Grand puits (2)', 'Étal du marché', 'Conseil des anciens'].map(name)).toEqual(['🌾', '🔭', '💧', '🛒', '🧓']);
  // Whole words when they are short: a building site is no song, containers are no tale.
  expect(name('Chantier commun')).not.toBe('🎶');
  expect(name('Conteneurs')).not.toBe('🌙');
  expect(name('Merveille')).toBe('💡');
  // The domain speaks for words that say nothing, then their description, then the plain sign of its kind.
  expect(pictureFor({ name: 'Zorglub', desc: 'On y pêche.', axis: 'science' })).toBe('🔭');
  expect(pictureFor({ name: 'Zorglub', desc: 'Un poisson sauvé.' })).toBe('🐟');
  expect(pictureFor({ name: 'Zorglub', desc: '' }, '🌿')).toBe('🌿');
  // What our own history suggests to a people without words of its own is told apart at a glance.
  const stages = AXES.flatMap((a) => AXIS_STAGES[a].map((s) => pictureFor({ name: s.name })));
  expect(stages.filter((e) => e === '💡').length).toBeLessThan(stages.length / 5);
  expect(new Set(stages).size).toBeGreaterThan(25);
  for (const e of stages) expect(PICTURED).toContain(e.replace(/\uFE0F/g, ''));
});
