import { describe, expect, it } from 'vitest';
import { simulateLong } from '../scripts/pacing';
import { SKILL_IDS } from '../src/sim/catalog';
import { COLONY_FLOOR, COLONY_PROVISIONS, TRADE_DAY_MAX, colonyReady, foundColony, foundingBlock, pioneerUrge } from '../src/sim/history';
import {
  BOROUGH,
  CITY,
  COUNCIL_WAIT,
  KNOWN_FACES,
  LAST_RANK,
  PIONEER_FACT,
  POP_MAX,
  RANKS,
  RANK_PEOPLE_NAMES,
  TOWN,
  VILLAGE,
  crowdGrowth,
  deservedRank,
  extraBeds,
  formatPop,
  growthQuality,
  missingNeeds,
  needLabel,
  popCap,
  population,
  rankPrayer,
  tickRanks,
  type Need,
} from '../src/sim/ranks';
import { crossroads } from '../src/llm/mind';
import {
  BLESSED_PACE,
  BLESSED_SIZE,
  BLESS_COST,
  CHART,
  FALLBACK_PLACES,
  HARBOUR_SIGHT,
  HOME_SCALE,
  HOME_SIGHT,
  INCIDENTS,
  LAND,
  HOME_AT,
  REINFORCE_BELOW,
  SCOUT_CREDIT,
  SCOUT_SITE_CREDIT,
  SETTLEMENT_SIGHT,
  SITES,
  SITE_KINDS,
  charted,
  homeScouts,
  knownShare,
  knownSites,
  reveal,
  scoutAt,
  scoutGap,
  scoutGoal,
  sendScouts,
  tellSites,
  wanderers,
  worldLine,
  addSettlement,
  bless,
  blessable,
  chooseTarget,
  convoyPhase,
  crowded,
  daughterCap,
  fallbackPlace,
  homeParty,
  localDaughter,
  makeRealm,
  namePlace,
  partyAt,
  pendingPlaces,
  pioneerPrayers,
  realmLines,
  realmPopulation,
  relief,
  sendParty,
  siteOf,
  steer,
  steerInstinct,
  tickRealm,
  travelTime,
} from '../src/sim/realm';
import { deserialize, fastForward, serialize } from '../src/sim/save';
import { DAY_LENGTH, SEASON_LENGTH } from '../src/sim/seasons';
import { ADULT_AGE, createGame, nameFallback, nameRank, needsName, step, stockCap } from '../src/sim/sim';
import type { GameEvent, GameState, MonumentShape, Settler, SiteKind, Speciality } from '../src/sim/types';

/** Coarse steps, like the catch-up after an absence. */
function play(state: GameState, seconds: number, events: GameEvent[] = []): GameEvent[] {
  for (let t = 0; t < seconds; t += 0.2) step(state, 0.2, events);
  return events;
}

/**
 * A people who write, with a full store: `n` grown-ups in good health, on the first morning of spring.
 * They know the whole world, unless `fog` leaves it under the clouds as on the first day.
 */
function town(n = 34, seed = 11, fog = false): GameState {
  const state = createGame(seed);
  if (!fog) reveal(state, 0.5, 0.5, 1);
  state.known.push(...SKILL_IDS);
  const model = state.settlers[0] as Settler;
  while (state.settlers.length < n) {
    const s = structuredClone(model);
    s.id = state.nextId++;
    s.name = `Colon ${s.id}`;
    s.partner = null;
    s.parents = null;
    state.settlers.push(s);
  }
  state.settlers.forEach((s, i) => {
    s.age = ADULT_AGE + 20 + i;
    s.hunger = 90;
    s.mood = 80;
  });
  state.stock = { food: 400, wood: 120, stone: 120 };
  state.rank = deservedRank(state);
  return state;
}

const build = (state: GameState, shape: MonumentShape): void => {
  state.buildings.push({ id: state.nextId++, kind: 'monument', x: 1, y: 1, progress: 1, fuel: 0, growth: 0, monument: { name: `Édifice ${shape}`, desc: 'x', effect: 'mood', by: 'game', shape } });
};

const freeSite = (state: GameState, kind?: SiteKind): number =>
  state.realm.sites.find((s) => s.id > 0 && (!kind || s.kind === kind) && !state.realm.settlements.some((d) => d.site === s.id))!.id;

const daughter = (state: GameState, pop: number, kind?: SiteKind, speciality: Speciality = 'farmers'): ReturnType<typeof addSettlement> =>
  addSettlement(state, { site: freeSite(state, kind), name: `Fille ${state.realm.nextId}`, desc: '', by: 'game', founded: state.time - 3 * DAY_LENGTH, founders: [], parent: 0, pop, speciality, overseas: false });

/** Gives the state everything a need asks for. */
function fulfil(state: GameState, need: Need): void {
  if ('skill' in need) {
    if (!state.known.includes(need.skill)) state.known.push(need.skill);
  } else if ('shape' in need) build(state, need.shape);
  else {
    while (state.realm.settlements.length < need.daughters) daughter(state, 20);
    const wanted = need.rank ?? 0;
    state.realm.settlements.slice(0, need.ofRank ?? 0).forEach((d) => (d.rank = Math.max(d.rank, wanted)));
  }
}

describe('a headcount that stays readable', () => {
  it('formats hundreds, thousands and millions the French way, never rounding up past a threshold', () => {
    expect(formatPop(0)).toBe('0');
    expect(formatPop(24)).toBe('24');
    expect(formatPop(1240)).toBe('1 240');
    expect(formatPop(9999.9)).toBe('9 999');
    expect(formatPop(12_449)).toBe('12,4 k');
    expect(formatPop(39_999)).toBe('39,9 k');
    expect(formatPop(124_900)).toBe('124 k');
    expect(formatPop(999_999)).toBe('999 k');
    expect(formatPop(1_249_000)).toBe('1,2 M');
    expect(formatPop(19_999_999)).toBe('19,9 M');
    expect(formatPop(POP_MAX)).toBe('90,0 M');
    expect(formatPop(123_456_789)).toBe('123 M');
    expect(formatPop(NaN)).toBe('0');
    expect(formatPop(-5)).toBe('0');
  });
});

