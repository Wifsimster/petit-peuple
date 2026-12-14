import { expect, it } from 'vitest';
import { parsePath, trailsLine } from '../src/llm/mind';
import { syncAxes } from '../src/sim/civ';
import { knowledgeTree } from '../src/sim/knowledge';
import { deserialize, serialize } from '../src/sim/save';
import { addIdeas, addTrails, createGame, followTrail, researchable, step, teach } from '../src/sim/sim';
import { MAX_OPEN_TRAILS, ownTree, skillName } from '../src/sim/trails';
import type { GameEvent } from '../src/sim/types';

const fresh = (seed = 1) => {
  const state = createGame(seed);
  state.known = [];
  state.research = { id: null, progress: 0 };
  return state;
};

it('reads the discoveries a mind imagined and the one it chose', () => {
  const raw = JSON.stringify({
    kind: 'discover',
    trails: [
      { name: 'Les baies douces', desc: 'Savoir quels fruits rouges se mangent.', emoji: '🍒', capacity: 'forage', requires: [] },
      { name: 'Le chant du soir', desc: 'Chanter ensemble quand le jour tombe.', capacity: 'none', effect: 'mood', axis: 'arts' },
      { name: 'La roue folle', desc: 'Une capacité qui ne leur est pas offerte.', capacity: 'wheel' },
      { name: 'Le grand truc', desc: 'Une capacité qui n’existe pas.', capacity: 'teleport' },
    ],
    choose: 'les baies douces',
    why: 'Ils ont faim.',
  });
  const pick = parsePath(raw, ['forage', 'gather_wood']);
  expect(pick && 'discover' in pick).toBe(true);
  if (!pick || !('discover' in pick)) return;
  // Only what the game can give is kept: a capacity out of reach or made up drops the discovery.
  expect(pick.discover.trails.map((t) => t.name)).toEqual(['Les baies douces', 'Le chant du soir']);
  expect(pick.discover.trails[0]).toMatchObject({ skill: 'forage', emoji: '🍒' });
  expect(pick.discover.trails[1]).toMatchObject({ skill: null, effect: 'mood', axis: 'culture' });
  expect(pick.discover.choose).toBe('Les baies douces');
  expect(pick.discover.why).toBe('Ils ont faim.');
});

it('chooses a discovery already glimpsed without imagining a new one', () => {
  const state = fresh();
  addTrails(state, [{ name: 'Bâton qui pique', desc: 'Ramasser les branches mortes.', skill: 'gather_wood' }]);
  const pick = parsePath(JSON.stringify({ kind: 'discover', trails: [], choose: 'Bâton qui pique', why: 'Pour le feu.' }), researchable(state), state.trails.open);
  expect(pick).toMatchObject({ discover: { choose: 'Bâton qui pique' } });
  expect(trailsLine(state)).toContain('« Bâton qui pique »');
  // An answer that names nothing usable is no answer.
  expect(parsePath(JSON.stringify({ kind: 'discover', trails: [], choose: 'Rien du tout' }), researchable(state), state.trails.open)).toBeNull();
});

it('keeps only discoveries the game can stand behind', () => {
  const state = fresh(2);
  const kept = addTrails(state, [
    { name: 'Les baies douces', desc: 'Les fruits rouges.', skill: 'forage', requires: ['Une chose inconnue'] },
    { name: 'Autres baies', desc: 'Deux fois la même capacité.', skill: 'forage' },
    { name: 'La flamme', desc: 'Pas encore à leur portée.', skill: 'fire' },
    { name: 'Cuisson', desc: 'Un nom du catalogue pour une invention.', skill: null },
    // Beyond what one crossroads may bring.
    { name: 'De trop', desc: 'Une cinquième idée.', skill: null },
  ]);
  kept.push(
    ...addTrails(state, [
      { name: 'Les baies douces', desc: 'Un nom déjà pris.', skill: null },
      { name: 'Le chant du soir', desc: 'Chanter ensemble.', skill: null, effect: 'nonsense' },
    ]),
  );
  expect(kept.map((t) => t.name)).toEqual(['Les baies douces', 'Le chant du soir']);
  // Foundations they do not have are dropped, never invented.
  expect(kept[0]).toMatchObject({ skill: 'forage', requires: [], emoji: '🌱' });
  expect(kept[1]).toMatchObject({ effect: 'ideas', emoji: '💡' });
  expect(kept[1]!.axis).toBeTruthy();
  expect(ownTree(state)).toBe(true);
});

it('never lets more discoveries wait than can be read', () => {
  const state = fresh(3);
  for (let i = 0; i < 4; i++) addTrails(state, Array.from({ length: 4 }, (_, j) => ({ name: `Idée ${i}-${j}`, desc: 'Une idée à eux.', skill: null })));
  expect(state.trails.open.length).toBe(MAX_OPEN_TRAILS);
});

