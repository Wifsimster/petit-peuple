import { describe, expect, it } from 'vitest';
import { bondOf, warm } from '../src/sim/bonds';
import { perish } from '../src/sim/doom';
import { passOn } from '../src/sim/life';
import { DREAMS, remember } from '../src/sim/people';
import { deserialize, serialize } from '../src/sim/save';
import { DAY_LENGTH } from '../src/sim/seasons';
import { ADULT_AGE, createGame, step } from '../src/sim/sim';
import { THINGS } from '../src/sim/things';
import type { GameState, Moment, Settler } from '../src/sim/types';
import { glyphOf, linesOf, withNames } from '../src/ui/diary';
import { newsOf } from '../src/ui/herald';
import { PICTURED } from '../src/ui/icons';
import { familyOf, personBody } from '../src/ui/person';

const at = (day: number, text: string, big = false): Moment => ({ time: (day - 0.5) * DAY_LENGTH, text, ...(big ? { big } : {}) });
const read = (...moments: Moment[]): string[] => linesOf(moments).map((l) => (l.until > l.day ? `${l.day}-${l.until} ${l.text}` : `${l.day} ${l.text}`));

/** Two parents, their two children, and a neighbour. */
function village(): { state: GameState; ada: Settler; leo: Settler; mia: Settler; tom: Settler; zoe: Settler } {
  const state = createGame(5);
  const first = state.settlers[0] as Settler;
  const someone = (id: number, name: string, over: Partial<Settler> = {}): Settler => ({ ...structuredClone(first), id, name, age: ADULT_AGE * 2, parents: null, partner: null, memory: [], diary: [], things: [], ...over });
  const ada = someone(101, 'Ada', { partner: 102 });
  const leo = someone(102, 'Léo', { partner: 101 });
  const mia = someone(103, 'Mia', { parents: [101, 102] });
  const tom = someone(104, 'Tom', { parents: [101, 102] });
  const zoe = someone(105, 'Zoé');
  state.settlers = [ada, leo, mia, tom, zoe];
  return { state, ada, leo, mia, tom, zoe };
}

describe('the notebook', () => {
  it('has a picture for whatever they write', () => {
    const said = [
      'Ouvre les yeux, dans les bras de Léo et d’Ada', 'La naissance de Mia, son enfant', 'S’est lié·e d’amitié avec Elsa', 'Ne quitte plus Elsa', 'S’est disputé·e avec Maya pour une promesse oubliée', 'A fait la paix avec Maya',
      'Pense à Ondine toute la journée', 'Partage sa vie avec Ondine', 'Anna a veillé sur sa fièvre', 'A été frappé par la grande fièvre', 'A attrapé un gros rhume', 'Léo, son parent, a rejoint les ancêtres après une longue vie',
      'Maya n’a pas survécu au froid', 'S’est recueilli·e près de la pierre de Maya', 'Fait partie des anciens du village, avec ses cheveux blancs', 'A quitté l’enfance', 'A vu grandir Mia, jusqu’au bout', 'A regardé Léo travailler : main verte',
      'A écouté Ada raconter une chanson', 'A raconté une très vieille histoire, un soir près du feu', 'Un câlin du créateur', 'Une manne tombée du ciel', 'Leçon du créateur : Feu', 'Cadeau du créateur : Paniers tressés',
      'Est la voix du sanctuaire, à qui parle le créateur', 'Le créateur lui a dit : « Bravo »', 'A trouvé avant tout le monde : Poterie', 'Son idée « Veillée » est devenue une coutume du village', 'A posé la dernière pierre : Grand puits',
      'Est arrivé·e par la mer, en suivant une fumée', 'A vu avant tout le monde le tour complet de l’île', 'Mia, de sa famille, est parti·e fonder Petite-Rive', 'Mia, de sa famille, est parti·e en pionnier vers la côte',
      ...Object.values(DREAMS).map((d) => d.memory),
      ...Object.values(THINGS).flatMap((t) => [`A fait ${t.name} de ses mains`, `A offert ${t.name} à Léo`, `Léo lui a offert ${t.name}`]),
    ];
    // The sparkle is what stands there when nothing better was found.
    for (const text of said) expect(glyphOf(text), text).not.toBe('✨');
    for (const text of said) expect(PICTURED, text).toContain(glyphOf(text).replace(/\uFE0F/g, ''));
    expect(glyphOf('A offert un panier tressé à Léo')).toBe(THINGS.basket.emoji);
  });

  it('gathers what belongs together', () => {
    expect(read(at(3, 'S’est lié·e d’amitié avec Elsa', true), at(5, 'S’est lié·e d’amitié avec Paco', true), at(9, 'S’est lié·e d’amitié avec Nina', true))).toEqual(['3-9 S’est lié·e d’amitié avec Elsa, Paco et Nina']);
    expect(read(at(3, 'S’est lié·e d’amitié avec Elsa'), at(4, 'A quitté l’enfance'), at(5, 'S’est lié·e d’amitié avec Paco'))).toHaveLength(3);
    expect(read(at(4, 'Anna a veillé sur sa fièvre'), at(4, 'Un câlin du créateur'), at(4, 'Paco a veillé sur sa fièvre'))).toEqual(['4 Anna et Paco ont veillé sur sa fièvre', '4 Un câlin du créateur']);
    expect(read(at(4, 'Anna a veillé sur sa fièvre'), at(6, 'Paco a veillé sur sa fièvre'))).toHaveLength(2);
    expect(read(at(7, 'A fait une jarre peinte de ses mains'), at(7, 'A offert une jarre peinte à Léo'))).toEqual(['7 A fait une jarre peinte pour Léo']);
    // Made one day and given another, or two of the same: each is told.
    expect(read(at(7, 'A fait une jarre peinte de ses mains'), at(8, 'A offert une jarre peinte à Léo'))).toHaveLength(2);
    expect(read(at(7, 'Un câlin du créateur'), at(7, 'A quitté l’enfance'), at(7, 'Un câlin du créateur'))).toHaveLength(2);
  });

  it('leads to those it names, and only to them', () => {
    const people = new Map([['Léo', 2], ['Léonie', 7]]);
    const html = withNames('Léonie a offert un <b> à Léo', people);
    expect(html).toContain('data-person="7" title="Voir Léonie">Léonie</button>');
    expect(html).toContain('data-person="2" title="Voir Léo">Léo</button>');
    expect(html).toContain('&lt;b&gt;');
    expect(withNames('Léontine et Galéo', people)).not.toContain('<button');
    expect(withNames('Rien', new Map())).toBe('Rien');
  });
});

