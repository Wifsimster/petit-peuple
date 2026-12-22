import { describe, expect, it } from 'vitest';
import { simulate } from '../scripts/pacing';
import { CLOSE, FRIENDS, UNITED, affinity, bondOf, fallInLove, fallOut, makeUp, mayLove, readyCouples, relation, relations, sweetheart, tie, tickBonds, unite, warm } from '../src/sim/bonds';
import { SKILL_IDS } from '../src/sim/catalog';
import { CHORES, CHORE_IDS, choresFor } from '../src/sim/chores';
import { activity, momentOf, subject } from '../src/sim/daily';
import { ELDER_AGE } from '../src/sim/life';
import { DIARY_SIZE, milestone, remember } from '../src/sim/people';
import { deserialize, serialize } from '../src/sim/save';
import { BEDTIME, DAY_LENGTH, seasonOf } from '../src/sim/seasons';
import { ADULT_AGE, createGame, dayNumber, dayPhase, say, step } from '../src/sim/sim';
import { LISTENING, DANCING, STUDIES, dialogue, eveningTale, musing, type Mood } from '../src/sim/talk';
import { THINGS, THING_IDS, keep, makeable } from '../src/sim/things';
import type { GameEvent, GameState, Settler } from '../src/sim/types';

/** `n` grown-ups who have just met. */
function people(n: number, seed = 5): GameState {
  const state = createGame(seed);
  const model = state.settlers[0] as Settler;
  while (state.settlers.length < n) {
    const s = structuredClone(model);
    s.id = state.nextId++;
    s.name = `Voisin ${s.id}`;
    s.partner = null;
    s.parents = null;
    state.settlers.push(s);
  }
  for (const s of state.settlers) s.age = ADULT_AGE + 100;
  return state;
}

describe('what there is between two people', () => {
  it('starts from an affinity that is theirs, the same both ways and for good', () => {
    const state = people(30);
    const values: number[] = [];
    for (const a of state.settlers) {
      for (const b of state.settlers) {
        if (a === b) continue;
        const v = affinity(state, a, b);
        expect(v).toBe(affinity(state, b, a));
        expect(Math.abs(v)).toBeLessThanOrEqual(1);
        values.push(v);
      }
    }
    // Some were made to get along, others not at all.
    expect(Math.max(...values)).toBeGreaterThan(0.7);
    expect(Math.min(...values)).toBeLessThan(-0.2);
  });

  it('grows into a friendship the village hears about once', () => {
    const state = people(4);
    const [, , a, b] = state.settlers as [Settler, Settler, Settler, Settler];
    expect(relation(state, a, b)).toBeNull();
    const news = (): number => state.log.filter((l) => l.kind === 'bond').length;
    warm(state, a, b, FRIENDS - 1);
    expect(news()).toBe(0);
    warm(state, a, b, 2);
    warm(state, a, b, 2);
    expect(news()).toBe(1);
    expect(relation(state, a, b)).toMatchObject({ kind: 'friend', other: b });
    warm(state, a, b, CLOSE);
    expect(news()).toBe(2);
    expect(relation(state, b, a)).toMatchObject({ kind: 'close', other: a });
    // Never warmer than warm, and each keeps the day in their notebook.
    expect(bondOf(state, a.id, b.id)!.warmth).toBeLessThanOrEqual(100);
    for (const s of [a, b]) expect(s.diary.filter((m) => m.big)).toHaveLength(2);
  });

  it('sours in a quarrel and mends when one of them holds out a hand', () => {
    const state = people(4);
    const [, , a, b] = state.settlers as [Settler, Settler, Settler, Settler];
    warm(state, a, b, 50);
    fallOut(state, a, b, 'pour une histoire de panier');
    expect(relation(state, a, b)!.kind).toBe('feud');
    expect(relation(state, a, b)!.tale.at(-1)!.text).toContain('panier');
    makeUp(state, b, a);
    expect(relation(state, a, b)!.kind).toBe('friend');
    expect(bondOf(state, a.id, b.id)!.warmth).toBeGreaterThan(50);
  });

  it('turns into love between two who are free and not kin, then into a home', () => {
    const state = people(5);
    const [, , a, , c] = state.settlers as [Settler, Settler, Settler, Settler, Settler];
    // Two of them who get along, whoever they are.
    const b = state.settlers.find((s) => s !== a && affinity(state, a, s) > 0.05)!;
    expect(mayLove(state, a, b)).toBe(true);
    b.parents = [a.id, c.id];
    expect(mayLove(state, a, b)).toBe(false);
    b.parents = null;
    fallInLove(state, a, b);
    expect(sweetheart(state, a)).toBe(b);
    expect(relation(state, a, b)!.kind).toBe('love');
    const events: GameEvent[] = [];
    unite(state, a, b, events);
    expect(events).toContainEqual({ type: 'union', names: [a.name, b.name] });
    expect([a.partner, b.partner]).toEqual([b.id, a.id]);
    expect(bondOf(state, a.id, b.id)!.warmth).toBeGreaterThanOrEqual(UNITED);
    expect(sweetheart(state, a)).toBeNull();
    expect(relations(state, a)[0]).toMatchObject({ kind: 'couple', other: b });
    // They have some time to themselves before a first child.
    expect(readyCouples(state, 3, ADULT_AGE)).toEqual([]);
    state.time += 2 * DAY_LENGTH;
    expect(readyCouples(state, 3, ADULT_AGE)).toHaveLength(1);
  });

  it('fades when nobody keeps it alive, grudges included, and goes with those who leave', () => {
    const state = people(4);
    const [, , a, b] = state.settlers as [Settler, Settler, Settler, Settler];
    warm(state, a, b, 60);
    state.time += 10 * DAY_LENGTH;
    tickBonds(state);
    expect(bondOf(state, a.id, b.id)!.warmth).toBeLessThan(60);
    fallOut(state, a, b, 'à propos d’un caillou');
    state.time += 10 * DAY_LENGTH;
    tickBonds(state);
    expect(bondOf(state, a.id, b.id)!.feud).toBeUndefined();
    state.settlers = state.settlers.filter((s) => s !== b);
    tickBonds(state);
    expect(state.bonds.some((x) => x.b === b.id)).toBe(false);
  });
});

