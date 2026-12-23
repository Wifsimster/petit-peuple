import { describe, expect, it } from 'vitest';
import { instinct, normalize, parseIntent } from '../src/llm/mind';
import { MODELS } from '../src/render/assets';
import { isGear } from '../src/render/assets/gear';
import { PLACE_KINDS, PLACE_TOP } from '../src/render/assets/workshops';
import { AT_PLACE, WITH_TOOL, making } from '../src/render/doings';
import { SKILL_IDS, SKILLS, TOOLS, TOOL_IDS } from '../src/sim/catalog';
import { CHORES } from '../src/sim/chores';
import { applyIntent } from '../src/sim/creator';
import { shoreSite } from '../src/sim/history';
import { WISH_COST, appoint, makeableTools, toolFor, toolMade, wishFor } from '../src/sim/keepers';
import { ADULT_AGE, DAY_LENGTH } from '../src/sim/seasons';
import { deserialize, serialize } from '../src/sim/save';
import { createGame, planBuildings, step } from '../src/sim/sim';
import type { Building, GameEvent, GameState, WorkshopKind } from '../src/sim/types';
import { PLACE_WORDS, WORKSHOPS, WORKSHOP_KINDS, gains, inside, isWorkshop, keptBy, nextPlace, possible, wished } from '../src/sim/workshops';
import { newsOf } from '../src/ui/herald';
import { cardOf, leadOf, placeTip, placesOf, toolsOf, wallHtml } from '../src/ui/works';

/** A village of `people` who know everything there is to know, with nothing built. */
function learned(people = 12, seed = 3): GameState {
  const state = createGame(seed);
  state.known = [...SKILL_IDS];
  state.inspiration = 500;
  const [first] = state.settlers;
  while (state.settlers.length < people) state.settlers.push({ ...structuredClone(first!), id: state.nextId++, name: `Ami ${state.settlers.length}` });
  for (const s of state.settlers) s.age = ADULT_AGE + 5;
  return state;
}

/** Puts a place there, finished long enough ago to be lived in. */
function stand(state: GameState, kind: WorkshopKind, progress = 1): Building {
  const b: Building = { id: state.nextId++, kind, x: 5, y: 5, progress, fuel: 0, growth: 0, since: state.time - 5 * DAY_LENGTH };
  state.buildings.push(b);
  return b;
}

const anywhere = (): boolean => true;

describe('the catalogue of places and tools', () => {
  it.each(WORKSHOP_KINDS)('%s can be drawn, tended and asked for', (kind) => {
    const def = WORKSHOPS[kind];
    expect(PLACE_KINDS).toContain(kind);
    expect(PLACE_TOP[kind]).toBeGreaterThan(0);
    expect(AT_PLACE[kind]).toBeDefined();
    expect(CHORES[kind].place).toBe(kind);
    expect(def.the).toMatch(/^(le |la |les |l’)/);
    expect(def.requires.every((r) => r in SKILLS)).toBe(true);
    expect(PLACE_WORDS[kind].length).toBeGreaterThan(0);
    // What the creator types is compared without accents nor capitals.
    for (const word of PLACE_WORDS[kind]) expect(normalize(word)).toBe(word);
  });

  it.each(TOOL_IDS)('%s can be made somewhere, held and used', (id) => {
    const def = TOOLS[id];
    expect(isWorkshop(def.at)).toBe(true);
    expect(WITH_TOOL[id]).toBeDefined();
    expect(making(id)).toBeDefined();
    if (isGear(id)) expect(Object.keys(MODELS).some((m) => m.includes(id))).toBe(true);
    expect(CHORES[`use:${id}`]).toBeDefined();
    expect(def.requires.every((r) => r in SKILLS)).toBe(true);
  });

  it('is large, and no two things in it bear the same name', () => {
    expect(WORKSHOP_KINDS.length).toBeGreaterThanOrEqual(33);
    expect(TOOL_IDS.length).toBeGreaterThanOrEqual(34);
    const names = [...WORKSHOP_KINDS.map((k) => WORKSHOPS[k].name), ...TOOL_IDS.map((t) => TOOLS[t].name)];
    expect(new Set(names).size).toBe(names.length);
  });

  it('says where something is made in good French', () => {
    expect(inside('le séchoir')).toBe('au séchoir');
    expect(inside('la forge')).toBe('à la forge');
    expect(inside('les bains')).toBe('aux bains');
    expect(inside('l’aire de taille')).toBe('à l’aire de taille');
  });

  it('takes no word of the language for a place', () => {
    expect(isWorkshop('constructor')).toBe(false);
    expect(isWorkshop('hut')).toBe(false);
    expect(isWorkshop('oven')).toBe(true);
  });
});

