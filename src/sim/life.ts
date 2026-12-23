import { dawnDaily } from './daily';
import { gains } from './workshops';
import { dawnDoom } from './doom';
import { childrenOf, keeper, milestone, of, parentsOf, partnerOf, remember, siblingsOf, stoneOf } from './people';
import { DAY_LENGTH, HAPPENINGS, HAPPENING_KINDS, SEASONS, seasonOf } from './seasons';
import {
  ADULT_AGE,
  BUILDINGS,
  averageMood,
  dayNumber,
  housing,
  isNight,
  knows,
  litFire,
  pushChat,
  pushLog,
  sanctuary,
  say,
  voiced,
} from './sim';
import type { Building, GameEvent, GameState, HappeningKind, Prayer, Settler } from './types';
import { rand, randInt } from './world';

/**
 * What makes the world resist a little: the turn of the seasons, rare events,
 * old age and, after a long life, a peaceful passing.
 *
 * The rules that keep it gentle all live here:
 * - one event at a time, always with an end, never a hardship on a village
 *   that is already struggling, never the same hardship twice in a row;
 * - these small events never kill: what does is in `doom.ts`;
 * - an elder only joins the ancestors once burials are known, never while the
 *   creator is away, never below a safe population, never leaving young
 *   children alone, and never two close together.
 */

// ------------------------------------------------------------------- elders

/** Hair turns white after 36 days (more than three hours and a half): late enough to have a story to tell. */
export const ELDER_AGE = 36 * DAY_LENGTH;
/** A long life: nobody joins the ancestors before 60 days (six hours). */
export const PASSING_AGE = 60 * DAY_LENGTH;
/** The village never goes below this many people because of a passing. */
export const PASSING_FLOOR = 8;
/** At least eight days between two passings: longer than the slowest birth (under four days), so the people can always grow back. */
export const PASSING_GAP = 8 * DAY_LENGTH;
/** Each dawn it could happen, it usually does not: about one farewell a year at most. */
export const PASSING_CHANCE = 0.2;
/** The village is sad for a day, then keeps the memory. */
export const MOURNING = DAY_LENGTH;
/** How many minds an elder is worth when ideas come by just being there: they have seen a lot. */
export const ELDER_WISDOM = 3;
/** How much faster a child grows up within earshot of an elder's stories. */
export const ELDER_TEACHING = 1.25;
export const ELDER_EARSHOT = 4;
export const MAX_ANCESTORS = 24;
/** What a farewell takes from everyone's mood on the spot; twice as much for the family. */
const GRIEF = 12;

/** Elders are the oldest few, never a crowd: at most one villager in five, so there are always hands for the work. */
export const elderQuota = (pop: number): number => Math.floor(pop / 5);

const able = (s: Settler): boolean => s.age >= ADULT_AGE && !s.elder && s.sick <= 0;

/** True when too few able adults are left for the elders to rest: they then lend a hand like everyone else. */
export function eldersHelp(state: GameState): boolean {
  let n = 0;
  for (const s of state.settlers) if (able(s)) n++;
  return n < Math.max(2, Math.ceil(state.settlers.length / 4));
}

export function promoteElders(state: GameState): void {
  const quota = elderQuota(state.settlers.length);
  let elders = state.settlers.filter((s) => s.elder).length;
  const next = state.settlers.filter((s) => !s.elder && s.age >= ELDER_AGE).sort((a, b) => b.age - a.age);
  for (const s of next) {
    if (elders >= quota) break;
    s.elder = true;
    elders++;
    milestone(state, s, 'Fait partie des anciens du village, avec ses cheveux blancs');
    pushLog(state, 'story', `Les cheveux ${of(s.name)} sont devenus tout blancs. Fini les lourdes charges : place aux histoires, que les petits adorent.`, { what: 'elder', who: [s.id] });
  }
}

