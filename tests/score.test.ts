import { describe, expect, it } from 'vitest';
import { DANCE_BEAT } from '../src/audio/scape';
import { MODES, UNPITCHED, compose, type Piece, type Setting } from '../src/audio/score';
import { dice } from '../src/render/engine/math';
import { SEASON_IDS } from '../src/sim/seasons';

const EVERY: Setting[] = SEASON_IDS.flatMap((season) =>
  [0, 1].flatMap((night) => [0, 2, 4, 7].flatMap((rank) => [null, 'song', 'dance'].flatMap((vigil) => [false, true].map((trouble) => ({ season, night, rank, mood: 0.6, vigil: vigil as Setting['vigil'], trouble: trouble && !vigil, theme: 42 }))))),
);
const lead = (p: Piece) => p.notes.filter((n) => n.part === 'flute' || n.part === 'hum');

describe('what is played', () => {
  it('stays in its scale, in reach of the instruments, and inside the piece', () => {
    EVERY.forEach((setting, k) => {
      for (let n = 0; n < 6; n++) {
        const p = compose(setting, dice(k * 31 + n + 1));
        const said = `${JSON.stringify(setting)} ${n}`;
        expect(p.seconds, said).toBeGreaterThan(20);
        expect(p.seconds, said).toBeLessThan(200);
        // Thousands of notes: what is wrong is gathered, and there must be none.
        const wrong = p.notes.filter((note, i) => {
          const inTime = note.at >= (p.notes[i - 1]?.at ?? 0) && note.at < p.seconds && note.length > 0;
          const heard = note.force > 0 && note.force <= 1;
          const inTune = UNPITCHED.has(note.part) || (MODES[p.mode].includes((((note.pitch - p.tonic) % 12) + 12) % 12) && note.pitch > 30 && note.pitch < 97);
          return !(inTime && heard && inTune);
        });
        expect(wrong, said).toEqual([]);
      }
    });
  });

  it('has a tune that takes its breath and comes home', () => {
    EVERY.forEach((setting, k) => {
      const p = compose(setting, dice(k + 7));
      const tune = lead(p).filter((n) => n.force > 0.45);
      expect(tune.length).toBeGreaterThanOrEqual(8);
      const end = tune[tune.length - 1]!;
      expect((end.pitch - p.tonic) % 12).toBe(0);
      // No leap a voice could not make.
      for (let i = 1; i < tune.length; i++) if (tune[i]!.part === tune[i - 1]!.part) expect(Math.abs(tune[i]!.pitch - tune[i - 1]!.pitch)).toBeLessThanOrEqual(17);
    });
  });

  it('is played on what the village has learnt to make', () => {
    const parts = (rank: number) => new Set(Array.from({ length: 12 }, (_, n) => compose({ season: 'summer', night: 0, mood: 0.6, rank, theme: 3 }, dice(n + 1))).flatMap((p) => p.notes.map((n) => n.part)));
    const camp = parts(0);
    for (const part of ['lyre', 'strings', 'bell'] as const) expect(camp.has(part)).toBe(false);
    const city = parts(7);
    for (const part of ['flute', 'lyre', 'strings', 'bass', 'drum', 'bell'] as const) expect(city.has(part), part).toBe(true);
  });

  it('gives the village a tune of its own, that comes back', () => {
    // The theme of a dance begins after four bars and lasts eight.
    const tune = (theme: number, seed: number) => {
      const p = compose({ season: 'summer', night: 0.8, mood: 0.6, rank: 3, vigil: 'dance', theme }, dice(seed));
      return lead(p).filter((n) => n.at >= 16 * p.beat - 1e-6 && n.at < 28 * p.beat).map((n) => `${Math.round(n.at / p.beat * 2)}`).join(' ');
    };
    expect(tune(5, 1)).toBe(tune(5, 2));
    expect(new Set([1, 2, 3, 4, 5, 6].map((theme) => tune(theme, 1))).size).toBeGreaterThan(2);
  });

  it('makes them dance on the beat their feet land on', () => {
    const p = compose({ season: 'spring', night: 0.9, mood: 0.9, rank: 4, vigil: 'dance', theme: 1 }, dice(4));
    expect(p.beat).toBe(DANCE_BEAT);
    for (const n of p.notes) if (n.part === 'clap') expect(Math.abs(n.at / p.beat - Math.round(n.at / p.beat))).toBeLessThan(1e-6);
  });

  it('is slower when it is grave', () => {
    const calm = compose({ season: 'winter', night: 0, mood: 0.2, rank: 3, trouble: true, theme: 1 }, dice(1));
    const bright = compose({ season: 'spring', night: 0, mood: 0.9, rank: 3, theme: 1 }, dice(1));
    expect(calm.beat).toBeGreaterThan(bright.beat);
    expect(calm.notes.some((n) => UNPITCHED.has(n.part))).toBe(false);
  });
});
