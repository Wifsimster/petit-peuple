import { describe, expect, it } from 'vitest';
import { reportLong, simulateLong, type LongProfile } from '../scripts/pacing';

/**
 * The long game, measured: `pnpm pacing:long` prints when each rank is reached over tens of
 * simulated hours (PACING_HOURS, PACING_SEEDS and PACING_LONG_PROFILE narrow it down; forty-eight
 * hours take about forty seconds a seed). Nothing runs without PACING_LONG=1: the assertions about
 * the long game live in tests/realm.test.ts, on a shorter horizon.
 *
 * Targets, in simulated hours: borough about 3, town about 5, city about 10, metropolis about 20,
 * megalopolis about 35 to 40.
 */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

describe.runIf(env.PACING_LONG === '1')('long game report', () => {
  it('prints the hours at which each rank is reached', { timeout: 3_600_000 }, () => {
    const seeds = (env.PACING_SEEDS ?? '1,2,3').split(',').map(Number);
    const hours = Number(env.PACING_HOURS ?? 48);
    const profiles = (env.PACING_LONG_PROFILE?.split(',') as LongProfile[] | undefined) ?? ['attentive', 'idle'];
    for (const profile of profiles) console.log(reportLong(seeds.map((seed) => simulateLong(seed, hours, profile))));
    expect(seeds.length).toBeGreaterThan(0);
  });
});
