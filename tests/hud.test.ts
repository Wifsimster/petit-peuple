import { describe, expect, it } from 'vitest';
import { DAY_LENGTH } from '../src/sim/seasons';
import { createGame, foodDays } from '../src/sim/sim';
import type { GameEvent } from '../src/sim/types';
import { newsOf, queued } from '../src/ui/herald';
import { bound } from '../src/ui/icons';
import { heading, lasting, perDay, watch } from '../src/ui/stores';
import type { Sample } from '../src/ui/stores';
import { beside } from '../src/ui/tips';

describe('the stores', () => {
  /** A store watched every second for a while, that gains so much a day. */
  const seen = (seconds: number, gain: number, from = 1000): Sample[] => {
    let samples: Sample[] = [];
    for (let t = 0; t <= seconds; t++) samples = watch(samples, { time: from + t, stock: { food: 100 + (gain * t) / DAY_LENGTH, wood: 20, stone: 0 } });
    return samples;
  };

  it('says which way they go once it has watched long enough', () => {
    expect(perDay([], 'food')).toBeNull();
    expect(perDay(seen(20, 30), 'food')).toBeNull();
    expect(perDay(seen(DAY_LENGTH, 30), 'food')).toBeCloseTo(30);
    expect(perDay(seen(DAY_LENGTH, 30), 'wood')).toBe(0);
  });

  it('keeps a day of samples, and starts again in another world', () => {
    const samples = seen(DAY_LENGTH * 5, -12);
    expect(samples.length).toBeLessThan(25);
    expect(perDay(samples, 'food')).toBeCloseTo(-12);
    const stock = { food: 0, wood: 0, stone: 0 };
    // A younger world, then the same one after an absence: what was watched says nothing of either.
    expect(watch(samples, { time: 3, stock })).toHaveLength(1);
    expect(watch(samples, { time: 1000 + DAY_LENGTH * 9, stock })).toHaveLength(1);
  });

  it('leaves the small swings of any store unsaid', () => {
    expect(heading(null, 250)).toBe('flat');
    expect(heading(5, 250)).toBe('flat');
    expect(heading(12, 250)).toBe('up');
    expect(heading(-12, 250)).toBe('down');
    expect(heading(-4, 60)).toBe('down');
  });

  it('counts the food in days, more slowly eaten once it is cooked', () => {
    const state = createGame(3);
    state.stock.food = 0;
    expect(foodDays(state)).toBe(0);
    state.stock.food = 40;
    const raw = foodDays(state);
    expect(raw).toBeGreaterThan(0);
    state.known.push('cooking');
    expect(foodDays(state)).toBeGreaterThan(raw);
    state.settlers = [];
    expect(lasting(foodDays(state))).toBe('');
    expect(lasting(0.2)).toMatch(/presque rien/);
    expect(lasting(1.2)).toMatch(/une journée/);
    expect(lasting(8.4)).toMatch(/environ 8 jours/);
    expect(lasting(90)).toMatch(/plus d’un mois/);
  });
});

describe('the herald', () => {
  const state = createGame(3);
  const told = (...events: GameEvent[]) => newsOf(state, events);

  it('tells the turning points and leaves the rest to the journal', () => {
    expect(told({ type: 'learn', skill: 'pottery' })).toMatchObject([{ tone: 'find', title: 'Nouveau savoir : Poterie', opens: { topic: 'Poterie' } }]);
    expect(told({ type: 'calamity', kind: 'famine' })).toMatchObject([{ tone: 'grief', title: 'Famine' }]);
    expect(told({ type: 'rank', rank: 2, name: 'hameau' })).toMatchObject([{ tone: 'joy' }]);
    expect(told({ type: 'build', kind: 'hut' } as unknown as GameEvent)).toEqual([]);
  });

  it('tells several deaths together', () => {
    const death = (name: string): GameEvent => ({ type: 'death', name, cause: 'hunger' });
    expect(told(death('Lila'))).toMatchObject([{ title: 'Lila', tone: 'grief' }]);
    expect(told(death('Lila'), death('Noé'))).toMatchObject([{ title: '2 des leurs ne sont plus', text: 'Lila, Noé' }]);
  });

  it('keeps the heavier news when too many wait', () => {
    const n = (id: string, weight: number) => ({ id, weight });
    const kept = queued([n('a', 1), n('b', 5)], [n('c', 1), n('d', 2), n('e', 3)]);
    expect(kept.map((k) => k.id)).toEqual(['b', 'd', 'e']);
  });
});

describe('the words on screen', () => {
  it('keeps French punctuation and numbers in one piece', () => {
    expect(bound('« Ils revenaient ? »')).toBe('«\u00a0Ils revenaient\u00a0?\u00a0»');
    expect(bound('de 2 800 à 10 000 : 36 %')).toBe('de 2\u00a0800 à 10\u00a0000\u00a0: 36\u00a0%');
    // Said twice, it changes nothing: the observer that applies it is told of its own changes.
    expect(bound(bound('Oui ! Non ?'))).toBe(bound('Oui ! Non ?'));
    expect(bound('le 3 mars, 12 maisons')).toBe('le 3 mars, 12 maisons');
  });

  it('puts a tip where it can be read whole', () => {
    const at = (left: number, top: number, w = 50, h = 40) => ({ left, top, right: left + w, bottom: top + h });
    expect(beside(at(400, 10), 200, 80, 1000, 700)).toEqual({ x: 325, y: 59 });
    // Against an edge it stays inside; at the bottom of the window it goes above.
    expect(beside(at(2, 10), 200, 80, 1000, 700).x).toBe(8);
    expect(beside(at(950, 10), 200, 80, 1000, 700).x).toBe(792);
    expect(beside(at(400, 650), 200, 80, 1000, 700).y).toBe(561);
  });
});