describe('the ladder of ranks', () => {
  it('is a closed list of nine steps, each larger than the last, with a fact and a source', () => {
    expect(RANKS.map((r) => r.name)).toEqual(['campement', 'tribu', 'hameau', 'village', 'bourg', 'ville', 'cité', 'métropole', 'mégalopole']);
    RANKS.forEach((r, i) => {
      if (i > 0) expect(r.pop, r.id).toBeGreaterThan(RANKS[i - 1]!.pop);
      expect(r.fact.length, r.id).toBeGreaterThan(60);
      expect(r.fact.length, r.id).toBeLessThan(330);
      expect(r.when.length, r.id).toBeGreaterThan(5);
      expect(r.rate, r.id).toBeGreaterThan(0);
      expect(r.sources.length, r.id).toBeGreaterThan(0);
      for (const source of r.sources) {
        expect(source.label.trim().length, r.id).toBeGreaterThan(3);
        expect(['http:', 'https:'], r.id).toContain(new URL(source.url).protocol);
      }
      for (const need of r.needs) expect(needLabel(need).length, r.id).toBeGreaterThan(3);
    });
    expect(new URL(PIONEER_FACT.sources[0].url).protocol).toBe('https:');
    expect(RANKS[LAST_RANK]!.pop).toBeLessThan(POP_MAX);
    expect(Number.isSafeInteger(POP_MAX * 40)).toBe(true);
    // The megalopolis is several cities grown together: it asks for cities among the daughters.
    expect(RANKS[LAST_RANK]!.needs).toContainEqual({ daughters: 10, ofRank: 3, rank: CITY });
    for (let r = BOROUGH; r <= LAST_RANK; r++) expect(RANK_PEOPLE_NAMES[r]!.length).toBeGreaterThanOrEqual(3);
  });

  it('is climbed one step at a time: people are not enough, each rank also asks for something', () => {
    const state = createGame(3);
    // No rank asks for writing; they write here so that their annals can be read at the end.
    state.known.push('writing');
    const events: GameEvent[] = [];
    expect(state.rank).toBe(0);
    for (let r = 1; r <= LAST_RANK; r++) {
      const def = RANKS[r]!;
      // The people are there, not what the rank asks for.
      state.crowd = Math.max(state.crowd, def.pop - state.settlers.length);
      expect(population(state)).toBeGreaterThanOrEqual(def.pop);
      events.length = 0;
      for (let i = 0; i < 5; i++) tickRanks(state, events);
      expect(state.rank, def.id).toBe(r - 1);
      expect(missingNeeds(state).length, def.id).toBe(def.needs.length - def.needs.filter((n) => 'skill' in n && state.known.includes(n.skill)).length);
      expect(popCap(state)).toBe(def.pop);
      // One thing missing is enough to wait.
      def.needs.slice(1).forEach((need) => fulfil(state, need));
      tickRanks(state, events);
      expect(state.rank, def.id).toBe(r - 1);
      def.needs.forEach((need) => fulfil(state, need));
      tickRanks(state, events);
      expect(state.rank, def.id).toBe(r);
      expect(events.filter((e) => e.type === 'rank')).toEqual([{ type: 'rank', rank: r, name: def.name }]);
      // The fact of the rank is told in the journal the day it is reached.
      expect(state.log.at(-1)!.text).toContain(def.fact);
      expect(state.log.at(-1)!.text).toContain(def.a);
    }
    expect(missingNeeds(state)).toEqual([]);
    expect(popCap(state)).toBe(POP_MAX);
    // Their annals remember every step they took from the borough on.
    expect(state.chronicle.filter((a) => a.kind === 'rank').length).toBe(LAST_RANK - VILLAGE);
    // Never a step down, whatever happens to the headcount.
    state.crowd = 0;
    tickRanks(state, events);
    expect(state.rank).toBe(LAST_RANK);
  });

  it('gives the people a reason to rename themselves at each rank beyond the village, and only then', () => {
    const state = town();
    expect(state.rank).toBe(VILLAGE);
    expect(nameRank(state)).toBe(4);
    nameFallback(state);
    expect(state.people!.rank).toBe(4);
    expect(needsName(state)).toBe(false);
    const seen = new Set([state.people!.name]);
    for (let r = BOROUGH; r <= LAST_RANK; r++) {
      state.rank = r;
      expect(nameRank(state)).toBe(4 + r - VILLAGE);
      expect(needsName(state)).toBe(true);
      nameFallback(state);
      expect(needsName(state)).toBe(false);
      expect(RANK_PEOPLE_NAMES[r]).toContain(state.people!.name);
      expect(seen.has(state.people!.name)).toBe(false);
      seen.add(state.people!.name);
    }
    // Before writing, the rank of the settlement changes nothing to the four early names.
    const early = createGame(4);
    early.known.push('protolanguage', 'speech');
    early.rank = 3;
    expect(nameRank(early)).toBe(2);
  });

  it('lets a council decide the building a full settlement is waiting for, when nobody thought of it', () => {
    const state = town();
    state.crowd = RANKS[BOROUGH]!.pop;
    const events: GameEvent[] = [];
    expect(rankPrayer(state)).toMatchObject({ id: 'rank_blocked' });
    expect(rankPrayer(state)!.hint).toContain('étal de marché');
    for (let i = 0; i < COUNCIL_WAIT - 1; i++) tickRanks(state, events);
    expect(state.works).toEqual([]);
    tickRanks(state, events);
    expect(state.works.map((w) => w.shape)).toEqual(['market']);
    expect(state.works[0]!.by).toBe('game');
    // Once it is planned, the council does not decide it twice.
    for (let i = 0; i < COUNCIL_WAIT * 2; i++) tickRanks(state, events);
    expect(state.works.length).toBe(1);
    expect(state.rank).toBe(VILLAGE);
    build(state, 'market');
    state.works.length = 0;
    tickRanks(state, events);
    expect(state.rank).toBe(BOROUGH);
    expect(rankPrayer(state)).toBeNull();
    expect(state.people === null || state.settlers.every((s) => s.mood >= 80)).toBe(true);
  });
});

describe('a population larger than the settlers on screen', () => {
  it('is exactly the visible settlers while the place is small, with or without writing', () => {
    const state = createGame(8);
    expect(population(state)).toBe(2);
    play(state, 120);
    expect(state.crowd).toBe(0);
    expect(population(state)).toBe(state.settlers.length);
    // A village grows beyond the faces on screen whether it writes or not.
    const noWriting = town();
    noWriting.known = noWriting.known.filter((id) => id !== 'writing');
    play(noWriting, 120);
    expect(noWriting.rank).toBeGreaterThanOrEqual(VILLAGE);
    expect(crowdGrowth(noWriting)).toBeGreaterThan(0);
  });

  it('grows beyond the visible cap once they write, as fast as the village does well', () => {
    const state = town();
    const visible = state.settlers.length;
    play(state, 300);
    expect(state.crowd).toBeGreaterThan(0.5);
    expect(state.settlers.length).toBeGreaterThanOrEqual(visible);
    expect(population(state)).toBe(state.settlers.length + Math.floor(state.crowd));
    // Hardship slows it down, it never reverses it.
    const good = growthQuality(state);
    const hard = structuredClone(state);
    hard.stock.food = 0;
    hard.settlers.forEach((s) => {
      s.mood = 5;
      s.sick = 60;
    });
    hard.time = SEASON_LENGTH * 3 + 40;
    expect(growthQuality(hard)).toBeLessThan(good / 4);
    expect(growthQuality(hard)).toBeGreaterThan(0);
    expect(crowdGrowth(hard)).toBeGreaterThan(0);
    expect(crowdGrowth(hard)).toBeLessThan(crowdGrowth(state));
    // What they invented to eat, keep and work better counts.
    const clever = structuredClone(state);
    clever.inventions.push({ name: 'Irrigation', desc: 'x', effect: 'food', by: 'game' }, { name: 'Bronze', desc: 'x', effect: 'work', by: 'game' });
    expect(growthQuality(clever)).toBeGreaterThan(growthQuality(state));
  });

  it('stops at the threshold of a rank whose needs are unmet, and never beyond what a number holds', () => {
    // Too few faces for pioneers to leave meanwhile.
    const state = town(28);
    state.crowd = RANKS[BOROUGH]!.pop - state.settlers.length - 1;
    // Less than the time their council takes to decide the missing building by itself.
    play(state, 400);
    expect(population(state)).toBe(RANKS[BOROUGH]!.pop);
    expect(state.rank).toBe(VILLAGE);
    expect(crowdGrowth(state)).toBe(0);
    const top = town();
    top.rank = LAST_RANK;
    top.crowd = POP_MAX - 5;
    play(top, 120);
    expect(top.crowd).toBeLessThanOrEqual(POP_MAX);
    expect(Number.isSafeInteger(population(top))).toBe(true);
    expect(deserialize(serialize(top))!.crowd).toBe(top.crowd);
  });

  it('never shrinks nor loses a face during an absence', () => {
    const state = town(26);
    state.crowd = 60;
    play(state, 30);
    let last = population(state);
    let crowd = state.crowd;
    const faces = state.settlers.length;
    for (let i = 0; i < 24; i++) {
      // Two days at a time, through a whole year and its winter.
      fastForward(state, 2 * DAY_LENGTH);
      expect(population(state)).toBeGreaterThanOrEqual(last);
      expect(state.crowd).toBeGreaterThanOrEqual(crowd);
      expect(state.settlers.length).toBeGreaterThanOrEqual(faces);
      last = population(state);
      crowd = state.crowd;
    }
    expect(state.crowd).toBeGreaterThan(60);
    expect(Number.isFinite(state.crowd)).toBe(true);
  });

  it('keeps building roofs as the rank rises, each standing for more people', () => {
    expect(extraBeds(VILLAGE)).toBe(0);
    expect(extraBeds(TOWN)).toBeGreaterThan(extraBeds(BOROUGH));
    expect(extraBeds(99)).toBe(extraBeds(LAST_RANK));
    expect(extraBeds(LAST_RANK)).toBeLessThanOrEqual(48);
  });
});

