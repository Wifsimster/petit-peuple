import type { GameEvent } from '../sim/types';
import { cranes, thunder } from './air';
import { midi, pick, rand, type Kit } from './kit';

/**
 * What has just happened, in a second or two: one little figure for each kind
 * of news, always the same, so that one learns to tell a birth from a caravan
 * without looking up.
 */

/** Major pentatonic: no semitone, so any two notes sound fine together, whatever chance picks. */
const PENT = [0, 2, 4, 7, 9] as const;

/** Plays what happened; false when there was no voice left for it. */
export function happens(kit: Kit, bus: AudioNode, t: number, event: GameEvent): boolean {
  switch (event.type) {
    case 'heart':
      // Two warm notes, a fourth apart, like a contented sigh.
      if (!kit.room(4)) return false;
      kit.tone(bus, t, { freq: midi(67), peak: 0.075, attack: 0.015, decay: 0.4 });
      kit.tone(bus, t, { freq: midi(67), peak: 0.02, attack: 0.02, decay: 0.3, wave: 'triangle' });
      kit.tone(bus, t + 0.15, { freq: midi(72), peak: 0.075, attack: 0.015, decay: 0.6 });
      kit.tone(bus, t + 0.15, { freq: midi(72), peak: 0.02, attack: 0.02, decay: 0.45, wave: 'triangle' });
      return true;
    case 'sparkle': {
      // Tiny glitter: three very high, very short pings, different every time.
      if (!kit.room(3)) return false;
      const pan = rand(-0.5, 0.5);
      for (let i = 0; i < 3; i++) {
        const note = 96 + (pick(PENT) as number) + (Math.random() < 0.4 ? 12 : 0);
        kit.tone(bus, t + i * rand(0.04, 0.06), { freq: midi(note), peak: 0.022, attack: 0.002, decay: 0.16, pan });
      }
      return true;
    }
    case 'learn': {
      // A hand going up the lyre, and the last note left to ring like a small bell.
      if (!kit.room(8)) return false;
      const notes = [60, 64, 67, 72, 76];
      notes.forEach((note, i) => kit.pluck(bus, t + i * 0.1, note, 0.12, i === notes.length - 1 ? 2 : 1, -0.2 + i * 0.1));
      kit.bell(bus, t + 0.5, midi(84), 0.04, 2);
      return true;
    }
    case 'invent': {
      // A fuller chime: stacked fifths over a low root, each with a bell's inharmonic shimmer.
      if (!kit.room(9)) return false;
      kit.tone(bus, t, { freq: midi(60), peak: 0.06, attack: 0.02, decay: 1.8 });
      [72, 79, 86, 88].forEach((note, i) => {
        const at = t + i * 0.045;
        kit.tone(bus, at, { freq: midi(note), peak: 0.055, attack: 0.004, decay: 1.9 - i * 0.2 });
        kit.tone(bus, at, { freq: midi(note) * 2.76, peak: 0.012, attack: 0.003, decay: 0.6 });
      });
      return true;
    }
    case 'built':
      // The last three blows of the hammer, each a little higher, and it stands.
      if (!kit.room(8)) return false;
      [0, 0.17, 0.34].forEach((delay, i) => {
        const freq = 290 + i * 45 + rand(-12, 12);
        kit.tone(bus, t + delay, { freq, peak: 0.12, attack: 0.002, decay: 0.11, bend: 1.7, bendTime: 0.025 });
        kit.thud(bus, t + delay, 1100 + i * 200, 0.09, 0.05);
      });
      kit.pluck(bus, t + 0.56, 67, 0.09, 1.4);
      kit.pluck(bus, t + 0.6, 72, 0.09, 1.6);
      return true;
    case 'made':
      // Something new in someone's hands: a knock, then three wooden notes going up.
      if (!kit.room(5)) return false;
      kit.thud(bus, t, 1300, 0.06, 0.05);
      [67, 72, 76].forEach((note, i) => kit.mallet(bus, t + 0.12 + i * 0.1, midi(note), 0.07, i === 2 ? 0.8 : 0.3, 0.7));
      return true;
    case 'birth':
      // A tender arpeggio on the lyre, and somebody very small who has something to say.
      if (!kit.room(7)) return false;
      [60, 64, 67, 72, 76].forEach((note, i) => kit.pluck(bus, t + i * 0.19, note, 0.1, 2, -0.2 + i * 0.1));
      for (const [at, high] of [[1.15, 1], [1.72, 1.08]] as const) {
        kit.line(bus, t + at, [{ from: 430 * high, to: 560 * high, length: 0.13, level: 0.8 }, { from: 560 * high, to: 400 * high, length: 0.28 }], { peak: 0.035, wave: 'sawtooth', through: [kit.filter('bandpass', 1150, 1.8)] });
      }
      return true;
    case 'arrival':
      // Someone at the edge of the village: two shy notes, then a door that opens.
      if (!kit.room(5)) return false;
      kit.pipe(bus, t, midi(64), 0.045, 0.5);
      kit.pipe(bus, t + 0.3, midi(67), 0.045, 0.6);
      [72, 76, 79].forEach((note, i) => kit.mallet(bus, t + 0.75 + i * 0.09, midi(note), 0.06, 0.8, 0.8));
      return true;
    case 'union':
      // Two voices that start apart and end on the same note.
      if (!kit.room(8)) return false;
      [60, 64, 67, 72].forEach((note, i) => kit.pipe(bus, t + i * 0.24, midi(note), 0.045, i === 3 ? 1.8 : 0.5));
      [84, 79, 76, 72].forEach((note, i) => kit.tone(bus, t + i * 0.24, { freq: midi(note), peak: 0.045, attack: 0.02, decay: i === 3 ? 1.8 : 0.5 }));
      return true;
    case 'feast': {
      // Feet and hands around the fire: a little round on three notes, over a drum.
      if (!kit.room(16)) return false;
      [0, 0.375, 0.75, 1].forEach((at, i) => kit.drum(bus, t + at, 0.16, i % 2 === 1));
      [67, 72, 76, 72, 79, 76, 72].forEach((note, i) => kit.pluck(bus, t + i * 0.1875, note, 0.1, i === 6 ? 1.6 : 0.5));
      return true;
    }
    case 'season': {
      // The year turns: three notes on the flute. They climb towards the warm seasons, and come down towards the cold ones.
      if (!kit.room(12)) return false;
      const notes = { spring: [67, 72, 76], summer: [72, 76, 79], autumn: [76, 72, 69], winter: [72, 69, 64] }[event.season];
      notes.forEach((note, i) => kit.flute(bus, t + i * 0.32, midi(note), 0.055, i === notes.length - 1 ? 1.5 : 0.3));
      return true;
    }
    case 'happening': {
      if (event.kind === 'storm') {
        // It splits right above, then rolls from hill to hill.
        if (!kit.room(3)) return false;
        thunder(kit, bus, t, 0.5);
        return true;
      }
      if (event.kind === 'cold') {
        // « Atchoum ! » : a little breath in, then a quick drop.
        if (!kit.room(3)) return false;
        kit.tone(bus, t, { freq: midi(79), peak: 0.045, attack: 0.09, decay: 0.12, bend: 0.8, bendTime: 0.1 });
        kit.tone(bus, t + 0.2, { freq: midi(67), peak: 0.07, attack: 0.004, decay: 0.2, bend: 1.9, bendTime: 0.06, wave: 'triangle' });
        kit.thud(bus, t + 0.2, 2400, 0.05, 0.12);
        return true;
      }
      if (event.kind === 'dry' || event.kind === 'frost') {
        // A worry: two notes going down, left hanging. Lower and rounder for the dry spell, thin and glassy for the frost.
        if (!kit.room(4)) return false;
        const high = event.kind === 'frost' ? 12 : 0;
        [69, 64].forEach((note, i) => {
          const at = t + i * 0.3;
          kit.pipe(bus, at, midi(note + high), 0.045, 0.9);
        });
        return true;
      }
      // A gift (a shoal, an abundance, a rainbow): a bright run up the pentatonic scale, like a hand along chimes.
      const top = event.kind === 'rainbow' ? 6 : 5;
      if (!kit.room(top * 2)) return false;
      for (let i = 0; i < top; i++) {
        const note = 72 + (PENT[i % PENT.length] as number) + 12 * Math.floor(i / PENT.length);
        kit.mallet(bus, t + i * 0.075, midi(note), 0.05, i === top - 1 ? 1.2 : 0.4, 0.7);
      }
      return true;
    }
    case 'death':
      // Someone is gone before their time: two low notes falling, nothing held.
      if (!kit.room(3)) return false;
      kit.tone(bus, t, { freq: midi(45), peak: 0.05, attack: 0.2, decay: 2.4 });
      kit.pipe(bus, t + 0.1, midi(60), 0.045, 0.9);
      kit.pipe(bus, t + 0.8, midi(56), 0.045, 1.8);
      return true;
    case 'calamity':
      if (!kit.room(7)) return false;
      if (event.kind === 'quake') {
        // The ground itself: a long roll that shakes, and things that fall.
        kit.burst(bus, t, { freq: 95, type: 'lowpass', q: 1.2, peak: 0.55, attack: 0.5, decay: 3.4, sweep: 0.6 });
        [0.5, 0.95, 1.6].forEach((at) => kit.thud(bus, t + at + rand(0, 0.2), rand(500, 1400), 0.1, 0.16, rand(-0.6, 0.6)));
        kit.tone(bus, t, { freq: 41, peak: 0.16, attack: 0.4, decay: 3 });
      } else if (event.kind === 'raid') {
        // A horn, twice, from the wrong side of the hill.
        for (const [at, note] of [[0, 45], [1, 46]] as const) kit.line(bus, t + at, [{ from: midi(note) * 0.94, to: midi(note), length: 0.2, level: 0.8 }, { from: midi(note), to: midi(note) * 0.99, length: 0.7 }], { peak: 0.13, wave: 'sawtooth', pan: 0.4, through: [kit.filter('lowpass', 750, 1.5)] });
        kit.drum(bus, t + 0.1, 0.14);
        kit.drum(bus, t + 1.1, 0.14);
      } else {
        // A deep roll and a note that sinks.
        kit.thud(bus, t, 90, 0.18, 1.4);
        kit.thud(bus, t + 0.4, 60, 0.14, 1.8);
        kit.tone(bus, t, { freq: 62, peak: 0.08, attack: 0.05, decay: 2, bend: 1.6, bendTime: 0.9 });
      }
      return true;
    case 'fallen':
      // Nobody is left: one long low note, alone.
      if (!kit.room(2)) return false;
      kit.tone(bus, t, { freq: midi(40), peak: 0.06, attack: 0.8, decay: 6 });
      kit.pipe(bus, t + 1.2, midi(52), 0.04, 4);
      return true;
    case 'farewell':
      // A slow, soft farewell: three low notes coming down to rest over a held one, and a bell for each of the years that count.
      if (!kit.room(10)) return false;
      kit.tone(bus, t, { freq: midi(48), peak: 0.04, attack: 0.3, decay: 3.2 });
      [67, 64, 60].forEach((note, i) => kit.pipe(bus, t + i * 0.55, midi(note), 0.05, i === 2 ? 2.4 : 0.9));
      kit.bell(bus, t + 1.9, midi(60), 0.05, 3.6);
      return true;
    case 'colony':
    case 'merge':
      // They set off, or two places become one: a little march of mallets, up a fifth and away, over one warm low note.
      if (!kit.room(11)) return false;
      kit.tone(bus, t, { freq: midi(55), peak: 0.05, attack: 0.03, decay: 1.6 });
      [67, 67, 72, 74, 79].forEach((note, i) => kit.mallet(bus, t + i * 0.15, midi(note), 0.07, i === 4 ? 1.3 : 0.3, 0.9));
      return true;
    case 'rank': {
      // The place has grown: a broad, bright chord that opens upward, one more note for each rank climbed.
      if (!kit.room(12)) return false;
      const steps = Math.max(3, Math.min(5, 2 + Math.floor(event.rank / 2)));
      kit.tone(bus, t, { freq: midi(48), peak: 0.05, attack: 0.05, decay: 2.6 });
      kit.tone(bus, t, { freq: midi(55), peak: 0.035, attack: 0.08, decay: 2.4 });
      [60, 64, 67, 72, 76].slice(0, steps).forEach((note, i) => kit.mallet(bus, t + i * 0.13, midi(note), 0.065, i === steps - 1 ? 1.6 : 0.5, 0.9));
      return true;
    }
    case 'departure':
      // They walk away: a few steady steps on the path, and a little tune that waves goodbye and stays hopeful.
      if (!kit.room(9)) return false;
      [0, 0.28, 0.56].forEach((dt) => kit.thud(bus, t + dt, 520, 0.035, 0.05));
      [64, 67, 72].forEach((note, i) => kit.pipe(bus, t + 0.14 + i * 0.28, midi(note), 0.045, i === 2 ? 1.8 : 0.5));
      kit.tone(bus, t, { freq: midi(52), peak: 0.035, attack: 0.2, decay: 2.2 });
      return true;
    case 'incident':
      if (!kit.room(5)) return false;
      if (event.kind === 'omen') {
        // Cranes overhead, calling to each other from one end of the sky to the other.
        cranes(kit, bus, t);
      } else if (event.kind === 'storm') {
        // Far thunder: a low roll, nothing sharp.
        kit.thud(bus, t, 140, 0.09, 0.7);
        kit.tone(bus, t + 0.05, { freq: 58, peak: 0.07, attack: 0.05, decay: 1.4, bend: 0.8, bendTime: 0.9 });
      } else {
        // Water in the way: two soft plops and a splash.
        kit.tone(bus, t, { freq: 420, peak: 0.05, attack: 0.004, decay: 0.16, bend: 1.7, bendTime: 0.08 });
        kit.tone(bus, t + 0.22, { freq: 520, peak: 0.045, attack: 0.004, decay: 0.18, bend: 1.6, bendTime: 0.08 });
        kit.thud(bus, t + 0.4, 2400, 0.03, 0.25);
      }
      return true;
    case 'trade': {
      // The caravan is back: two little bells on its harness, and a knock as the load is set down.
      if (!kit.room(5)) return false;
      const pan = rand(-0.3, 0.3);
      kit.tone(bus, t, { freq: midi(88), peak: 0.035, attack: 0.003, decay: 0.5, pan });
      kit.tone(bus, t + 0.13, { freq: midi(93), peak: 0.035, attack: 0.003, decay: 0.7, pan });
      kit.tone(bus, t + 0.34, { freq: 240, peak: 0.09, attack: 0.002, decay: 0.12, bend: 1.6, bendTime: 0.025 });
      kit.thud(bus, t + 0.34, 900, 0.05, 0.06);
      return true;
    }
  }
}
