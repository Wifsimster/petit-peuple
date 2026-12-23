import { SKILL_IDS, TOOL_IDS, type SkillId, type ToolId } from './catalog';
import { backfillCiv } from './civ';
import { backfillDaily } from './daily';
import { backfillDoom } from './doom';
import { backfillHistory } from './history';
import { ELDER_AGE, PASSING_AGE } from './life';
import { backfillSettler } from './people';
import { backfillRun } from './run';
import { backfillTrails } from './trails';
import { DAY_LENGTH, PACE } from './seasons';
import { ADULT_AGE, pushLog, step } from './sim';
import { backfillTowns } from './towns';
import type { GameEvent, GameState } from './types';

export const KEY = 'petit-peuple-save-v1';
/** Offline progress is capped: the world waits for its creator, but not forever. */
export const MAX_OFFLINE_SECONDS = 2 * 3600;
const OFFLINE_STEP = 0.2;

export function serialize(state: GameState): string {
  return JSON.stringify(state);
}

/** Returns null for anything that is not a save this version can run. */
export function deserialize(json: string): GameState | null {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const s = data as Partial<GameState>;
  if (s.version !== 1 || typeof s.w !== 'number' || typeof s.h !== 'number') return null;
  if (!Array.isArray(s.tiles) || s.tiles.length !== s.w * s.h) return null;
  // An empty village is only a save when it is the ruins of a people that fell.
  if (!Array.isArray(s.settlers) || (s.settlers.length === 0 && !s.doom?.fallen) || !Array.isArray(s.buildings)) return null;
  if (!Array.isArray(s.known) || !Array.isArray(s.tools) || !s.stock || !s.camp || !s.research) return null;
  if (typeof s.time !== 'number' || !Number.isFinite(s.time)) return null;
  const state = s as GameState;
  // A world from the time of short days is stretched before anything else reads the time.
  if (!Array.isArray((s as { bonds?: unknown }).bonds)) stretch(state);
  // Fields added since the first saves.
  if (!Array.isArray(state.inventions)) state.inventions = [];
  if (state.quest === undefined) state.quest = null;
  if (typeof state.questWait !== 'number') state.questWait = 0;
  if (!Array.isArray(state.customs)) state.customs = [];
  if (state.notion === undefined) state.notion = null;
  if (state.belief === undefined) state.belief = null;
  if (typeof state.beliefWait !== 'number') state.beliefWait = 0;
  if (state.people === undefined) state.people = null;
  if (!Array.isArray(state.formerNames)) state.formerNames = [];
  if (typeof state.nameWait !== 'number') state.nameWait = 0;
  if (!Array.isArray(state.chat)) state.chat = [];
  // Seasons, events and elders: an older save wakes up on a quiet day, with a few more before anything happens.
  if (state.happening === undefined) state.happening = null;
  if (typeof state.nextHappening !== 'number') state.nextHappening = state.time + 3 * DAY_LENGTH;
  if (state.lastHardship === undefined) state.lastHardship = null;
  if (typeof state.dayMark !== 'number') state.dayMark = Math.floor(state.time / DAY_LENGTH) + 1;
  if (!Array.isArray(state.ancestors)) state.ancestors = [];
  if (typeof state.mourning !== 'number') state.mourning = 0;
  if (typeof state.lastPassing !== 'number') state.lastPassing = 0;
  // A save written in the middle of a catch-up is read by a creator who is back.
  state.away = false;
  // Whether a mind leads is for the running game to say, never for a file.
  delete state.led;
  for (const settler of state.settlers) backfillSettler(settler, state.seed);
  // Their days: what is between them, what they made, what is going on tonight.
  backfillDaily(state);
  // Their own tree of knowledge comes first: their civilisation's steps are named after it.
  backfillTrails(state);
  backfillRun(state);
  // History: their own buildings, their annals, the daughter village.
  backfillHistory(state);
  backfillCiv(state);
  backfillDoom(state);
  backfillTowns(state);
  // A world from before the fog of war has long been walked from end to end.
  if (!Array.isArray(state.seen) || state.seen.length !== state.tiles.length) {
    state.seen = state.tiles.map(() => 1);
    state.mapped = true;
  }
  state.mapped = state.mapped === true;
  state.fog = state.mapped ? 0 : state.tiles.reduce((n, t, i) => n + (t.terrain !== 'water' && !state.seen[i] ? 1 : 0), 0);
  // A save from a build with other content must not carry unknown ids around.
  state.known = state.known.filter((id): id is SkillId => (SKILL_IDS as readonly string[]).includes(id));
  state.tools = state.tools.filter((id): id is ToolId => (TOOL_IDS as readonly string[]).includes(id));
  if (state.research.id && !(SKILL_IDS as readonly string[]).includes(state.research.id)) {
    state.research = { id: null, progress: 0 };
  }
  return state;
}

