import { expect, it } from 'vitest';
import { parseDirection } from '../src/llm/mind';
import { knowledgeTree } from '../src/sim/knowledge';
import { knowledgeHtml, knowledgeMapHtml } from '../src/ui/knowledge';
import { addIdeas, createGame, proposeQuest } from '../src/sim/sim';
import { syncAxes } from '../src/sim/civ';
import { deserialize, serialize } from '../src/sim/save';

it('grows a free branch chosen by the mind and preserves it through a save', () => {
  const state = createGame(1);
  state.known = ['gather_wood', 'fire'];
  syncAxes(state);
  const idea = parseDirection(JSON.stringify({ name: 'Braises portatives', desc: 'Garder la chaleur en voyage.', effect: 'ideas', axis: 'technology', requires: ['Maîtrise du feu'] }))!;
  expect(proposeQuest(state, idea)).toBe(true);
  expect(knowledgeTree(state).find((n) => n.name === idea.name)).toMatchObject({ status: 'researching', parents: ['Maîtrise du feu'], depth: 2 });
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
  expect(knowledgeHtml(state)).toContain('&lt;script&gt;');
  expect(knowledgeHtml(state)).not.toContain('<script>');
  expect(knowledgeMapHtml(state)).toContain('&lt;script&gt;');
  expect(knowledgeMapHtml(state)).not.toContain('<script>');
});