/** Once a second: an elder with a child nearby sometimes starts a story. */
function tellStories(state: GameState, events: GameEvent[]): void {
  if (isNight(state)) return;
  for (const s of state.settlers) {
    if (!s.elder || s.say || s.task.kind === 'sleep') continue;
    const child = state.settlers.find((c) => c.age < ADULT_AGE && Math.hypot(c.x - s.x, c.y - s.y) < ELDER_EARSHOT);
    if (!child || rand(state) >= 0.03) continue;
    say(
      s,
      voiced(state, [
        ['Ooooh… *mime une très grosse bête*', 'Hou ! Hou ! *montre le ciel, puis son cœur*'],
        ['Avant… grand froid !', 'Écoute ! Vieux temps…', 'Moi, petit… pas feu !'],
        ['Approche, je vais te raconter…', 'Quand j’étais jeune, on ne savait presque rien !', 'De mon temps, on comptait sur ses doigts.', 'Je me souviens du tout premier feu…'],
      ]),
      4,
    );
    events.push({ type: 'heart', x: child.x, y: child.y });
  }
}

// ------------------------------------------------------------------ passing

/** True while the village has enough on its plate: the world then adds nothing to it. */
export function troubled(state: GameState): boolean {
  if (state.mourning > 0) return true;
  if (state.happening && HAPPENINGS[state.happening.kind].hardship) return true;
  if (averageMood(state) < 45) return true;
  if (state.settlers.some((s) => s.sick > 0 || s.hunger < 15)) return true;
  if (state.buildings.some((b) => b.damaged)) return true;
  return knows(state, 'forage') && state.stock.food < state.settlers.length;
}

/** Why this elder stays, whatever their age; null when nothing holds them back. */
function heldBack(state: GameState, s: Settler): string | null {
  if (keeper(state) === s) return 'keeper';
  // Young children are never left without the last of their parents.
  const young = childrenOf(state, s).some((c) => c.age < ADULT_AGE);
  if (young && !partnerOf(state, s)) return 'children';
  return null;
}

/**
 * The elder who may join the ancestors this morning, if every condition is met.
 * Kept apart from the roll of the dice so that the guards can be tested one by one.
 */
export function passingCandidate(state: GameState): Settler | null {
  if (!knows(state, 'ritual') || !sanctuary(state)) return null;
  // Nobody leaves while the creator is away: they wait to say goodbye.
  if (state.away) return null;
  if (state.settlers.length <= PASSING_FLOOR) return null;
  if (state.ancestors.length && state.time - state.lastPassing < PASSING_GAP) return null;
  if (troubled(state)) return null;
  const old = state.settlers
    .filter((s) => s.elder && s.age >= PASSING_AGE && !heldBack(state, s))
    .sort((a, b) => b.age - a.age);
  return old[0] ?? null;
}

/** A peaceful passing: a line in the journal, a memory for the family, a stone near the sanctuary. */
export function passOn(state: GameState, s: Settler, events: GameEvent[]): void {
  const at = state.settlers.indexOf(s);
  if (at < 0) return;
  // Family is looked up while they are still among the others.
  const partner = partnerOf(state, s);
  const children = childrenOf(state, s);
  const siblings = siblingsOf(state, s);
  const parents = parentsOf(state, s);
  state.settlers.splice(at, 1);
  state.ancestors.push(stoneOf(state, s));
  if (state.ancestors.length > MAX_ANCESTORS) state.ancestors.splice(0, state.ancestors.length - MAX_ANCESTORS);
  state.lastPassing = state.time;
  state.mourning = state.time + MOURNING;
  // A moment of sadness for everyone, deeper for those who were closest.
  const family = new Set<Settler>([...children, ...siblings, ...parents, ...(partner ? [partner] : [])]);
  for (const o of state.settlers) o.mood = Math.max(0, o.mood - (family.has(o) ? GRIEF * 2 : GRIEF));

  const days = Math.round(s.age / DAY_LENGTH);
  const text =
    `${s.name} a fermé les yeux à l’aube, paisiblement, au milieu des siens, après une longue vie de ${days} jours. ` +
    `${s.name} a rejoint les ancêtres : une pierre fleurie garde son souvenir près du ${sanctuary(state) ? 'sanctuaire' : 'feu'}.` +
    (state.belief ? ` Le village confie son repos à sa croyance : ${state.belief.name}.` : '');
  pushLog(state, 'story', text, { what: 'death' });
  pushChat(state, 'system', text);
  if (partner) milestone(state, partner, `${s.name}, son amour, veille désormais parmi les ancêtres`);
  for (const c of children) milestone(state, c, `${s.name}, son parent, a rejoint les ancêtres après une longue vie`);
  for (const o of siblings) milestone(state, o, `${s.name}, de sa fratrie, a rejoint les ancêtres`);
  for (const p of parents) milestone(state, p, `${s.name}, son enfant aux cheveux blancs, a rejoint les ancêtres`);
  const close = partner ?? children[0] ?? siblings[0];
  if (close) {
    say(close, voiced(state, [['Oooh… *pose une fleur*'], [`${s.name}… dors bien.`], [`Dors bien, ${s.name}. On ne t’oubliera pas.`, `Merci pour tout, ${s.name}.`]]), 6);
  }
  const place = sanctuary(state) ?? state.camp;
  events.push({ type: 'farewell', name: s.name });
  events.push({ type: 'sparkle', x: place.x, y: place.y });
}

