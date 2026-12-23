import type { SeasonId } from '../sim/types';
import { DANCE_BEAT } from './scape';

/**
 * The composer. It writes whole pieces, a theme with its returns, a middle
 * part, an accompaniment and an ending, out of a few rules and dice: nothing
 * here knows about Web Audio, it only says which note, when, on what.
 *
 * Each village has a tune of its own, drawn from its seed. It comes back in
 * one piece out of two, slow or fast, bright or grave, on whatever they have
 * learnt to play: after a few hours one knows it, like a face.
 */

export type Part = 'flute' | 'lyre' | 'wood' | 'hum' | 'strings' | 'bass' | 'drum' | 'rim' | 'shaker' | 'clap' | 'bell';
/** What has no pitch. */
export const UNPITCHED: ReadonlySet<Part> = new Set<Part>(['drum', 'rim', 'shaker', 'clap']);

export interface Note {
  /** Seconds from the beginning of the piece, and how long it is held. */
  at: number;
  length: number;
  /** A MIDI number; 0 for what has no pitch. */
  pitch: number;
  part: Part;
  /** 0..1 */
  force: number;
}

export interface Setting {
  season: SeasonId;
  /** 0 by day, 1 in the dead of night. */
  night: number;
  mood: number;
  /** How far the village has come: a camp has a flute and a skin to beat, a city has them all. */
  rank: number;
  /** What the evening around the fire is about, when it calls for music. */
  vigil?: 'song' | 'dance' | null;
  /** A calamity, or an empty belly: nobody feels like singing. */
  trouble?: boolean;
  /** What the tune of the village is drawn from. */
  theme: number;
}

export type ModeId = 'ionian' | 'lydian' | 'mixolydian' | 'dorian' | 'aeolian';
export const MODES: Record<ModeId, readonly number[]> = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
};

export interface Piece {
  notes: Note[];
  seconds: number;
  tonic: number;
  mode: ModeId;
  /** Seconds in a beat, beats in a bar. */
  beat: number;
  meter: number;
}

