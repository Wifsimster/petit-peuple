import { describe, expect, it } from 'vitest';
import { SKILL_IDS } from '../src/sim/catalog';
import {
  CHRONICLE_MAX,
  COLONY_FLOOR,
  COLONY_FOUNDERS,
  COLONY_MAX_POP,
  COLONY_MIN_POP,
  COLONY_PROVISIONS,
  DEFAULT_SHAPE,
  FALLBACK_COLONIES,
  FALLBACK_CUSTOMS,
  FALLBACK_WORKS,
  MONUMENTS,
  MERGE_AFTER,
  MERGE_MIN_AGE,
  MERGE_REACH,
  MONUMENT_SHAPES,
  SPECIALITY_IDS,
  TRADE_MAX,
  annalDate,
  attemptAnnals,
  caravanAt,
  chronicle,
  colonists,
  colonyReady,
  fallbackIdeas,
  foundColony,
  foundingBlock,
  hamletNeighbours,
  hamletPlots,
  hardTimes,
  historyWeight,
  inscribe,
  monumentCost,
  monuments,
  pendingAnnals,
  planDirection,
  tickHistory,
  tradeAmount,
} from '../src/sim/history';
import { needMet, population } from '../src/sim/ranks';
import { HAMLET_RADIUS, localDaughter } from '../src/sim/realm';
import { deserialize, serialize } from '../src/sim/save';
import { DAY_LENGTH, SEASON_LENGTH } from '../src/sim/seasons';
import { ADULT_AGE, KNOWLEDGE_PER_UNDERTAKING, MASTERY_PRICE, UNDERTAKING_STEP, addIdeas, createGame, inventionCount, namePeople, proposeFallback, proposeQuest, step, stockCap, undertakingPrice } from '../src/sim/sim';
import type { Direction, GameEvent, GameState, Settler, Speciality } from '../src/sim/types';

/** Coarse steps, like the catch-up after an absence: these tests are about rules, not about smooth walking. */
function play(state: GameState, seconds: number, events: GameEvent[] = []): GameEvent[] {
  for (let t = 0; t < seconds; t += 0.2) step(state, 0.2, events);
  return events;
}

/** A people who write, with a full store: `n` grown-ups in good health, on the first morning of spring. */
function town(n = 30, seed = 11): GameState {
  const state = createGame(seed);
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
  return state;
}

/** Thinks a direction through at once. */
function conclude(state: GameState, idea: Direction): GameEvent[] {
  const events: GameEvent[] = [];
  expect(proposeQuest(state, idea)).toBe(true);
  addIdeas(state, 1e6, events);
  expect(state.quest).toBeNull();
  return events;
}

const TOWER: Direction = { kind: 'building', name: 'Tour du guet', desc: 'On y voit venir les nuages.', effect: 'ideas', shape: 'tower', by: 'llm' };
const COLONY: Direction = { kind: 'colony', name: 'Port-Lilas', desc: 'Un hameau de pêcheurs.', effect: 'carry', speciality: 'fishers', by: 'llm' };

