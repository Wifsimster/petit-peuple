import { describe, expect, it } from 'vitest';
import { simulateLong } from '../scripts/pacing';
import { LIFT, arrange, type Bubble } from '../src/render/bubbles';
import { hidden, vantage } from '../src/render/lookout';
import { unite } from '../src/sim/bonds';
import { DAY_LENGTH } from '../src/sim/seasons';
import type { Mood } from '../src/sim/talk';
import { ADULT_AGE, createGame, litFire, step } from '../src/sim/sim';
import type { GameState, Settler } from '../src/sim/types';
import { tileAt } from '../src/sim/world';
import { homesOf, signOf } from '../src/ui/roster';
import { captionOf, choose, freshness, goesOn, shotsOf, type Shot } from '../src/ui/stroll';

function people(n: number, seed = 5): GameState {
  const state = createGame(seed);
  const model = state.settlers[0] as Settler;
  while (state.settlers.length < n) state.settlers.push({ ...structuredClone(model), id: state.nextId++, name: `Voisin ${state.nextId}`, partner: null, parents: null });
  for (const s of state.settlers) Object.assign(s, { age: ADULT_AGE + 100, partner: null, task: { kind: 'idle', until: 0 } });
  return state;
}

/** A village that has lived for three hours. */
let lived: GameState | null = null;
function village(): GameState {
  if (!lived) simulateLong(3, 3, 'attentive', (_, state) => (lived = structuredClone(state)));
  return structuredClone(lived as unknown as GameState);
}

describe('the list of everyone', () => {
  it('goes home by home, each person once', () => {
    const state = people(7);
    const [a, b, child, grown, love, c, d] = state.settlers as [Settler, Settler, Settler, Settler, Settler, Settler, Settler];
    unite(state, a, b, []);
    Object.assign(child, { age: 10, parents: [a.id, b.id] });
    grown.parents = [a.id, b.id];
    unite(state, grown, love, []);
    const homes = homesOf(state);
    expect(homes.map((h) => h.members.map((m) => m.id))).toEqual([[a.id, b.id, child.id], [grown.id, love.id], [c.id, d.id]]);
    expect(homes[0]!.title).toBe(`Chez ${a.name} et ${b.name}`);
    expect(homes[2]!.title).toBe('Sans attache');
  });

  it('forgets nobody in a village that has lived', () => {
    const state = village();
    const listed = homesOf(state).flatMap((h) => h.members.map((m) => m.id));
    expect(listed.sort((x, y) => x - y)).toEqual(state.settlers.map((s) => s.id).sort((x, y) => x - y));
  });

  it('points at trouble before joys', () => {
    const state = people(2);
    const s = state.settlers[0] as Settler;
    Object.assign(s, { sick: 0, hunger: 90, cold: false, mood: 80 });
    expect(signOf(state, s)).toBeNull();
    s.mood = 10;
    expect(signOf(state, s)!.why).toBe('Le cœur gros');
    s.sick = 30;
    expect(signOf(state, s)!.why).toBe('De la fièvre');
  });
});