type Roll = () => number;
/** A small seeded generator, for the tune that must come back the same. */
function seeded(seed: number): Roll {
  let a = (seed ^ 0x9e3779b9) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What each season sounds like: its scales, and the chords that turn under the tune, by degree. */
const COLOURS: Record<SeasonId, Array<{ mode: ModeId; turns: number[][] }>> = {
  spring: [
    { mode: 'ionian', turns: [[0, 3, 0, 4], [0, 4, 5, 3], [0, 5, 3, 4]] },
    { mode: 'lydian', turns: [[0, 1, 0, 4], [0, 4, 1, 0]] },
  ],
  summer: [
    { mode: 'mixolydian', turns: [[0, 6, 3, 0], [0, 3, 6, 0]] },
    { mode: 'ionian', turns: [[0, 3, 4, 3], [0, 2, 3, 4]] },
  ],
  autumn: [{ mode: 'dorian', turns: [[0, 3, 0, 6], [0, 6, 3, 0], [0, 2, 3, 6]] }],
  winter: [{ mode: 'aeolian', turns: [[0, 5, 2, 6], [0, 3, 5, 6], [0, 5, 3, 0]] }],
};
const GRIEF = { mode: 'aeolian' as ModeId, turns: [[0, 0, 5, 0], [0, 3, 0, 0]] };

/** How a bar is cut up, in beats. The first ones breathe, the last ones run. */
const CELLS: Record<number, number[][]> = {
  4: [[2, 2], [3, 1], [2, 1, 1], [1, 1, 2], [1.5, 0.5, 2], [1, 0.5, 0.5, 2], [1, 1, 1, 1]],
  3: [[3], [2, 1], [1, 1, 1], [1.5, 0.5, 1]],
};
const QUICK: number[][] = [[0.5, 0.5, 1, 0.5, 0.5, 1], [1, 0.5, 0.5, 1, 1], [0.5, 0.5, 0.5, 0.5, 1, 1], [1.5, 0.5, 1, 1]];

/** Which note of the chord each half beat takes, from its root up; -1 is a silence. */
const RIPPLES: Record<number, number[][]> = {
  4: [[0, 2, 3, 2, 4, 2, 3, 2], [0, 3, 2, 4, 3, 2, 3, 2], [0, -1, 2, -1, 3, -1, 2, -1], [0, 2, 3, 4, -1, 3, 2, -1]],
  3: [[0, 2, 3, 4, 3, 2], [0, -1, 2, -1, 3, -1], [0, 2, 3, -1, 2, -1]],
};
/** The degrees a rippling chord goes through. */
const LADDER = [0, 2, 4, 7, 9];

interface Motif {
  /** One cell a bar, two bars. */
  cells: [number[], number[]];
  /** From one note to the next, in degrees. */
  steps: number[];
}

function motif(roll: Roll, meter: number, quick: boolean): Motif {
  const from = quick ? QUICK : (CELLS[meter] as number[][]);
  const cell = (): number[] => from[Math.floor(roll() * from.length)] as number[];
  const cells: [number[], number[]] = [cell(), cell()];
  const n = cells[0].length + cells[1].length;
  // It climbs, then comes back: the shape of nearly every tune one remembers.
  const top = Math.max(1, Math.round(n * (0.35 + roll() * 0.3)));
  const steps = Array.from({ length: n }, (_, i) => {
    const size = roll() < 0.72 ? 1 : 2;
    const along = roll() < 0.78;
    return i === 0 ? 0 : (i <= top) === along ? size : -size;
  });
  return { cells, steps };
}

const pickOf = <T>(roll: Roll, list: readonly T[]): T => list[Math.floor(roll() * list.length)] as T;

export function compose(setting: Setting, roll: Roll): Piece {
  const { season, night, mood, rank, vigil = null, trouble = false } = setting;
  const dance = vigil === 'dance';
  const song = vigil === 'song';
  const dark = night > 0.5 && !dance;
  const colour = trouble ? GRIEF : pickOf(roll, COLOURS[season]);
  const mode = MODES[colour.mode];
  const meter = dance || song ? 4 : dark ? 3 : roll() < 0.25 ? 3 : 4;
  // Around the fire, the beat is the one their feet land on.
  const pace = trouble ? 50 : (dark ? 56 : 68) + mood * 10 + { spring: 4, summer: 2, autumn: -2, winter: -6 }[season];
  const beat = dance ? DANCE_BEAT : 60 / pace;
  const tonic = pickOf(roll, dark ? [55, 57, 58] : [57, 58, 60, 62]);
  const pitchAt = (degree: number): number => tonic + 12 * Math.floor(degree / 7) + (mode[((degree % 7) + 7) % 7] as number);

  const turn = pickOf(roll, colour.turns);
  const other = pickOf(roll, colour.turns.filter((t) => t !== turn).concat([turn.slice(2).concat(turn.slice(0, 2))]));
  // The tune of the village, every other time; a passing fancy the rest of the time.
  const known = roll() < 0.55 || dance || song;
  const theme = motif(known ? seeded(setting.theme * 7 + meter + (dance ? 100 : 0)) : roll, meter, dance);
  const answer = motif(roll, meter, dance);

  const rich = rank >= 2;
  const lead: Part = song || (dark && rich) ? 'hum' : 'flute';
  const second: Part = rich ? (roll() < 0.5 ? 'lyre' : 'wood') : 'wood';
  const under: Part = rich ? 'lyre' : 'wood';
  const pad: Part | null = trouble ? 'hum' : rank >= 4 && !dance ? 'strings' : dark || season === 'winter' ? 'hum' : null;
  const drums = dance || (!dark && !trouble && !song && (rank >= 1 || mood > 0.6));

  type Kind = 'open' | 'theme' | 'again' | 'middle' | 'full' | 'close';
  const plan: Array<[Kind, number]> = dance
    ? [['open', 4], ['theme', 8], ['full', 8], ['middle', 8], ['full', 8], ['full', 8], ['close', 2]]
    : trouble
      ? [['open', 2], ['theme', 8], ['close', 4]]
      : dark
        ? [['open', 4], ['theme', 8], ['middle', 8], ['again', 8], ['close', 4]]
        : rank < 2
          ? [['open', 4], ['theme', 8], ['again', 8], ['close', 4]]
          : [['open', 4], ['theme', 8], ['again', 8], ['middle', 8], ['full', 8], ['close', 4]];

  const notes: Note[] = [];
  const add = (bar: number, at: number, length: number, pitch: number, part: Part, force: number): void => {
    notes.push({ at: (bar * meter + at) * beat, length: length * beat, pitch, part, force: Math.min(1, force) });
  };
  const ripple = pickOf(roll, (RIPPLES[meter] as number[][]).filter((r) => (trouble || (rank < 2 && !dance) ? r.includes(-1) : true)));

  let bar = 0;
  let voice = dark ? 6 : 8;
  for (const [kind, bars] of plan) {
    const chords = kind === 'middle' ? other : turn;
    const tune = kind === 'theme' || kind === 'again' || kind === 'full' ? theme : kind === 'middle' ? answer : null;
    const part = kind === 'middle' ? second : lead;
    // The middle part looks down from a little higher, or comes back from lower.
    const centre = (dark ? 6 : 8) + (kind === 'middle' ? (part === 'hum' ? -2 : 1) : 0);
    if (tune) voice = centre;
    let k = 0;
    for (let i = 0; i < bars; i++) {
      const last = i === bars - 1;
      const chord = last && kind !== 'middle' ? 0 : (chords[i % chords.length] as number);
      const inChord = (degree: number): number => {
        let best = degree;
        let far = 99;
        for (let d = degree - 3; d <= degree + 3; d++) {
          if (![0, 2, 4].includes((((d - chord) % 7) + 7) % 7) || Math.abs(d - degree) >= far) continue;
          far = Math.abs(d - degree);
          best = d;
        }
        return best;
      };

      if (tune) {
        const phrase = i % 4 === 3;
        if (i % 2 === 0) k = 0;
        // Every fourth bar the phrase ends and takes a breath, and the last one comes home.
        const cell = phrase ? (meter === 4 ? [3, -1] : [2, -1]) : (tune.cells[(i % 2) as 0 | 1] as number[]);
        let at = 0;
        for (const span of cell) {
          const held = Math.abs(span);
          if (span > 0) {
            const strong = at === 0 || (meter === 4 && at === 2);
            const step = phrase ? (voice > centre ? -1 : 1) : (tune.steps[k] ?? 0);
            // The return is not a copy: a step now and then goes elsewhere.
            const free = kind !== 'theme' && !phrase && roll() < 0.18 ? pickOf(roll, [-1, 1]) : 0;
            let next = voice + step + free;
            if (next > centre + 5) next -= 3;
            if (next < centre - 4) next += 3;
            if (strong || phrase) next = inChord(next);
            if (last) next = [0, 7, 14].reduce((a, b) => (Math.abs(b - next) < Math.abs(a - next) ? b : a));
            voice = next;
            const swell = 0.62 + 0.16 * Math.sin(((i + at / meter) / bars) * Math.PI) + (strong ? 0.08 : 0);
            add(bar + i, at, held * (phrase ? 1 : 0.92), pitchAt(voice), part, swell * (trouble ? 0.8 : 1));
            // In a city the theme comes back with someone else along, a third below.
            if (kind === 'full' && rank >= 5 && strong && !dance) add(bar + i, at, held * 0.9, pitchAt(inChord(voice - 2)), 'wood', swell * 0.45);
            if (song && kind === 'full') add(bar + i, at, held * 0.9, pitchAt(inChord(voice - 3)), 'hum', swell * 0.4);
          }
          k++;
          at += held;
        }
      }

      // Underneath: a chord that ripples, quieter and lower than what it carries. The high ones are taken from below, so that the hand hardly moves.
      const root = chord > 3 ? chord - 7 : chord;
      const busy = kind === 'open' ? 0.5 : kind === 'close' ? 0.45 : 0.4 + (kind === 'full' ? 0.08 : 0);
      ripple.forEach((n, slot) => {
        if (n < 0 || (slot > 0 && roll() < (kind === 'close' ? 0.12 + i * 0.16 : dark ? 0.22 : 0.1))) return;
        if (last && kind === 'close' && slot > 0) return;
        add(bar + i, slot / 2, 1.6, pitchAt(root + (LADDER[n] as number)), under, busy * (slot === 0 ? 1.1 : slot % 2 ? 0.78 : 0.92));
      });
      if (kind !== 'open' || i >= 2 || rank >= 4) {
        const low = pitchAt(chord) - 12 - (pitchAt(chord) - 12 > 52 ? 12 : 0);
        add(bar + i, 0, last && kind === 'close' ? meter * 1.5 : meter * 0.9, low, 'bass', 0.55);
        if (meter === 4 && kind === 'full' && !last) add(bar + i, 2, 1.8, pitchAt(chord + 4) - 12 - (pitchAt(chord + 4) - 12 > 55 ? 12 : 0), 'bass', 0.4);
      }
      if (pad && kind !== 'open' && (kind !== 'theme' || dark || trouble)) {
        for (const d of rank >= 4 ? [2, 4] : [0, 4]) add(bar + i, 0, meter * (last ? 1.2 : 1), pitchAt(chord + d), pad, 0.34);
      }

      if (drums && (dance || kind === 'again' || kind === 'full') && !(last && kind !== 'full')) {
        if (meter === 4) {
          add(bar + i, 0, 1, 0, 'drum', 0.6);
          add(bar + i, dance ? 1.5 : 2.5, 1, 0, 'drum', dance ? 0.42 : 0.34);
          add(bar + i, 1, 1, 0, 'rim', dance ? 0.4 : 0.26);
          add(bar + i, 3, 1, 0, 'rim', dance ? 0.46 : 0.3);
          if (dance && i % 2) add(bar + i, 3.5, 1, 0, 'rim', 0.3);
        } else {
          add(bar + i, 0, 1, 0, 'drum', 0.5);
          add(bar + i, 2, 1, 0, 'rim', 0.24);
        }
        if (dance || (kind === 'full' && rank >= 3)) for (let e = 0; e < meter * 2; e++) add(bar + i, e / 2, 0.4, 0, 'shaker', e % 2 ? 0.34 : 0.22);
        if (dance && kind !== 'theme') for (const b of [1, 3]) add(bar + i, b, 0.4, 0, 'clap', 0.5);
      }
      if ((season === 'winter' || rank >= 6) && !trouble && !dance && i === 0 && kind !== 'open') add(bar + i, 0, 4, pitchAt(chord + 14), 'bell', 0.3);
    }
    bar += bars;
  }
  notes.sort((a, b) => a.at - b.at);
  return { notes, seconds: (bar * meter + 2) * beat, tonic, mode: colour.mode, beat, meter };
}
