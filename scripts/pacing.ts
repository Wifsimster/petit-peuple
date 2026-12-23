/**
 * Pacing bench: plays whole games without a screen, with several kinds of
 * player and several seeds, and says when each thing happened.
 *
 * Nothing here changes the game. `tests/pacing.test.ts` uses it for a few wide
 * assertions; `pnpm pacing` prints the full report (it goes through Vitest
 * because the sources import each other without file extensions).
 */
import { MANNA, SKILLS, SKILL_IDS, TOOLS, TOOL_IDS, type SkillId, type ToolId } from '../src/sim/catalog';
import { CITY, LAST_RANK, RANKS, TOWN, formatPop, growthQuality, popCap, population } from '../src/sim/ranks';
import { bless, blessable, knownShare, realmPopulation } from '../src/sim/realm';
import { SEASON_LENGTH, seasonOf } from '../src/sim/seasons';
import {
  MAX_INSPIRATION,
  averageMood,
  createGame,
  giveTool,
  hasTool,
  inspirationRate,
  knows,
  manna,
  mindStage,
  missingFor,
  needsDirection,
  pet,
  proposeFallback,
  researchable,
  skillStatus,
  lessonCost,
  step,
  teach,
} from '../src/sim/sim';
import type { GameEvent, GameState } from '../src/sim/types';
import { placeOf } from '../src/sim/workshops';

/** The step of the real game (src/main.ts). */
export const DT = 1 / 30;
const STEPS_PER_SECOND = 30;

export type ProfileId = 'attentive' | 'casual' | 'revelations' | 'absent' | 'doting';
/** The four players the targets are written for. `doting` is a stress test: what cuddles alone can buy. */
export const PROFILE_IDS: readonly ProfileId[] = ['attentive', 'casual', 'revelations', 'absent'];

export const PROFILE_LABELS: Record<ProfileId, string> = {
  attentive: 'attentive (great steps, then what they pray for, then all it can pay for; tools, a cuddle a minute, manna when starving)',
  casual: 'casual (looks every 3 min, answers prayers only)',
  revelations: 'great steps only (forage, stone tools, fire, farming, wheel, writing + tools + manna when starving, they research the rest)',
  absent: 'absent after minute 10 (attentive until then, then nothing, tab left open)',
  doting: 'doting (attentive, and a cuddle every 3 s to whoever is not blushing any more)',
};

export type ActionKind = 'teach' | 'tool' | 'manna' | 'pet';

/** What a player may do, with the book-keeping the report needs. */
interface Hands {
  teach(id: SkillId): boolean;
  tool(id: ToolId): boolean;
  manna(): boolean;
  pet(): boolean;
}

/** The great steps a hurried creator teaches before anything else. They would find them alone, later. */
const GREAT_STEPS: ReadonlySet<SkillId> = new Set<SkillId>(['forage', 'stone_tools', 'fire', 'farming', 'wheel', 'writing']);

type Player = (state: GameState, hands: Hands, second: number) => void;

// The robots are creators who follow our own history: within reach, and where history had it. Peoples need not.
const available = (state: GameState, id: SkillId): boolean => skillStatus(state, id) === 'available' && SKILLS[id].history.every((h) => knows(state, h));
const hasPrayer = (state: GameState, id: string): boolean => state.prayers.some((p) => p.id === id);

/** Teaches `id`, or the first thing still missing on the way to it. */
function teachToward(state: GameState, hands: Hands, id: SkillId, depth = 0): boolean {
  if (knows(state, id) || depth > 12) return false;
  const missing = missingFor(state, [...new Set([...SKILLS[id].requires, ...SKILLS[id].history])]);
  if (!missing.length) return hands.teach(id);
  for (const m of missing) if (teachToward(state, hands, m, depth + 1)) return true;
  return false;
}

/**
 * Answers the prayers that name a need: the way to the fire, to farming, a roof, a way to
 * keep food. Returns true when one of them is still out of reach, so that the caller saves for it.
 */
function answerNeeds(state: GameState, hands: Hands): boolean {
  let waiting = false;
  const toward = (id: SkillId): void => {
    if (!knows(state, id) && !teachToward(state, hands, id)) waiting = true;
  };
  for (const p of state.prayers) {
    if (p.id === 'cold' || p.id === 'grow_fire') toward('fire');
    else if (p.id === 'grow_farming') toward('farming');
    else if (p.id === 'winter_cold') toward(knows(state, 'shelter') ? 'sewing' : 'shelter');
    else if (p.id === 'winter_soon') {
      const keep = (['pottery', 'storage', 'tally', 'tokens'] as const).find((id) => available(state, id));
      if (keep && !hands.teach(keep)) waiting = true;
    }
  }
  return waiting;
}