function endMourning(state: GameState): void {
  state.mourning = 0;
  const last = state.ancestors[state.ancestors.length - 1];
  if (!last) return;
  pushLog(state, 'story', `Les larmes sèchent. Le souvenir ${of(last.name)} reste auprès du ${sanctuary(state) ? 'sanctuaire' : 'feu'} et réchauffe le village.`);
  for (const s of state.settlers) s.mood = Math.min(100, s.mood + 4);
}

// --------------------------------------------------------------- happenings

/** Quiet days before the world first thinks of something. */
const FIRST_HAPPENING = 4 * DAY_LENGTH;
/** Between two events: 2.5 to 5 days. */
const HAPPENING_GAP: readonly [number, number] = [2.5 * DAY_LENGTH, 5 * DAY_LENGTH];
/** How long a cold lasts when nothing eases it. */
export const COLD_LENGTH = 1.2 * DAY_LENGTH;
/** What a cuddle and a manna take off a cold, in seconds. */
export const CUDDLE_CURE = DAY_LENGTH / 4;
export const MANNA_CURE = DAY_LENGTH / 6;
/** How much of a building a storm leaves standing. */
const STORM_LEAVES = 0.35;
/** The rain lasts at least this long, even if the roof is mended at once. */
const STORM_MIN = DAY_LENGTH / 4;

export const firstHappening = (): number => FIRST_HAPPENING;

/** Buildings a storm may shake: never the fire (they would be cold) nor the sacred place. */
function fragile(state: GameState): Building[] {
  return state.buildings.filter((b) => b.progress >= 1 && b.kind !== 'campfire' && b.kind !== 'shrine');
}

/** Whether this event makes sense for this village today. */
function possible(state: GameState, kind: HappeningKind): boolean {
  switch (kind) {
    case 'dry':
    case 'frost':
    case 'bumper':
      return knows(state, 'forage');
    case 'storm':
      // A storm never piles on top of a village already busy rebuilding.
      return fragile(state).length > 0 && state.buildings.filter((b) => b.progress < 1).length <= 1;
    case 'cold':
      return state.settlers.length >= 3;
    case 'shoal':
      return knows(state, 'fishing');
    case 'rainbow':
      return true;
  }
}

/**
 * Starts an event now. Returns false when one is already under way or when it
 * makes no sense here (a shoal for people who cannot fish).
 */
