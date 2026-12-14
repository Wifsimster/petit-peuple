import { expect, it } from 'vitest';
import { parseDirection } from '../src/llm/mind';
import { knowledgeCount, knowledgeTree } from '../src/sim/knowledge';
import { knowledgeMapHtml, wantsTree } from '../src/ui/knowledge';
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
