import { beforeAll, describe, expect, it } from 'vitest';
import { SKILL_IDS } from '../src/sim/catalog';
import { SPECIALITY_IDS, hamletPlots } from '../src/sim/history';
import { population } from '../src/sim/ranks';
import { SITE_KINDS, localDaughter, realmPopulation, settlementById } from '../src/sim/realm';
import { deserialize, serialize } from '../src/sim/save';
import { DAY_LENGTH } from '../src/sim/seasons';
import { ADULT_AGE, addIdeas, createGame, needsBelief, needsDirection, needsName, pet, proposeQuest, sanctuary, step, teach } from '../src/sim/sim';
import { TOWNS_KEPT, TOWN_FACES, comeHome, enterTown, homeName, homeOf, leaveTown, packTown, townLine } from '../src/sim/towns';
import type { GameEvent, GameState, Settlement, Settler, SiteKind, Speciality } from '../src/sim/types';

/** Coarse steps, as in the other tests of rules. */
function play(state: GameState, seconds: number, events: GameEvent[] = []): GameEvent[] {
  for (let t = 0; t < seconds; t += 0.2) step(state, 0.2, events);
  return events;
}

/** A people who know everything of the first ages, on their sixtieth day. */
function people(seed = 11, n = 24): GameState {
  const state = createGame(seed);
  state.known.push(...SKILL_IDS);
  const model = state.settlers[0] as Settler;
  while (state.settlers.length < n) state.settlers.push({ ...structuredClone(model), id: state.nextId++, name: `Colon ${state.nextId}`, partner: null, parents: null });
  state.settlers.forEach((s, i) => Object.assign(s, { age: ADULT_AGE + 20 + i, hunger: 90, mood: 80 }));
  state.stock = { food: 400, wood: 120, stone: 120 };
  state.people = { name: 'Le Peuple des Joncs', rank: 3, by: 'game' };
  state.time = 60 * DAY_LENGTH;
  return state;
}

/** A daughter on the first free land of that kind. */
function daughter(state: GameState, kind: SiteKind, more: Partial<Settlement> = {}): Settlement {
  const { realm } = state;
  const site = realm.sites.find((s) => s.kind === kind && s.id !== realm.home && !realm.settlements.some((d) => d.site === s.id))!;
  const speciality: Speciality = SPECIALITY_IDS[realm.settlements.length % SPECIALITY_IDS.length]!;
  const d: Settlement = { id: realm.nextId++, site: site.id, name: `Val ${realm.nextId}`, desc: '', by: 'game', founded: 40 * DAY_LENGTH, founders: ['Lise', 'Marin', 'Colin'], parent: 0, pop: 26.4, speciality, rank: 2, overseas: false, lastTrade: 0, trades: 0, lastDeparture: 0, ...more };
  realm.settlements.push(d);
  return d;
}

const visit = (home: GameState, d: Settlement): GameState => enterTown(home, d.id)!;

describe('a daughter village one walks into', () => {
  it('has what the realm says of it, on every kind of land', () => {
    const home = people();
    for (const kind of SITE_KINDS) {
      const d = daughter(home, kind);
      const town = visit(home, d);
      expect(town.town).toMatchObject({ id: d.id, kind });
      expect(population(town)).toBe(Math.floor(d.pop));
      expect(town.rank).toBe(d.rank);
      expect(town.time).toBe(home.time);
      expect(town.people?.name).toBe(d.name);
      // Real people under real roofs: families, trades, and something to do.
      expect(town.settlers.length).toBeGreaterThan(18);
      expect(town.settlers.length).toBeLessThanOrEqual(26);
      expect(town.buildings.filter((b) => b.progress >= 1).length).toBeGreaterThan(6);
      expect(town.settlers.some((s) => s.partner !== null)).toBe(true);
      expect(town.settlers.some((s) => s.craft)).toBe(true);
      expect(new Set(town.settlers.map((s) => s.id)).size).toBe(town.settlers.length);
      for (const b of town.buildings) expect(town.tiles[b.y * town.w + b.x]!.terrain, kind).not.toBe('water');
      // The first lines of its journal are those of its first evening.
      expect(town.log.length).toBeGreaterThan(3);
      // And life goes on there without a hitch.
      play(town, 60);
      expect(town.settlers.every((s) => Number.isFinite(s.x) && Number.isFinite(s.hunger))).toBe(true);
    }
  });

  it('shows at most thirty faces, and counts the others', () => {
    const home = people();
    const d = daughter(home, 'river', { pop: 4210.7, rank: 6 });
    const town = visit(home, d);
    expect(town.settlers.length).toBeLessThanOrEqual(TOWN_FACES);
    expect(population(town)).toBe(4210);
    expect(town.crowd).toBe(4210 - town.settlers.length);
  });

  it('is the same village whoever looks at it first, and nothing when there is none', () => {
    const [a, b] = [people(), people()];
    const [da, db] = [daughter(a, 'forest'), daughter(b, 'forest')];
    expect(serialize(visit(a, da))).toBe(serialize(visit(b, db)));
    expect(enterTown(a, 987)).toBeNull();
  });

  it('is told apart from the first village in what the mind is asked', () => {
    const home = people();
    const d = daughter(home, 'hills');
    const town = visit(home, d);
    expect(homeOf(town)).toBe(home);
    expect(homeOf(home)).toBe(home);
    expect(homeName(town)).toBe('Le Peuple des Joncs');
    expect(townLine(town)).toContain(d.name);
    expect(townLine(town)).toContain('Peuple des Joncs');
    expect(townLine(home)).toBe('');
    // The whole people is as many, wherever it is counted from.
    expect(realmPopulation(town)).toBe(realmPopulation(home));
  });
});