/** Everything as soon as it can be paid: the great steps first (and saved for), then the rest in order, then the tools nobody can make yet. */
function attentive(state: GameState, hands: Hands, second: number): void {
  if (second % 2 === 0) {
    if (hasPrayer(state, 'starving') && second % 20 === 0) hands.manna();
    let saving = false;
    for (const id of SKILL_IDS) {
      if (!GREAT_STEPS.has(id) || !available(state, id)) continue;
      if (!hands.teach(id)) saving = true;
    }
    // What they are asking for comes before the rest of the catalogue.
    if (!saving) saving = answerNeeds(state, hands);
    if (!saving) {
      for (const id of SKILL_IDS) {
        if (GREAT_STEPS.has(id) || !available(state, id)) continue;
        if (!hands.teach(id)) saving = true;
        if (saving) break;
      }
      // What they have the place for, they will make themselves.
      if (!saving) for (const id of TOOL_IDS) if (!hasTool(state, id) && missingFor(state, TOOLS[id].requires).length === 0 && !placeOf(state, TOOLS[id].at)) hands.tool(id);
    }
  }
  if (second % 60 === 30) hands.pet();
}

const CASUAL_EVERY = 180;

/** Comes back every few minutes and only answers what is asked. */
function casual(state: GameState, hands: Hands, second: number): void {
  if (second % CASUAL_EVERY !== 10) return;
  for (const p of [...state.prayers]) {
    switch (p.id) {
      case 'hungry':
        hands.teach('forage');
        break;
      case 'starving':
        hands.manna();
        break;
      case 'cold':
      case 'grow_fire':
        teachToward(state, hands, 'fire');
        break;
      case 'grow_farming':
        teachToward(state, hands, 'farming');
        break;
      case 'winter_cold':
        if (!knows(state, 'shelter')) teachToward(state, hands, 'shelter');
        else teachToward(state, hands, 'sewing');
        break;
      case 'winter_soon': {
        const keep = (['pottery', 'storage', 'tally', 'tokens'] as const).find((id) => available(state, id));
        if (!keep || !hands.teach(keep)) hands.manna();
        break;
      }
      default:
        // An event: nothing to teach, a cuddle.
        if (p.id.startsWith('event_')) hands.pet();
    }
  }
}

/** Only the great steps: the rest is theirs to find. */
function revelations(state: GameState, hands: Hands, second: number): void {
  if (second % 2 !== 0) return;
  if (hasPrayer(state, 'starving') && second % 20 === 0) hands.manna();
  for (const id of SKILL_IDS) if (GREAT_STEPS.has(id) && available(state, id)) hands.teach(id);
  for (const id of TOOL_IDS) if (!hasTool(state, id) && missingFor(state, TOOLS[id].requires).length === 0) hands.tool(id);
}

export const ABSENT_AFTER = 600;

function absent(state: GameState, hands: Hands, second: number): void {
  if (second < ABSENT_AFTER) attentive(state, hands, second);
}

/** Never stops clicking on them: up to twenty cuddles a minute, each worth a little inspiration. */
function doting(state: GameState, hands: Hands, second: number): void {
  attentive(state, hands, second);
  if (second % 3 === 1) hands.pet();
}

const PLAYERS: Record<ProfileId, Player> = { attentive, casual, revelations, absent, doting };

// ------------------------------------------------------------------ one run

export interface WinterStats {
  /** Simulated minute it began. */
  start: number;
  popStart: number;
  popEnd: number;
  foodStart: number;
  minFood: number;
  /** Seconds during which at least one settler had an empty stomach. */
  emptySeconds: number;
  /** Seconds with the « nothing left to eat » prayer. */
  starvingSeconds: number;
  /** Seconds during which at least one settler shivered at night. */
  coldSeconds: number;
  minMood: number;
  mannas: number;
}

