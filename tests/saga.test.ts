import { describe, expect, it } from 'vitest';
import { absorb, emptyLore, parseLore } from '../src/save/lore';
import { perish, tickDoom } from '../src/sim/doom';
import { MAX_ANCESTORS, bury, stoneOf } from '../src/sim/people';
import { souls } from '../src/sim/ranks';
import { YEARS, blows, brief, faces, longAfter, regret, saga, traces } from '../src/sim/saga';
import { deserialize, serialize } from '../src/sim/save';
import { DAY_LENGTH, seasonOf, yearNumber } from '../src/sim/seasons';
import { createGame, isNight, pushLog } from '../src/sim/sim';
import type { Deed, GameEvent, GameState, Settler } from '../src/sim/types';
import { placeAmong } from '../src/ui/lore';

/** A people with a journal of `days` days, one line of each kind of day in turn. */
function lived(days: number, turn: Deed[] = ['birth', 'union', 'find', 'build', 'trouble', 'custom', 'death', 'love']): GameState {
  const state = createGame(11);
  for (let d = 1; d < days; d++) {
    state.time = (d + 0.4) * DAY_LENGTH;
    const what = turn[d % turn.length]!;
    pushLog(state, 'story', `🎈 Au jour ${d + 1} : ${what}.`, { what });
  }
  return state;
}

/** The last of them goes, and the world stops. */
function end(state: GameState, events: GameEvent[] = []): GameState {
  for (const s of [...state.settlers]) perish(state, s, 'cold', events);
  tickDoom(state, events);
  return state;
}

describe('the story of a people', () => {
  it('begins with their first morning and ends with the last of them', () => {
    const state = end(lived(60));
    const told = saga(state);
    expect(told[0]!.text).toContain('ouvrent les yeux sur un monde tout neuf');
    const last = state.ancestors[state.ancestors.length - 1]!.name;
    expect(told[told.length - 1]).toMatchObject({ emoji: '🕯️', text: `${last} ferme les yeux en dernier. Après ${last}, plus personne.` });
  });

  it('holds in a few dates, in order, spread over their whole life', () => {
    const state = end(lived(60));
    const told = saga(state);
    expect(told.length).toBeGreaterThan(5);
    expect(told.length).toBeLessThanOrEqual(9);
    expect(told.map((m) => m.time)).toEqual([...told.map((m) => m.time)].sort((a, b) => a - b));
    // No third of their life goes untold, and no kind of day fills the page.
    for (const third of [0, 1, 2]) expect(told.some((m) => Math.floor((m.time / state.time) * 2.999) === third)).toBe(true);
    const kinds = told.slice(1, -1).map((m) => m.text.replace(/^.*: /, ''));
    for (const k of kinds) expect(kinds.filter((o) => o === k).length).toBeLessThanOrEqual(2);
    expect(new Set(kinds).size).toBeGreaterThanOrEqual(5);
  });

  it('takes the picture out of the sentence and keeps it on the thread', () => {
    const told = saga(end(lived(6, ['birth'])));
    expect(told[1]).toMatchObject({ emoji: '🎈' });
    expect(told[1]!.text).toMatch(/^Au jour/);
  });

  it('tells a day written in both books once, in their own words', () => {
    const state = createGame(11);
    state.time = 5 * DAY_LENGTH;
    pushLog(state, 'story', '📜 Une page se tourne.', { what: 'age' });
    state.chronicle.push({ id: 1, time: state.time, kind: 'age', fact: 'Ils entrent dans un autre âge.', text: 'Ce soir-là, nous avons cessé d’avoir peur du noir.' });
    const pages = saga(state).filter((m) => m.time === state.time);
    expect(pages).toEqual([{ time: state.time, emoji: '📜', text: 'Ce soir-là, nous avons cessé d’avoir peur du noir.' }]);
  });

  it('says a day by whole sentences, and cuts a long one between two words', () => {
    expect(brief('Une phrase. Une autre !')).toBe('Une phrase. Une autre !');
    const long = `Premier souvenir. ${'Un deuxième souvenir qui prend toute la place et davantage encore. '.repeat(3)}`;
    expect(brief(long)).toBe('Premier souvenir. Un deuxième souvenir qui prend toute la place et davantage encore.');
    const endless = brief('mot '.repeat(80));
    expect(endless.length).toBeLessThan(180);
    expect(endless).toMatch(/mot…$/);
  });
});