describe('one place after another', () => {
  it('waits for the skills and for enough people', () => {
    const state = learned(2);
    expect(possible(state, 'baths')).toBe(false);
    expect(nextPlace(createGame(1), anywhere)).toBeNull();
    expect(possible(learned(WORKSHOPS.baths.pop), 'baths')).toBe(true);
  });

  it('never starts a second one before the first is done, and breathes in between', () => {
    const state = learned();
    state.time = 10 * DAY_LENGTH;
    const first = nextPlace(state, anywhere)!;
    expect(first).not.toBeNull();
    const b = stand(state, first, 0.4);
    expect(nextPlace(state, anywhere)).toBeNull();
    b.progress = 1;
    b.since = state.time;
    expect(nextPlace(state, anywhere)).toBeNull();
    state.time += 2 * DAY_LENGTH;
    const second = nextPlace(state, anywhere);
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
  });

  it('skips what has nowhere to stand', () => {
    const state = learned(24);
    state.time = 10 * DAY_LENGTH;
    const inland = nextPlace(state, (k) => !WORKSHOPS[k].shore);
    expect(inland && WORKSHOPS[inland].shore).toBeFalsy();
    expect(nextPlace(state, () => false)).toBeNull();
  });

  it('is raised for real, by people one can name', () => {
    const state = createGame(3);
    state.known = ['forage', 'gather_wood', 'gather_stone', 'stone_tools', 'fire', 'shelter'].filter((id) => id in SKILLS) as GameState['known'];
    const events: GameEvent[] = [];
    let opened: GameEvent | undefined;
    for (let i = 0; i < 6 * DAY_LENGTH * 10 && !opened; i++) {
      state.stock = { food: 60, wood: 60, stone: 60 };
      step(state, 0.1, events);
      opened = events.find((e) => e.type === 'built' && isWorkshop(e.kind));
      events.length = 0;
    }
    expect(opened).toBeDefined();
    const place = state.buildings.find((b) => isWorkshop(b.kind) && b.progress >= 1)!;
    expect(place.keeperName).toBe(state.settlers.find((s) => s.id === place.keeper)?.name);
    expect(newsOf(state, [opened!])).toMatchObject([{ tone: 'find', opens: { work: place.kind } }]);
  });

  it('gives each shore place some room', () => {
    const state = learned();
    const spots = [shoreSite(state)!];
    for (let i = 0; i < 2; i++) {
      const { x, y } = spots[spots.length - 1]!;
      const b = { ...stand(state, 'boatyard'), x, y };
      state.buildings[state.buildings.length - 1] = b;
      state.tiles[y * state.w + x]!.building = b.id;
      spots.push(shoreSite(state)!);
    }
    for (const [i, a] of spots.entries()) for (const b of spots.slice(0, i)) expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThan(1);
  });
});

describe('who answers for a place', () => {
  it('is found for each, the work being shared', () => {
    const state = learned(4);
    for (const kind of ['oven', 'well', 'potter', 'weaver'] as const) stand(state, kind);
    appoint(state);
    expect(state.settlers.map((s) => keptBy(state, s).length)).toEqual([1, 1, 1, 1]);
  });

  it('is never a child', () => {
    const state = learned(3);
    for (const s of state.settlers) s.age = 1;
    const oven = stand(state, 'oven');
    appoint(state);
    expect(oven.keeper).toBeUndefined();
  });

  it('is replaced once they are gone, and the journal remembers whom', () => {
    const state = learned(4);
    const oven = stand(state, 'oven');
    appoint(state);
    const before = oven.keeperName!;
    state.settlers = state.settlers.filter((s) => s.id !== oven.keeper);
    appoint(state);
    expect(state.settlers.some((s) => s.id === oven.keeper)).toBe(true);
    expect(state.log.some((l) => l.text.includes(before) && l.text.includes(oven.keeperName!))).toBe(true);
  });
});