describe('what they say', () => {
  it('has words for every mood at every step of their language, with nothing left to fill in', () => {
    const moods: Mood[] = ['chat', 'quarrel', 'makeup', 'tender', 'couple', 'think', 'gift', 'care'];
    for (const known of [[], ['protolanguage'], ['protolanguage', 'speech'], [...SKILL_IDS]] as const) {
      const state = people(4, 7);
      state.known.push(...known);
      const [a, b] = state.settlers as [Settler, Settler];
      for (const mood of moods) {
        for (let i = 0; i < 60; i++) {
          const { lines, about } = dialogue(state, a, b, mood, i % 2 ? 'hache polie' : '');
          expect(lines.length, mood).toBeGreaterThan(0);
          for (const line of lines) {
            expect(line, mood).not.toMatch(/[{}]|undefined/);
            expect(line.length, line).toBeGreaterThan(0);
            expect(line.length, line).toBeLessThan(110);
          }
          expect(about.length > 0).toBe(mood === 'quarrel');
        }
      }
      for (let i = 0; i < 60; i++) for (const line of eveningTale(state, a, i % 3 === 0).lines) expect(line).not.toMatch(/[{}]|undefined/);
    }
    for (const lines of [...LISTENING, ...DANCING]) expect(lines.length).toBeGreaterThan(1);
  });

  it('has a way of looking for each thing there is to find', () => {
    for (const id of SKILL_IDS) {
      expect(STUDIES[id].doing.length, id).toBeGreaterThan(5);
      expect(STUDIES[id].hunch, id).toHaveLength(3);
    }
  });

  it('never mutters what a neighbour is saying, and leaves the course of the world alone', () => {
    const state = people(5);
    state.known.push(...SKILL_IDS);
    const before = state.rng;
    const heard = new Set<string>();
    for (state.time = 0; state.time < 200; state.time += 7) {
      for (const s of state.settlers) s.say = null;
      for (const s of state.settlers) say(s, musing(state, s, STUDIES.wheel));
      const lines = state.settlers.map((s) => s.say!.text);
      expect(new Set(lines).size, lines.join(' / ')).toBe(lines.length);
      for (const line of lines) heard.add(line);
    }
    expect(heard).toContain(STUDIES.wheel.hunch[2]);
    expect(heard.size).toBeGreaterThan(8);
    expect(state.rng).toBe(before);
  });

  it('calls the second of its kind by its plain name', () => {
    const state = people(2);
    state.research.id = null;
    state.quest = { ...(state.quest ?? {}), name: 'Grande halle (2)' } as GameState['quest'];
    expect(subject(state)?.name).toBe('Grande halle');
  });
});

describe('what their hands do', () => {
  it('makes only what they know how to make', () => {
    const state = people(2);
    const first = [...makeable(state, false), ...makeable(state, true)];
    expect(first.length).toBeGreaterThan(0);
    for (const id of first) expect(THINGS[id].requires, id).toEqual([]);
    state.known.push(...SKILL_IDS);
    expect(new Set([...makeable(state, false), ...makeable(state, true)])).toEqual(new Set(THING_IDS));
    const s = state.settlers[0]!;
    for (let i = 0; i < 20; i++) keep(state, s, 'soup', s.name);
    expect(s.things.length).toBeLessThanOrEqual(6);
  });

  it('sees to the small tasks of the day, never two at the same one', () => {
    const state = people(3);
    const [a, b] = state.settlers as [Settler, Settler];
    expect(choresFor(state, a).map(([id]) => id)).toEqual(['water']);
    b.task = { kind: 'life', act: 'tend', phase: 'do', timer: 5, x: 0, y: 0, chore: 'water' };
    expect(choresFor(state, a)).toEqual([]);
    expect(activity(state, b).text).toBe(CHORES.water.doing);
    for (const id of CHORE_IDS) for (const text of [CHORES[id].doing, CHORES[id].going]) expect(text.length, id).toBeGreaterThan(8);
  });
});