export interface RunStats {
  profile: ProfileId;
  seed: number;
  minutes: number;
  /** Minute each skill was learnt. */
  learnt: Partial<Record<SkillId, number>>;
  by: Partial<Record<SkillId, 'creator' | 'alone'>>;
  tools: Partial<Record<ToolId, number>>;
  /** Minute each mind stage (1..3) was reached. */
  stages: Array<number | null>;
  /** Minute of the first direction chosen and of the first invention. */
  firstQuest: number | null;
  firstInvention: number | null;
  inventions: number;
  /** Population at the end of each 10 minutes. */
  pop: number[];
  /** Seconds each prayer was showing. */
  prayers: Record<string, number>;
  /** Seconds with nothing to research and no direction, before / after writing. */
  stuckSeconds: number;
  /** The same, by 10 minutes. */
  stuckBy10: number[];
  /** Longest stretch without any new skill before writing, in minutes, and the minute it began. */
  drought: { minutes: number; from: number };
  /** Actions by 10 minutes. */
  actions: Record<ActionKind, number[]>;
  inspiration: {
    earned: number;
    spent: number;
    /** Seconds spent at the cap: what is earned then is lost. */
    cappedSeconds: number;
    /** Seconds during which something was ready to be taught and could not be paid. */
    shortSeconds: number;
    /** Average by 10 minutes. */
    avgBy10: number[];
  };
  /** Lowest stock by 10 minutes, once the matching gesture is known. */
  lows: { food: number[]; wood: number[]; stone: number[] };
  /** Seconds during which at least one settler had an empty stomach. */
  emptySeconds: number;
  /** Lowest average mood after the first five minutes. */
  minMood: number;
  winters: WinterStats[];
  finalPop: number;
}

const bucket = (arr: number[], i: number, init = 0): void => {
  while (arr.length <= i) arr.push(init);
};

export interface SimOptions {
  /** Longest game, in simulated minutes. */
  minutes: number;
  /** Stops this many minutes after writing, when given. */
  afterWriting?: number;
  /** Looks at the world once a simulated second, for whoever wants to read more than the report. */
  watch?: (state: GameState, second: number, events: readonly GameEvent[]) => void;
}