describe('the card of someone', () => {
  it('keeps the family together, even those who are gone', () => {
    const { state, ada, leo, mia, tom } = village();
    expect(familyOf(state, mia)).toEqual({ parents: [ada, leo], siblings: [tom], partner: null, children: [] });
    expect(familyOf(state, ada)).toEqual({ parents: [], siblings: [], partner: leo, children: [mia, tom] });
    leo.elder = true;
    passOn(state, leo, []);
    perish(state, tom, 'cold', []);
    const after = deserialize(serialize(state)) as GameState;
    const child = after.settlers.find((s) => s.name === 'Mia') as Settler;
    const widow = after.settlers.find((s) => s.name === 'Ada') as Settler;
    expect(familyOf(after, child).parents.map((p) => p.name)).toEqual(['Ada', 'Léo']);
    expect(familyOf(after, child).siblings.map((p) => p.name)).toEqual(['Tom']);
    expect(familyOf(after, widow).partner?.name).toBe('Léo');
    expect(familyOf(after, widow).children.map((p) => p.name)).toEqual(['Mia', 'Tom']);
    expect(personBody(after, child, 'kin')).toContain('Léo a rejoint les ancêtres');
  });

  it('says nothing of ancestors from before their family was kept', () => {
    const { state, mia } = village();
    state.settlers = state.settlers.filter((s) => s.name !== 'Léo');
    state.ancestors.push({ name: 'Léo', time: 10, tunic: 1 });
    expect(familyOf(state, mia).parents.map((p) => p.name)).toEqual(['Ada']);
  });

  it('has three sides, and tells the family apart from the friends', () => {
    const { state, ada, leo, mia, zoe } = village();
    warm(state, ada, zoe, 60);
    warm(state, ada, leo, 10);
    expect(bondOf(state, ada.id, zoe.id)).toBeTruthy();
    const kin = personBody(state, ada, 'kin');
    const [family, others] = kin.split('Avec les autres') as [string, string];
    expect(family).toContain('Léo');
    expect(family).toContain('Mia');
    expect(others).toContain('Zoé');
    expect(others).not.toMatch(/Léo|Mia|Tom/);
    remember(state, ada, 'A offert un panier tressé à Zoé');
    expect(personBody(state, ada, 'life')).toContain(`data-person="${zoe.id}"`);
    expect(personBody(state, ada, 'life')).toContain('Ces derniers jours');
    expect(personBody(state, ada, 'self')).not.toContain('Ces derniers jours');
    mia.health = 20;
    for (const side of ['kin', 'life', 'self'] as const) expect(personBody(state, mia, side)).toContain('En danger de mort');
  });

  it('finds the words and the pictures for a real day', () => {
    const state = createGame(11);
    for (let i = 0; i < 40_000; i++) step(state, 0.05, []);
    const lines = state.settlers.flatMap((s) => linesOf(s.diary));
    expect(lines.length).toBeGreaterThan(5);
    expect(lines.filter((l) => l.emoji === '✨').map((l) => l.text)).toEqual([]);
  });
});

describe('the great moments', () => {
  it('show the faces of those they are about, and lead to them', () => {
    const { state, ada, leo, tom } = village();
    const [union] = newsOf(state, [{ type: 'union', names: ['Ada', 'Léo'] }]);
    expect(union).toMatchObject({ faces: [ada, leo], opens: { person: ada.id } });
    perish(state, tom, 'hunger', []);
    const [death] = newsOf(state, [{ type: 'death', name: 'Tom', cause: 'hunger' }]);
    expect(death?.faces?.map((f) => f.id)).toEqual([tom.id]);
    expect(death?.opens).toBeUndefined();
    // Someone nobody can find any more: the picture stays.
    const [birth] = newsOf(state, [{ type: 'birth', name: 'Personne' }]);
    expect(birth?.faces).toBeUndefined();
  });
});
