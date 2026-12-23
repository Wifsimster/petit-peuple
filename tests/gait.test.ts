import { describe, expect, it } from 'vitest';
import { HIP, SHIN, SOLE, THIGH } from '../src/render/assets/people';
import { shapeLand } from '../src/render/land';
import { Folk, type Person } from '../src/render/folk';
import { cadence, gaitOf, reach, running, stepAt, type Leg, type Walker } from '../src/render/gait';
import { Tracks } from '../src/render/tracks';
import { PACE } from '../src/sim/seasons';
import { createGame, step } from '../src/sim/sim';

const plain: Walker = { seed: 0.5, child: false, elder: false, low: false, laden: false, glee: false };
const WALKERS: Record<string, Partial<Walker>> = { 'a grown-up': {}, 'a child': { child: true }, 'an elder': { elder: true }, 'someone sad': { low: true }, 'someone laden': { laden: true }, 'a child at play': { child: true, glee: true } };
const TURN = Math.PI * 2;

/** The lowest point of a sole, measured the long way round: point after point along the foot. */
const lowest = ([thigh, knee, foot]: Leg, hip: number): number => {
  let low = 9;
  for (let f = 0; f < TURN; f += 0.05) {
    const y = -SOLE.drop + SOLE.thick * Math.sin(f);
    const z = SOLE.ahead + SOLE.long * Math.cos(f);
    low = Math.min(low, y * Math.cos(foot) + z * Math.sin(foot));
  }
  return hip - THIGH * Math.cos(thigh) - SHIN * Math.cos(thigh - knee) + low;
};