export function simulate(profile: ProfileId, seed: number, options: SimOptions): RunStats {
  const state = createGame(seed);
  const events: GameEvent[] = [];
  const player = PLAYERS[profile];
  const stats: RunStats = {
    profile,
    seed,
    minutes: 0,
    learnt: {},
    by: {},
    tools: {},
    stages: [null, null, null],
    firstQuest: null,
    firstInvention: null,
    inventions: 0,
    pop: [],
    prayers: {},
    stuckSeconds: 0,
    stuckBy10: [],
    drought: { minutes: 0, from: 0 },
    actions: { teach: [], tool: [], manna: [], pet: [] },
    inspiration: { earned: 0, spent: 0, cappedSeconds: 0, shortSeconds: 0, avgBy10: [] },
    lows: { food: [], wood: [], stone: [] },
    emptySeconds: 0,
    minMood: 100,
    winters: [],
    finalPop: 0,
  };
  let b10 = 0;
  const act = (kind: ActionKind): void => {
    for (const k of ['teach', 'tool', 'manna', 'pet'] as const) bucket(stats.actions[k], b10);
    (stats.actions[kind] as number[])[b10]!++;
  };
  let petTurn = 0;
  const hands: Hands = {
    teach(id) {
      const cost = lessonCost(state);
      if (!teach(state, id, events).ok) return false;
      stats.inspiration.spent += cost;
      stats.by[id] = 'creator';
      act('teach');
      return true;
    },
    tool(id) {
      if (!giveTool(state, id, events).ok) return false;
      stats.inspiration.spent += TOOLS[id].inspirationCost;
      stats.tools[id] = state.time / 60;
      act('tool');
      return true;
    },
    manna() {
      if (!manna(state, events).ok) return false;
      stats.inspiration.spent += MANNA.inspirationCost;
      if (winter) winter.mannas++;
      act('manna');
      return true;
    },
    pet() {
      // The one who needs it most: sick first, then the saddest.
      const ready = state.settlers.filter((x) => x.petCooldown <= 0);
      if (!ready.length) return false;
      const sorted = ready.sort((a, b) => (b.sick > 0 ? 1 : 0) - (a.sick > 0 ? 1 : 0) || a.mood - b.mood);
      const s = sorted[petTurn++ % Math.min(3, sorted.length)]!;
      const before = state.inspiration;
      if (!pet(state, s.id, events)) return false;
      stats.inspiration.earned += state.inspiration - before;
      act('pet');
      return true;
    },
  };

  let winter: WinterStats | null = null;
  let lastLearn = 0;
  let insSum = 0;
  let insN = 0;
  let stop = options.minutes * 60;
  const total = options.minutes * 60;
  const seen: GameEvent[] = [];
  for (let second = 0; second < total && second < stop; second++) {
    b10 = Math.floor(second / 600);
    player(state, hands, second);
    for (let i = 0; i < STEPS_PER_SECOND; i++) {
      const before = state.inspiration;
      const rate = inspirationRate(state);
      step(state, DT, events);
      // What the cap swallows is not earned.
      stats.inspiration.earned += Math.max(0, Math.min(rate * DT, state.inspiration - before));
      if (events.length) {
        if (options.watch) seen.push(...events);
        for (const e of events) {
          if (e.type === 'learn') {
            const minute = state.time / 60;
            stats.learnt[e.skill] = minute;
            stats.by[e.skill] ??= 'alone';
            if (!knows(state, 'writing') || e.skill === 'writing') {
              const gap = minute - lastLearn;
              if (gap > stats.drought.minutes) stats.drought = { minutes: gap, from: lastLearn };
            }
            lastLearn = minute;
            if (e.skill === 'writing' && options.afterWriting !== undefined) stop = Math.min(stop, second + options.afterWriting * 60);
          } else if (e.type === 'invent') {
            stats.firstInvention ??= state.time / 60;
          }
        }
        events.length = 0;
      }
    }
    options.watch?.(state, second, seen);
    seen.length = 0;
    // In the real game whoever thinks for them answers at once (src/main.ts); here the game's own list does.
    if (needsDirection(state)) proposeFallback(state);
    // ---- once a second: what the report reads
    const minute = state.time / 60;
    const stage = mindStage(state);
    for (let k = 1; k <= stage; k++) stats.stages[k - 1] ??= minute;
    if (state.quest) stats.firstQuest ??= minute;
    for (const p of state.prayers) stats.prayers[p.id] = (stats.prayers[p.id] ?? 0) + 1;
    bucket(stats.stuckBy10, b10);
    if (!state.research.id && !state.quest && researchable(state).length === 0) {
      stats.stuckSeconds++;
      stats.stuckBy10[b10]!++;
    }
    if (state.inspiration >= MAX_INSPIRATION - 0.5) stats.inspiration.cappedSeconds++;
    const wanted = SKILL_IDS.filter((id) => available(state, id));
    if (wanted.length && lessonCost(state) > state.inspiration) stats.inspiration.shortSeconds++;
    insSum += state.inspiration;
    insN++;
    for (const res of ['food', 'wood', 'stone'] as const) {
      const known = res === 'food' ? knows(state, 'forage') : res === 'wood' ? knows(state, 'gather_wood') : knows(state, 'gather_stone');
      bucket(stats.lows[res], b10, Infinity);
      if (known && state.time > 300) stats.lows[res][b10] = Math.min(stats.lows[res][b10]!, state.stock[res]);
    }
    const empty = state.settlers.some((s) => s.hunger <= 0);
    if (empty) stats.emptySeconds++;
    const mood = averageMood(state);
    if (state.time > 300) stats.minMood = Math.min(stats.minMood, mood);
    if (seasonOf(state) === 'winter') {
      if (!winter) {
        winter = { start: minute, popStart: state.settlers.length, popEnd: 0, foodStart: state.stock.food, minFood: Infinity, emptySeconds: 0, starvingSeconds: 0, coldSeconds: 0, minMood: 100, mannas: 0 };
        stats.winters.push(winter);
      }
      winter.popEnd = state.settlers.length;
      winter.minFood = Math.min(winter.minFood, state.stock.food);
      if (empty) winter.emptySeconds++;
      if (hasPrayer(state, 'starving')) winter.starvingSeconds++;
      if (state.settlers.some((s) => s.cold)) winter.coldSeconds++;
      winter.minMood = Math.min(winter.minMood, mood);
    } else {
      winter = null;
    }
    if (second % 600 === 599) {
      stats.pop.push(state.settlers.length);
      stats.inspiration.avgBy10.push(insSum / insN);
      insSum = 0;
      insN = 0;
    }
  }
  stats.minutes = state.time / 60;
  stats.finalPop = state.settlers.length;
  stats.inventions = state.inventions.length;
  return stats;
}

export function simulateAll(profile: ProfileId, seeds: readonly number[], options: SimOptions): RunStats[] {
  return seeds.map((seed) => simulate(profile, seed, options));
}

// ------------------------------------------------------------------- report