describe('a new tool', () => {
  it('needs the place it is made in, lived in for a while', () => {
    const state = learned();
    expect(makeableTools(state)).toEqual([]);
    const oven = stand(state, 'knap');
    appoint(state);
    const keeper = state.settlers.find((s) => s.id === oven.keeper)!;
    expect(makeableTools(state).every((id) => TOOLS[id].at === 'knap')).toBe(true);
    expect(toolFor(state, keeper)).not.toBeNull();
    oven.since = state.time;
    expect(toolFor(state, keeper)).toBeNull();
  });

  it('is signed, told once, and followed by some rest', () => {
    const state = learned();
    stand(state, 'knap');
    appoint(state);
    const s = state.settlers[0]!;
    const id = makeableTools(state)[0]!;
    const events: GameEvent[] = [];
    toolMade(state, s, id, events);
    expect(state.tools).toContain(id);
    expect(state.makers[id]).toEqual({ by: s.name, time: state.time });
    expect(newsOf(state, events)).toMatchObject([{ title: `Nouvel outil : ${TOOLS[id].name}`, opens: { work: id } }]);
    expect(state.settlers.every((o) => toolFor(state, o) === null)).toBe(true);
    const held = [...state.tools];
    toolMade(state, state.settlers[1]!, id, events);
    expect(state.tools).toEqual(held);
    expect(state.makers[id]!.by).toBe(s.name);
  });

  it('comes from home, not from a village one looks into', () => {
    const state = learned();
    stand(state, 'knap');
    appoint(state);
    state.town = {} as GameState['town'];
    expect(state.settlers.every((s) => toolFor(state, s) === null)).toBe(true);
  });

  it('makes life easier along with the places, all added up', () => {
    const state = learned();
    expect(gains(state)).toEqual({});
    stand(state, 'oven');
    stand(state, 'well', 0.5);
    expect(gains(state)).toEqual(WORKSHOPS.oven.gain);
  });
});

describe('the idea of a place, whispered', () => {
  it('is paid for, and comes before the others', () => {
    const state = learned();
    state.time = 10 * DAY_LENGTH;
    expect(wishFor(state, 'apiary')).toEqual({ ok: true });
    expect(state.inspiration).toBeCloseTo(500 - WISH_COST);
    expect(nextPlace(state, anywhere)).toBe('apiary');
    expect(leadOf(state, 'places')).toContain(WORKSHOPS.apiary.the.slice(3));
  });

  it('is one at a time', () => {
    const state = learned();
    wishFor(state, 'apiary');
    expect(wishFor(state, 'well')).toEqual({ ok: false, reason: 'busy' });
  });

  it('does with half the people, not with fewer', () => {
    const half = Math.ceil(WORKSHOPS.oven.pop / 2);
    const state = learned(half);
    expect(possible(state, 'oven')).toBe(false);
    expect(wishFor(state, 'oven')).toEqual({ ok: true });
    expect(possible(state, 'oven')).toBe(true);
    const few = learned(2);
    expect(wishFor(few, 'baths')).toEqual({ ok: false, reason: 'locked' });
    expect(few.inspiration).toBe(500);
  });

  it('is refused for what stands already, or costs too much', () => {
    const state = learned();
    stand(state, 'oven');
    expect(wishFor(state, 'oven')).toEqual({ ok: false, reason: 'known' });
    state.inspiration = WISH_COST - 5;
    expect(wishFor(state, 'well')).toMatchObject({ ok: false, reason: 'inspiration' });
    expect(state.wish).toBeUndefined();
  });

  it('is forgotten when nothing can come of it any more', () => {
    const state = learned();
    wishFor(state, 'apiary');
    state.settlers.length = 2;
    expect(wished(state)).toBeNull();
    expect(wishFor(state, 'knap')).toEqual({ ok: true });
  });

  it('is gone once the work has begun', () => {
    const state = learned();
    state.time = 10 * DAY_LENGTH;
    wishFor(state, 'apiary');
    for (const kind of ['campfire', 'shrine', ...Array<'house'>(8).fill('house'), ...Array<'farm'>(10).fill('farm'), 'granary', 'granary', 'granary'] as const) {
      state.buildings.push({ id: state.nextId++, kind, x: 0, y: 0, progress: 1, fuel: 0, growth: 0 });
    }
    state.stock = { food: 200, wood: 200, stone: 200 };
    planBuildings(state);
    expect(state.buildings.some((b) => b.kind === 'apiary')).toBe(true);
    expect(state.wish).toBeUndefined();
  });

  it('can be put in words, by whoever has no model to listen', () => {
    const state = learned();
    expect(instinct('Construisez un four à pain !', state).target).toEqual({ type: 'place', id: 'oven' });
    expect(instinct('Et si vous creusiez un puits ?', state).target).toEqual({ type: 'place', id: 'well' });
    // Named in passing, it is nothing to build.
    expect(instinct('le four est froid', state).target?.type).not.toBe('place');
    expect(parseIntent('{"id":"oven","reply":"Oui !"}')).toMatchObject({ target: { type: 'place', id: 'oven' } });
    expect(applyIntent(state, { target: { type: 'place', id: 'oven' }, reply: '' }, [])).toBe('wished');
    expect(applyIntent(state, { target: { type: 'place', id: 'well' }, reply: '' }, [])).toBe('busy');
    expect(state.wish).toBe('oven');
  });
});