describe('the world beyond the island', () => {
  it('is an immense seeded map: well over a hundred sites of closed kinds on several lands, the home island among them', () => {
    const inHome = (s: { x: number; y: number }): boolean => s.x > 0.3 && s.x < 0.3 + HOME_SCALE && s.y > 0.3 && s.y < 0.3 + HOME_SCALE;
    for (const seed of [1, 2, 3, 77, 123456]) {
      const realm = makeRealm(seed);
      expect(realm.sites.length).toBeGreaterThanOrEqual(100);
      expect(realm.sites.length).toBeLessThanOrEqual(150);
      expect(realm.sites[0]).toMatchObject({ id: 0, kind: 'island', x: HOME_AT.x, y: HOME_AT.y });
      // The home region, the whole map of earlier versions, is only a part of it: its sites come first, most lie beyond.
      const near = realm.sites.filter(inHome);
      expect(near.length).toBeGreaterThanOrEqual(20);
      expect(near.length).toBeLessThanOrEqual(28);
      expect(near.map((s) => s.id)).toEqual(near.map((_, i) => i));
      // Lands in every corner of the world, and archipelagos in the open sea.
      for (const [qx, qy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        expect(realm.sites.filter((s) => !inHome(s) && s.x > 0.5 === !!qx && s.y > 0.5 === !!qy && s.kind !== 'island').length, `${seed} ${qx}${qy}`).toBeGreaterThanOrEqual(4);
      }
      expect(realm.sites.filter((s) => !inHome(s) && s.kind === 'island').length).toBeGreaterThanOrEqual(8);
      const height = relief(seed);
      // The home island lies in open water; land sites are on land.
      expect(height(HOME_AT.x, HOME_AT.y)).toBeLessThan(LAND);
      for (const kind of SITE_KINDS) expect(realm.sites.filter((s) => s.id > 0 && s.kind === kind).length, `${seed} ${kind}`).toBeGreaterThanOrEqual(kind === 'island' ? 1 : 2);
      realm.sites.forEach((s, i) => {
        expect(s.id).toBe(i);
        expect(SITE_KINDS).toContain(s.kind);
        expect(s.x).toBeGreaterThan(0);
        expect(s.x).toBeLessThan(1);
        expect(s.y).toBeGreaterThan(0);
        expect(s.y).toBeLessThan(1);
        for (const o of realm.sites) if (o !== s) expect(Math.hypot(o.x - s.x, o.y - s.y), `${seed}`).toBeGreaterThan(0.04);
        // Land sites stand on land, islands in the water (to the width of a shore).
        if (s.id > 0) expect(height(s.x, s.y) < LAND - 0.01 && s.kind !== 'island', `${seed} ${s.id}`).toBe(false);
      });
      // Enough places that can become cities for a megalopolis to be possible.
      expect(realm.sites.filter((s) => s.id > 0 && s.capacity >= CITY).length).toBeGreaterThanOrEqual(6);
      expect(makeRealm(seed)).toEqual(realm);
    }
    expect(makeRealm(1).sites).not.toEqual(makeRealm(2).sites);
  });

  it('never touches the dice of the village itself', () => {
    const a = town();
    const b = town();
    daughter(b, 500);
    daughter(b, 3000, 'coast');
    sendParty(b, 0, { site: freeSite(b), join: null, bySea: false }, { size: 12 });
    const rng = a.rng;
    for (let i = 0; i < 3000; i++) {
      a.time += 1;
      b.time += 1;
      tickRealm(a, []);
      tickRealm(b, []);
    }
    expect(a.rng).toBe(rng);
    expect(b.rng).toBe(rng);
    expect(b.realm.settlements.length).toBeGreaterThan(2);
  });
});

describe('pioneers', () => {
  /** A village with its hamlet already on the island: the next ones go out into the world. */
  const ready = (): GameState => {
    const state = town();
    addSettlement(state, { site: 0, name: 'Petite-Rive', desc: '', by: 'game', founded: -10 * DAY_LENGTH, founders: [], parent: 0, pop: 6, speciality: 'farmers', overseas: false, local: { x: 3, y: 3, route: [] } });
    return state;
  };

  it('form by themselves when the village is cramped, and only then', () => {
    const state = ready();
    expect(colonyReady(state)).toBe(true);
    expect(crowded(state)).toBe(false);
    expect(pioneerUrge(state)).toBe(false);
    state.crowd = 60;
    expect(crowded(state)).toBe(true);
    expect(pioneerUrge(state)).toBe(true);
    // Not twice in a row: the faces on screen get time to come back.
    const soon = structuredClone(state);
    soon.realm.lastDeparture = soon.time - DAY_LENGTH;
    expect(pioneerUrge(soon)).toBe(false);
    const few = structuredClone(state);
    few.settlers.length = 22;
    expect(pioneerUrge(few)).toBe(false);
    const hungry = structuredClone(state);
    hungry.stock.food = 20;
    expect(pioneerUrge(hungry)).toBe(false);
    // Left to itself the village decides it, then waits for its morning.
    state.time = DAY_LENGTH * 3.55;
    play(state, 12);
    expect(state.expedition).toEqual({ name: '', desc: '', by: 'game', speciality: null });
    expect(state.log.some((l) => l.text.includes('pionniers se préparent'))).toBe(true);
    expect(pioneerPrayers(state).map((p) => p.id)).toContain('pioneers_where');
    expect(state.prayers.map((p) => p.id)).toContain('pioneers_where');
  });

  it('leave for real: a few faces walk away, their families remember, and the village stays whole', () => {
    const state = ready();
    state.crowd = 100;
    const [a, b, c] = state.settlers as [Settler, Settler, Settler];
    a.partner = b.id;
    b.partner = a.id;
    c.parents = [state.settlers[10]!.id, state.settlers[11]!.id];
    state.expedition = { name: '', desc: '', by: 'game', speciality: null };
    const before = { pop: state.settlers.length, crowd: state.crowd, food: state.stock.food, wood: state.stock.wood, stone: state.stock.stone };
    // Every guard of a founding holds for pioneers too.
    const blocked = (change: (s: GameState) => void): string | null => {
      const copy = deserialize(serialize(state))!;
      change(copy);
      const faces = copy.settlers.length;
      const block = foundingBlock(copy);
      expect(foundColony(copy, [])).toBe(false);
      expect(copy.settlers.length).toBe(faces);
      expect(copy.realm.parties).toEqual([]);
      return block;
    };
    expect(blocked((s) => (s.away = true))).toBe('away');
    expect(blocked((s) => (s.time = SEASON_LENGTH * 3 + 5))).toBe('winter');
    expect(blocked((s) => (s.time = DAY_LENGTH * 0.8))).toBe('hour');
    expect(blocked((s) => (s.mourning = 60))).toBe('troubled');
    expect(blocked((s) => (s.stock.food = 40))).toBe('stores');
    expect(blocked((s) => s.settlers.splice(COLONY_FLOOR + 2))).toBe('people');

    const events: GameEvent[] = [];
    expect(foundColony(state, events)).toBe(true);
    const party = homeParty(state)!;
    expect(party).toMatchObject({ from: 0, join: null, name: '', blessed: false });
    expect(party.founders.length).toBeGreaterThanOrEqual(3);
    expect(party.founders.length).toBeLessThanOrEqual(4);
    expect(party.founders).toContain(a.name);
    expect(party.founders).toContain(b.name);
    // The faces left, a few of the unseen crowd followed, and the floors hold.
    expect(state.settlers.length).toBe(before.pop - party.founders.length);
    expect(state.settlers.length).toBeGreaterThanOrEqual(COLONY_FLOOR);
    expect(party.size).toBe(party.founders.length + Math.round(before.crowd * 0.05));
    expect(state.crowd).toBe(before.crowd - (party.size - party.founders.length));
    expect(state.stock.food).toBe(before.food - COLONY_PROVISIONS.food);
    expect(state.stock.wood).toBe(before.wood - COLONY_PROVISIONS.wood);
    expect(state.stock.stone).toBe(before.stone - COLONY_PROVISIONS.stone);
    expect(state.expedition).toBeNull();
    // A farewell the display can show, and memories for those who stay.
    const scene = events.find((e) => e.type === 'departure');
    expect(scene).toMatchObject({ type: 'departure', bySea: false });
    if (scene?.type === 'departure') {
      expect(scene.walkers.map((w) => w.name)).toEqual(party.founders);
      expect(scene.route.length).toBeGreaterThan(3);
      expect(scene.route[0]).toBe(state.camp.y * state.w + state.camp.x);
    }
    if (party.founders.includes(c.name)) {
      expect(state.settlers[10 - 0]!.memory.concat(state.settlers.flatMap((s) => s.memory)).some((m) => m.includes(c.name) && m.includes('pionnier'))).toBe(true);
    }
    expect(state.log.at(-1)!.text).toContain('quittent le village');
    expect(state.chronicle.at(-1)).toMatchObject({ kind: 'pioneers' });
    // No second departure while they are on the road, nor right after.
    expect(colonyReady(state)).toBe(false);
    expect(realmLines(state).join(' ')).toContain('en route');

    // The road: they are somewhere between the island and their goal, and arrive.
    const goal = siteOf(state, party.to);
    const half = (party.left + party.arrives) / 2;
    state.time = half;
    const at = partyAt(state, party);
    expect(at.f).toBeCloseTo(0.5, 5);
    expect(at.x).toBeCloseTo((HOME_AT.x + goal.x) / 2, 5);
    const names = [...party.founders];
    const size = party.size;
    play(state, party.arrives - state.time + DAY_LENGTH, events);
    expect(homeParty(state)).toBeNull();
    const founded = state.realm.settlements.at(-1)!;
    expect(founded).toMatchObject({ site: goal.id, parent: 0, founders: names, by: 'game' });
    expect(founded.local).toBeUndefined();
    expect(FALLBACK_PLACES[goal.kind]).toContain(founded.name);
    expect(founded.pop).toBeGreaterThanOrEqual(size);
    expect(events.some((e) => e.type === 'colony' && e.name === founded.name)).toBe(true);
    expect(state.chronicle.some((a) => a.kind === 'colony' && a.fact.includes(founded.name))).toBe(true);
    expect(state.log.some((l) => l.text.includes(`fondé ${founded.name}`))).toBe(true);
    // The whole thing travels in a save.
    expect(deserialize(serialize(state))!.realm).toEqual(state.realm);
  });

  it('are plain numbers once the home settlement is a town, even during an absence', () => {
    const state = ready();
    state.rank = TOWN;
    state.crowd = 5000;
    state.expedition = { name: 'Haut-Gué', desc: 'Un gué entre deux collines.', by: 'llm', speciality: 'artisans' };
    state.away = true;
    const faces = state.settlers.length;
    const events: GameEvent[] = [];
    expect(foundingBlock(state)).toBeNull();
    expect(foundColony(state, events)).toBe(true);
    expect(state.settlers.length).toBe(faces);
    expect(events.some((e) => e.type === 'departure')).toBe(false);
    const party = homeParty(state)!;
    expect(party).toMatchObject({ name: 'Haut-Gué', by: 'llm', speciality: 'artisans', founders: [] });
    expect(party.size).toBe(Math.round((5000 + faces) * 0.02));
    expect(state.crowd).toBe(5000 - party.size);
    state.time = party.arrives + 1;
    tickRealm(state, events);
    expect(state.realm.settlements.at(-1)).toMatchObject({ name: 'Haut-Gué', by: 'llm', speciality: 'artisans', desc: 'Un gué entre deux collines.' });
  });

  it('strengthen a frail young daughter before founding yet another place', () => {
    const state = ready();
    expect(chooseTarget(state, 0)).toMatchObject({ join: null });
    const frail = daughter(state, REINFORCE_BELOW - 4);
    expect(chooseTarget(state, 0)).toEqual({ site: frail.site, join: frail.id, bySea: false });
    // A place founded this very morning has not had time to struggle.
    frail.founded = state.time;
    expect(chooseTarget(state, 0)!.join).toBeNull();
    frail.founded = state.time - 3 * DAY_LENGTH;
    const party = sendParty(state, 0, chooseTarget(state, 0)!, { size: 9, founders: ['Ada'] });
    expect(party.name).toBe('');
    expect(pendingPlaces(state)).toEqual([]);
    // Nobody else is sent to the same place meanwhile.
    expect(chooseTarget(state, 0)!.join).toBeNull();
    const count = state.realm.settlements.length;
    state.time = party.arrives + 1;
    tickRealm(state, []);
    expect(state.realm.settlements.length).toBe(count);
    expect(Math.floor(frail.pop)).toBeGreaterThanOrEqual(REINFORCE_BELOW - 4 + 9);
    expect(state.log.at(-1)!.text).toContain(`rejoint ${frail.name}`);
    // With no free site left, the smallest settlement gets the newcomers.
    const full = ready();
    for (const s of full.realm.sites) if (s.id > 0) addSettlement(full, { site: s.id, name: `Lieu ${s.id}`, desc: '', by: 'game', founded: 0, founders: [], parent: 0, pop: 100 + s.id, speciality: 'farmers', overseas: false });
    const target = chooseTarget(full, 0)!;
    expect(target.join).not.toBeNull();
    expect(siteOf(full, target.site).kind).not.toBe('island');
  });

  it('meet gentle, bounded incidents on the road: a delay or a little luck, and everyone arrives', () => {
    const seen = new Set<string>();
    let sent = 0;
    const events: GameEvent[] = [];
    for (const seed of [11, 12, 13]) {
    const state = town(24, seed);
    let people = 0;
    for (let round = 0; round < 60; round++) {
      const target = chooseTarget(state, 0);
      if (!target || target.join !== null) break;
      const a = siteOf(state, 0);
      const b = siteOf(state, target.site);
      const party = sendParty(state, 0, target, { size: 15 + round });
      const plain = travelTime(a, b, target.bySea, false);
      expect(party.arrives - party.left).toBeCloseTo(plain, 5);
      sent++;
      people += party.size;
      const left = state.time;
      for (let guard = 0; homeParty(state) && guard < 20000; guard++) {
        state.time += 1;
        tickRealm(state, events);
      }
      expect(homeParty(state)).toBeNull();
      // Never more than half a day late, sometimes a little early.
      expect(state.time - left).toBeLessThanOrEqual(plain + 0.5 * DAY_LENGTH + 2);
      expect(state.time - left).toBeGreaterThanOrEqual(plain * 0.8 - 2);
      if (party.incident) seen.add(party.incident);
      expect(state.realm.settlements.at(-1)!.pop).toBeGreaterThanOrEqual(15 + round);
    }
    // Nobody was lost on the way.
    expect(state.realm.settlements.reduce((n, d) => n + Math.floor(d.pop), 0)).toBeGreaterThanOrEqual(people);
    }
    expect(sent).toBeGreaterThan(30);
    expect([...seen].sort()).toEqual(['crossing', 'omen', 'storm']);
    for (const kind of seen) expect(INCIDENTS[kind as keyof typeof INCIDENTS].delay).toBeLessThanOrEqual(0.5 * DAY_LENGTH);
    expect(events.filter((e) => e.type === 'incident').length).toBeGreaterThan(2);
    expect(events.filter((e) => e.type === 'incident').length).toBeLessThanOrEqual(sent);
  });

  it('go where the creator points: the best free site of that kind', () => {
    const state = ready();
    expect(steerInstinct('Allez vers les collines, là où la pierre est belle')).toBe('hills');
    expect(steerInstinct('Suivez le fleuve')).toBe('river');
    expect(steerInstinct('Installez-vous dans la grande forêt')).toBe('forest');
    expect(steerInstinct('Une île au large !')).toBe('island');
    expect(steerInstinct('La plaine est fertile')).toBe('plain');
    expect(steerInstinct('Le rivage vous attend')).toBe('coast');
    expect(steerInstinct('Bonjour mes petits')).toBeNull();
    for (const kind of ['hills', 'river', 'forest', 'plain', 'coast'] as const) {
      expect(steer(state, kind)).toBe(true);
      expect(state.realm.wish).toBe(kind);
      expect(siteOf(state, chooseTarget(state, 0, kind)!.site).kind).toBe(kind);
    }
    expect(state.log.at(-1)!.text).toContain('vers la côte');
    expect(steer(state, 'moon' as SiteKind)).toBe(false);
    // An island needs boats: without a pier they keep to what feet can reach.
    expect(siteOf(state, chooseTarget(state, 0, 'island')!.site).kind).not.toBe('island');
    build(state, 'pier');
    const sail = chooseTarget(state, 0, 'island')!;
    expect(siteOf(state, sail.site).kind).toBe('island');
    expect(sail.bySea).toBe(true);
    expect(travelTime({ x: 0, y: 0 }, { x: 0.5, y: 0 }, true, false)).toBeLessThan(travelTime({ x: 0, y: 0 }, { x: 0.5, y: 0 }, false, false));
    // The wish is used by the next departure, then forgotten.
    state.realm.wish = 'hills';
    state.expedition = { name: '', desc: '', by: 'game', speciality: null };
    expect(pioneerPrayers(state)).toEqual([]);
    expect(foundColony(state, [])).toBe(true);
    expect(siteOf(state, homeParty(state)!.to).kind).toBe('hills');
    expect(state.realm.wish).toBeNull();
    // Those who settle on hard land say so, for a while.
    state.time = homeParty(state)!.arrives + 1;
    tickRealm(state, []);
    expect(pioneerPrayers(state).map((p) => p.id)).toEqual(['pioneers_hard']);
    expect(pioneerPrayers(state)[0]!.text).toBe(SITES.hills.hard);
    state.time += 3 * DAY_LENGTH;
    expect(pioneerPrayers(state)).toEqual([]);
    // Before they write, there is nobody to point anywhere.
    expect(steer(createGame(2), 'coast')).toBe(false);
  });

  it('travel faster and settle stronger with the creator’s blessing', () => {
    const state = ready();
    const events: GameEvent[] = [];
    state.inspiration = 100;
    expect(blessable(state)).toBeNull();
    expect(bless(state, events)).toEqual({ ok: false, reason: 'nothing' });
    expect(state.inspiration).toBe(100);
    state.expedition = { name: '', desc: '', by: 'game', speciality: null };
    state.inspiration = BLESS_COST - 1;
    expect(bless(state, events)).toEqual({ ok: false, reason: 'inspiration', lacking: 1 });
    state.inspiration = 100;
    expect(bless(state, events)).toEqual({ ok: true, what: 'expedition' });
    expect(state.inspiration).toBe(100 - BLESS_COST);
    expect(state.expedition.blessed).toBe(true);
    expect(blessable(state)).toBeNull();
    expect(deserialize(serialize(state))!.expedition).toEqual(state.expedition);
    expect(foundColony(state, events)).toBe(true);
    const party = homeParty(state)!;
    expect(party.blessed).toBe(true);
    const plain = travelTime(siteOf(state, 0), siteOf(state, party.to), party.bySea, false);
    expect(party.arrives - party.left).toBeCloseTo(plain * BLESSED_PACE, 5);
    const size = party.size;
    state.time = party.arrives + 1;
    tickRealm(state, events);
    const founded = state.realm.settlements.at(-1)!;
    expect(Math.floor(founded.pop)).toBeGreaterThanOrEqual(Math.round(size * BLESSED_SIZE));
    expect(founded.blessed).toBe(true);
    // Pioneers already on the road hurry on; a place just founded takes heart; each only once.
    const other = sendParty(state, 0, chooseTarget(state, 0)!, { size: 10 });
    const remaining = other.arrives - state.time;
    expect(bless(state, events)).toEqual({ ok: true, what: 'party' });
    expect(other.arrives - state.time).toBeCloseTo(remaining * BLESSED_PACE, 5);
    expect(blessable(state)).toBeNull();
    const young = addSettlement(state, { site: freeSite(state), name: 'Jeune-Pousse', desc: '', by: 'game', founded: state.time, founders: [], parent: 0, pop: 10, speciality: 'farmers', overseas: false });
    state.inspiration = 100;
    expect(bless(state, events)).toEqual({ ok: true, what: 'settlement' });
    expect(young.pop).toBe(15);
    expect(blessable(state)).toBeNull();
  });

  it('find a name in the game’s own lists, never the same twice, unless someone named the place in time', () => {
    const state = ready();
    const names = new Set<string>();
    for (let i = 0; i < 45; i++) {
      const kind = SITE_KINDS[i % SITE_KINDS.length]!;
      const name = fallbackPlace(state, kind);
      expect(names.has(name), name).toBe(false);
      names.add(name);
      addSettlement(state, { site: 0, name, desc: '', by: 'game', founded: 0, founders: [], parent: 0, pop: 5, speciality: 'farmers', overseas: false });
    }
    const fresh = ready();
    const party = sendParty(fresh, 0, chooseTarget(fresh, 0)!, { size: 6 });
    expect(pendingPlaces(fresh)).toEqual([{ key: `party:${party.id}`, kind: siteOf(fresh, party.to).kind, speciality: SITES[siteOf(fresh, party.to).kind].speciality }]);
    expect(namePlace(fresh, `party:${party.id}`, 'Petite-Rive')).toBe(false);
    expect(namePlace(fresh, `party:${party.id}`, ' ')).toBe(false);
    expect(namePlace(fresh, 'party:999', 'Ailleurs')).toBe(false);
    expect(namePlace(fresh, `party:${party.id}`, '  Val\u0007 des   Lucioles… ', 'Un vallon.')).toBe(true);
    expect(party).toMatchObject({ name: 'Val des Lucioles', by: 'llm', desc: 'Un vallon.' });
    expect(namePlace(fresh, `party:${party.id}`, 'Autre-Nom')).toBe(false);
    expect(pendingPlaces(fresh)).toEqual([]);
    fresh.time = party.arrives + 1;
    tickRealm(fresh, []);
    expect(fresh.realm.settlements.at(-1)).toMatchObject({ name: 'Val des Lucioles', by: 'llm' });
  });
});

/** Lets the realm alone live through `seconds`: the village itself stands still. */
function drift(state: GameState, seconds: number, events: GameEvent[] = []): GameEvent[] {
  for (let i = 0; i < seconds; i++) {
    state.time += 1;
    tickRealm(state, events);
  }
  return events;
}

const told = (state: GameState, sign: string): string[] => state.log.filter((l) => l.text.startsWith(sign)).map((l) => l.text);

describe('the fog of the world', () => {
  it('hides everything beyond the island at first: no site is known, and pioneers have nowhere to go', () => {
    const state = town(24, 11, true);
    expect(state.realm.charted).toHaveLength(CHART * CHART);
    expect(knownSites(state)).toEqual([]);
    expect(state.realm.sites.filter((s) => s.known).map((s) => s.id)).toEqual([0]);
    expect(knownShare(state)).toBeLessThan(0.01);
    expect(charted(state, HOME_AT.x, HOME_AT.y)).toBe(true);
    expect(chooseTarget(state, 0)).toBeNull();
    for (const kind of SITE_KINDS) expect(chooseTarget(state, 0, kind)).toBeNull();
    expect(worldLine(state)).toContain('ne connaissent rien du monde');
    expect(crossroads(state)).toContain(worldLine(state));
    // While they neither know their island nor have a pier, they do not look further, however long it lasts.
    drift(state, 3 * DAY_LENGTH);
    expect(state.realm.sight).toBe(0);
    expect(knownSites(state)).toEqual([]);
    expect(state.realm.scouts).toEqual([]);
  });

  it('lifts around the home island once they know it, and further with a pier', () => {
    const state = town(24, 11, true);
    state.settlers.forEach((s) => ((s.dream = 'builder'), (s.trait = 'calm' as Settler['trait'])));
    const home = siteOf(state, 0);
    const within = (r: number): number[] => state.realm.sites.filter((s) => s.id > 0 && Math.hypot(s.x - home.x, s.y - home.y) <= r).map((s) => s.id);
    state.mapped = true;
    state.realm.lastScout = state.time + 1e6;
    drift(state, 10);
    expect(state.realm.sight).toBe(HOME_SIGHT);
    const seen = knownSites(state).map((s) => s.id);
    expect(seen.length).toBeGreaterThan(0);
    // Everything within sight is known; nothing much further is (the fog is a grid: a cell of slack).
    for (const id of within(HOME_SIGHT)) expect(seen).toContain(id);
    for (const id of seen) expect(within(HOME_SIGHT + 2 / CHART)).toContain(id);
    expect(told(state, '🔭')).toHaveLength(1);
    expect(told(state, '🔭')[0]).toContain(tellSites(state, seen));
    expect(worldLine(state)).toMatch(/ne connaissent que \d+ % : \d+ terres repérées/);
    // Knowing the island reveals its shores, but does not equip explorers with boats.
    expect(state.realm.scouts).toEqual([]);
    build(state, 'pier');
    drift(state, 10);
    expect(state.realm.sight).toBe(HOME_SIGHT + HARBOUR_SIGHT);
    for (const id of within(HOME_SIGHT + HARBOUR_SIGHT)) expect(siteOf(state, id).known).toBe(true);
    // A pier alone is enough to look out to sea.
    const other = town(24, 11, true);
    other.realm.lastScout = other.time + 1e6;
    build(other, 'pier');
    drift(other, 10);
    expect(other.realm.sight).toBe(HOME_SIGHT + HARBOUR_SIGHT);
    expect(knownSites(other).length).toBeGreaterThan(0);
  });

  it('only lets pioneers, and the creator’s wish, choose among the sites they know', () => {
    const state = town(24, 11, true);
    state.mapped = true;
    state.realm.lastScout = state.time + 1e6;
    drift(state, 10);
    const known = knownSites(state);
    const target = chooseTarget(state, 0)!;
    expect(siteOf(state, target.site).known).toBe(true);
    for (const kind of SITE_KINDS) {
      const wished = chooseTarget(state, 0, kind)!;
      const site = siteOf(state, wished.site);
      expect(site.known).toBe(true);
      // The wish is followed when a known site of that kind can be reached; an unknown one is never chosen for it.
      if (known.some((s) => s.kind === kind) && kind !== 'island') expect(site.kind).toBe(kind);
    }
    // A site nobody has seen is not on the list, however good; once seen, it is.
    const hidden = state.realm.sites.filter((s) => !s.known && s.kind !== 'island');
    expect(hidden.length).toBeGreaterThan(100);
    const far = hidden.at(-1)!;
    far.fertility = 99;
    expect(chooseTarget(state, 0)!.site).not.toBe(far.id);
    expect(chooseTarget(state, 0, far.kind)!.site).not.toBe(far.id);
    reveal(state, far.x, far.y, 0.01);
    expect(far.known).toBe(true);
    expect(chooseTarget(state, 0, far.kind)).toMatchObject({ site: far.id, join: null });
  });

  it('lifts around each settlement and along the road of the pioneers', () => {
    const state = town(24, 11, true);
    state.realm.lastScout = state.time + 1e6;
    const far = state.realm.sites.find((s) => !s.known && s.kind === 'plain' && Math.hypot(s.x - HOME_AT.x, s.y - HOME_AT.y) > 0.25)!;
    const party = sendParty(state, 0, { site: far.id, join: null, bySea: false }, { size: 12 });
    // Whoever sends them knows where the place is; the land around it is still to be seen.
    expect(far.known).toBe(true);
    const neighbours = state.realm.sites.filter((s) => s.id !== far.id && Math.hypot(s.x - far.x, s.y - far.y) < SETTLEMENT_SIGHT * 0.8);
    expect(neighbours.length).toBeGreaterThan(0);
    expect(neighbours.some((s) => !s.known)).toBe(true);
    const mid = { x: (HOME_AT.x + far.x) / 2, y: (HOME_AT.y + far.y) / 2 };
    expect(charted(state, mid.x, mid.y)).toBe(false);
    const before = knownShare(state);
    drift(state, Math.ceil(party.arrives - state.time) + 1);
    expect(state.realm.settlements.map((d) => d.site)).toEqual([far.id]);
    expect(charted(state, mid.x, mid.y)).toBe(true);
    for (const s of neighbours) expect(s.known).toBe(true);
    expect(knownShare(state)).toBeGreaterThan(before);
    // The rest of the world is still under the clouds.
    expect(knownShare(state)).toBeLessThan(0.2);
  });
});

describe('explorers', () => {
  /** A village that looks beyond its island, with `keen` settlers who long for horizons and nobody else who does. */
  const shore = (keen: number): GameState => {
    const state = town(24, 11, true);
    state.settlers.forEach((s, i) => {
      s.dream = i < keen ? 'explorer' : 'builder';
      s.trait = 'calm' as Settler['trait'];
      delete s.fulfilled;
      delete s.scouted;
    });
    state.mapped = true;
    build(state, 'pier');
    return state;
  };

  it('leave by themselves at the call of those who long for horizons, sail past the edge of the known world, and come back with news', () => {
    const state = shore(2);
    expect(wanderers(state).map((s) => s.name)).toEqual(state.settlers.slice(0, 2).map((s) => s.name));
    drift(state, 10);
    const scout = homeScouts(state)!;
    expect(scout).toMatchObject({ from: 0, left: 5 });
    const who = state.settlers.find((s) => s.id === scout.who)!;
    expect(wanderers(state)).toContain(who);
    expect(scout.name).toBe(who.name);
    expect(told(state, '🧭')[0]).toContain(`${who.name} ne parle plus que de l’horizon`);
    expect(worldLine(state)).toContain(`partis à l’appel de ${who.name}`);
    // They aim beyond what is known, turn back there, and are home after twice the way out.
    expect(charted(state, scout.x, scout.y)).toBe(false);
    expect(scout.turns).toBeGreaterThan(scout.left);
    expect(scout.back - scout.turns).toBeCloseTo(scout.turns - scout.left, 6);
    expect(Math.hypot(scout.x - HOME_AT.x, scout.y - HOME_AT.y)).toBeGreaterThan(HOME_SIGHT);
    scout.lostAt = 0;
    const before = knownShare(state);
    const population0 = realmPopulation(state);
    // Nobody else leaves while they are out.
    drift(state, Math.floor(scout.turns - state.time) - 1);
    expect(state.realm.scouts).toEqual([scout]);
    expect(scoutAt(state, scout).f).toBeGreaterThan(0.9);
    expect(scoutAt(state, scout).back).toBe(false);
    drift(state, 3);
    expect(charted(state, scout.x, scout.y)).toBe(true);
    expect(scoutAt(state, scout).back).toBe(true);
    drift(state, Math.ceil(scout.back - state.time) + 1);
    expect(state.realm.scouts.some((s) => s.id === scout.id)).toBe(false);
    expect(knownShare(state)).toBeGreaterThan(before);
    const news = told(state, '🧭 Les explorateurs reviennent')[0]!;
    expect(news).toContain(scout.found.length ? `ils ont vu ${tellSites(state, scout.found)}` : 'ils n’ont vu que la mer');
    for (const id of scout.found) expect(siteOf(state, id).known).toBe(true);
    // The one who sent them remembers, and it counts towards the dream of horizons.
    expect(who.memory.at(-1)).toMatch(/^Ses explorateurs/);
    expect(who.scouted).toBe(SCOUT_CREDIT + SCOUT_SITE_CREDIT * scout.found.length);
    // They are an abstract party: nobody left the village, nobody is missing.
    expect(state.settlers).toHaveLength(24);
    expect(realmPopulation(state)).toBe(population0);
  });

  it('push the fog back voyage after voyage, and tell what they saw from the closed list', () => {
    const state = shore(3);
    const start = knownSites(state).length;
    for (let day = 0; day < 12; day++) {
      drift(state, DAY_LENGTH);
      for (const s of state.realm.scouts) s.lostAt = 0;
    }
    expect(told(state, '🧭 Les explorateurs reviennent').length).toBeGreaterThanOrEqual(2);
    expect(knownSites(state).length).toBeGreaterThan(start + 3);
    expect(knownShare(state)).toBeGreaterThan(0.05);
    expect(state.settlers.slice(0, 3).some((s) => (s.scouted ?? 0) > 0)).toBe(true);
    const ids = state.realm.sites.filter((s) => s.kind === 'coast').slice(0, 2).map((s) => s.id);
    expect(tellSites(state, ids)).toBe('deux côtes');
    expect(tellSites(state, [...ids, state.realm.sites.find((s) => s.id > 0 && s.kind === 'island')!.id])).toBe('deux côtes et une île');
    expect(tellSites(state, [])).toBe('');
  });

  it('leave more often the more settlers long for horizons, and never in winter', () => {
    expect(scoutGap(0)).toBeGreaterThan(scoutGap(1));
    expect(scoutGap(1)).toBeGreaterThan(scoutGap(3));
    expect(scoutGap(50)).toBe(scoutGap(5));
    const departures = (keen: number): number => {
      const state = shore(keen);
      // Short voyages, so that only the wait at home tells the two villages apart.
      for (let i = 0; i < 8 * DAY_LENGTH; i++) {
        drift(state, 1);
        const out = homeScouts(state);
        if (out && state.time - out.left > 30) state.realm.scouts.length = 0;
      }
      return told(state, '🧭').filter((t) => t.includes('prennent la mer')).length;
    };
    const few = departures(0);
    const many = departures(4);
    expect(few).toBeGreaterThanOrEqual(1);
    expect(many).toBeGreaterThan(few);
    // Without anyone longing for it, a few curious people still go, unnamed.
    const quiet = shore(0);
    drift(quiet, 10);
    expect(homeScouts(quiet)).toMatchObject({ who: null, name: '' });
    expect(told(quiet, '🧭')[0]).toContain('Quelques curieux prennent la mer');
    // Winter: nobody sets off, from the village or from a daughter.
    const winter = shore(4);
    daughter(winter, 500, 'coast');
    winter.time = 3 * SEASON_LENGTH + 1;
    drift(winter, SEASON_LENGTH - 20);
    expect(winter.realm.scouts).toEqual([]);
    expect(told(winter, '🧭')).toEqual([]);
    drift(winter, 40);
    expect(homeScouts(winter)).not.toBeNull();
  });

  it('are sent by daughters too, towards what is unknown around them', () => {
    const state = town(24, 11, true);
    state.realm.lastScout = 1e9;
    const d = daughter(state, 500, 'coast');
    const site = siteOf(state, d.site);
    reveal(state, site.x, site.y, SETTLEMENT_SIGHT);
    const before = knownShare(state);
    let seen = false;
    for (let i = 0; i < 40 * DAY_LENGTH && !seen; i++) {
      drift(state, 1);
      seen = state.realm.scouts.some((s) => s.from === d.id);
    }
    expect(seen).toBe(true);
    const scout = state.realm.scouts[0]!;
    expect(scout).toMatchObject({ from: d.id, who: null, name: '' });
    scout.lostAt = 0;
    drift(state, Math.ceil(scout.back - state.time) + 1);
    expect(knownShare(state)).toBeGreaterThan(before);
    // With nothing unknown left within reach, nobody sails.
    reveal(state, 0.5, 0.5, 1);
    expect(scoutGoal(state, d.id, 0.3)).toBeNull();
    expect(scoutGoal(state, 0)).toBeNull();
    expect(worldLine(state)).toContain('Ils connaissent le monde entier');
  });

  it('may, now and then, be kept by the sea on the way back: the village mourns, and keeps what they had seen', () => {
    const state = shore(1);
    drift(state, 10);
    const scout = homeScouts(state)!;
    const who = state.settlers.find((s) => s.id === scout.who)!;
    scout.lostAt = scout.turns + 5;
    const moods = state.settlers.map((s) => s.mood);
    drift(state, Math.ceil(scout.lostAt - state.time) + 1);
    expect(state.realm.scouts).toEqual([]);
    expect(told(state, '🌊')).toHaveLength(1);
    expect(told(state, '🧭 Les explorateurs reviennent')).toEqual([]);
    state.settlers.forEach((s, i) => expect(s.mood).toBe(moods[i]! - 5));
    expect(who.memory.at(-1)).toBe('La mer a gardé des explorateurs partis à son appel');
    expect(charted(state, scout.x, scout.y)).toBe(true);
    expect(state.settlers).toHaveLength(24);
    // Over many voyages it stays rare, and most boats come home.
    const many = shore(2);
    let lost = 0;
    for (let i = 0; i < 200; i++) if (sendScouts(many, 0, { x: 0.5, y: 0.5 }).lostAt > 0) lost++;
    expect(lost).toBeGreaterThan(0);
    expect(lost).toBeLessThan(30);
  });
});

describe('daughters', () => {
  it('grow, climb the same ranks a step behind their mother, and send pioneers of their own', () => {
    const state = town();
    const d = daughter(state, 30, 'river');
    expect(d.rank).toBe(VILLAGE);
    expect(daughterCap(state, d)).toBe(RANKS[BOROUGH]!.pop - 1);
    const events: GameEvent[] = [];
    const run = (seconds: number): void => {
      for (let i = 0; i < seconds; i++) {
        state.time += 1;
        tickRealm(state, events);
      }
    };
    state.time = DAY_LENGTH * 13;
    run(10 * 3600);
    // It filled up to what a daughter of a village may be, and its own pioneers founded places further on.
    expect(d.rank).toBe(VILLAGE);
    expect(d.pop).toBeLessThanOrEqual(RANKS[BOROUGH]!.pop - 1);
    expect(state.realm.settlements.length).toBeGreaterThan(1);
    expect(state.realm.settlements.some((o) => o.parent === d.id)).toBe(true);
    expect(state.log.some((l) => l.text.includes(`quittent ${d.name}`))).toBe(true);
    // The mother climbs: so may they.
    state.rank = CITY;
    for (let hour = 0; hour < 60 && d.rank < TOWN; hour++) run(3600);
    expect(d.rank).toBe(TOWN);
    expect(state.log.some((l) => l.text.includes(`${d.name} a bien grandi`))).toBe(true);
    expect(state.chronicle.some((a) => a.kind === 'rank' && a.fact.includes(d.name))).toBe(true);
    // A site only carries so much, and nobody sets off in winter.
    const top = town();
    const island = daughter(top, 100, 'island');
    top.rank = LAST_RANK;
    expect(daughterCap(top, island)).toBe(RANKS[SITES.island.capacity + 1]!.pop - 1);
    const winter = town();
    const w = daughter(winter, 140);
    winter.time = SEASON_LENGTH * 3 + 10;
    for (let i = 0; i < 500; i++) {
      winter.time += 1;
      tickRealm(winter, []);
    }
    expect(winter.realm.parties).toEqual([]);
    expect(w.pop).toBeGreaterThan(140);
    expect(Number.isSafeInteger(realmPopulation(state))).toBe(true);
  });

  it('trade with the home village, all routes together within a daily bound and the store’s room', () => {
    const state = town();
    state.time = DAY_LENGTH * 4 + DAY_LENGTH * 0.2;
    for (let i = 0; i < 12; i++) daughter(state, 500 + i, undefined, 'farmers').lastTrade = 0;
    state.stock.food = 0;
    for (const s of state.settlers) s.hunger = 100;
    const events: GameEvent[] = [];
    expect(convoyPhase(state)).toMatchObject({ back: false });
    state.time = DAY_LENGTH * 4 + DAY_LENGTH * 0.6;
    play(state, 2, events);
    expect(state.stock.food).toBeGreaterThan(TRADE_DAY_MAX - 8);
    expect(state.stock.food).toBeLessThanOrEqual(TRADE_DAY_MAX);
    expect(state.realm.tradeToday).toBe(TRADE_DAY_MAX);
    expect(state.realm.settlements.filter((d) => d.trades === 1).length).toBe(3);
    expect(events.filter((e) => e.type === 'trade').length).toBe(1);
    // Nothing more that day; another day, other daughters are served first.
    play(state, 20, events);
    expect(state.realm.tradeToday).toBe(TRADE_DAY_MAX);
    const served = state.realm.settlements.filter((d) => d.trades > 0).map((d) => d.id);
    state.time = DAY_LENGTH * 5 + DAY_LENGTH * 0.6;
    state.stock.food = stockCap(state);
    play(state, 2, events);
    expect(state.stock.food).toBeLessThanOrEqual(stockCap(state));
    expect(state.realm.settlements.filter((d) => d.trades > 0 && !served.includes(d.id)).length).toBeGreaterThan(0);
    expect(convoyPhase({ ...state, time: SEASON_LENGTH * 3 + DAY_LENGTH * 0.2 } as GameState)).toBeNull();
  });
});

describe('saves', () => {
  it('turns the single daughter village of an older save into the first settlement of the realm', () => {
    const state = town();
    state.crowd = 0;
    const raw = JSON.parse(serialize(state)) as Record<string, unknown>;
    delete raw.realm;
    delete raw.crowd;
    delete raw.rank;
    raw.colony = { name: 'Port-Lilas', desc: 'Un hameau de pêcheurs.', by: 'llm', x: 5, y: 6, founded: 1234, founders: ['Ada', 'Léo'], pop: 7.5, speciality: 'fishers', overseas: false, route: [820, 821, -3, 1e9], lastTrade: 6, trades: 9 };
    const loaded = deserialize(JSON.stringify(raw))!;
    expect((loaded as unknown as { colony?: unknown }).colony).toBeUndefined();
    // The map is the one of the seed; an older world was all in view, so its people know the whole home region.
    expect(loaded.realm.sites.map((s) => ({ ...s, known: false }))).toEqual(makeRealm(state.seed).sites.map((s) => ({ ...s, known: false })));
    expect(loaded.realm.sites.slice(0, 27).every((s) => s.known)).toBe(true);
    expect(loaded.realm.settlements).toHaveLength(1);
    expect(localDaughter(loaded)).toMatchObject({
      id: 1,
      site: 0,
      parent: 0,
      name: 'Port-Lilas',
      desc: 'Un hameau de pêcheurs.',
      by: 'llm',
      founded: 1234,
      founders: ['Ada', 'Léo'],
      pop: 7.5,
      speciality: 'fishers',
      overseas: false,
      local: { x: 5, y: 6, route: [820, 821] },
      lastTrade: 6,
      trades: 9,
    });
    // It starts at the rank it already deserves, quietly, with no crowd yet.
    expect(loaded.crowd).toBe(0);
    expect(loaded.rank).toBe(VILLAGE);
    const events = play(loaded, 5);
    expect(events.some((e) => e.type === 'rank')).toBe(false);
    // Loading twice changes nothing more.
    expect(deserialize(serialize(loaded))!.realm).toEqual(loaded.realm);
    // A save from before the early ranks, with nothing known: a camp.
    const young = JSON.parse(serialize(createGame(4))) as Record<string, unknown>;
    delete young.realm;
    delete young.rank;
    delete young.crowd;
    expect(deserialize(JSON.stringify(young))).toMatchObject({ rank: 0, crowd: 0 });
  });

  it('drops whatever in a realm is not from its closed lists', () => {
    const state = town();
    const d = daughter(state, 300, 'coast');
    sendParty(state, d.id, { site: freeSite(state), join: null, bySea: false }, { size: 20 });
    state.realm.wish = 'coast';
    const raw = JSON.parse(serialize(state)) as GameState;
    raw.crowd = -40;
    raw.rank = 2.5;
    (raw.realm as { wish: string }).wish = 'moon';
    raw.realm.sites.length = 0;
    raw.realm.settlements.push({ ...raw.realm.settlements[0]!, id: 77, site: 9999 }, null as never, { ...raw.realm.settlements[0]!, id: 78 });
    (raw.realm.settlements[0] as { speciality: string }).speciality = 'pirates';
    raw.realm.settlements[0]!.pop = 1e15;
    raw.realm.parties.push({ ...raw.realm.parties[0]!, id: 5, to: -1 }, { ...raw.realm.parties[0]!, id: 6, arrives: 1e12, incident: 'dragon' as never });
    const loaded = deserialize(JSON.stringify(raw))!;
    expect(loaded.crowd).toBe(0);
    expect(Number.isInteger(loaded.rank)).toBe(true);
    expect(loaded.realm.wish).toBeNull();
    expect(loaded.realm.sites).toEqual(state.realm.sites);
    expect(loaded.realm.settlements.map((s) => s.id)).toEqual([d.id]);
    expect(loaded.realm.settlements[0]).toMatchObject({ speciality: 'farmers', pop: POP_MAX });
    expect(loaded.realm.parties.map((p) => p.id)).toEqual([state.realm.parties[0]!.id, 6]);
    expect(loaded.realm.parties[1]!.incident).toBeNull();
    expect(loaded.realm.parties[1]!.arrives - loaded.realm.parties[1]!.left).toBeLessThanOrEqual(12 * DAY_LENGTH);
    play(loaded, 5);
  });

  it('keeps the fog and the explorers through a save, byte for byte, and drops what is not sound', () => {
    const state = town(24, 11, true);
    state.mapped = true;
    build(state, 'pier');
    state.settlers[0]!.dream = 'explorer';
    drift(state, 400);
    const d = daughter(state, 300, 'coast');
    sendScouts(state, d.id, { x: 0.8, y: 0.2 });
    expect(state.realm.scouts).toHaveLength(2);
    expect(knownSites(state).length).toBeGreaterThan(0);
    const json = serialize(state);
    const loaded = deserialize(json)!;
    expect(loaded.realm).toEqual(state.realm);
    // A game as the game itself makes it comes back from a save byte for byte, fog and explorers included.
    const real = createGame(5);
    real.mapped = true;
    real.seen.fill(1);
    real.fog = 0;
    real.realm.sight = HOME_SIGHT;
    reveal(real, HOME_AT.x, HOME_AT.y, HOME_SIGHT);
    sendScouts(real, 0, scoutGoal(real, 0)!, real.settlers[0]!);
    play(real, 5);
    const saved = serialize(real);
    expect(serialize(deserialize(saved)!)).toBe(saved);
    // The fog is a grid of zeros and ones, and a site is known exactly when its cell is.
    const raw = JSON.parse(json) as GameState;
    raw.realm.charted = raw.realm.charted.map((c) => (c ? 7 : 0));
    raw.realm.sites.forEach((s) => (s.known = true));
    raw.realm.scouts.push(null as never, { ...raw.realm.scouts[0]!, id: 90, x: 4 }, { ...raw.realm.scouts[0]!, id: 91, from: 999, back: 1e12, found: [3, -1, 9999, 2.5], who: 'Ada' as never });
    (raw.realm as { sight: unknown }).sight = 'far';
    const mended = deserialize(JSON.stringify(raw))!;
    expect(mended.realm.charted).toEqual(state.realm.charted);
    expect(mended.realm.sites).toEqual(state.realm.sites);
    expect(mended.realm.sight).toBe(0);
    expect(mended.realm.scouts.map((s) => s.id)).toEqual([...state.realm.scouts.map((s) => s.id), 91]);
    expect(mended.realm.scouts[2]).toMatchObject({ from: 0, who: null, found: [3] });
    expect(mended.realm.scouts[2]!.back - mended.realm.scouts[2]!.left).toBeLessThanOrEqual(40 * DAY_LENGTH);
    drift(mended, 5);
  });

  it('mends a save from before the immense world: its sites, settlements and pioneers stay where they were, and known', () => {
    const state = town(24, 11, true);
    const home = state.realm.sites.slice(1, 27);
    const coast = home.find((s) => s.kind === 'coast')!;
    const plain = home.find((s) => s.kind === 'plain')!;
    const d = addSettlement(state, { site: coast.id, name: 'Port-Lilas', desc: '', by: 'game', founded: state.time - 3 * DAY_LENGTH, founders: ['Ada'], parent: 0, pop: 300, speciality: 'fishers', overseas: true });
    const party = sendParty(state, d.id, { site: plain.id, join: null, bySea: false }, { size: 20 });
    // What such a save held: a realm with its sites in the old map's own coordinates, and nothing about fog or explorers.
    const raw = JSON.parse(serialize(state)) as Record<string, unknown> & { realm: Record<string, unknown> };
    for (const key of ['charted', 'scouts', 'sight', 'lastScout']) delete raw.realm[key];
    raw.realm.sites = (raw.realm.sites as Array<Record<string, unknown>>).slice(0, 27).map((s) => {
      const { known: _known, ...old } = s;
      return { ...old, x: ((s.x as number) - 0.3) / HOME_SCALE, y: ((s.y as number) - 0.3) / HOME_SCALE };
    });
    const loaded = deserialize(JSON.stringify(raw))!;
    // The world is the immense one of the seed, with the old sites first, under the same numbers.
    expect(loaded.realm.sites.map((s) => ({ ...s, known: false }))).toEqual(makeRealm(state.seed).sites.map((s) => ({ ...s, known: false })));
    expect(loaded.realm.settlements).toEqual(state.realm.settlements);
    expect(loaded.realm.parties).toEqual(state.realm.parties);
    expect(siteOf(loaded, d.site)).toMatchObject({ id: coast.id, kind: 'coast', x: coast.x, y: coast.y, known: true });
    expect(siteOf(loaded, party.to).known).toBe(true);
    // The old map was all in view: the whole home region is known, the lands beyond are under the clouds.
    expect(loaded.realm.sites.slice(0, 27).every((s) => s.known)).toBe(true);
    const beyond = loaded.realm.sites.slice(27);
    expect(beyond.filter((s) => !s.known).length).toBeGreaterThan(beyond.length * 0.8);
    expect(loaded.realm.scouts).toEqual([]);
    expect(loaded.realm.sight).toBe(HOME_SIGHT + HARBOUR_SIGHT);
    expect(knownShare(loaded)).toBeGreaterThan(0.15);
    expect(knownShare(loaded)).toBeLessThan(0.3);
    // Pioneers still have somewhere to go, and explorers will find the rest.
    expect(chooseTarget(loaded, 0)).not.toBeNull();
    expect(scoutGoal(loaded, 0)).not.toBeNull();
    // Mending is done once: the next save is what the game writes, and loads back as itself.
    const again = serialize(loaded);
    expect(serialize(deserialize(again)!)).toBe(again);
    drift(loaded, Math.ceil(party.arrives - loaded.time) + 1);
    expect(loaded.realm.settlements.map((s) => s.site)).toEqual([coast.id, plain.id]);
  });
});

describe('the long game, without any LLM', () => {
  it('stays a village whose every face is known for a dozen hours, then spreads from site to site and becomes a borough', { timeout: 240_000 }, () => {
    let late: GameState | null = null;
    const r = simulateLong(2, 18, 'idle', (hour, state) => {
      if (hour === 17) late = state;
    });
    const at = r.ranks as number[];
    // Every rank in order, each one further from the last.
    for (let i = 1; i <= BOROUGH; i++) {
      expect(r.ranks[i], RANKS[i]!.name).not.toBeNull();
      expect(at[i]).toBeGreaterThan(at[i - 1]!);
    }
    expect(at[VILLAGE - 1]).toBeLessThan(r.writing!);
    expect(at[BOROUGH]).toBeGreaterThan(r.writing!);
    expect(at[VILLAGE]).toBeGreaterThan(3);
    expect(at[VILLAGE]).toBeLessThan(6);
    // As long as they can all be known by name, there is nobody else.
    r.hourly.slice(0, 10).forEach((h, i) => {
      expect(h.pop, `hour ${i + 1}`).toBe(h.visible);
      expect(h.pop, `hour ${i + 1}`).toBeLessThanOrEqual(KNOWN_FACES);
    });
    // Newcomers one at a time: about four an hour, never a rush.
    r.hourly.slice(1, 10).forEach((h, i) => expect(h.pop - r.hourly[i]!.pop, `hour ${i + 2}`).toBeLessThanOrEqual(6));
    // The targets the growth was tuned for, with room around them.
    expect(at[BOROUGH]).toBeGreaterThan(11);
    expect(at[BOROUGH]).toBeLessThan(18);
    expect(r.ranks[TOWN]).toBeNull();
    // Chain migration: a first daughter once the village is large, others later.
    expect(r.daughters.first!).toBeGreaterThan(5);
    expect(r.daughters.first!).toBeLessThan(11);
    const end = r.hourly.at(-1)!;
    expect(end.settlements).toBeGreaterThanOrEqual(2);
    // The fog never held them back, and is pushed back hour after hour without the world being known in a morning.
    expect(r.hourly[0]!.known).toBeLessThan(0.01);
    expect(r.hourly[7]!.known).toBeGreaterThan(0.05);
    expect(r.hourly[7]!.known).toBeLessThan(0.4);
    expect(end.known).toBeGreaterThan(0.3);
    r.hourly.forEach((h, i) => {
      if (i > 0) expect(h.known).toBeGreaterThanOrEqual(r.hourly[i - 1]!.known);
    });
    expect(end.realm).toBeGreaterThan(end.pop);
    // Only a handful of visible farewells, and the village on screen never emptied.
    expect(r.departures).toBeGreaterThanOrEqual(1);
    expect(r.departures).toBeLessThanOrEqual(6);
    expect(r.minVisible).toBeGreaterThan(10);
    const state = late as unknown as GameState;
    expect(new Set(state.realm.settlements.map((d) => d.name)).size).toBe(state.realm.settlements.length);
    expect(state.realm.settlements.every((d) => d.by === 'game')).toBe(true);
    expect(state.chronicle.some((a) => a.kind === 'rank')).toBe(true);
    const copy = deserialize(serialize(state))!;
    expect(copy.realm).toEqual(state.realm);
    expect(copy.crowd).toBe(state.crowd);
    expect(copy.rank).toBe(state.rank);
  });
});