export function median(values: readonly number[]): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const f = (n: number, digits = 0): string => (Number.isFinite(n) ? n.toFixed(digits) : '–');
const pad = (s: string, n: number): string => (s.length >= n ? s : s + ' '.repeat(n - s.length));
const lpad = (s: string, n: number): string => (s.length >= n ? s : ' '.repeat(n - s.length) + s);

/** Median across runs of the i-th bucket; runs too short to have it are left out. */
function medianBucket(runs: readonly RunStats[], get: (r: RunStats) => readonly number[], i: number): number {
  return median(runs.map((r) => get(r)[i]).filter((v): v is number => v !== undefined && Number.isFinite(v)));
}

export interface Summary {
  profile: ProfileId;
  runs: number;
  /** Median minute per skill among the runs that learnt it. */
  skill: Partial<Record<SkillId, { median: number; min: number; max: number; reached: number; creator: number }>>;
  stages: number[];
  writing: number;
  /** Meaningful actions (teach, tool, manna) per 10 minutes, median across runs. */
  idle: number[];
}

export function summarize(runs: readonly RunStats[]): Summary {
  const skill: Summary['skill'] = {};
  for (const id of SKILL_IDS) {
    const times = runs.map((r) => r.learnt[id]).filter((t): t is number => t !== undefined);
    if (!times.length) continue;
    skill[id] = {
      median: median(times),
      min: Math.min(...times),
      max: Math.max(...times),
      reached: times.length,
      creator: runs.filter((r) => r.by[id] === 'creator').length,
    };
  }
  const longest = Math.max(...runs.map((r) => Math.ceil(r.minutes / 10)));
  const idle: number[] = [];
  for (let i = 0; i < longest; i++) {
    const have = runs.filter((r) => r.minutes >= (i + 1) * 10 - 0.5);
    if (have.length < Math.ceil(runs.length / 2)) break;
    idle.push(median(have.map((r) => (r.actions.teach[i] ?? 0) + (r.actions.tool[i] ?? 0) + (r.actions.manna[i] ?? 0))));
  }
  return {
    profile: runs[0]!.profile,
    runs: runs.length,
    skill,
    stages: [0, 1, 2].map((k) => median(runs.map((r) => r.stages[k]).filter((t): t is number => t !== null && t !== undefined))),
    writing: skill.writing?.reached === runs.length ? skill.writing.median : NaN,
    idle,
  };
}

