/**
 * The experiment, without a screen: the same islands (the same seeds) played
 * by several models, each alone, to see how far each one leads its people
 * before it falls.
 *
 * Conditions are the same for every model: no creator, no help, no memory of
 * the peoples before (each run starts from nothing), one model for the whole
 * run, and time stands still while the model thinks, so that a slow server
 * is not a worse strategist. A run ends when the people falls, when the
 * horizon is reached, or when its budget of requests is spent.
 *
 * `pnpm bench` runs it (see tests/bench.test.ts for the settings); it goes
 * through Vitest, like the pacing bench, because the sources import each
 * other without file extensions.
 */
import { chat, type Connection } from '../src/llm/client';
import { Mind } from '../src/llm/mind';
import { CAUSES, type DeathCause } from '../src/sim/doom';
import { RANKS } from '../src/sim/ranks';
import { noteModel, runRecord, type RunRecord } from '../src/sim/run';
import { applyChoice, atCrossroads, createGame, dayNumber, mindStage, researchable, step, type MindChoice } from '../src/sim/sim';
import type { GameEvent, GameState } from '../src/sim/types';

/** The step of the real game (src/main.ts). */
const DT = 1 / 30;
/** Simulated seconds before a mind that gave nothing usable is asked again: the real game waits about as long. */
const RETRY = 20;

/** What the mind decides at a crossroads; null for an answer that could not be read. */
export type Think = (state: GameState) => Promise<MindChoice | null>;

export interface BenchRun {
  model: string;
  seed: number;
  /** Days lived, the most they ever were, and how it ended. */
  days: number;
  peak: number;
  end: 'fallen' | 'horizon' | 'budget';
  cause: DeathCause | null;
  record: RunRecord;
  /** Requests made, and what they used when the server says. */
  calls: number;
  tokens: { input: number; output: number };
}

export interface RunOptions {
  /** Simulated days after which the run stops, the people still alive. */
  days: number;
  /** Most requests one run may make. */
  calls: number;
  /** Told now and then how the run goes. */
  progress?: (line: string) => void;
}

/** One people, led from its first day to its end by `think` alone. */
export async function benchRun(model: string, seed: number, think: Think, opts: RunOptions, usage: () => { input: number; output: number } = () => ({ input: 0, output: 0 })): Promise<BenchRun> {
  const state = createGame(seed);
  const events: GameEvent[] = [];
  let calls = 0;
  let nextAsk = 0;
  let end: BenchRun['end'] = 'horizon';
  let lastDay = 0;
  while (!state.doom.fallen && dayNumber(state) <= opts.days) {
    if (atCrossroads(state) && state.time >= nextAsk) {
      if (calls >= opts.calls) {
        end = 'budget';
        break;
      }
      state.led = true;
      calls++;
      const choice = await think(state);
      if (!applyChoice(state, choice)) nextAsk = state.time + RETRY;
    }
    // A simulated second, as the real game plays it.
    for (let i = 0; i < 30 && !state.doom.fallen; i++) {
      step(state, DT, events);
      events.length = 0;
    }
    noteModel(state, model, 1);
    if (opts.progress && dayNumber(state) >= lastDay + 10) {
      lastDay = dayNumber(state);
      opts.progress(`${model} · graine ${seed} · jour ${lastDay} · ${state.settlers.length} âmes · ${state.known.length} savoirs · ${calls} requêtes`);
    }
  }
  if (state.doom.fallen) end = 'fallen';
  return {
    model,
    seed,
    days: state.doom.fallen?.days ?? dayNumber(state),
    peak: state.doom.best,
    end,
    cause: state.doom.fallen?.cause ?? null,
    record: runRecord(state),
    calls,
    tokens: usage(),
  };
}

/**
 * A mind bound to one model of one OpenAI-compatible server, and nothing
 * else: no lighter or heavier model takes over as the people grows, so the
 * whole run says something about that model. `base` is the URL in front of
 * /v1/... (http://localhost:11434 for Ollama, the dev server's /llm/claude
 * for a signed-in subscription…).
 */