describe('buildings of their own', () => {
  it('has a drawing, a price and a default effect for every archetype', () => {
    expect(MONUMENT_SHAPES.length).toBeGreaterThanOrEqual(8);
    for (const shape of MONUMENT_SHAPES) {
      expect(MONUMENTS[shape].wood + MONUMENTS[shape].stone).toBeGreaterThan(20);
      expect(MONUMENTS[shape].label.length).toBeGreaterThan(2);
    }
    for (const shape of Object.values(DEFAULT_SHAPE)) expect(MONUMENT_SHAPES).toContain(shape);
    expect(new Set(FALLBACK_WORKS.map((w) => w.shape)).size).toBe(MONUMENT_SHAPES.length);
  });

  it('turns a building direction into plans, then into a building that serves', () => {
    const state = createGame(5);
    // Whoever cannot raise a hut does not raise a tower: the idea is kept as something they work out.
    expect(planDirection(state, TOWER)).toMatchObject({ kind: 'invention' });
    state.known.push('shelter');
    const price = undertakingPrice(state);
    expect(proposeQuest(state, TOWER)).toBe(true);
    // A building asks for fewer ideas than an invention: the rest is paid in wood, stone and work.
    expect(state.quest).toMatchObject({ kind: 'building', shape: 'tower', effect: 'ideas', cost: Math.round(price * 0.6) });
    // (Forgotten again here, so that the hut they would plan first does not get in the way of what is measured.)
    state.known.pop();
    const events: GameEvent[] = [];
    addIdeas(state, 1e6, events);
    expect(events.some((e) => e.type === 'invent')).toBe(true);
    expect(state.works).toMatchObject([{ name: 'Tour du guet', desc: 'On y voit venir les nuages.', effect: 'ideas', by: 'llm', shape: 'tower' }]);
    // Plans are not yet a building: nothing is gained before the last stone.
    expect(inventionCount(state, 'ideas')).toBe(0);
    expect(monuments(state)).toEqual([]);

    // No wood, no stone: the village saves up for it instead of conjuring it.
    play(state, 5);
    expect(monuments(state)).toEqual([]);
    expect(state.plan).toEqual(monumentCost(state, 'tower'));

    state.stock.wood = 60;
    state.stock.stone = 60;
    const cost = monumentCost(state, 'tower');
    play(state, 3);
    expect(state.works).toEqual([]);
    const site = monuments(state)[0]!;
    expect(site.monument).toMatchObject({ name: 'Tour du guet', shape: 'tower' });
    expect(site.progress).toBeLessThan(1);
    expect(state.stock.stone).toBeLessThanOrEqual(60 - cost.stone);

    // A site survives a save, drawing and all.
    const copy = deserialize(serialize(state))!;
    expect(monuments(copy)[0]!.monument).toEqual(site.monument);

    play(state, 240);
    expect(site.progress).toBeGreaterThanOrEqual(1);
    expect(inventionCount(state, 'ideas')).toBeGreaterThan(1);
    expect(state.log.some((l) => l.text.includes('inaugure Tour du guet'))).toBe(true);
    expect(deserialize(serialize(state))!.buildings.find((b) => b.kind === 'monument')!.monument!.shape).toBe('tower');
  });

  it('keeps the name and picks from its own lists whatever else is asked', () => {
    const state = createGame(5);
    state.known.push(...SKILL_IDS);
    const odd = { kind: 'building', name: 'Pyramide', desc: 'Très haute.', effect: 'gold', shape: 'pyramid', by: 'llm' } as unknown as Direction;
    expect(planDirection(state, odd)).toMatchObject({ kind: 'building', effect: 'ideas', shape: DEFAULT_SHAPE.ideas });
    // A known effect with no drawing gets the drawing that fits it.
    expect(planDirection(state, { ...TOWER, effect: 'food', shape: undefined })).toMatchObject({ shape: 'well' });
    // An unknown kind is a plain invention, as before.
    const vague = planDirection(state, { ...TOWER, kind: 'temple' as never });
    expect(vague).toMatchObject({ kind: 'invention', share: 1 });
    expect(vague!.shape).toBeUndefined();
    expect(proposeQuest(state, odd)).toBe(true);
    addIdeas(state, 1e6, []);
    expect(state.works[0]).toMatchObject({ name: 'Pyramide', effect: 'ideas', shape: 'library' });
  });

  it('never gives two things the same name, and asks more each time', () => {
    const state = createGame(5);
    state.known.push(...SKILL_IDS);
    conclude(state, TOWER);
    expect(proposeQuest(state, { ...TOWER, name: 'tour du guet', kind: 'custom' })).toBe(false);
    // What they know carries their first undertakings: the price only climbs beyond one for three pieces of knowledge.
    const top = 350 * MASTERY_PRICE;
    expect(undertakingPrice(state)).toBe(top);
    for (let i = 0; i < 12; i++) state.inventions.push({ name: `Trouvaille ${i}`, desc: 'x', effect: 'mood', by: 'llm' });
    expect(proposeQuest(state, { name: 'Cerf-volant', desc: 'Il porte les messages.', effect: 'carry', by: 'llm' })).toBe(true);
    expect(state.quest!.cost).toBe(Math.round(top * UNDERTAKING_STEP ** (historyWeight(state) - SKILL_IDS.length / KNOWLEDGE_PER_UNDERTAKING)));
    expect(state.quest!.cost).toBeGreaterThan(top);
    // Each building standing makes the next one dearer, within what the stores can hold.
    const before = monumentCost(state, 'hall');
    state.buildings.push({ id: state.nextId++, kind: 'monument', x: 1, y: 1, progress: 1, fuel: 0, growth: 0, monument: { ...state.works[0]! } });
    const after = monumentCost(state, 'hall');
    expect(after.wood).toBeGreaterThanOrEqual(before.wood);
    expect(Math.max(after.wood, after.stone)).toBeLessThanOrEqual(stockCap(state));
  });

  it('adopts a custom of their own without building anything', () => {
    const state = town();
    conclude(state, { kind: 'custom', name: 'Bain du matin', desc: 'Tous à la rivière au lever du jour.', effect: 'mood', by: 'llm' });
    expect(state.customs).toEqual([{ name: 'Bain du matin', desc: 'Tous à la rivière au lever du jour.', effect: 'mood', by: 'llm' }]);
    expect(state.works).toEqual([]);
    expect(state.chronicle.map((a) => a.kind)).toEqual(['custom']);
  });
});