describe('the journal of a long life', () => {
  it('never lets go of the first of each thing', () => {
    const state = lived(1500, ['birth', 'union', 'death']);
    const text = state.log.map((e) => e.text);
    expect(text.some((t) => t.includes('ouvrent les yeux'))).toBe(true);
    for (const [d, what] of [[1, 'union'], [2, 'death'], [3, 'birth']] as const) expect(text).toContain(`🎈 Au jour ${d + 1} : ${what}.`);
    expect(saga(end(state))[0]!.text).toContain('ouvrent les yeux');
  });
});

describe('what is left of them', () => {
  it('counts what took them, and says what they never learnt', () => {
    const state = createGame(3);
    perish(state, state.settlers[0]!, 'cold', []);
    state.doom.toll.hunger = 4;
    const [first, second] = blows(state);
    expect(first).toMatchObject({ cause: 'hunger', dead: 4 });
    expect(second).toMatchObject({ cause: 'cold', dead: 1 });
    expect(regret(state, first!)).toMatch(/^Ils n’ont jamais appris : /);
    expect(regret(state, { cause: 'cold', dead: 1, wanting: [] })).toBe('Ils savaient pourtant ce qu’il faut contre le froid. Cela n’a pas suffi.');
  });

  it('shows the faces that were kept, and counts the others', () => {
    const state = createGame(3);
    state.ancestors.push({ name: 'Ancien', time: 1, tunic: 2 });
    end(state);
    state.doom.toll.hunger = 5;
    const { shown, more } = faces(state);
    expect(shown).toHaveLength(2);
    expect(shown.every((a) => a.look && a.cause === 'cold')).toBe(true);
    expect(more).toBe(5);
  });

  it('keeps the names of the last sixty', () => {
    const state = createGame(3);
    const stone = stoneOf(state, state.settlers[0] as Settler);
    for (let k = 0; k < 70; k++) bury(state, { ...stone, name: `N${k}` });
    expect(state.ancestors).toHaveLength(MAX_ANCESTORS);
    expect(state.ancestors[0]!.name).toBe('N10');
    expect(deserialize(serialize(state))!.ancestors).toHaveLength(MAX_ANCESTORS);
  });

  it('counts roofs and works, and names only what there is', () => {
    const state = createGame(3);
    expect(traces(state).map((t) => t.what)).not.toContain('monuments');
    state.customs.push({ name: 'Le bain', text: '' } as never);
    expect(traces(state)).toContainEqual({ emoji: '🌿', n: 1, what: 'coutume' });
  });

  it('leaves no fire burning and no crowd behind', () => {
    const state = createGame(3);
    state.crowd = 12_000;
    tickDoom(state, []);
    state.buildings.push({ id: 900, kind: 'campfire', x: 4, y: 4, progress: 1, fuel: 80 } as never);
    end(state);
    expect(state.crowd).toBe(0);
    expect(state.buildings.filter((b) => b.kind === 'campfire').every((b) => !b.fuel)).toBe(true);
    // The town around them counted as well.
    expect(state.doom.fallen!.peak).toBe(12_002);
    expect(state.log[state.log.length - 1]!.text).toContain(`a compté jusqu’à ${souls(12_002)}`);
    const lore = emptyLore();
    absorb(lore, state.doom.news, 5);
    expect(lore.falls[0]).toMatchObject({ peak: 12_002 });
    expect(parseLore(JSON.stringify(lore)).best.peak).toBe(12_002);
  });

  it('is visited on a summer morning, thirty years on', () => {
    for (const time of [0, 3.7 * DAY_LENGTH, 412.2 * DAY_LENGTH]) {
      const after = { time: longAfter(time) };
      expect(yearNumber(after)).toBe(yearNumber({ time }) + YEARS);
      expect(seasonOf(after as GameState)).toBe('summer');
      expect(isNight({ ...createGame(1), ...after })).toBe(false);
    }
  });

  it('takes its place among the peoples before it', () => {
    const lore = emptyLore();
    const fell = (days: number): void => void lore.falls.push({ people: `P${days}`, days, peak: 3, cause: 'cold', at: 1 });
    fell(10);
    expect(placeAmong(lore, 10)).toBe('Le premier peuple de la Mémoire des mondes.');
    [40, 30, 20, 5].forEach(fell);
    expect(placeAmong(lore, 40)).toBe('La plus longue vie des 5 peuples de la Mémoire des mondes.');
    expect(placeAmong(lore, 30)).toMatch(/^La deuxième plus longue/);
    expect(placeAmong(lore, 5)).toMatch(/^La cinquième plus longue/);
  });

  it('counts souls the way one says them', () => {
    expect([1, 19, 12_400, 17_100_000].map(souls)).toEqual(['1 âme', '19 âmes', '12,4 k âmes', '17,1 M d’âmes'].map((t) => t.replace(/(\d) ([kM])/, '$1\u00a0$2')));
  });
});