describe('a notebook', () => {
  it('keeps the great days of a life and lets the ordinary ones go', () => {
    const state = people(2);
    const s = state.settlers[0]!;
    milestone(state, s, 'Un grand jour');
    for (let i = 0; i < DIARY_SIZE * 2; i++) {
      state.time += 60;
      remember(state, s, `Un jour comme les autres, le ${i}e`);
    }
    expect(s.diary).toHaveLength(DIARY_SIZE);
    expect(s.diary[0]).toMatchObject({ text: 'Un grand jour', big: true });
    expect(s.diary.at(-1)!.text).toContain(`${DIARY_SIZE * 2 - 1}e`);
  });
});

describe('a few hours of their days', () => {
  const acts = new Map<string, number>();
  const nights: string[] = [];
  const evenings = new Set<string>();
  const news = new Map<string, number>();
  let last = -1;
  let end: GameState | null = null;
  simulate('attentive', 4, {
    minutes: 180,
    watch: (state, second) => {
      end = state;
      for (const e of state.log) if (e.time > last) news.set(e.kind, (news.get(e.kind) ?? 0) + 1);
      last = Math.max(last, state.log.at(-1)?.time ?? -1);
      if (state.vigil) evenings.add(state.vigil.kind);
      if (second % 5) return;
      for (const s of state.settlers) {
        const kind = s.task.kind === 'life' ? s.task.act : s.task.kind;
        acts.set(kind, (acts.get(kind) ?? 0) + 1);
        const { emoji, text } = activity(state, s);
        if (!emoji || text.length < 4 || /undefined|NaN/.test(text)) throw new Error(`${s.name} : ${emoji} ${text}`);
        // Well into the night, they sleep.
        if (dayPhase(state) > BEDTIME + 0.06 && s.task.kind === 'life') nights.push(`${momentOf(state)} ${text}`);
      }
    },
  });
  const state = end as unknown as GameState;
  const total = [...acts.values()].reduce((a, b) => a + b, 0);
  const share = (kind: string): number => (acts.get(kind) ?? 0) / total;

  it('are made of many things, none of which takes all the room', () => {
    for (const kind of ['sleep', 'gather', 'build', 'eat', 'study', 'craft', 'chat', 'vigil', 'tend', 'play', 'muse', 'walk', 'gift', 'watch']) expect(share(kind), kind).toBeGreaterThan(0);
    for (const kind of acts.keys()) expect(share(kind), kind).toBeLessThan(0.3);
    // Rarely at a loss for something to do.
    expect(share('idle') + share('wander')).toBeLessThan(0.15);
    expect(share('study')).toBeGreaterThan(0.05);
    expect(share('chat')).toBeGreaterThan(0.04);
    expect(share('vigil')).toBeGreaterThan(0.05);
  });

  it('end by the fire, then in bed', () => {
    expect(evenings.size).toBeGreaterThanOrEqual(4);
    expect(nights.length / total).toBeLessThan(0.002);
  });

  it('leave traces: friends, things made, a story for everyone', () => {
    expect(state.settlers.length).toBeGreaterThan(8);
    expect(state.bonds.filter((b) => b.told).length).toBeGreaterThan(3);
    expect(Object.keys(state.firsts).length).toBeGreaterThan(8);
    for (const s of state.settlers) {
      expect(s.diary.length, s.name).toBeGreaterThan(0);
      if (s.id > 2) expect(s.diary.some((m) => m.big), s.name).toBe(true);
    }
    // Not everyone does the same job.
    expect(new Set(state.settlers.map((s) => s.craft).filter(Boolean)).size).toBeGreaterThan(2);
  });

  it('fill a journal one can still read: about one line a minute', () => {
    const lines = [...news.values()].reduce((a, b) => a + b, 0);
    expect(lines / 180).toBeGreaterThan(0.4);
    expect(lines / 180).toBeLessThan(1.6);
    expect(news.get('bond')!).toBeGreaterThan(10);
  });

  it('can be put down and picked up anywhere, in the middle of a story or of a basket', () => {
    const events: GameEvent[] = [];
    const a = deserialize(serialize(state))!;
    for (let i = 0; i < 12; i++) {
      const b = deserialize(serialize(a))!;
      expect(serialize(b)).toBe(serialize(a));
      for (let t = 0; t < 40 * 5; t++) {
        step(a, 0.2, events);
        step(b, 0.2, events);
      }
      expect(serialize(b)).toBe(serialize(a));
    }
  });
});