export function startHappening(state: GameState, kind: HappeningKind, events: GameEvent[]): boolean {
  if (state.happening || !possible(state, kind)) return false;
  const def = HAPPENINGS[kind];
  const happening = { kind, started: state.time, until: state.time + def.days * DAY_LENGTH, buildingId: null as number | null };
  let line: string;
  switch (kind) {
    case 'dry':
      line = 'Pas une goutte depuis des jours : la terre se craquelle, champs et buissons tournent au ralenti.';
      break;
    case 'frost':
      line = 'Un grand gel s’abat sur le village : tout est figé, même les buissons.';
      break;
    case 'storm': {
      const targets = fragile(state);
      const b = targets[randInt(state, targets.length)] as Building;
      b.progress = STORM_LEAVES;
      b.damaged = true;
      b.growth = 0;
      happening.buildingId = b.id;
      line = `Un gros orage éclate ! Le vent a malmené un bâtiment (${BUILDINGS[b.kind].name}) : personne n’a rien, mais il faudra le remettre debout.`;
      break;
    }
    case 'cold': {
      // One or two, never enough to stop the village; those who shiver catch it first.
      const count = state.settlers.length >= 6 ? 1 + randInt(state, 2) : 1;
      const pool = [...state.settlers];
      const names: string[] = [];
      for (let i = 0; i < count; i++) {
        const shivering = pool.filter((o) => o.cold);
        const from = shivering.length ? shivering : pool;
        const s = from[randInt(state, from.length)] as Settler;
        pool.splice(pool.indexOf(s), 1);
        s.sick = COLD_LENGTH;
        remember(state, s, 'A attrapé un gros rhume');
        say(s, 'Atchoum !', 3);
        names.push(s.name);
      }
      line = `Atchoum ! ${names.join(' et ')} ${names.length > 1 ? 'ont' : 'a'} attrapé un rhume. Rien de grave : du repos et de la chaleur, et il n’y paraîtra plus.`;
      break;
    }
    case 'shoal':
      line = 'Un banc de poissons frétille près du rivage : la pêche est miraculeuse !';
      break;
    case 'bumper':
      line = 'Quelle abondance ! Les buissons croulent sous les baies et les épis sont lourds.';
      break;
    case 'rainbow':
      line = 'Un arc-en-ciel enjambe le ciel ! Tout le village lève le nez, émerveillé.';
      for (const s of state.settlers) s.mood = Math.min(100, s.mood + 5);
      break;
  }
  state.happening = happening;
  if (def.hardship) state.lastHardship = kind;
  pushLog(state, 'story', `${def.emoji} ${line}`);
  events.push({ type: 'happening', kind });
  return true;
}

/** Ends the event under way and lets the world rest for a few days. */
export function endHappening(state: GameState): void {
  const happening = state.happening;
  if (!happening) return;
  const def = HAPPENINGS[happening.kind];
  state.happening = null;
  // A cold never outlasts its event.
  if (happening.kind === 'cold') for (const s of state.settlers) s.sick = 0;
  pushLog(state, 'story', `${def.emoji} ${def.ending}`);
  const [min, max] = HAPPENING_GAP;
  state.nextHappening = state.time + min + rand(state) * (max - min);
}

function tickHappening(state: GameState): void {
  const happening = state.happening;
  if (!happening) return;
  let over = state.time >= happening.until;
  if (happening.kind === 'storm') {
    const b = state.buildings.find((x) => x.id === happening.buildingId);
    if ((!b || b.progress >= 1) && state.time - happening.started >= STORM_MIN) over = true;
  } else if (happening.kind === 'cold') {
    if (!state.settlers.some((s) => s.sick > 0)) over = true;
  }
  if (over) endHappening(state);
}

/** Warmth, a hot meal and a roof each make a cold pass faster; nothing makes it worse. */
function tickColds(state: GameState): void {
  if (!state.settlers.some((s) => s.sick > 0)) return;
  const fire = !!litFire(state);
  const beds = housing(state);
  const meal = fire && knows(state, 'cooking') && state.stock.food >= 1;
  const care = gains(state).health ?? 0;
  state.settlers.forEach((s, i) => {
    if (s.sick <= 0) return;
    const ease = (1 + (fire ? 0.5 : 0) + (meal ? 0.5 : 0) + (i < beds ? 0.5 : 0)) * (1 + care);
    s.sick = Math.max(0, s.sick - ease);
    if (s.sick <= 0) say(s, voiced(state, [['Aaah ! *respire à fond*'], ['Mieux ! Guéri !'], ['Ça y est, je respire ! Merci d’avoir veillé sur moi.']]), 4);
    else if (!s.say && rand(state) < 0.05) say(s, voiced(state, [['Atchoum !', 'Snif…'], ['Atchoum ! Nez…', 'Snif… froid…'], ['Atchoum !', 'Snif… j’ai le nez tout bouché.', 'Une bonne soupe, et ça ira…']]), 3);
  });
}

