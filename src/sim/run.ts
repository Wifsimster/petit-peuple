import { skillName } from './trails';
import type { GameState, RunSheet } from './types';

/**
 * The record of one people, for the experiment the game is: how far can a
 * civilisation go, led by a given model, before it falls? It counts which
 * models led them and for how long, how often their mind answered something
 * usable, and every help the creator gave, so that two runs are compared for
 * what they really were.
 */

export function emptyRun(): RunSheet {
  return { models: {}, help: { lessons: 0, gifts: 0, manna: 0, ideas: 0 }, choices: 0, silences: 0, refusals: 0, bestRank: 0 };
}

/** True once a mind has led them: from then on the game never chooses in its place. */
export function mindLed(state: GameState): boolean {
  return Object.keys(state.run.models).length > 0;
}

/** A model thought for them during `dt` simulated seconds. */
export function noteModel(state: GameState, model: string, dt: number): void {
  const name = model.slice(0, 80);
  state.run.models[name] = (state.run.models[name] ?? 0) + dt;
}

/** The model that led them longest, or null when none did. */
export function mainModel(run: RunSheet): string | null {
  let best: string | null = null;
  for (const [model, time] of Object.entries(run.models)) if (best === null || time > (run.models[best] ?? 0)) best = model;
  return best;
}

/** Every help the creator gave, in one number. */
export function helpCount(run: Pick<RunSheet, 'help'>): number {
  return run.help.lessons + run.help.gifts + run.help.manna + run.help.ideas;
}

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/** Saves from before the record, or broken ones, come back with a clean sheet. */
export function backfillRun(state: GameState): void {
  const raw = (state as { run?: Partial<RunSheet> }).run;
  const run = emptyRun();
  if (raw && typeof raw === 'object') {
    if (raw.models && typeof raw.models === 'object') for (const [m, t] of Object.entries(raw.models)) if (count(t)) run.models[m.slice(0, 80)] = count(t);
    const help = (raw.help ?? {}) as Partial<RunSheet['help']>;
    run.help = { lessons: Math.floor(count(help.lessons)), gifts: Math.floor(count(help.gifts)), manna: Math.floor(count(help.manna)), ideas: Math.floor(count(help.ideas)) };
    run.choices = Math.floor(count(raw.choices));
    run.silences = Math.floor(count(raw.silences));
    run.refusals = Math.floor(count(raw.refusals));
    if (typeof raw.refusal === 'string' && raw.refusal) run.refusal = raw.refusal.slice(0, 300);
    run.bestRank = Math.floor(count(raw.bestRank));
  }
  state.run = run;
}

/** What is kept of a people once it fell: enough to compare the minds that led peoples. */
export interface RunRecord {
  /** The model that led them longest, and every model that led them. */
  model: string | null;
  models: string[];
  /** The highest rank they reached (index into RANKS), how many skills and works of their own they had. */
  rank: number;
  known: number;
  own: number;
  help: RunSheet['help'];
  choices: number;
  silences: number;
  refusals: number;
  /** Their first discoveries, in order, under their own names. */
  first: string[];
}

export function runRecord(state: GameState): RunRecord {
  const run = state.run;
  return {
    model: mainModel(run),
    models: Object.keys(run.models),
    rank: Math.max(run.bestRank, state.rank),
    known: state.known.length,
    own: state.civ.steps.filter((s) => !s.skill).length,
    help: { ...run.help },
    choices: run.choices,
    silences: run.silences,
    refusals: run.refusals,
    first: state.known.slice(0, 8).map((id) => skillName(state, id)),
  };
}

/** Reads a stored record, keeping only what is well formed. */
export function parseRecord(raw: unknown): RunRecord | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<RunRecord>;
  const n = (v: unknown): number => Math.floor(count(v));
  const words = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max).map((x) => x.slice(0, 80)) : []);
  const help = (r.help ?? {}) as Partial<RunSheet['help']>;
  return {
    model: typeof r.model === 'string' && r.model ? r.model.slice(0, 80) : null,
    models: words(r.models, 12),
    rank: n(r.rank),
    known: n(r.known),
    own: n(r.own),
    help: { lessons: n(help.lessons), gifts: n(help.gifts), manna: n(help.manna), ideas: n(help.ideas) },
    choices: n(r.choices),
    silences: n(r.silences),
    refusals: n(r.refusals),
    first: words(r.first, 8),
  };
}

/** One line of the comparison between minds: how the peoples a model led fared. */
export interface ModelRow {
  model: string;
  peoples: number;
  bestDays: number;
  medianDays: number;
  peak: number;
  rank: number;
  /** Creator's helps per people, on average: a run helped a lot says less about its mind. */
  help: number;
  /** Share of its choices the game could apply (0..1). */
  reliability: number;
}

/** The fallen peoples that kept a record, grouped by the model that led them longest, best first. */
export function compareModels(falls: ReadonlyArray<{ days: number; peak: number; record?: RunRecord }>): ModelRow[] {
  const groups = new Map<string, Array<{ days: number; peak: number; record: RunRecord }>>();
  for (const f of falls) {
    if (!f.record?.model) continue;
    const list = groups.get(f.record.model) ?? [];
    list.push({ days: f.days, peak: f.peak, record: f.record });
    groups.set(f.record.model, list);
  }
  const rows: ModelRow[] = [];
  for (const [model, list] of groups) {
    const days = list.map((f) => f.days).sort((a, b) => a - b);
    const asked = list.reduce((n, f) => n + f.record.choices + f.record.silences + f.record.refusals, 0);
    rows.push({
      model,
      peoples: list.length,
      bestDays: days[days.length - 1] ?? 0,
      medianDays: days.length % 2 ? days[(days.length - 1) / 2]! : (days[days.length / 2 - 1]! + days[days.length / 2]!) / 2,
      peak: Math.max(...list.map((f) => f.peak)),
      rank: Math.max(...list.map((f) => f.record.rank)),
      help: list.reduce((n, f) => n + f.record.help.lessons + f.record.help.gifts + f.record.help.manna + f.record.help.ideas, 0) / list.length,
      reliability: asked ? list.reduce((n, f) => n + f.record.choices, 0) / asked : 0,
    });
  }
  return rows.sort((a, b) => b.medianDays - a.medianDays || b.bestDays - a.bestDays);
}