export function serverMind(base: string, model: string): { think: Think; usage: () => { input: number; output: number } } {
  const conn = (): Connection => ({ providerId: 'bench', providerName: 'Banc d’essai', base: base.replace(/\/+$/, ''), models: [{ id: model, size: 8 }] });
  const mind = new Mind([], 'bench');
  const tokens = { input: 0, output: 0 };
  mind.onSpend = () => {
    const t = mind.book.total.bench;
    if (t) Object.assign(tokens, { input: t.input, output: t.output });
  };
  return {
    usage: () => ({ ...tokens }),
    think: async (state) => {
      // A server that failed once is tried again: a run is not lost to a hiccup, it is counted as a silence.
      if (!mind.conn) mind.conn = conn();
      mind.model = model;
      mind.status = 'connected';
      mind.setStage(mindStage(state));
      mind.model = model;
      return mind.path(state, researchable(state), '');
    },
  };
}

/** Checks that a server answers with this model before a run is spent on it. */
export async function reachable(base: string, model: string): Promise<string | null> {
  try {
    await chat({ providerId: 'bench', providerName: 'Banc d’essai', base: base.replace(/\/+$/, ''), models: [{ id: model, size: 8 }] }, model, [{ role: 'user', content: 'Bonjour' }], { maxTokens: 4, temperature: 0, timeoutMs: 180_000 });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

const median = (values: readonly number[]): number => {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return 0;
  return v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2;
};

/** The comparison, one line per model, best first, then every run. */
export function benchReport(runs: readonly BenchRun[], horizon: number): string {
  const models = [...new Set(runs.map((r) => r.model))];
  const rows = models
    .map((model) => {
      const mine = runs.filter((r) => r.model === model);
      const asked = mine.reduce((n, r) => n + r.record.choices + r.record.silences + r.record.refusals, 0);
      return {
        model,
        mine,
        days: median(mine.map((r) => r.days)),
        alive: mine.filter((r) => r.end !== 'fallen').length,
        peak: Math.max(...mine.map((r) => r.peak)),
        rank: Math.max(...mine.map((r) => r.record.rank)),
        known: median(mine.map((r) => r.record.known)),
        valid: asked ? mine.reduce((n, r) => n + r.record.choices, 0) / asked : 0,
        calls: mine.reduce((n, r) => n + r.calls, 0),
      };
    })
    .sort((a, b) => b.alive - a.alive || b.days - a.days || b.known - a.known);
  const pad = (s: string, n: number): string => s.slice(0, n).padEnd(n);
  const lines = [
    `Banc d'essai : ${runs.length} peuple${runs.length > 1 ? 's' : ''}, horizon ${horizon} jours, sans aide ni mémoire.`,
    '',
    `${pad('modèle', 28)} ${pad('vivants', 8)} ${pad('jours', 7)} ${pad('âmes', 6)} ${pad('rang', 12)} ${pad('savoirs', 8)} ${pad('valides', 8)} requêtes`,
    ...rows.map(
      (r) =>
        `${pad(r.model, 28)} ${pad(`${r.alive}/${r.mine.length}`, 8)} ${pad(String(Math.round(r.days)), 7)} ${pad(String(r.peak), 6)} ${pad(RANKS[r.rank]?.name ?? '', 12)} ${pad(String(r.known), 8)} ${pad(`${Math.round(r.valid * 100)} %`, 8)} ${r.calls}`,
    ),
    '',
    'jours, savoirs : médianes ; âmes, rang : record ; valides : part des choix que le jeu a pu appliquer.',
    '',
    ...runs.map(
      (r) =>
        `- ${r.model} · graine ${r.seed} : ${r.days} jours, ${r.peak} âmes, ${RANKS[r.record.rank]?.name ?? ''}, ${r.record.known} savoirs, ${
          r.end === 'fallen' ? `éteint ${r.cause ? CAUSES[r.cause].of : ''}` : r.end === 'budget' ? 'arrêté : budget de requêtes épuisé' : 'toujours en vie'
        } · d'abord : ${r.record.first.slice(0, 5).join(', ') || 'rien'}`,
    ),
  ];
  return lines.join('\n');
}
