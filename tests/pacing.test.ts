import { describe, expect, it } from 'vitest';
import { SKILLS, SKILL_IDS } from '../src/sim/catalog';
import { MAX_INSPIRATION } from '../src/sim/sim';
import { PROFILE_IDS, median, milestones, report, simulateAll, type ProfileId, type RunStats } from '../scripts/pacing';

/**
 * The pace of the game, measured on whole games played without a screen (scripts/pacing.ts).
 *
 * `pnpm pacing` prints the full timeline of every kind of player (PACING_REPORT=1; PACING_PROFILES,
 * PACING_SEEDS and PACING_MINUTES narrow it down). Without it, only the few assertions below run:
 * wide bands around the targets the numbers were tuned for, so that a change which wrecks the pace is caught.
 *
 * Targets, for a player who teaches all they can pay for: fire around minutes 5–8, articulate speech
 * 15–20, the sanctuary 25–35, farming 45–60, writing 100–130. Someone who only answers prayers every few
 * minutes takes about half as long again; someone who only teaches revelations still gets there, later.
 */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const FULL = env.PACING_REPORT === '1';

describe.runIf(FULL)('pacing report', () => {
  it('prints the timeline of every profile', { timeout: 1_800_000 }, () => {
    const seeds = (env.PACING_SEEDS ?? '1,2,3,4,5').split(',').map(Number);
    const profiles = (env.PACING_PROFILES?.split(',') as ProfileId[] | undefined) ?? PROFILE_IDS;
    const minutes = Number(env.PACING_MINUTES ?? 360);
    const all: RunStats[][] = [];
    for (const profile of profiles) {
      const runs = simulateAll(profile, seeds, profile === 'absent' ? { minutes: 150 } : { minutes, afterWriting: 30 });
      all.push(runs);
      console.log(report(runs));
    }
    console.log(milestones(all));
    expect(all.length).toBe(profiles.length);
  });
});

describe.skipIf(FULL)('the pace of a game', () => {
  const at = (runs: readonly RunStats[], id: (typeof SKILL_IDS)[number]): number[] => runs.map((r) => r.learnt[id] ?? Infinity);
  const meaningful = (r: RunStats, from: number, to: number): number => {
    let n = 0;
    for (let i = from; i < to; i++) n += (r.actions.teach[i] ?? 0) + (r.actions.tool[i] ?? 0) + (r.actions.manna[i] ?? 0);
    return n / (to - from);
  };

  const attentive = simulateAll('attentive', [1, 2, 3], { minutes: 160, afterWriting: 0 });
  const writing = median(at(attentive, 'writing'));

  it('an attentive creator leads them from fire to writing in about two hours', () => {
    const band = (id: (typeof SKILL_IDS)[number], min: number, max: number): void => {
      for (const t of at(attentive, id)) {
        expect(t, id).toBeGreaterThan(min);
        expect(t, id).toBeLessThan(max);
      }
    };
    band('fire', 3, 10);
    band('speech', 11, 23);
    band('ritual', 20, 37);
    band('farming', 40, 68);
    band('writing', 85, 140);
    // History keeps its order, whatever the prices.
    for (const r of attentive) {
      expect(r.learnt.fire!).toBeLessThan(r.learnt.speech!);
      expect(r.learnt.speech!).toBeLessThan(r.learnt.farming!);
      expect(r.learnt.farming!).toBeLessThan(r.learnt.writing!);
    }
  });

  it('asks less and less of the creator: the game turns idle', () => {
    for (const r of attentive) {
      const early = meaningful(r, 0, 3);
      const middle = meaningful(r, 3, 7);
      const late = meaningful(r, 7, Math.floor(r.minutes / 10));
      expect(r.actions.teach[0]!).toBeGreaterThanOrEqual(4);
      expect(early).toBeGreaterThan(middle);
      expect(middle).toBeGreaterThan(late);
      // Still something to decide now and then, to the very end.
      expect(late).toBeGreaterThan(0.5);
    }
  });

  it('makes inspiration count: neither always full nor never enough', () => {
    for (const r of attentive) {
      expect(r.inspiration.cappedSeconds / (r.minutes * 60)).toBeLessThan(0.25);
      // Every single thing can be paid for, and the dearest is the last revelation.
      expect(r.inspiration.spent).toBeGreaterThan(900);
      expect(r.inspiration.earned).toBeLessThan(3000);
    }
    for (const id of SKILL_IDS) expect(SKILLS[id].inspirationCost, id).toBeLessThanOrEqual(MAX_INSPIRATION);
  });

  it('a first winter that a new player gets through with a manna or two', () => {
    for (const r of attentive) {
      const first = r.winters[0]!;
      expect(first.popEnd).toBeGreaterThanOrEqual(first.popStart);
      expect(first.mannas).toBeLessThanOrEqual(3);
      expect(first.emptySeconds).toBeLessThan(120);
      expect(first.minMood).toBeGreaterThan(45);
    }
  });

  it('a casual creator, who only answers prayers every few minutes, takes about half as long again', () => {
    const [r] = simulateAll('casual', [1], { minutes: 260, afterWriting: 0 }) as [RunStats];
    expect(r.learnt.writing).toBeDefined();
    expect(r.learnt.writing!).toBeGreaterThan(writing * 1.2);
    expect(r.learnt.writing!).toBeLessThan(writing * 2.2);
    // The village really does stop at ten, then at twenty-four, and says so; each wait ends within a few visits.
    for (const id of ['grow_farming', 'grow_writing']) {
      expect(r.prayers[id] ?? 0, id).toBeGreaterThan(30);
      expect(r.prayers[id] ?? 0, id).toBeLessThan(20 * 60);
    }
    // Most of what they know, they found alone.
    expect(Object.values(r.by).filter((by) => by === 'alone').length).toBeGreaterThan(14);
    expect(r.emptySeconds).toBeLessThan(180);
    expect(r.minMood).toBeGreaterThan(40);
  });

  it('a creator who only teaches revelations still sees them write, later', () => {
    const runs = simulateAll('revelations', [2], { minutes: 280, afterWriting: 0 });
    for (const r of runs) {
      expect(r.learnt.writing).toBeDefined();
      expect(r.learnt.writing!).toBeGreaterThan(writing * 1.3);
      expect(r.learnt.writing!).toBeLessThan(260);
      // Never left with nothing to look for, never left to starve.
      expect(r.stuckSeconds).toBeLessThan(60);
      expect(r.emptySeconds).toBeLessThan(180);
      expect(r.minMood).toBeGreaterThan(35);
      // No stretch so long that nothing seems to happen.
      expect(r.drought.minutes).toBeLessThan(35);
    }
  });

  it('left alone after ten minutes, they stall where only the creator can help, alive and in good spirits', () => {
    const runs = simulateAll('absent', [1, 2], { minutes: 75 });
    for (const r of runs) {
      expect(r.learnt.farming).toBeUndefined();
      expect(r.finalPop).toBeGreaterThanOrEqual(r.pop[0]!);
      expect(r.finalPop).toBeLessThanOrEqual(10);
      // Two winters without anyone to send a manna, and whatever calamity came: hungry days, never despair.
      expect(r.winters.length).toBe(2);
      expect(r.emptySeconds).toBeLessThan(8 * 60);
      expect(r.minMood).toBeGreaterThan(30);
      // What could be found alone kept coming.
      expect(Object.values(r.by).filter((by) => by === 'alone').length).toBeGreaterThan(5);
    }
  });
});