describe('what a save says of places and tools', () => {
  it('is kept', () => {
    const state = learned();
    stand(state, 'oven');
    appoint(state);
    toolMade(state, state.settlers[0]!, 'rope', []);
    wishFor(state, 'apiary');
    const again = deserialize(serialize(state))!;
    expect(again.makers).toEqual(state.makers);
    expect(again.wish).toBe('apiary');
    expect(again.buildings.find((b) => b.kind === 'oven')).toMatchObject({ keeper: state.buildings.find((b) => b.kind === 'oven')!.keeper });
  });

  it('is mended when it makes no sense, or was never there', () => {
    const state = learned();
    const raw = JSON.parse(serialize(state)) as Record<string, unknown>;
    delete raw.makers;
    raw.wish = 'constructor';
    raw.nextTool = 'tomorrow';
    const mended = deserialize(JSON.stringify(raw))!;
    expect(mended.makers).toEqual({});
    expect(mended.wish).toBeUndefined();
    expect(mended.nextTool).toBeUndefined();
    raw.makers = { rope: { by: 'Zoé', time: 4 }, axe: { by: 3 }, hammer: { by: 'Zoé', time: 2 }, hoe: null };
    expect(deserialize(JSON.stringify(raw))!.makers).toEqual({ rope: { by: 'Zoé', time: 4 } });
  });
});

describe('the walls of places and tools', () => {
  it('sort what is there from what is not', () => {
    const state = learned();
    stand(state, 'oven');
    stand(state, 'well', 0.3);
    appoint(state);
    const of = (id: WorkshopKind) => placesOf(state).find((w) => w.id === id)!;
    expect(of('oven')).toMatchObject({ stand: 'there', about: state.buildings.find((b) => b.kind === 'oven')!.keeperName });
    expect(of('well')).toMatchObject({ stand: 'going', about: 'en chantier, 30 %' });
    expect(of('apiary').stand).toBe('open');
    expect(leadOf(state, 'places')).toContain(WORKSHOPS.well.the);
    state.tools = ['axe'];
    expect(toolsOf(state).find((w) => w.id === 'axe')).toMatchObject({ stand: 'there', about: 'offert par toi' });
  });

  it('name nothing of what nobody can imagine', () => {
    const state = createGame(1);
    for (const wall of ['places', 'tools'] as const) {
      const html = wallHtml(state, wall, null);
      const far = (wall === 'places' ? placesOf(state) : toolsOf(state)).filter((w) => w.stand === 'far');
      expect(far.length).toBeGreaterThan(10);
      for (const w of far) {
        expect(html).not.toContain(`data-work="${w.id}"`);
        expect(html).not.toContain(`>${w.name}<`);
      }
      expect(html).toContain(`Et ${far.length} autres`);
    }
  });

  it('offer what is within reach, for what it costs', () => {
    const state = learned();
    expect(cardOf(state, 'apiary')).toContain('data-wish="apiary"');
    expect(cardOf(state, 'apiary')).not.toContain('disabled');
    state.inspiration = 2;
    expect(cardOf(state, 'apiary')).toContain('Il te manque 10 ✨');
    expect(cardOf(state, 'sickle')).toContain('disabled');
    state.inspiration = 500;
    wishFor(state, 'apiary');
    expect(cardOf(state, 'well')).toContain('une idée à la fois');
  });

  it('let no name written by somebody else be read as a page', () => {
    const state = learned();
    const oven = stand(state, 'oven');
    appoint(state);
    const evil = '<img src=x onerror=alert(1)>';
    oven.keeperName = evil;
    state.settlers.find((s) => s.id === oven.keeper)!.name = evil;
    state.tools = ['rope'];
    state.makers.rope = { by: evil, time: 0 };
    for (const html of [wallHtml(state, 'places', null), wallHtml(state, 'tools', 'rope'), cardOf(state, 'rope'), placeTip(state, oven)!]) {
      expect(html).toContain('&lt;img');
      expect(html).not.toContain(evil);
    }
  });

  it.each([...WORKSHOP_KINDS, ...TOOL_IDS])('tell the story of %s, with where it comes from', (id) => {
    for (const state of [createGame(1), learned(24)]) {
      const html = cardOf(state, id);
      expect(html).toContain('class="work-fact"');
      expect(html).toContain('href="https://');
      expect(html).not.toMatch(/undefined|null|NaN/);
    }
  });

  it('say nothing of a roof that is no workshop', () => {
    const state = learned();
    expect(placeTip(state, { ...stand(state, 'oven'), kind: 'hut' })).toBeNull();
    expect(placeTip(state, stand(state, 'well', 0.5))).toContain('en chantier, 50 %');
  });
});