describe('one people, whichever village is on screen', () => {
  it('shares what it knows and its inspiration, and earns nothing twice', () => {
    const home = people();
    home.known = home.known.filter((id) => id !== 'art');
    home.inspiration = 195;
    const town = visit(home, daughter(home, 'coast'));
    expect(town.known).toBe(home.known);
    // Neither thoughts nor inspiration come from the daughters.
    const ideas = home.ideas;
    addIdeas(town, 500, []);
    expect(home.ideas).toBe(ideas);
    pet(town, town.settlers[0]!.id, []);
    play(town, 20);
    expect(home.inspiration).toBe(195);
    // A lesson given there is learnt everywhere, and paid once.
    expect(teach(town, 'art', []).ok).toBe(true);
    expect(home.known).toContain('art');
    expect(home.inspiration).toBeLessThan(20);
  });

  it('leaves the great choices to the first village', () => {
    const home = people();
    const town = visit(home, daughter(home, 'plain', { rank: 4, pop: 300 }));
    expect(sanctuary(town)).toBeTruthy();
    expect([needsBelief(town), needsName(town), needsDirection(town)]).toEqual([false, false, false]);
    expect(localDaughter(town)).toBeNull();
    expect(town.realm).toBe(home.realm);
  });

  it('never changes what happens at home', () => {
    const [seen, unseen] = [people(5), people(5)];
    const d = daughter(seen, 'river');
    daughter(unseen, 'river');
    const town = visit(seen, d);
    for (let t = 0; t < 40; t += 0.2) {
      step(seen, 0.2, []);
      step(town, 0.2, []);
      step(unseen, 0.2, []);
    }
    leaveTown(seen, town);
    delete seen.towns;
    expect(serialize(seen)).toBe(serialize(unseen));
  });

  it('grows with its settlement, and hears the news', () => {
    const home = people();
    home.known = home.known.filter((id) => id !== 'art');
    const d = daughter(home, 'coast');
    const town = visit(home, d);
    d.pop = 61;
    d.rank = 3;
    home.known.push('art');
    const events = play(town, 4);
    expect(town.rank).toBe(3);
    expect(events.some((e) => e.type === 'rank')).toBe(true);
    expect(population(town)).toBe(61);
    expect(town.log.some((e) => e.what === 'find' && e.text.includes('Peuple des Joncs'))).toBe(true);
  });

  it('spares it hunger and calamities', () => {
    const home = people();
    const town = visit(home, daughter(home, 'hills'));
    town.stock.food = 0;
    const names = town.settlers.map((s) => s.name);
    play(town, 2 * DAY_LENGTH);
    expect(town.doom.fallen).toBeFalsy();
    expect(town.doom.calamity).toBeNull();
    const buried = town.ancestors.map((a) => a.name);
    for (const n of names) expect(town.settlers.some((s) => s.name === n) || buried.includes(n)).toBe(true);
  });
});