describe('a step', () => {
  it('leaves someone who stands still standing still', () => {
    const s = stepAt(1.2, gaitOf(plain), 0);
    expect(s.hip).toBeCloseTo(HIP, 5);
    for (const leg of s.legs) for (const angle of leg) expect(Math.abs(angle)).toBeLessThan(1e-9);
    expect(Math.abs(s.side) + Math.abs(s.roll) + Math.abs(s.twist) + Math.abs(s.lean)).toBeLessThan(1e-9);
  });

  it.each(Object.entries(WALKERS))('%s: never a foot in the ground, never a knee folded backwards', (_, who) => {
    for (const seed of [0.02, 0.37, 0.81]) {
      const gait = gaitOf({ ...plain, ...who, seed });
      for (const run of [0, 0.5, 1]) {
        for (let k = 0; k < 120; k++) {
          const s = stepAt((k / 120) * TURN, gait, 1, run);
          const feet = s.legs.map((leg) => lowest(leg, s.hip));
          expect(Math.min(...feet)).toBeGreaterThan(-0.004);
          // Walking, somebody is always standing on something.
          if (run === 0 && !gait.spring) expect(Math.min(...feet)).toBeLessThan(0.004);
          for (const [, knee] of s.legs) expect(knee).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('goes on without a jolt, all the way round and from one turn into the next', () => {
    for (const who of Object.values(WALKERS)) {
      const gait = gaitOf({ ...plain, ...who });
      const row = (phase: number): number[] => {
        const s = stepAt(phase, gait, 1, 0.3);
        return [s.hip, s.side, s.twist, s.roll, s.lean, ...s.arms, ...s.legs[0], ...s.legs[1]];
      };
      let was = row(0);
      for (let k = 1; k <= 400; k++) {
        const now = row((k / 400) * TURN);
        now.forEach((v, i) => expect(Math.abs(v - was[i])).toBeLessThan(0.09));
        was = now;
      }
      row(TURN).forEach((v, i) => expect(v).toBeCloseTo(row(0)[i], 6));
    }
  });

  it('gives each leg its turn, and swings the arm of the other side', () => {
    const gait = gaitOf(plain);
    const now = stepAt(0.7, gait);
    const later = stepAt(0.7 + Math.PI, gait);
    now.legs[0].forEach((v, i) => expect(v).toBeCloseTo(later.legs[1][i], 6));
    const landing = stepAt(0, gait);
    expect(landing.legs[0][0]).toBeGreaterThan(0.4);
    expect(landing.legs[1][0]).toBeLessThan(-0.4);
    expect(landing.arms[0]).toBeLessThan(landing.arms[1]);
  });

  it('is told apart from far away: a child bounces, an elder shuffles, a load bends the back', () => {
    const swing = (who: Partial<Walker>): number => Math.max(...Array.from({ length: 60 }, (_, k) => stepAt((k / 60) * TURN, gaitOf({ ...plain, ...who })).legs[0][0]));
    expect(swing({ elder: true })).toBeLessThan(swing({}) * 0.85);
    expect(gaitOf({ ...plain, child: true }).spring).toBeGreaterThan(gaitOf(plain).spring);
    expect(gaitOf({ ...plain, laden: true }).lean).toBeLessThan(0);
    expect(gaitOf({ ...plain, low: true }).bow).toBeGreaterThan(gaitOf(plain).bow);
    expect(gaitOf({ ...plain, seed: 0.1 })).not.toEqual(gaitOf({ ...plain, seed: 0.6 }));
  });

  it('carries the body about as far as the feet go, and never faster than legs can be seen', () => {
    const gait = gaitOf(plain);
    const stroll = 0.8 / 0.56;
    // What the foot covers on the ground, two steps for a turn of the legs.
    const [front, back] = [stepAt(0, gait).legs[0], stepAt(0, gait).legs[1]];
    const at = ([thigh, knee]: Leg): number => THIGH * Math.sin(thigh) + SHIN * Math.sin(thigh - knee);
    const covered = 2 * (at(front) - at(back));
    expect(stroll / cadence(stroll, gait)).toBeLessThan(covered * 1.6);
    expect(stroll / cadence(stroll, gait)).toBeGreaterThan(covered * 0.9);
    for (let v = 0; v < 12; v += 0.5) expect(cadence(v, gait)).toBeLessThan(2.7);
    expect(cadence(0, gait)).toBe(0);
    expect(running(stroll)).toBe(0);
    expect(running(stroll * 4)).toBe(1);
    expect(reach([0, 0, 0])).toBeCloseTo(THIGH + SHIN + SOLE.drop + SOLE.thick, 6);
  });
});

describe('those who are on their way', () => {
  /** A village lived for a while at one speed of the clock, sixty pictures a second, and how everyone was drawn. */
  const watch = (speed: number): Array<{ p: Person; moving: boolean }> => {
    const state = createGame(5);
    const folk = new Folk({ batch: () => ({ add: () => undefined }) }, null as never);
    folk.settle(shapeLand(state.tiles, state.w, state.h, 5, state.camp));
    const seen: Array<{ p: Person; moving: boolean }> = [];
    let moving = new Map<number, number>();
    folk.person = (p) => void seen.push({ p, moving: (moving.get(p.id) ?? 0) > 20 });
    for (let k = 0; k < 60 * 60; k++) {
      step(state, (PACE * speed) / 60, []);
      moving = new Map(state.settlers.map((s) => [s.id, s.path.length > 0 ? (moving.get(s.id) ?? 0) + 1 : 0]));
      folk.begin(k / 60);
      folk.settlers(state, new Map(state.buildings.map((b) => [b.id, b])), () => 0, 0, 1 / 60);
      folk.end();
    }
    return seen;
  };

  it.each([1, 2, 4])('walk instead of gliding, at ×%i', (speed) => {
    const going = watch(speed).filter((s) => s.moving);
    expect(going.length).toBeGreaterThan(100);
    // Now and then a turn or a push slows one of them down for an instant.
    expect(going.filter((s) => s.p.pose === 'walk' && s.p.pace > 0.3).length / going.length).toBeGreaterThan(0.9);
  });
});

describe('footprints', () => {
  const print = { x: 1, y: 0, z: 2, yaw: 0, size: 0.5, force: 0, born: 0 };
  const draw = (tracks: Tracks, t: number): { prints: number; dust: number } => {
    const n = { prints: 0, dust: 0 };
    tracks.draw({ batch: () => ({ add: () => void n.prints++ }), speck: () => void n.dust++ }, t);
    return n;
  };

  it('stay in the snow, less long in the sand, and not at all in the grass', () => {
    const tracks = new Tracks();
    for (const ground of ['snow', 'sand', 'grass'] as const) tracks.press({ ...print, ground });
    expect(draw(tracks, 1).prints).toBe(2);
    expect(draw(tracks, 20).prints).toBe(1);
    expect(draw(tracks, 60).prints).toBe(0);
    expect(tracks.count).toBe(0);
  });

  it('come with a puff of dust under those who run, and never pile up', () => {
    const tracks = new Tracks();
    tracks.press({ ...print, ground: 'grass', force: 1 });
    expect(draw(tracks, 0.2)).toEqual({ prints: 0, dust: 1 });
    expect(draw(tracks, 2)).toEqual({ prints: 0, dust: 0 });
    for (let k = 0; k < 5000; k++) tracks.press({ ...print, ground: 'snow', born: 3 });
    draw(tracks, 4);
    expect(tracks.count).toBeLessThanOrEqual(700);
  });
});