export function report(runs: readonly RunStats[]): string {
  const sum = summarize(runs);
  const n = runs.length;
  const out: string[] = [];
  out.push('', `================ ${PROFILE_LABELS[sum.profile]} — ${n} seeds (${runs.map((r) => r.seed).join(', ')})`);
  out.push(`game length (min): ${runs.map((r) => f(r.minutes)).join(', ')}`);
  out.push('', pad('skill', 16) + lpad('median', 8) + lpad('min', 7) + lpad('max', 7) + lpad('reached', 9) + lpad('creator', 9) + '   ✨cost  ideas');
  for (const id of SKILL_IDS) {
    const s = sum.skill[id];
    const def = SKILLS[id];
    const tail = `   ${lpad(String(def.inspirationCost), 5)}  ${lpad(String(def.ideaCost), 5)}${GREAT_STEPS.has(id) ? '  G' : ''}`;
    if (!s) out.push(pad(id, 16) + lpad('–', 8) + lpad('', 14) + lpad(`0/${n}`, 9) + lpad('', 9) + tail);
    else out.push(pad(id, 16) + lpad(f(s.median, 1), 8) + lpad(f(s.min, 1), 7) + lpad(f(s.max, 1), 7) + lpad(`${s.reached}/${n}`, 9) + lpad(`${s.creator}/${s.reached}`, 9) + tail);
  }
  for (const id of TOOL_IDS) {
    const times = runs.map((r) => r.tools[id]).filter((t): t is number => t !== undefined);
    out.push(pad(`tool ${id}`, 16) + lpad(f(median(times), 1), 8) + lpad(times.length ? f(Math.min(...times), 1) : '', 7) + lpad(times.length ? f(Math.max(...times), 1) : '', 7) + lpad(`${times.length}/${n}`, 9));
  }
  out.push('', `stages (median min): fire/Paléolithique ${f(sum.stages[0]!, 1)} · farming/Néolithique ${f(sum.stages[1]!, 1)} · village/Âge des villages ${f(sum.stages[2]!, 1)}`);
  const quests = runs.map((r) => r.firstQuest).filter((t): t is number => t !== null);
  const inventions = runs.map((r) => r.firstInvention).filter((t): t is number => t !== null);
  out.push(`first direction: ${f(median(quests), 1)} (${quests.length}/${n}) · first invention: ${f(median(inventions), 1)} (${inventions.length}/${n}) · inventions at the end: ${runs.map((r) => r.inventions).join(', ')}`);
  const droughts = runs.map((r) => r.drought);
  out.push(`longest wait without a new skill before writing: median ${f(median(droughts.map((d) => d.minutes)), 1)} min (per seed: ${droughts.map((d) => `${f(d.minutes, 1)} from min ${f(d.from)}`).join(' · ')})`);

  const buckets = Math.max(...runs.map((r) => r.pop.length));
  const row = (label: string, get: (r: RunStats) => readonly number[], digits = 0): string => {
    let line = pad(label, 26);
    for (let i = 0; i < buckets; i++) line += lpad(f(medianBucket(runs, get, i), digits), 5);
    return line;
  };
  let head = pad('per 10 min, up to minute', 26);
  for (let i = 0; i < buckets; i++) head += lpad(String((i + 1) * 10), 5);
  out.push('', head);
  out.push(row('population', (r) => r.pop));
  out.push(row('actions teach+tool+manna', (r) => r.actions.teach.map((t, i) => t + (r.actions.tool[i] ?? 0) + (r.actions.manna[i] ?? 0))));
  out.push(row('  teach', (r) => r.actions.teach));
  out.push(row('  tool', (r) => r.actions.tool));
  out.push(row('  manna', (r) => r.actions.manna));
  out.push(row('  cuddles', (r) => r.actions.pet));
  out.push(row('✨ average', (r) => r.inspiration.avgBy10));
  out.push(row('stuck (min)', (r) => r.stuckBy10.map((s) => s / 60), 1));
  out.push(row('lowest food', (r) => r.lows.food));
  out.push(row('lowest wood', (r) => r.lows.wood));
  out.push(row('lowest stone', (r) => r.lows.stone));

  const ids = [...new Set(runs.flatMap((r) => Object.keys(r.prayers)))].sort();
  out.push('', 'prayers, minutes showing (median, max across seeds):');
  for (const id of ids) {
    const mins = runs.map((r) => (r.prayers[id] ?? 0) / 60);
    out.push(`  ${pad(id, 16)}${lpad(f(median(mins), 1), 7)}${lpad(f(Math.max(...mins), 1), 7)}   in ${mins.filter((m) => m > 0).length}/${n} games`);
  }
  out.push(`stuck (nothing to research, no direction): median ${f(median(runs.map((r) => r.stuckSeconds / 60)), 1)} min, max ${f(Math.max(...runs.map((r) => r.stuckSeconds / 60)), 1)}`);
  const ins = runs.map((r) => r.inspiration);
  out.push(
    `✨ earned ${f(median(ins.map((i) => i.earned)))} · spent ${f(median(ins.map((i) => i.spent)))} · at the cap ${f(median(runs.map((r) => (100 * r.inspiration.cappedSeconds) / (r.minutes * 60))))} % of the time · ` +
      `something ready but too dear ${f(median(runs.map((r) => (100 * r.inspiration.shortSeconds) / (r.minutes * 60))))} % of the time`,
  );
  out.push(`someone with an empty stomach: median ${f(median(runs.map((r) => r.emptySeconds / 60)), 1)} min, max ${f(Math.max(...runs.map((r) => r.emptySeconds / 60)), 1)} · lowest average mood ${f(Math.min(...runs.map((r) => r.minMood)))} · final population ${runs.map((r) => r.finalPop).join(', ')}`);
  for (let w = 0; w < 3; w++) {
    const ws = runs.map((r) => r.winters[w]).filter((x): x is WinterStats => !!x);
    if (!ws.length) break;
    const m = (get: (x: WinterStats) => number, d = 0): string => `${f(median(ws.map(get)), d)} [${f(Math.min(...ws.map(get)), d)}–${f(Math.max(...ws.map(get)), d)}]`;
    out.push(
      `winter ${w + 1} (min ${f(median(ws.map((x) => x.start)))}–${f(median(ws.map((x) => x.start)) + SEASON_LENGTH / 60)}): pop ${m((x) => x.popStart)} → ${m((x) => x.popEnd)} · food at first snow ${m((x) => x.foodStart)} · lowest ${m((x) => x.minFood)} · ` +
        `empty stomach ${m((x) => x.emptySeconds / 60, 1)} min · starving prayer ${m((x) => x.starvingSeconds / 60, 1)} min · shivering ${m((x) => x.coldSeconds / 60, 1)} min · lowest mood ${m((x) => x.minMood)} · mannas ${m((x) => x.mannas)}`,
    );
  }
  return out.join('\n');
}