describe('the chronicle', () => {
  it('stays empty until they can write', () => {
    const state = createGame(5);
    chronicle(state, 'invention', 'Rien ne s’écrit encore.');
    expect(state.chronicle).toEqual([]);
    // Their history runs all the same: only the annals wait for someone to write them.
    play(state, 3);
    expect(state.era).toBe(0);
    expect(state.chronicle).toEqual([]);
  });

  it('opens with writing and notes what matters', () => {
    const state = town();
    play(state, 2);
    expect(state.era).toBe(0);
    expect(state.chronicle.map((a) => a.kind)).toEqual(['age']);
    conclude(state, { name: 'Cerf-volant', desc: 'Il porte les messages.', effect: 'carry', by: 'llm' });
    // A first name is only a name; outgrowing it is a page of history.
    state.people = { name: 'Les Hou', rank: 1, by: 'game' };
    expect(namePeople(state, 'Les Lilas', 'llm')).toBe(true);
    const kinds = state.chronicle.map((a) => a.kind);
    expect(kinds).toContain('invention');
    expect(kinds).toContain('name');
    for (const a of state.chronicle) {
      expect(a.fact.length).toBeGreaterThan(8);
      expect(a.fact.length).toBeLessThanOrEqual(220);
      expect(a.text).toBeUndefined();
    }
    expect(annalDate(0)).toBe('An 1, printemps, jour 1');
    expect(annalDate(SEASON_LENGTH * 3 + DAY_LENGTH)).toBe('An 1, hiver, jour 11');
  });

  it('turns a page when enough has been undertaken', () => {
    const state = town();
    play(state, 2);
    for (let i = 0; i < 3; i++) state.inventions.push({ name: `Trouvaille ${i}`, desc: '', effect: 'ideas', by: 'game' });
    tickHistory(state, []);
    expect(state.era).toBe(1);
    expect(state.chronicle.at(-1)).toMatchObject({ kind: 'age' });
    tickHistory(state, []);
    expect(state.chronicle.filter((a) => a.kind === 'age').length).toBe(2);
  });

  it('remembers a passing, and a winter only when it was hard', () => {
    const state = town();
    play(state, 2);
    state.ancestors.push({ ...(state.ancestors[0] ?? {}), name: 'Mamie Lune' } as never);
    state.lastPassing = state.time;
    tickHistory(state, []);
    expect(state.chronicle.at(-1)).toMatchObject({ kind: 'passing' });
    expect(state.chronicle.at(-1)!.fact).toContain('Mamie Lune');

    // A winter on full granaries leaves no line…
    state.time = SEASON_LENGTH * 3 + 5;
    tickHistory(state, []);
    expect(hardTimes(state)).toBe(false);
    state.time = SEASON_LENGTH * 4 + 5;
    tickHistory(state, []);
    expect(state.chronicle.filter((a) => a.kind === 'winter')).toEqual([]);
    // … an empty store in the snow does, once spring is back.
    state.time = SEASON_LENGTH * 7 + 5;
    state.stock.food = 2;
    tickHistory(state, []);
    expect(state.hardWinter).toBe(true);
    state.stock.food = 400;
    tickHistory(state, []);
    expect(state.chronicle.filter((a) => a.kind === 'winter')).toEqual([]);
    state.time = SEASON_LENGTH * 8 + 5;
    tickHistory(state, []);
    expect(state.chronicle.filter((a) => a.kind === 'winter').length).toBe(1);
    expect(state.hardWinter).toBe(false);
  });

  it('forgets its oldest lines rather than growing for ever', () => {
    const state = town();
    for (let i = 0; i < CHRONICLE_MAX + 25; i++) chronicle(state, 'invention', `Fait numéro ${i}, bien assez long.`);
    expect(state.chronicle.length).toBe(CHRONICLE_MAX);
    expect(state.chronicle[0]!.fact).toContain('numéro 25');
    expect(state.chronicle.at(-1)!.fact).toContain(`numéro ${CHRONICLE_MAX + 24}`);
    chronicle(state, 'invention', `${'très '.repeat(100)}long`);
    expect(state.chronicle.at(-1)!.fact.length).toBeLessThanOrEqual(220);
    expect(new Set(state.chronicle.map((a) => a.id)).size).toBe(CHRONICLE_MAX);
  });

  it('takes the people’s own words for an entry once, cleaned and cut, and gives up on a mute scribe', () => {
    const state = town();
    for (let i = 0; i < 8; i++) chronicle(state, 'invention', `Fait numéro ${i}, bien assez long.`);
    const batch = pendingAnnals(state, 6);
    expect(batch.length).toBe(6);
    // The newest ones first in line, in the order they happened.
    expect(batch.at(-1)).toBe(state.chronicle.at(-1));
    const first = batch[0]!;
    expect(inscribe(state, first.id, '  Ce jour-là,\n nous avons   ri.  ')).toBe(true);
    expect(first.text).toBe('Ce jour-là, nous avons ri.');
    expect(first.fact).toContain('Fait numéro');
    expect(inscribe(state, first.id, 'Une autre version de la même histoire.')).toBe(false);
    expect(inscribe(state, batch[1]!.id, 'Bof')).toBe(false);
    expect(inscribe(state, 987654, 'Une entrée qui n’existe pas du tout.')).toBe(false);
    expect(inscribe(state, batch[1]!.id, 'x'.repeat(900))).toBe(true);
    expect(batch[1]!.text!.length).toBeLessThanOrEqual(240);
    expect(pendingAnnals(state, 99).length).toBe(6);
    // Asked twice without an answer: the plain fact stays, nobody asks a third time.
    const rest = pendingAnnals(state, 99).map((a) => a.id);
    attemptAnnals(state, rest);
    expect(pendingAnnals(state, 99).length).toBe(6);
    attemptAnnals(state, rest);
    expect(pendingAnnals(state, 99)).toEqual([]);
  });
});