describe('a world from the time of short days', () => {
  /** What the game used to write: a day of three minutes, no bonds, nobody with a notebook. */
  const older = (): { raw: Record<string, unknown>; day: number; phase: number } => {
    const state = people(12, 9);
    state.known.push('forage', 'fire', 'speech', 'shelter');
    const day = 31.4;
    state.time = day * 180;
    state.dayMark = 32;
    state.nextHappening = 34 * 180;
    state.lastPassing = 20 * 180;
    state.log = [{ id: 1, time: 30 * 180, kind: 'story', text: 'Hier.' }];
    // A child halfway to being grown, an adult, two elders.
    const ages = [75, 5 * 180, 20 * 180, 29 * 180];
    state.settlers.forEach((s, i) => (s.age = ages[i % 4]!));
    const raw = JSON.parse(serialize(state)) as Record<string, unknown> & { settlers: Array<Record<string, unknown>> };
    for (const key of ['bonds', 'minds', 'firsts', 'script', 'vigil', 'feast', 'lastTeller', 'nextQuarrel']) delete raw[key];
    for (const s of raw.settlers) for (const key of ['diary', 'things']) delete s[key];
    return { raw, day, phase: 0.4 };
  };

  it('wakes up on the same day of the same season, everyone at the same point of their life', () => {
    const { raw, day, phase } = older();
    const state = deserialize(JSON.stringify(raw))!;
    expect(dayNumber(state)).toBe(Math.floor(day) + 1);
    expect(dayPhase(state)).toBeCloseTo(phase);
    expect(seasonOf(state)).toBe('autumn');
    expect(state.nextHappening).toBeCloseTo(34 * DAY_LENGTH);
    expect(state.lastPassing).toBeCloseTo(20 * DAY_LENGTH);
    expect(state.log[0]!.time).toBeCloseTo(30 * DAY_LENGTH);
    const [child, adult, elder] = state.settlers as [Settler, Settler, Settler];
    expect(child.age).toBeCloseTo(ADULT_AGE / 2);
    expect(adult.age).toBeGreaterThan(ADULT_AGE);
    expect(adult.age).toBeLessThan(ELDER_AGE);
    expect(elder.age).toBeGreaterThan(ELDER_AGE);
    // Neighbours of so many days are not strangers.
    expect(state.bonds.length).toBeGreaterThan(0);
    for (const s of state.settlers) expect(s).toMatchObject({ diary: [], things: [] });
  });

  it('is stretched once, then lives on', () => {
    const state = deserialize(JSON.stringify(older().raw))!;
    const again = deserialize(serialize(state))!;
    expect(again.time).toBe(state.time);
    expect(serialize(again)).toBe(serialize(state));
    const events: GameEvent[] = [];
    for (let i = 0; i < 5 * DAY_LENGTH; i++) step(state, 0.2, events);
    expect(state.settlers.length).toBeGreaterThanOrEqual(12);
    expect(Object.keys(state.firsts).length).toBeGreaterThan(0);
  });

  it('drops what makes no sense in what is between them and in what they are at', () => {
    const state = people(4);
    const [a, b, c] = state.settlers as [Settler, Settler, Settler];
    tie(state, a, b);
    const raw = JSON.parse(serialize(state)) as Record<string, unknown> & { bonds: unknown[]; settlers: Array<Record<string, unknown>> };
    raw.bonds.push(null, { a: 3, b: 3 }, { a: a.id, b: 9999, warmth: 3 }, { a: a.id, b: c.id, warmth: 'chaud', met: -4, tale: [{ text: 4 }], told: 'x', love: 1 });
    raw.vigil = { kind: 'rave', who: a.id, until: 5, about: '' };
    raw.script = [{ at: 1, who: 777, text: 'Bouh' }];
    raw.settlers[0]!.task = { kind: 'life', act: 'fly', phase: 'do', timer: 3, x: 1, y: 1 };
    raw.settlers[1]!.task = { kind: 'life', act: 'craft', phase: 'do', timer: 3, x: 1, y: 1, thing: 'rocket' };
    const back = deserialize(JSON.stringify(raw))!;
    expect(back.bonds.map((x) => [x.a, x.b])).toEqual([[a.id, b.id], [a.id, c.id]]);
    expect(back.bonds[1]).toMatchObject({ warmth: 0, met: 0, tale: [] });
    expect(back.bonds[1]!.told ?? back.bonds[1]!.love).toBeUndefined();
    expect(back).toMatchObject({ vigil: null, script: [] });
    expect(back.settlers.map((s) => s.task.kind).slice(0, 2)).toEqual(['idle', 'idle']);
  });
});