/** One line per profile: the milestones the targets are written against. */
export function milestones(all: ReadonlyArray<readonly RunStats[]>): string {
  const keys: SkillId[] = ['stone_tools', 'fire', 'shelter', 'speech', 'ritual', 'megaliths', 'storage', 'farming', 'masonry', 'tokens', 'wheel', 'writing'];
  const out = ['', pad('median minute', 14) + keys.map((k) => lpad(k.slice(0, 9), 10)).join('') + '   idle curve (actions / 10 min)'];
  for (const runs of all) {
    const sum = summarize(runs);
    out.push(pad(sum.profile, 14) + keys.map((k) => lpad(sum.skill[k] ? `${f(sum.skill[k]!.median, 1)}${sum.skill[k]!.reached < runs.length ? '*' : ''}` : '–', 10)).join('') + '   ' + sum.idle.map((v) => f(v)).join(' '));
  }
  out.push('(* not reached on every seed)');
  return out.join('\n');
}

// ------------------------------------------------------------ the long game

/**
 * The long game: from a village to a megalopolis, over tens of simulated hours.
 *
 * Up to writing the game is played exactly as by the attentive robot above, at
 * the display's thirty steps a second. From then on the world runs at the
 * coarse step of the offline catch-up (0.2 s), which is five times cheaper
 * and what most of these hours really are for a player: time away, caught up.
 * `attentive` keeps answering prayers, cuddling and blessing pioneers;
 * `idle` does nothing at all after writing.
 */
export type LongProfile = 'attentive' | 'idle';

export interface LongStats {
  seed: number;
  profile: LongProfile;
  hours: number;
  writing: number | null;
  /** Hours at which the home settlement reached each rank (by rank index). */
  ranks: Array<number | null>;
  /** Hours at which the first, fifth and tenth daughter were founded. */
  daughters: { first: number | null; fifth: number | null; tenth: number | null };
  /** Hours at which a daughter first became a town, then a city. */
  daughterTown: number | null;
  daughterCity: number | null;
  /** State every hour: population of the home settlement, visible settlers, daughters, everyone everywhere. */
  /** `known` is the share of the world out of the fog, 0..1. */
  hourly: Array<{ pop: number; visible: number; settlements: number; realm: number; quality: number; known: number }>;
  /** Visible departures from the home village, and the fewest faces it ever showed after writing. */
  departures: number;
  minVisible: number;
  blessings: number;
  /** Seconds spent full at a rank's threshold, waiting for what the next rank asks for. */
  blockedSeconds: number;
}

const COARSE_STEPS = 5;
const COARSE_DT = 1 / COARSE_STEPS;