describe('a daughter village', () => {
  it('is only thought of by a large, well-fed people', () => {
    expect(colonyReady(town(COLONY_MIN_POP - 1))).toBe(false);
    expect(colonyReady(town(COLONY_MIN_POP))).toBe(true);
    const hungry = town();
    hungry.stock.food = 30;
    expect(colonyReady(hungry)).toBe(false);
    // Writing has nothing to do with it.
    const unlettered = town();
    unlettered.known = unlettered.known.filter((id) => id !== 'writing');
    expect(colonyReady(unlettered)).toBe(true);
    // Asked for too early, it is refused, and the game's own choice takes over.
    const small = town(10);
    expect(planDirection(small, COLONY)).toBeNull();
    expect(proposeQuest(small, COLONY)).toBe(false);
    proposeFallback(small);
    expect(small.quest).not.toBeNull();
    expect(small.quest!.kind).not.toBe('colony');
  });

  it('sends young adults in good health, couples together, never those who are needed', () => {
    const state = town();
    const [a, b, c, d, e] = state.settlers as [Settler, Settler, Settler, Settler, Settler];
    // The two youngest: one is ill, the other a parent of a small child.
    a.sick = 30;
    const child = state.settlers.at(-1)!;
    child.age = 10;
    child.parents = [b.id, state.settlers.at(-2)!.id];
    // The third lives with someone much older: they go together, or not at all.
    const partner = state.settlers.at(-3)!;
    c.partner = partner.id;
    partner.partner = c.id;
    const leaving = colonists(state);
    expect(leaving.length).toBe(COLONY_FOUNDERS);
    expect(leaving).not.toContain(a);
    expect(leaving).not.toContain(b);
    expect(leaving).not.toContain(child);
    expect(leaving).toContain(c);
    expect(leaving).toContain(partner);
    expect(leaving).toContain(d);
    expect(leaving).toContain(e);
    partner.elder = true;
    expect(colonists(state)).not.toContain(c);
    // A village of white hair keeps its few young arms.
    const old = town();
    old.settlers.slice(6).forEach((s) => (s.elder = true));
    expect(colonyReady(old)).toBe(false);
  });

  it('waits for a fair morning, full baskets and a village at peace', () => {
    const state = town();
    expect(foundingBlock(state)).toBe('none');
    const events = conclude(state, COLONY);
    expect(events.some((e) => e.type === 'invent')).toBe(true);
    expect(state.expedition).toEqual({ name: 'Port-Lilas', desc: 'Un hameau de pêcheurs.', by: 'llm', speciality: 'fishers' });
    expect(localDaughter(state)).toBeNull();
    expect(foundingBlock(state)).toBeNull();
    // Only one is ever founded: nothing else of the kind is accepted meanwhile.
    expect(colonyReady(state)).toBe(false);
    expect(proposeQuest(state, { ...COLONY, name: 'Autre-Rive' })).toBe(false);

    const blocked = (change: (s: GameState) => void): string | null => {
      const copy = deserialize(serialize(state))!;
      change(copy);
      const pop = copy.settlers.length;
      const block = foundingBlock(copy);
      expect(foundColony(copy, [])).toBe(false);
      expect(localDaughter(copy)).toBeNull();
      expect(copy.settlers.length).toBe(pop);
      return block;
    };
    expect(blocked((s) => (s.away = true))).toBe('away');
    expect(blocked((s) => (s.time = DAY_LENGTH * 0.5))).toBe('hour');
    expect(blocked((s) => (s.time = DAY_LENGTH * 0.9))).toBe('hour');
    expect(blocked((s) => (s.time = SEASON_LENGTH * 3 + 5))).toBe('winter');
    expect(blocked((s) => (s.mourning = 60))).toBe('troubled');
    expect(blocked((s) => (s.settlers[3]!.sick = 20))).toBe('troubled');
    expect(blocked((s) => (s.stock.food = s.settlers.length * 4 + COLONY_PROVISIONS.food - 1))).toBe('stores');
    expect(blocked((s) => (s.stock.wood = COLONY_PROVISIONS.wood - 1))).toBe('stores');
    expect(blocked((s) => (s.stock.stone = 0))).toBe('stores');
    expect(blocked((s) => s.settlers.slice(2).forEach((o) => (o.elder = true)))).toBe('people');
    expect(blocked((s) => s.settlers.splice(COLONY_FLOOR + 2))).toBe('people');
    // The game was saved and loaded a dozen times above: the plan travels with it.
    expect(deserialize(serialize(state))!.expedition).toEqual(state.expedition);
  });

  it('is founded by a few, who take provisions and leave a village that still stands', () => {
    const state = town(COLONY_MIN_POP);
    conclude(state, COLONY);
    const leaving = colonists(state).map((s) => s.name);
    const stock = { ...state.stock };
    const events = play(state, 2);
    const colony = localDaughter(state)!;
    expect(colony).not.toBeNull();
    expect(state.expedition).toBeNull();
    expect(events.filter((e) => e.type === 'colony')).toEqual([{ type: 'colony', name: 'Port-Lilas' }]);
    expect(colony).toMatchObject({ name: 'Port-Lilas', speciality: 'fishers', by: 'llm', founders: leaving, trades: 0 });
    expect(Math.floor(colony.pop)).toBe(COLONY_FOUNDERS);
    expect(state.settlers.length).toBe(COLONY_MIN_POP - COLONY_FOUNDERS);
    expect(state.settlers.length).toBeGreaterThanOrEqual(COLONY_FLOOR);
    for (const name of leaving) expect(state.settlers.some((s) => s.name === name)).toBe(false);
    expect(state.stock.food).toBeLessThanOrEqual(stock.food - COLONY_PROVISIONS.food + 1);
    expect(state.stock.food).toBeGreaterThanOrEqual(state.settlers.length * 4);
    expect(state.stock.wood).toBeLessThanOrEqual(stock.wood - COLONY_PROVISIONS.wood);
    // Far from the camp, on land, at the end of a path that starts in the village.
    expect(Math.hypot(colony.local!.x - state.camp.x, colony.local!.y - state.camp.y)).toBeGreaterThanOrEqual(11);
    expect(colony.overseas).toBe(false);
    expect(colony.local!.route[0]).toBe(state.camp.y * state.w + state.camp.x);
    expect(colony.local!.route.at(-1)).toBe(colony.local!.y * state.w + colony.local!.x);
    expect(state.chronicle.at(-1)).toMatchObject({ kind: 'colony' });
    expect(state.chronicle.at(-1)!.fact).toContain('Port-Lilas');
    // Once and for all.
    expect(foundColony(state, [])).toBe(false);
    expect(colonyReady(state)).toBe(false);
    expect(fallbackIdeas(state).some((i) => i.kind === 'colony')).toBe(false);
    // Nobody builds on the hamlet.
    state.works.push({ ...TOWER, shape: 'tower' });
    play(state, 3);
    for (const b of state.buildings) expect(Math.max(Math.abs(b.x - colony.local!.x), Math.abs(b.y - colony.local!.y))).toBeGreaterThan(1);
    // It travels in a save.
    expect(localDaughter(deserialize(serialize(state))!)).toEqual(localDaughter(state));
  });

  it('grows slowly, up to a ceiling', () => {
    const state = town();
    conclude(state, COLONY);
    play(state, 2);
    const colony = localDaughter(state)!;
    const before = colony.pop;
    for (let i = 0; i < DAY_LENGTH; i++) tickHistory(state, []);
    expect(colony.pop - before).toBeGreaterThan(0.2);
    expect(colony.pop - before).toBeLessThan(1);
    colony.pop = COLONY_MAX_POP - 0.001;
    for (let i = 0; i < 50; i++) tickHistory(state, []);
    expect(colony.pop).toBe(COLONY_MAX_POP);
    expect(tradeAmount(colony)).toBeLessThanOrEqual(TRADE_MAX);
    expect(tradeAmount({ ...colony, pop: 3 })).toBeGreaterThan(0);
    expect(tradeAmount({ ...colony, pop: 3 })).toBeLessThan(tradeAmount(colony));
  });

  it('trades once a day, a little, and never beyond what the village can hold', () => {
    const gains = (speciality: Speciality, prepare?: (s: GameState) => void): { state: GameState; events: GameEvent[]; before: GameState } => {
      const state = town();
      conclude(state, { ...COLONY, speciality });
      play(state, 2);
      localDaughter(state)!.pop = COLONY_MAX_POP;
      state.time = DAY_LENGTH * 2.6;
      // Room in the stores, so that what comes in can be counted.
      state.stock = { food: 10, wood: 10, stone: 10 };
      prepare?.(state);
      const before = structuredClone(state);
      const events: GameEvent[] = [];
      tickHistory(state, events);
      return { state, events, before };
    };
    for (const speciality of SPECIALITY_IDS) {
      const { state, events, before } = gains(speciality, (s) => s.settlers.forEach((o) => (o.mood = 50)));
      expect(events.filter((e) => e.type === 'trade').length, speciality).toBe(1);
      expect(localDaughter(state)!.trades).toBe(1);
      const got = (['food', 'wood', 'stone'] as const).map((res) => state.stock[res] - before.stock[res]);
      const mood = state.settlers[0]!.mood - before.settlers[0]!.mood;
      // One modest gift, of one kind only.
      for (const n of got) expect(n).toBeGreaterThanOrEqual(0);
      expect(got.reduce((a, n) => a + n, 0) + mood, speciality).toBeLessThanOrEqual(TRADE_MAX);
      if (speciality === 'fishers' || speciality === 'farmers') expect(got).toEqual([TRADE_MAX, 0, 0]);
      if (speciality === 'woodcutters') expect(got).toEqual([0, 12, 0]);
      if (speciality === 'quarriers') expect(got).toEqual([0, 0, 8]);
      if (speciality === 'artisans') expect(mood).toBe(4);
      if (speciality === 'scholars') expect(state.ideas + (state.quest?.progress ?? 0)).toBeGreaterThan(before.ideas + (before.quest?.progress ?? 0));
      // The same evening, nothing more.
      state.time += 5;
      tickHistory(state, events);
      expect(localDaughter(state)!.trades).toBe(1);
      state.time += DAY_LENGTH;
      tickHistory(state, events);
      expect(localDaughter(state)!.trades).toBe(2);
    }
    // A full store stays full.
    const full = gains('farmers', (s) => (s.stock.food = stockCap(s)));
    expect(full.state.stock.food).toBe(stockCap(full.state));
    // Not before the caravan is back, nor through the snow.
    expect(gains('farmers', (s) => (s.time = DAY_LENGTH * 2.3)).state.realm.settlements[0]!.trades).toBe(0);
    expect(gains('farmers', (s) => (s.time = SEASON_LENGTH * 3 + DAY_LENGTH * 0.7)).state.realm.settlements[0]!.trades).toBe(0);
  });

  it('shows its caravan on the way there and back', () => {
    const state = town();
    conclude(state, COLONY);
    play(state, 2);
    const colony = localDaughter(state)!;
    // Nobody travels on the day of the founding.
    state.time = DAY_LENGTH * 0.2;
    expect(caravanAt(state)).toBeNull();
    const at = (phase: number): ReturnType<typeof caravanAt> => {
      state.time = DAY_LENGTH * (2 + phase);
      return caravanAt(state);
    };
    expect(at(0.05)).toBeNull();
    expect(at(0.1)).toMatchObject({ x: state.camp.x, y: state.camp.y, back: false, boat: false });
    const half = at(0.2)!;
    expect(Math.hypot(half.x - state.camp.x, half.y - state.camp.y)).toBeGreaterThan(2);
    const there = at(0.2999)!;
    expect(Math.hypot(there.x - colony.local!.x, there.y - colony.local!.y)).toBeLessThan(1);
    expect(at(0.33)).toBeNull();
    expect(at(0.45)).toMatchObject({ back: true });
    expect(at(0.6)).toBeNull();
    state.time = SEASON_LENGTH * 3 + DAY_LENGTH * 0.2;
    expect(caravanAt(state)).toBeNull();
  });

  it('goes by boat once a harbour stands', () => {
    const state = town();
    conclude(state, { kind: 'building', name: 'Ponton', desc: 'Des planches sur l’eau.', effect: 'food', shape: 'pier', by: 'llm' });
    expect(state.works[0]!.shape).toBe('pier');
    // Nothing more urgent to build than what they planned themselves.
    const known = state.known;
    state.known = ['writing'];
    play(state, 3);
    state.known = known;
    state.research = { id: null, progress: 0 };
    const pier = monuments(state)[0]!;
    // On the shore: water on one side at least.
    const shore = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ].some(([dx, dy]) => state.tiles[(pier.y + dy!) * state.w + pier.x + dx!]?.terrain === 'water');
    expect(shore).toBe(true);
    pier.progress = 1;
    conclude(state, { ...COLONY, speciality: undefined });
    state.time = DAY_LENGTH * 3;
    play(state, 2);
    const colony = localDaughter(state)!;
    expect(colony.overseas).toBe(true);
    expect(colony.local!.route.length).toBeGreaterThan(3);
    for (const i of colony.local!.route) expect(state.tiles[i]!.terrain).toBe('water');
    state.time = DAY_LENGTH * 6.2;
    expect(caravanAt(state)).toMatchObject({ boat: true, back: false });
  });
  it('is a small village of its own: roofs and fields that follow its headcount, on ground the mother village leaves alone', () => {
    const state = town();
    conclude(state, COLONY);
    play(state, 2);
    const colony = localDaughter(state)!;
    const few = hamletPlots(state, colony);
    expect(few.homes.length).toBeGreaterThanOrEqual(2);
    colony.pop = COLONY_MAX_POP;
    const many = hamletPlots(state, colony);
    expect(many.homes.length).toBeGreaterThan(few.homes.length);
    expect(many.fields.length).toBeGreaterThan(few.fields.length);
    const at = colony.local!;
    tickHistory(state, []);
    for (const p of [...many.homes, ...many.fields]) {
      expect(Math.max(Math.abs(p.x - at.x), Math.abs(p.y - at.y))).toBeLessThanOrEqual(HAMLET_RADIUS);
      const tile = state.tiles[p.y * state.w + p.x]!;
      expect(tile.terrain).not.toBe('water');
      // Their own ground: no tree left where a roof stands, and nothing of the mother village.
      expect(tile.node).toBeNull();
      expect(tile.building).toBeNull();
    }
    // The mother village keeps building, never there.
    state.works.push({ ...TOWER, shape: 'tower' });
    play(state, 3);
    for (const b of state.buildings) expect(Math.max(Math.abs(b.x - at.x), Math.abs(b.y - at.y))).toBeGreaterThan(HAMLET_RADIUS);
  });

  it('becomes a quarter of the village once the two have been neighbours long enough', () => {
    const state = town();
    conclude(state, COLONY);
    play(state, 2);
    const colony = localDaughter(state)!;
    const at = colony.local!;
    colony.pop = 12.6;
    expect(hamletNeighbours(state, colony)).toBe(false);
    // The village grows up to the hamlet's door.
    let spot: { x: number; y: number } | null = null;
    for (let d = HAMLET_RADIUS + 1; d <= MERGE_REACH && !spot; d++) {
      for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]] as const) {
        const tile = state.tiles[(at.y + dy) * state.w + at.x + dx];
        if (tile && tile.terrain !== 'water' && tile.building === null) spot = { x: at.x + dx, y: at.y + dy };
      }
    }
    expect(spot).not.toBeNull();
    const hut = { id: state.nextId++, kind: 'hut' as const, x: spot!.x, y: spot!.y, progress: 1, fuel: 0, growth: 0 };
    state.buildings.push(hut);
    state.tiles[hut.y * state.w + hut.x]!.building = hut.id;
    expect(hamletNeighbours(state, colony)).toBe(true);
    // A young hamlet is left to itself.
    tickHistory(state, []);
    expect(colony.closeSince).toBeUndefined();
    colony.founded = state.time - MERGE_MIN_AGE - 1;
    tickHistory(state, []);
    expect(colony.closeSince).toBe(state.time);
    expect(localDaughter(state)).toBe(colony);
    // Neighbours for days: they are one village now.
    colony.closeSince = state.time - MERGE_AFTER;
    const plots = hamletPlots(state, colony);
    const everyone = population(state);
    const faces = state.settlers.length;
    const buildings = state.buildings.length;
    const events: GameEvent[] = [];
    tickHistory(state, events);
    expect(localDaughter(state)).toBeNull();
    expect(state.realm.settlements).toEqual([]);
    expect(state.realm.quarters).toEqual([{ name: 'Port-Lilas', x: at.x, y: at.y, joined: state.time }]);
    expect(events).toContainEqual({ type: 'merge', name: 'Port-Lilas' });
    // All twelve are of the village now, and those who had left it to found the hamlet have kept their faces.
    expect(population(state)).toBe(everyone + 12);
    expect(state.settlers.length).toBe(faces + 4);
    // Its roofs and fields are real buildings of the village from now on.
    expect(state.buildings.length).toBe(buildings + plots.homes.length + plots.fields.length);
    for (const p of plots.homes) {
      const b = state.buildings.find((o) => o.x === p.x && o.y === p.y)!;
      expect(b).toMatchObject({ kind: 'house', progress: 1 });
      expect(state.tiles[p.y * state.w + p.x]!.building).toBe(b.id);
    }
    for (const p of plots.fields) expect(state.buildings.find((o) => o.x === p.x && o.y === p.y)).toMatchObject({ kind: 'farm', progress: 1 });
    expect(state.chronicle.at(-1)).toMatchObject({ kind: 'colony' });
    expect(state.chronicle.at(-1)!.fact).toContain('Port-Lilas');
    expect(caravanAt(state)).toBeNull();
    // It was founded all the same: the ranks still count it among the daughters.
    expect(needMet(state, { daughters: 1 })).toBe(true);
    expect(needMet(state, { daughters: 2 })).toBe(false);
    // It travels in a save, and the game goes on.
    expect(deserialize(serialize(state))!.realm.quarters).toEqual(state.realm.quarters);
    play(state, 5);
    expect(localDaughter(state)).toBeNull();
  });
});