it('makes a capacity theirs under the name their mind gave it', () => {
  const state = fresh(4);
  addTrails(state, [{ name: 'Les baies douces', desc: 'Savoir quels fruits rouges se mangent.', emoji: '🍒', skill: 'forage' }]);
  expect(skillName(state, 'forage')).toBe('Les baies douces');
  expect(knowledgeTree(state).find((n) => n.name === 'Les baies douces')).toMatchObject({ status: 'open', kind: 'skill' });
  expect(followTrail(state, 'les baies douces', 'llm', 'Ils ont faim.')).toBe(true);
  expect(state.research.id).toBe('forage');
  expect(knowledgeTree(state).find((n) => n.name === 'Les baies douces')).toMatchObject({ status: 'researching' });
  addIdeas(state, 1e6, []);
  step(state, 1, []);
  expect(state.known).toContain('forage');
  expect(state.trails.open).toEqual([]);
  expect(state.trails.found.forage?.name).toBe('Les baies douces');
  expect(state.log.some((l) => l.text.includes('Les baies douces'))).toBe(true);
  expect(knowledgeTree(state).find((n) => n.name === 'Les baies douces')).toMatchObject({ status: 'acquired' });
  // The catalogue name never shows: not in the tree, not on the axes of their civilisation.
  expect(knowledgeTree(state).some((n) => n.name === 'Cueillette')).toBe(false);
  syncAxes(state);
  expect(state.civ.steps.find((s) => s.skill === 'forage')).toMatchObject({ name: 'Les baies douces', by: 'llm' });
  // And it survives a save.
  const saved = deserialize(serialize(state))!;
  expect(skillName(saved, 'forage')).toBe('Les baies douces');
});

it('lets the next discovery stand on one of their own, under its name', () => {
  const state = fresh(5);
  addTrails(state, [{ name: 'Les cailloux durs', desc: 'Ramasser les pierres.', skill: 'gather_stone' }]);
  followTrail(state, 'Les cailloux durs', 'llm');
  addIdeas(state, 1e6, []);
  step(state, 1, []);
  const [next] = addTrails(state, [{ name: 'Le tranchant', desc: 'Casser la pierre pour qu’elle coupe.', skill: 'stone_tools', requires: ['Les cailloux durs'] }]);
  expect(next?.requires).toEqual(['Les cailloux durs']);
  expect(knowledgeTree(state).find((n) => n.name === 'Le tranchant')).toMatchObject({ parents: ['Les cailloux durs'], depth: 1, status: 'open' });
});

it('turns an invention they glimpsed into their undertaking', () => {
  const state = fresh(6);
  addTrails(state, [{ name: 'Le chant du soir', desc: 'Chanter ensemble.', skill: null, effect: 'mood' }]);
  expect(followTrail(state, 'Le chant du soir', 'llm')).toBe(true);
  expect(state.quest).toMatchObject({ name: 'Le chant du soir', effect: 'mood' });
  expect(state.trails.open).toEqual([]);
});

it('teaches a glimpsed discovery under its own name', () => {
  const state = fresh(7);
  state.inspiration = 999;
  addTrails(state, [{ name: 'Les baies douces', desc: 'Les fruits rouges.', skill: 'forage' }]);
  const events: GameEvent[] = [];
  expect(teach(state, 'forage', events).ok).toBe(true);
  expect(state.trails.found.forage?.name).toBe('Les baies douces');
  expect(state.log.at(-1)?.text).toContain('Les baies douces');
});

it('keeps to their own tree when the game has to choose for them', () => {
  const state = fresh(8);
  addTrails(state, [{ name: 'Le bois mort', desc: 'Ramasser les branches.', skill: 'gather_wood' }]);
  // Nobody leads: the game decides at once, and picks what their mind glimpsed over the first catalogue entry.
  step(state, 1.01, []);
  expect(state.research.id).toBe('gather_wood');
});

it('reads saves from before their own tree, and cleans broken ones', () => {
  const state = fresh(9);
  const old = JSON.parse(serialize(state));
  delete old.trails;
  expect(deserialize(JSON.stringify(old))!.trails).toEqual({ open: [], found: {} });
  old.known = ['forage'];
  old.trails = {
    open: [{ name: 'Les baies', desc: '', skill: 'forage' }, { name: 'X', skill: 'nope' }, { name: 'Le bois', skill: 'gather_wood' }, { name: 'Le bois 2', skill: 'gather_wood' }],
    found: { forage: { name: 'Les baies douces', desc: 'd', emoji: '🍒', requires: [] }, fire: { name: 'Jamais trouvé' } },
  };
  const back = deserialize(JSON.stringify(old))!;
  expect(back.trails.open.map((t) => t.name)).toEqual(['Le bois']);
  expect(Object.keys(back.trails.found)).toEqual(['forage']);
});
