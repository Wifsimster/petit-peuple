import { describe, expect, it } from 'vitest';
import { benchReport, benchRun, reachable, serverMind, type BenchRun, type Think } from '../scripts/bench';
import { LEVERS } from '../src/sim/catalog';
import { researchable } from '../src/sim/sim';

/**
 * The experiment without a screen (scripts/bench.ts). `pnpm bench` plays the same islands with
 * several models of one OpenAI-compatible server and prints how far each one led its people:
 *
 *   BENCH_URL=http://localhost:11434 BENCH_MODELS=llama3.2:3b,qwen2.5:7b pnpm bench
 *
 * BENCH_SEEDS (default 1,2,3) chooses the islands, BENCH_DAYS (default 120) the horizon,
 * BENCH_CALLS (default 400) the most requests a single people may cost, BENCH_OUT (default
 * bench-results.json) where the detail is written. Every request is a real call to the server:
 * models × seeds peoples, up to BENCH_CALLS requests each.
 *
 * Without BENCH=1, only the checks below run, with scripted minds and no server at all.
 */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

describe.runIf(env.BENCH === '1')('bench', () => {
  it('plays the same islands with every model and compares them', { timeout: 24 * 3_600_000 }, async () => {
    const base = env.BENCH_URL ?? '';
    const models = (env.BENCH_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean);
    if (!base || !models.length) throw new Error('Il faut BENCH_URL (le serveur, compatible OpenAI) et BENCH_MODELS (les modèles, séparés par des virgules).');
    const seeds = (env.BENCH_SEEDS ?? '1,2,3').split(',').map(Number);
    const days = Number(env.BENCH_DAYS ?? 120);
    const calls = Number(env.BENCH_CALLS ?? 400);
    const runs: BenchRun[] = [];
    for (const model of models) {
      const problem = await reachable(base, model);
      if (problem) {
        console.log(`${model} : injoignable (${problem}), passé.`);
        continue;
      }
      for (const seed of seeds) {
        const mind = serverMind(base, model);
        const run = await benchRun(model, seed, mind.think, { days, calls, progress: (line) => console.log(line) }, mind.usage);
        runs.push(run);
        console.log(`${model} · graine ${seed} : ${run.days} jours, ${run.end}`);
      }
    }
    const report = benchReport(runs, days);
    console.log(`\n${report}`);
    const { writeFileSync } = await import('node:fs');
    writeFileSync(env.BENCH_OUT ?? 'bench-results.json', JSON.stringify({ at: new Date().toISOString(), base, seeds, days, calls, runs }, null, 2));
    expect(runs.length).toBeGreaterThan(0);
  });
});

describe.skipIf(env.BENCH === '1')('the bench, with scripted minds', () => {
  // Always the first thing within reach, under a name of its own: a mind that never fails to answer.
  const eager: Think = async (state) => {
    const [id] = researchable(state);
    if (!id) return { idea: { name: `Œuvre ${state.time.toFixed(0)}`, desc: 'Une œuvre à eux.', effect: 'mood', by: 'llm' } };
    return { discover: { trails: [{ name: `Piste ${id}`, desc: 'Une découverte à eux.', skill: id }], choose: `Piste ${id}`, why: '' } };
  };
  const silent: Think = async () => null;

  it('leads a people from nothing, alone, and keeps its record', async () => {
    const run = await benchRun('eager', 1, eager, { days: 25, calls: 200 });
    expect(run.end).not.toBe('budget');
    expect(run.days).toBeGreaterThan(20);
    expect(run.record.known).toBeGreaterThan(5);
    expect(run.record).toMatchObject({ model: 'eager', silences: 0, help: { lessons: 0, gifts: 0, manna: 0, ideas: 0 } });
    expect(run.record.first[0]).toMatch(/^Piste /);
    // Same island, same mind, same story: a run can be played again.
    const again = await benchRun('eager', 1, eager, { days: 25, calls: 200 });
    expect(again.record.first).toEqual(run.record.first);
    expect(again.days).toBe(run.days);
  });

  it('lets a silent mind leave its people waiting, and stops at the budget', async () => {
    const run = await benchRun('silent', 1, silent, { days: 25, calls: 12 });
    expect(run.end).toBe('budget');
    expect(run.calls).toBe(12);
    expect(run.record.known).toBe(0);
    expect(run.record.silences).toBe(12);
    const eagerRun = await benchRun('eager', 1, eager, { days: 25, calls: 200 });
    const report = benchReport([eagerRun, run], 25);
    // The mind that answered comes first; every run has its line.
    expect(report.indexOf('eager')).toBeLessThan(report.indexOf('silent'));
    expect(report).toContain('budget de requêtes épuisé');
    expect(report.split('\n').filter((l) => l.startsWith('- '))).toHaveLength(2);
  });

  it('asks a real OpenAI-compatible server, with the one model it was given', async () => {
    const { createServer } = await import('node:http');
    const asked: string[] = [];
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const { model, messages } = JSON.parse(body) as { model: string; messages: Array<{ content: string }> };
        asked.push(model);
        const capacity = /- (forage|gather_wood|fire) \(/.exec(messages.at(-1)!.content)?.[1] ?? 'forage';
        const content = JSON.stringify({ kind: 'discover', trails: [{ name: `Piste ${asked.length}`, desc: 'Une découverte.', capacity }], choose: `Piste ${asked.length}`, why: 'Pour voir.' });
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 100, completion_tokens: 20 } }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    try {
      const base = `http://127.0.0.1:${port}/`;
      expect(await reachable(base, 'tiny')).toBeNull();
      const mind = serverMind(base, 'tiny');
      const run = await benchRun('tiny', 2, mind.think, { days: 6, calls: 20 }, mind.usage);
      expect(run.record.choices).toBeGreaterThan(0);
      expect(run.record.first[0]).toMatch(/^Piste /);
      expect(new Set(asked)).toEqual(new Set(['tiny']));
      expect(run.tokens.input).toBe(100 * run.calls);
    } finally {
      server.close();
    }
  });

  it('builds a mind bound to one model, and says when a server does not answer', async () => {
    const mind = serverMind('http://127.0.0.1:9', 'none');
    // Nobody listens on port 9: the answer is a silence, not a crash.
    expect(await mind.think((await import('../src/sim/sim')).createGame(1))).toBeNull();
    expect(await reachable('http://127.0.0.1:9', 'none')).toBeTruthy();
    expect(LEVERS.length).toBe(12);
  });
});