describe('older saves and odd saves', () => {
  it('gives a save from before History what it lacks', () => {
    const state = town();
    const old = JSON.parse(serialize(state)) as Record<string, unknown>;
    for (const key of ['works', 'chronicle', 'realm', 'crowd', 'rank', 'expedition', 'era', 'hardWinter', 'seasonMark', 'passingMark']) delete old[key];
    const loaded = deserialize(JSON.stringify(old))!;
    expect(localDaughter(loaded)).toBeNull();
    expect(loaded).toMatchObject({ works: [], chronicle: [], crowd: 0, expedition: null, era: -1, hardWinter: false, seasonMark: 0, passingMark: 0 });
    // They already write: their annals open on the first day back.
    play(loaded, 2);
    expect(loaded.era).toBe(0);
    expect(loaded.chronicle.map((a) => a.kind)).toEqual(['age']);
    expect(colonyReady(loaded)).toBe(true);
  });

  it('keeps nothing that is outside its closed lists', () => {
    const state = town();
    conclude(state, COLONY);
    play(state, 2);
    state.works.push({ ...TOWER, shape: 'tower' });
    state.buildings.push({ id: state.nextId++, kind: 'monument', x: 2, y: 2, progress: 1, fuel: 0, growth: 0, monument: { ...TOWER, shape: 'tower' } });
    const raw = JSON.parse(serialize(state)) as GameState;
    (raw.works[0] as { shape: string }).shape = 'pyramid';
    (raw.works[0] as { effect: string }).effect = 'gold';
    raw.works.push(null as never);
    (raw.buildings.at(-1)!.monument as { shape: string }).shape = 'rocket';
    const rawColony = raw.realm.settlements[0]!;
    (rawColony as { speciality: string }).speciality = 'pirates';
    rawColony.pop = 9999;
    rawColony.local!.route.push(-4, 1e9);
    raw.chronicle.push({ id: 1, time: 0 } as never);
    for (let i = 0; i < 200; i++) raw.chronicle.push({ id: 1000 + i, time: 1, kind: 'invention', fact: `Fait ${i}` });
    const loaded = deserialize(JSON.stringify(raw))!;
    expect(loaded.works).toEqual([{ name: TOWER.name, desc: TOWER.desc, effect: 'ideas', by: 'llm', shape: 'library' }]);
    expect(loaded.buildings.at(-1)!.monument!.shape).toBe('library');
    expect(localDaughter(loaded)).toMatchObject({ speciality: 'farmers', pop: COLONY_MAX_POP });
    expect(localDaughter(loaded)!.local!.route).toEqual(localDaughter(state)!.local!.route);
    expect(loaded.chronicle.length).toBe(CHRONICLE_MAX);
    // A village that makes no sense is simply not there.
    rawColony.local!.x = -5;
    expect(localDaughter(deserialize(JSON.stringify(raw))!)).toBeNull();
    // And the game goes on.
    play(loaded, 5);
  });
});