describe('a village one comes back to', () => {
  let home: GameState;
  let d: Settlement;
  let town: GameState;
  beforeAll(() => {
    home = people();
    d = daughter(home, 'river');
    town = visit(home, d);
    play(town, 30);
    home.time = town.time;
  });

  it('is found as it was left, through a file', () => {
    const names = town.settlers.map((s) => s.name);
    const roofs = town.buildings.length;
    leaveTown(home, town);
    const loaded = deserialize(serialize(home))!;
    expect(Object.keys(loaded.towns ?? {})).toEqual([String(d.id)]);
    const again = enterTown(loaded, d.id)!;
    expect(again.settlers.map((s) => s.name)).toEqual(names);
    expect(again.buildings.length).toBe(roofs);
    expect(again.town!.left).toBeCloseTo(town.time, 1);
    // What belongs to everyone is not written twice.
    const kept = JSON.stringify(packTown(again));
    for (const key of ['"known"', '"realm"', '"chronicle"', '"inspiration"']) expect(kept).not.toContain(key);
    expect(kept.length).toBeLessThan(90_000);
  });

  it('has lived on in the meantime', () => {
    const loaded = deserialize(serialize(home))!;
    const before = enterTown(loaded, d.id)!;
    const ages = new Map(before.settlers.map((s) => [s.id, s.age]));
    leaveTown(loaded, before);
    loaded.time += 9 * DAY_LENGTH;
    settlementById(loaded, d.id)!.pop = 33;
    const after = enterTown(loaded, d.id)!;
    expect(after.time).toBe(loaded.time);
    expect(population(after)).toBe(33);
    const kept = after.settlers.filter((s) => ages.has(s.id));
    expect(kept.length).toBeGreaterThan(12);
    for (const s of kept) expect(s.age - ages.get(s.id)!).toBeGreaterThan(8.5 * DAY_LENGTH);
  });

  it('is drawn anew rather than believed when the file makes no sense', () => {
    for (const junk of [{}, { land: 'zz' }, { land: 7, settlers: 'no' }, { ...(packTown(town) as object), settlers: [null, 3, { id: 'x' }] }, { ...(packTown(town) as object), time: 1e12 }]) {
      const loaded = deserialize(serialize(home))!;
      loaded.towns = { [d.id]: junk };
      const again = enterTown(loaded, d.id)!;
      expect(again.settlers.length).toBeGreaterThan(10);
      play(again, 5);
    }
    // Neither a list, nor a village that no longer exists.
    for (const towns of [[1, 2], 'x', { 999: {} }]) expect(deserialize(JSON.stringify({ ...JSON.parse(serialize(home)), towns }))!.towns).toBeUndefined();
  });

  it('keeps so many of them, and forgets the one not seen for longest', () => {
    const world = people();
    const first = daughter(world, 'plain');
    leaveTown(world, visit(world, first));
    const [kept] = Object.values(world.towns!);
    for (let i = 1; i <= TOWNS_KEPT; i++) world.towns![5000 + i] = { ...(kept as object), town: { left: world.time + i } };
    const last = daughter(world, 'forest');
    world.time += 5;
    visit(world, last);
    expect(Object.keys(world.towns!)).toHaveLength(TOWNS_KEPT);
    expect(world.towns![first.id]).toBeUndefined();
    expect(world.towns![last.id]).toBeDefined();
  });
});

describe('those who left the first village', () => {
  /** The hamlet of the home island, founded by people one knows. */
  function hamlet(): { home: GameState; d: Settlement; left: Settler[] } {
    const home = people(11, 30);
    home.time = 0;
    const before = [...home.settlers];
    expect(proposeQuest(home, { kind: 'colony', name: 'Port-Lilas', desc: 'Un hameau de pêcheurs.', effect: 'carry', speciality: 'fishers', by: 'llm' })).toBe(true);
    addIdeas(home, 1e6, []);
    for (let i = 0; i < 40 && !localDaughter(home); i++) step(home, 0.2, []);
    return { home, d: localDaughter(home)!, left: before.filter((s) => !home.settlers.includes(s)) };
  }

  it('are found again where they settled', () => {
    const { home, d, left } = hamlet();
    expect(left.length).toBeGreaterThan(1);
    // They wait in the file as they were on the morning they left.
    const loaded = deserialize(serialize(home))!;
    loaded.time += DAY_LENGTH / 2;
    const town = enterTown(loaded, d.id)!;
    for (const s of left) {
      const there = town.settlers.find((x) => x.id === s.id);
      expect(there).toMatchObject({ name: s.name, look: s.look, trait: s.trait });
      expect(there!.age).toBeGreaterThan(s.age);
      expect(there!.diary.some((m) => m.text.includes('Port-Lilas'))).toBe(true);
    }
    expect(localDaughter(loaded)!.folk).toBeUndefined();
  });

  it('live on the ground of the first village, their roofs where it sees them stand', () => {
    const { home, d } = hamlet();
    d.pop = 14;
    home.time += 12 * DAY_LENGTH;
    const town = visit(home, d);
    expect(town.camp).toEqual({ x: d.local!.x, y: d.local!.y });
    expect(town.tiles.map((t) => t.terrain)).toEqual(home.tiles.map((t) => t.terrain));
    const plots = [...hamletPlots(home, { ...d, pop: 60 }).homes, ...hamletPlots(home, { ...d, pop: 60 }).fields];
    const roofs = town.buildings.filter((b) => b.kind !== 'campfire');
    expect(roofs.length).toBeGreaterThan(3);
    for (const b of roofs) expect(plots.some((p) => p.x === b.x && p.y === b.y), `${b.kind} ${b.x},${b.y}`).toBe(true);
    // The first village keeps its trees: what is cut over there is cut over there.
    play(town, 30);
    expect(homeOf(town)).toBe(home);
  });

  it('come back with their faces when the two villages become one', () => {
    const { home, d, left } = hamlet();
    const n = home.settlers.length;
    const back = comeHome(home, d);
    expect(back).toBe(left.length);
    expect(home.settlers.length).toBe(n + left.length);
    for (const s of left) expect(home.settlers.some((x) => x.id === s.id && x.name === s.name)).toBe(true);
    expect(home.towns?.[d.id]).toBeUndefined();
  });
});