/** Draws what happens next: gifts at any time, hardships only for a village that is doing fine. */
function drawHappening(state: GameState, events: GameEvent[]): void {
  if (!knows(state, 'forage')) return;
  const season = seasonOf(state);
  // A hardship is a call for the creator: there is no point in one while nobody can answer.
  const spared = state.away || troubled(state);
  const kinds = HAPPENING_KINDS.filter((kind) => {
    const def = HAPPENINGS[kind];
    if (def.weights[season] <= 0 || !possible(state, kind)) return false;
    return !def.hardship || (!spared && kind !== state.lastHardship);
  });
  let total = 0;
  for (const kind of kinds) total += HAPPENINGS[kind].weights[season];
  if (total <= 0) return;
  let roll = rand(state) * total;
  for (const kind of kinds) {
    roll -= HAPPENINGS[kind].weights[season];
    if (roll < 0) {
      startHappening(state, kind, events);
      return;
    }
  }
}

/** What the people say about the event under way: every one of them comes with a way to help. */
export function happeningPrayer(state: GameState): Prayer | null {
  const happening = state.happening;
  if (!happening) return null;
  const def = HAPPENINGS[happening.kind];
  let text = def.prayer;
  if (happening.kind === 'storm') {
    const b = state.buildings.find((x) => x.id === happening.buildingId);
    if (b) text = `L’orage a abîmé un bâtiment (${BUILDINGS[b.kind].name})…`;
  } else if (happening.kind === 'cold') {
    const sick = state.settlers.filter((s) => s.sick > 0).map((s) => s.name);
    if (sick.length) text = `Atchoum ! ${sick.join(' et ')} ${sick.length > 1 ? 'ont' : 'a'} le nez qui coule et grelotte…`;
  }
  return { id: `event_${happening.kind}`, text, hint: def.hint };
}

// --------------------------------------------------------------------- tick

/** Once a simulated second, from the simulation's slow tick. */
export function tickLife(state: GameState, events: GameEvent[]): void {
  tickColds(state);
  tickHappening(state);
  if (state.mourning > 0 && state.time >= state.mourning) endMourning(state);
  tellStories(state, events);
  const day = dayNumber(state);
  if (day === state.dayMark) return;
  const before = seasonOf({ time: (state.dayMark - 1) * DAY_LENGTH });
  state.dayMark = day;
  dawn(state, before, events);
}

/** Everything that happens at first light: the season turns, hair whitens, the world thinks of something. */
function dawn(state: GameState, before: ReturnType<typeof seasonOf>, events: GameEvent[]): void {
  const season = seasonOf(state);
  if (season !== before) {
    pushLog(state, 'story', `${SEASONS[season].emoji} ${SEASONS[season].arrival}`);
    if (season === 'winter') {
      // The last berries fall with the first snow: what was not put aside is lost.
      for (const tile of state.tiles) if (tile.node?.kind === 'bush') tile.node.amount = 0;
    }
    events.push({ type: 'season', season });
  }
  promoteElders(state);
  dawnDaily(state);
  dawnDoom(state, events);
  const leaving = passingCandidate(state);
  if (leaving && rand(state) < PASSING_CHANCE) passOn(state, leaving, events);
  if (!state.happening && state.time >= state.nextHappening) {
    drawHappening(state, events);
    // Nothing fitted today: the world looks again tomorrow.
    if (!state.happening) state.nextHappening = state.time + DAY_LENGTH * 0.5;
  }
}