export function simulateLong(seed: number, hours: number, profile: LongProfile = 'attentive', onHour?: (hour: number, state: GameState) => void): LongStats {
  const state = createGame(seed);
  const events: GameEvent[] = [];
  const stats: LongStats = {
    seed,
    profile,
    hours,
    writing: null,
    ranks: RANKS.map(() => null),
    daughters: { first: null, fifth: null, tenth: null },
    daughterTown: null,
    daughterCity: null,
    hourly: [],
    departures: 0,
    minVisible: Infinity,
    blessings: 0,
    blockedSeconds: 0,
  };
  stats.ranks[0] = 0;
  let petTurn = 0;
  const hands: Hands = {
    teach: (id) => teach(state, id, events).ok,
    tool: (id) => giveTool(state, id, events).ok,
    manna: () => manna(state, events).ok,
    pet() {
      const ready = state.settlers.filter((x) => x.petCooldown <= 0);
      if (!ready.length) return false;
      const s = ready.sort((a, b) => (b.sick > 0 ? 1 : 0) - (a.sick > 0 ? 1 : 0) || a.mood - b.mood)[petTurn++ % Math.min(3, ready.length)]!;
      return pet(state, s.id, events);
    },
  };
  const total = Math.round(hours * 3600);
  let qSum = 0;
  let qN = 0;
  for (let second = 0; second < total; second++) {
    const wrote = knows(state, 'writing');
    if (!wrote || profile === 'attentive') {
      attentive(state, hands, second);
      // Once they send pioneers, an attentive creator blesses them when inspiration is plentiful.
      if (wrote && second % 30 === 0 && state.inspiration > 120 && blessable(state) && bless(state, events).ok) stats.blessings++;
    }
    const steps = wrote ? COARSE_STEPS : STEPS_PER_SECOND;
    const dt = wrote ? COARSE_DT : DT;
    for (let i = 0; i < steps; i++) step(state, dt, events);
    const hour = state.time / 3600;
    for (const e of events) {
      if (e.type === 'rank') stats.ranks[e.rank] ??= hour;
      else if (e.type === 'departure') stats.departures++;
      else if (e.type === 'learn' && e.skill === 'writing') stats.writing = hour;
    }
    events.length = 0;
    if (needsDirection(state)) proposeFallback(state);
    const n = state.realm.settlements.length;
    if (n >= 1) stats.daughters.first ??= hour;
    if (n >= 5) stats.daughters.fifth ??= hour;
    if (n >= 10) stats.daughters.tenth ??= hour;
    if (second % 60 === 0) {
      if (state.realm.settlements.some((d) => d.rank >= TOWN)) stats.daughterTown ??= hour;
      if (state.realm.settlements.some((d) => d.rank >= CITY)) stats.daughterCity ??= hour;
    }
    if (wrote) {
      stats.minVisible = Math.min(stats.minVisible, state.settlers.length);
      if (state.rank < LAST_RANK && population(state) >= popCap(state)) stats.blockedSeconds++;
      qSum += growthQuality(state);
      qN++;
    }
    if (second % 3600 === 3599) {
      stats.hourly.push({ pop: population(state), visible: state.settlers.length, settlements: n, realm: realmPopulation(state), quality: qN ? qSum / qN : 0, known: knownShare(state) });
      qSum = 0;
      qN = 0;
      onHour?.((second + 1) / 3600, state);
    }
  }
  return stats;
}

/** The measured timeline of the long game, one line per seed and a line of medians. */
export function reportLong(runs: readonly LongStats[]): string {
  const h = (v: number | null): string => lpad(v === null ? '–' : v.toFixed(1), 6);
  const lines: string[] = [];
  const first = runs[0];
  if (!first) return '';
  lines.push(`Le long jeu (${first.profile}), ${first.hours} h simulées — heures pour atteindre chaque rang`);
  lines.push(`${pad('graine', 8)}${lpad('écrit', 6)}${RANKS.slice(1).map((r) => lpad(r.name.slice(0, 6), 7)).join('')}  ${lpad('1re f.', 6)}${lpad('5e', 6)}${lpad('10e', 6)}${lpad('f.ville', 8)}${lpad('f.cité', 7)}  filles  départs  visibles≥  bloqué(min)`);
  for (const r of runs) {
    lines.push(
      `${pad(String(r.seed), 8)}${h(r.writing)}${r.ranks.slice(1).map((v) => ` ${h(v)}`).join('')}  ${h(r.daughters.first)}${h(r.daughters.fifth)}${h(r.daughters.tenth)}  ${h(r.daughterTown)} ${h(r.daughterCity)}  ${lpad(String(r.hourly.at(-1)?.settlements ?? 0), 6)}  ${lpad(String(r.departures), 7)}  ${lpad(String(r.minVisible), 9)}  ${lpad(String(Math.round(r.blockedSeconds / 60)), 10)}`,
    );
  }
  const med = (get: (r: LongStats) => number | null): number | null => {
    const v = runs.map(get);
    return v.some((x) => x === null) ? null : median(v as number[]);
  };
  lines.push(`${pad('médiane', 8)}${h(med((r) => r.writing))}${RANKS.slice(1).map((_, i) => ` ${h(med((r) => r.ranks[i + 1] ?? null))}`).join('')}`);
  const every = Math.max(1, Math.floor(first.hours / 12));
  lines.push(`Population du foyer (et du peuple entier), toutes les ${every} h, graine ${first.seed} :`);
  lines.push(first.hourly.filter((_, i) => (i + 1) % every === 0).map((x, i) => `${(i + 1) * every} h: ${formatPop(x.pop)} (${formatPop(x.realm)}, ${x.settlements} filles, ${Math.round(x.known * 100)} % du monde connu, q=${x.quality.toFixed(2)})`).join(' · '));
  return lines.join('\n');
}