/** A day used to last three minutes, childhood less than a day, and hair turned white after eighteen. */
const SHORT = { day: 180, adult: 150, elder: 18 * 180, passing: 28 * 180 } as const;
/** Where a world of short days notes a moment in simulated seconds. */
const TIMES = new Set(['time', 'until', 'started', 'founded', 'lastDeparture', 'closeSince', 'joined', 'left', 'arrives', 'incidentAt', 'turns', 'back', 'lostAt', 'lastScout', 'next', 'alone', 'sick', 'nextHappening', 'mourning', 'lastPassing']);

/**
 * Days were made twice as long: a world from before is stretched with them, so
 * that it wakes up on the same day of the same season, with everyone at the
 * same point of their life, instead of being thrown back to half its history.
 */
function stretch(state: GameState): void {
  const k = DAY_LENGTH / SHORT.day;
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === 'number') {
        if (TIMES.has(key)) (node as Record<string, number>)[key] = value * k;
      } else walk(value);
    }
  };
  for (const s of state.settlers) if (Number.isFinite(s.age)) s.age = sameAge(s.age);
  const { tiles, ...rest } = state;
  walk(rest);
  state.time *= k;
  for (const key of ['nextHappening', 'mourning', 'lastPassing'] as const) if (typeof state[key] === 'number') state[key] *= k;
}

/** The same point of a life, whose seasons have all grown longer, though not all as much. */
function sameAge(age: number): number {
  const from = [0, SHORT.adult, SHORT.elder, SHORT.passing];
  const to = [0, ADULT_AGE, ELDER_AGE, PASSING_AGE];
  for (let i = 1; i < from.length; i++) {
    const [a, b, c, d] = [from[i - 1], from[i], to[i - 1], to[i]] as [number, number, number, number];
    if (age < b) return c + ((age - a) / (b - a)) * (d - c);
  }
  return PASSING_AGE + (age - SHORT.passing) * (DAY_LENGTH / SHORT.day);
}

export function saveToStorage(state: GameState): void {
  state.savedAt = Date.now();
  try {
    localStorage.setItem(KEY, serialize(state));
  } catch {
    // Storage full or disabled. The daughter villages can be drawn anew, the home village cannot: it is saved alone if need be.
    try {
      if (state.towns) localStorage.setItem(KEY, serialize({ ...state, towns: undefined }));
    } catch {
      // The game keeps running, it only cannot be resumed.
    }
  }
}

export function loadFromStorage(): GameState | null {
  try {
    const json = localStorage.getItem(KEY);
    return json ? deserialize(json) : null;
  } catch {
    return null;
  }
}

export function clearStorage(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Runs the simulation quickly through `seconds` of absence (capped). Returns the seconds simulated. */
export function fastForward(state: GameState, seconds: number): number {
  const away = Math.min(MAX_OFFLINE_SECONDS, Math.max(0, seconds));
  const events: GameEvent[] = [];
  const steps = Math.floor(away / OFFLINE_STEP);
  // While the creator is away, nobody joins the ancestors: they wait to say goodbye.
  const was = state.away;
  state.away = true;
  try {
    for (let i = 0; i < steps; i++) {
      step(state, OFFLINE_STEP, events);
      events.length = 0;
    }
  } finally {
    state.away = was;
  }
  return away;
}

/** Lets the village live through the time the game was closed. Returns the real seconds it made up for. */
export function catchUp(state: GameState, now: number): number {
  if (!state.savedAt) return 0;
  const gap = (now - state.savedAt) / 1000;
  if (gap < 20) return 0;
  // The village went on at the pace it has under one's eyes.
  const away = Math.min(MAX_OFFLINE_SECONDS, gap);
  fastForward(state, away * PACE);
  for (const s of state.settlers) s.say = null;
  pushLog(state, 'system', `Pendant ton absence (${Math.max(1, Math.round(away / 60))} min), la vie a continué au village.`);
  return away;
}