describe('with nobody to lead', () => {
  it('undertakes inventions, buildings and customs in turn, then a second village, without ever repeating itself', () => {
    const state = town();
    const kinds: string[] = [];
    const names = new Set<string>();
    for (let i = 0; i < 40; i++) {
      proposeFallback(state);
      const quest = state.quest!;
      expect(quest, `round ${i}`).not.toBeNull();
      expect(quest.by).toBe('game');
      expect(names.has(quest.name), quest.name).toBe(false);
      names.add(quest.name);
      kinds.push(quest.kind ?? 'invention');
      addIdeas(state, 1e7, []);
      expect(state.quest).toBeNull();
      // Plans are built at once here, so that they do not pile up.
      for (const work of state.works.splice(0)) {
        state.buildings.push({ id: state.nextId++, kind: 'monument', x: 0, y: 0, progress: 1, fuel: 0, growth: 0, monument: work });
      }
    }
    expect(kinds.slice(0, 4)).toEqual(['invention', 'building', 'invention', 'custom']);
    expect(kinds.filter((k) => k === 'colony').length).toBe(1);
    expect(kinds.indexOf('colony')).toBeGreaterThanOrEqual(4);
    expect(kinds.filter((k) => k === 'building').length).toBeGreaterThan(5);
    expect(kinds.filter((k) => k === 'custom').length).toBeGreaterThan(3);
    expect(FALLBACK_COLONIES.map((c) => c.name)).toContain(state.expedition!.name);
    expect(state.customs.every((c) => c.by === 'game')).toBe(true);
    expect(FALLBACK_CUSTOMS.map((c) => c.name)).toContain(state.customs[0]!.name);
    expect(monuments(state)[0]!.monument).toMatchObject({ name: FALLBACK_WORKS[0]!.name, shape: 'well' });
  });
});