describe('what the eye strolls to', () => {
  const talk = (a: Settler, b: Settler, mood: Mood): void => {
    for (const [s, o] of [[a, b], [b, a]] as const) s.task = { kind: 'life', act: 'chat', phase: 'do', timer: 99, x: s.x, y: s.y, other: o.id, mood };
  };

  it('is one scene for two people who talk', () => {
    const state = people(4);
    const [a, b, , d] = state.settlers as [Settler, Settler, Settler, Settler];
    talk(a, b, 'quarrel');
    const shots = shotsOf(state);
    expect(shots.filter((s) => s.act === 'chat:quarrel')).toHaveLength(1);
    expect(shots.find((s) => s.act === 'chat:quarrel')!.who.sort()).toEqual([a.id, b.id].sort());
    expect(shots.some((s) => s.who.includes(d.id))).toBe(true);
    // A quarrel is worth more than someone who rests.
    expect(shots.find((s) => s.act === 'chat:quarrel')!.weight).toBeGreaterThan(shots.find((s) => s.who[0] === d.id)!.weight);
  });

  it('goes on until they are done', () => {
    const state = people(2);
    const [a, b] = state.settlers as [Settler, Settler];
    talk(a, b, 'chat');
    const shot = shotsOf(state).find((s) => s.kind === 'people')!;
    expect(goesOn(state, shot)).toBe(true);
    talk(a, b, 'quarrel');
    expect(goesOn(state, shot)).toBe(false);
  });

  it('says what both are at, and what there is between them', () => {
    const state = people(2);
    const [a, b] = state.settlers as [Settler, Settler];
    talk(a, b, 'chat');
    const shot = shotsOf(state).find((s) => s.kind === 'people')!;
    const caption = captionOf(state, shot, 0);
    expect(caption.title).toContain(' et ');
    expect(caption.text).toBe('Bavardent');
    expect(caption.aside).toBe('Leur toute première conversation');
    unite(state, a, b, []);
    expect(captionOf(state, shot, 0).aside).not.toBe('Leur toute première conversation');
  });

  it('prefers another face and another gesture to what was just seen', () => {
    const shot: Shot = { kind: 'people', who: [1], act: 'craft', weight: 5, zoom: 3 };
    const never = freshness(shot, { people: new Map(), acts: [] });
    const justSeen = freshness(shot, { people: new Map([[1, 1]]), acts: ['chat:chat'] });
    const sameGesture = freshness(shot, { people: new Map(), acts: ['craft'] });
    expect(justSeen).toBeLessThan(never / 4);
    expect(sameGesture).toBeLessThan(never / 2);
    // The village as a whole comes back now and then, never twice in a row.
    const village: Shot = { kind: 'village', who: [], act: 'village', weight: 1, zoom: 1 };
    expect(freshness(village, { people: new Map(), acts: ['village'] })).toBe(0);
    expect(freshness(village, { people: new Map(), acts: ['village', 'a', 'b', 'c', 'd', 'e', 'f', 'g'] })).toBeGreaterThan(2);
  });

  it('shows nearly everyone within an evening, and changes nothing in their world', () => {
    const state = village();
    const twin = structuredClone(state);
    const seen = new Set<number>();
    const kinds = new Set<string>();
    const memory = { people: new Map<number, number>(), acts: [] as string[] };
    let at = 7;
    const chance = (): number => (at = (at * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < DAY_LENGTH * 2; i++) {
      for (let k = 0; k < 15; k++) {
        step(state, 1 / 15, []);
        step(twin, 1 / 15, []);
      }
      if (i % 14) continue;
      const shot = choose(shotsOf(state), memory, chance)!;
      const { title, text } = captionOf(state, shot, i);
      expect(title && text).toBeTruthy();
      expect(`${title} ${text}`).not.toMatch(/undefined|NaN/);
      for (const [id, n] of memory.people) memory.people.set(id, n + 1);
      for (const id of shot.who) {
        seen.add(id);
        memory.people.set(id, 0);
      }
      kinds.add(shot.act.split(':')[0]!);
      memory.acts = [...memory.acts, shot.act].slice(-12);
    }
    expect(state).toEqual(twin);
    expect(seen.size).toBeGreaterThan(state.settlers.length * 0.8);
    expect(kinds.size).toBeGreaterThan(5);
  });

  it('still has somewhere to look when everyone sleeps, or nobody is left', () => {
    const state = people(3);
    for (const s of state.settlers) s.task = { kind: 'sleep' } as Settler['task'];
    const shots = shotsOf(state);
    expect(new Set(shots.map((s) => s.act))).toEqual(new Set(['village', 'sleep']));
    const next = choose(shots, { people: new Map(), acts: ['village'] }, () => 0.5)!;
    expect(next.act).toBe('sleep');
    expect(captionOf(state, next, 0).text).toBeTruthy();
    expect(choose([], { people: new Map(), acts: [] }, () => 0.5)).toBeNull();
  });

  it('gathers around the fire for the evening', () => {
    const state = people(3);
    for (const s of state.settlers) s.task = { kind: 'life', act: 'vigil', phase: 'do', timer: 99, x: s.x, y: s.y };
    const fire = litFire(state) ?? state.buildings.find((b) => b.kind === 'campfire');
    if (!fire) state.buildings.push({ id: state.nextId++, kind: 'campfire', x: state.camp.x, y: state.camp.y, progress: 1, fuel: 999, growth: 0 });
    else Object.assign(fire, { progress: 1, fuel: 999 });
    state.vigil = { kind: 'tale', who: state.settlers[0]!.id, until: state.time + 60, about: 'la grande chasse' };
    const best = shotsOf(state).reduce((x, y) => (y.weight > x.weight ? y : x));
    expect(best.kind).toBe('fire');
    expect(captionOf(state, best, 0).text).toBe(`${state.settlers[0]!.name} raconte la grande chasse`);
    state.vigil = { ...state.vigil, kind: 'dance' };
    expect(goesOn(state, best)).toBe(false);
  });
});

describe('what everyone says at once', () => {
  const at = (x: number, foot: number): Bubble => ({ x, foot, w: 120, h: 31 });
  it('leaves each bubble where it is when there is room', () => {
    expect(arrange([at(100, 100), at(300, 100), at(100, 200)])).toEqual([0, 0, 0]);
  });
  it('stands one over the other rather than on top of it, the first one undisturbed', () => {
    const [a, b] = arrange([at(100, 100), at(130, 104)]) as [number, number];
    expect(a).toBe(0);
    expect(104 - b).toBeLessThan(100 - 31);
  });
  it('keeps quiet those who could not be read, in a crowd', () => {
    const lifts = arrange(Array.from({ length: 9 }, (_, k) => at(100 + k * 6, 100)));
    expect(lifts[0]).toBe(0);
    expect(lifts.filter((l) => l === null).length).toBeGreaterThan(4);
    for (const l of lifts) expect(l ?? 0).toBeLessThanOrEqual(LIFT);
  });
  it('says nothing behind the top bar, nor for someone off the picture, and takes no room for them', () => {
    expect(arrange([at(100, 80), at(300, 200)], 56)).toEqual([null, 0]);
    expect(arrange([at(100, 100), at(110, 100)], 56)).toEqual([0, null]);
    expect(arrange([{ ...at(100, 100), away: true }, at(110, 100)])).toEqual([null, 0]);
  });
});

describe('where to stand to see someone', () => {
  /** An island without anything that stands around the camp. */
  const bare = (): GameState => {
    const state = createGame(5);
    state.buildings = [];
    for (let y = -6; y <= 6; y++) {
      for (let x = -6; x <= 6; x++) {
        const t = tileAt(state, state.camp.x + x, state.camp.y + y);
        if (t) Object.assign(t, { node: null, building: null });
      }
    }
    return state;
  };
  const house = (state: GameState, x: number, y: number): void => void state.buildings.push({ id: state.nextId++, kind: 'hut', x, y, progress: 1, fuel: 0, growth: 0 });

  it('stays where it is when nothing stands in the way', () => {
    const state = bare();
    const { x, y } = state.camp;
    expect(hidden(state, x, y, 1)).toBe(0);
    expect(vantage(state, x, y, 1)).toEqual({ yaw: 1, tilt: 0 });
  });

  it('walks around a house', () => {
    const state = bare();
    const { x, y } = state.camp;
    house(state, x, y + 1);
    // The eye at yaw 0 looks from the south, through the house.
    expect(hidden(state, x, y, 0)).toBeGreaterThan(0.7);
    expect(hidden(state, x, y, Math.PI)).toBe(0);
    const { yaw, tilt } = vantage(state, x, y, 0);
    expect(hidden(state, x, y, yaw, tilt)).toBeLessThan(0.1);
  });

  it('rises when they are surrounded', () => {
    const state = bare();
    const { x, y } = state.camp;
    for (let k = 0; k < 8; k++) house(state, x + 1.9 * Math.sin((k * Math.PI) / 4), y + 1.9 * Math.cos((k * Math.PI) / 4));
    expect(vantage(state, x, y, 0).tilt).toBeGreaterThan(0);
  });

  it('would rather see a face than a back', () => {
    const state = bare();
    const { x, y } = state.camp;
    const { yaw } = vantage(state, x, y, 0, { face: Math.PI * 0.75, side: 'front' });
    expect(Math.cos(yaw - Math.PI * 0.75)).toBeGreaterThan(0.6);
    const back = vantage(state, x, y, 0, { face: Math.PI * 0.75, side: 'back' });
    expect(Math.cos(back.yaw - Math.PI * 0.75)).toBeLessThan(-0.6);
  });
});
