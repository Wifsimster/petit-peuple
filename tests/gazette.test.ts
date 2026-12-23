import { describe, expect, it } from 'vitest';
import { DEEDS, gazetteOf, headline, lasting, newsworthy, pageOf, spell, worthTelling } from '../src/sim/gazette';
import { DAY_LENGTH } from '../src/sim/seasons';
import { LOG_RECENT, LOG_SIZE, createGame, pushLog, step, teach } from '../src/sim/sim';
import type { Deed, GameEvent, GameState, LogEntry } from '../src/sim/types';
import { AWAY, Absence } from '../src/ui/gazette';
import { returnOf } from '../src/ui/herald';
import { deserialize, serialize } from '../src/sim/save';

/** A journal written by hand: a deed (or a plain kind of line) a day. */
function journal(...days: Array<Deed | LogEntry['kind'] | Array<Deed | LogEntry['kind']>>): Pick<GameState, 'log' | 'time'> {
  let id = 0;
  const log = days.flatMap((said, day) =>
    [said].flat().map((what): LogEntry => {
      const deed = what in DEEDS ? (what as Deed) : undefined;
      return { id: id++, time: day * DAY_LENGTH + 10, kind: deed ? 'story' : (what as LogEntry['kind']), text: `${what} ${id}`, ...(deed ? { what: deed } : {}) };
    }),
  );
  return { log, time: days.length * DAY_LENGTH };
}

describe('a word over the village', () => {
  it('is for what one would tell a friend: presents and squabbles wait in the journal', () => {
    const { log } = journal('birth', 'death', 'union', 'learn', 'creator', 'settler', 'gift', 'quarrel', 'bond', 'craft');
    expect(log.filter(newsworthy).map((e) => e.what ?? e.kind)).toEqual(['birth', 'death', 'union', 'learn', 'creator', 'settler']);
  });
});

describe('the gazette', () => {
  it('puts the greatest news on the front page, and of two alike the latest', () => {
    const g = gazetteOf(journal('gift', 'birth', 'quarrel', 'birth', 'build'), 0);
    expect(g.front?.text).toBe('birth 4');
    // It is not told twice.
    expect(g.sections.flatMap((s) => [...s.entries, ...s.more]).map((e) => e.text)).toEqual(['gift 1', 'birth 2', 'quarrel 3', 'build 5']);
    expect(gazetteOf(journal('gift', 'quarrel'), 0).front).toBeNull();
  });

  it('starts when one left, and leaves out what the player said and was told', () => {
    const j = journal('birth', 'creator', 'system', 'settler', 'find');
    expect(gazetteOf(j, DAY_LENGTH).count).toEqual({ find: 1 });
    expect(gazetteOf(j, 0).sections.flatMap((s) => s.entries).map((e) => e.text)).toEqual(['find 5']);
    expect(gazetteOf(j, j.time)).toMatchObject({ front: null, sections: [], count: {} });
  });

  it('keeps the great days when a page is full, tells them in order, and forgets nothing', () => {
    const g = gazetteOf(journal(['death', 'union', ...Array<Deed>(8).fill('gift'), 'love', ...Array<Deed>(4).fill('quarrel')]), 0);
    const [folk] = g.sections;
    expect(folk!.entries).toHaveLength(7);
    expect(folk!.entries.map((e) => e.what)).toEqual(expect.arrayContaining(['union', 'love']));
    expect(folk!.entries.map((e) => e.id)).toEqual(folk!.entries.map((e) => e.id).sort((a, b) => a - b));
    expect(folk!.entries.length + folk!.more.length).toBe(14);
    // A single line is never hidden behind a button.
    expect(gazetteOf(journal(Array<Deed>(8).fill('gift')), 0).sections[0]!.more).toHaveLength(0);
  });

  it('sums the days up in one sentence', () => {
    expect(headline(gazetteOf(journal('birth', ['find', 'find'], 'quarrel'), 0))).toBe('Trois jours ont passé : une naissance, deux découvertes et une dispute.');
    expect(headline(gazetteOf(journal('system'), 0))).toBe('Un jour a passé, sans histoire.');
    expect(headline(gazetteOf(journal('story'), 0))).toBe('Un jour a passé. Voici ce que le journal en garde.');
    expect(headline(gazetteOf(journal('birth'), 0))).toBe('Un jour a passé : une naissance.');
    expect(spell(DAY_LENGTH * 0.4)).toBe('quelques heures');
    expect(spell(DAY_LENGTH * 23)).toBe('23 jours');
  });

  it('stops someone on their way in only when it is worth it', () => {
    expect(worthTelling(gazetteOf(journal('birth'), 0))).toBe(true);
    expect(worthTelling(gazetteOf(journal('quarrel', 'peace'), 0))).toBe(true);
    expect(worthTelling(gazetteOf(journal('gift', 'quarrel'), 0))).toBe(false);
    expect(worthTelling(gazetteOf(journal('story', 'learn'), 0))).toBe(false);
  });

  it('comes with a card that opens it where one left', () => {
    const news = returnOf(gazetteOf(journal('birth', 'birth'), 5));
    expect(news.opens).toEqual({ since: 5 });
    expect(news.text).toContain('deux naissances');
  });

  it('notices whoever comes back after a while', () => {
    let clock = 1000;
    const presence = new Absence(() => clock);
    expect(presence.back(50)).toBeNull();
    clock += AWAY - 1;
    expect(presence.back(600)).toBeNull();
    clock += AWAY;
    // They left at the last sign of life, not at the one before.
    expect(presence.back(1200)).toBe(600);
    expect(presence.back(1201)).toBeNull();
  });
});

describe('the journal', () => {
  it('forgets the small talk before the great days', () => {
    const state = createGame(1);
    state.log.length = 0;
    pushLog(state, 'birth', 'Léo est né·e', { what: 'birth', who: [1] });
    for (let i = 0; i < LOG_SIZE * 2; i++) pushLog(state, 'bond', `cadeau ${i}`, { what: 'gift' });
    expect(state.log).toHaveLength(LOG_SIZE);
    expect(state.log[0]!.text).toBe('Léo est né·e');
    // Great days alone do not fill it either: the oldest of them go in the end, and the last lines always stay.
    for (let i = 0; i < LOG_SIZE * 2; i++) pushLog(state, 'birth', `naissance ${i}`, { what: 'birth' });
    pushLog(state, 'bond', 'cadeau', { what: 'gift' });
    expect(state.log).toHaveLength(LOG_SIZE);
    expect(state.log.at(-1)!.text).toBe('cadeau');
    expect(state.log.slice(-LOG_RECENT)).toHaveLength(LOG_RECENT);
  });

  it('says what each great day was, and whom it was about', () => {
    const state = createGame(5);
    const events: GameEvent[] = [];
    teach(state, 'forage', events);
    for (let i = 0; i < DAY_LENGTH * 6 * 5; i++) step(state, 0.2, events);
    const told = state.log.filter((e) => e.what);
    expect(told.length).toBeGreaterThan(0);
    for (const e of told) {
      expect(pageOf(e)).not.toBeNull();
      expect(DEEDS[e.what!]).toBeDefined();
      for (const id of e.who ?? []) expect(id).toBeTypeOf('number');
      if (e.what === 'birth') expect(lasting(e)).toBe(true);
    }
    expect(deserialize(serialize(state))!.log).toEqual(state.log);
  });
});
