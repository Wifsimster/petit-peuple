import type { Din, Hum, Noise, Scape } from './scape';
import { pick, rand, type Kit } from './kit';
import { laugh } from './voices';

/**
 * The bruiteur. Every step and every blow the picture shows comes in here with
 * the side it is on and how near it is; what is far loses its edge and gains
 * the room around it, and when too much happens at once the nearest wins.
 */

/** How loud a blow is in one's own hands. */
const LOUD = 0.6;
/** Nothing below this is worth a voice. */
const FAINT = 0.012;
/** From here on, one stands close enough to hear the grain of it. */
const CLOSE = 0.3;
/** The ear gets used to what keeps coming back: how fast it forgets, in seconds, and how much of it is always left. */
const FORGETS = 12;
const REMAINS = 0.4;
/** How many may start in a single frame. */
const AT_ONCE = 5;

/** How loud each is against the others when it is right there, and the shortest time between two of them. */
const LEVEL: Record<Din, readonly [number, number]> = {
  grass: [0.44, 0.11], sand: [0.33, 0.11], snow: [0.68, 0.12], street: [0.63, 0.11],
  chop: [0.66, 0.06], pick: [1.3, 0.06], knock: [0.68, 0.06], dig: [1.2, 0.08], reap: [0.8, 0.08], toss: [0.96, 0.1], split: [0.8, 0.08], shave: [0.75, 0.08],
  flake: [0.7, 0.06], scrape: [0.48, 0.1], grind: [0.34, 0.12], pound: [0.59, 0.08], stir: [0.58, 0.12], sweep: [0.74, 0.12], creak: [2, 0.2], drag: [0.38, 0.2], squelch: [0.47, 0.08], bellows: [0.82, 0.15],
  drum: [1.9, 0.04], clap: [0.96, 0.04], dance: [0.88, 0.04],
  rustle: [0.46, 0.09], tap: [0.61, 0.06], spin: [0.12, 0.2], splash: [0.99, 0.1], cast: [0.46, 0.25], laugh: [0.67, 0.7], fell: [0.9, 0.4],
};

type Make = (kit: Kit, bus: AudioNode, t: number, peak: number, pan: number, turn: number) => void;

const MAKE: Record<Din, Make> = {
  grass: (k, bus, t, p, pan) => k.hiss(bus, t, { freq: rand(750, 1100), q: 0.6, peak: p * 0.55, attack: 0.012, decay: 0.09, sweep: 0.7, pan }),
  sand: (k, bus, t, p, pan) => k.hiss(bus, t, { freq: rand(560, 760), q: 0.5, peak: p * 0.6, attack: 0.022, decay: 0.13, sweep: 1.5, pan }),
  // Snow gives way twice: under the heel, then under the rest.
  snow: (k, bus, t, p, pan) => {
    k.hiss(bus, t, { freq: rand(1500, 2000), q: 0.8, peak: p * 0.5, attack: 0.014, decay: 0.07, pan });
    k.hiss(bus, t + 0.055, { freq: rand(2400, 3100), q: 0.9, peak: p * 0.42, attack: 0.02, decay: 0.08, sweep: 0.75, pan });
  },
  street: (k, bus, t, p, pan) => {
    k.hiss(bus, t, { freq: rand(1500, 1900), peak: p * 0.4, decay: 0.035, pan });
    k.tone(bus, t, { freq: rand(165, 200), peak: p * 0.28, attack: 0.002, decay: 0.06, pan });
  },
  chop: (k, bus, t, p, pan) => {
    const r = rand(0.92, 1.08);
    k.tone(bus, t, { freq: 185 * r, peak: p * 0.8, attack: 0.002, decay: 0.16, bend: 1.7, bendTime: 0.025, pan });
    k.tone(bus, t, { freq: 455 * r, peak: p * 0.2, attack: 0.002, decay: 0.09, wave: 'triangle', pan });
    k.hiss(bus, t, { freq: 1500 * r, peak: p * 0.35, decay: 0.055, q: 0.9, pan });
  },
  pick: (k, bus, t, p, pan) => {
    const r = rand(0.94, 1.07);
    k.tone(bus, t, { freq: 1780 * r, peak: p * 0.22, attack: 0.001, decay: 0.22, pan });
    k.tone(bus, t, { freq: 2690 * r, peak: p * 0.1, attack: 0.001, decay: 0.13, pan });
    k.hiss(bus, t, { freq: 3000, peak: p * 0.4, decay: 0.035, q: 0.8, pan });
  },
  knock: (k, bus, t, p, pan) => {
    const r = pick([0.9, 1, 1.12]) * rand(0.97, 1.03);
    k.tone(bus, t, { freq: 290 * r, peak: p * 0.65, attack: 0.002, decay: 0.1, bend: 1.6, bendTime: 0.02, pan });
    k.hiss(bus, t, { freq: 1150 * r, peak: p * 0.3, decay: 0.045, pan });
  },
  dig: (k, bus, t, p, pan) => {
    k.hiss(bus, t, { freq: 420, type: 'lowpass', q: 0.5, peak: p * 0.6, attack: 0.006, decay: 0.13, pan });
    k.hiss(bus, t + 0.02, { freq: rand(1700, 2300), q: 0.7, peak: p * 0.3, attack: 0.02, decay: 0.12, sweep: 0.6, pan });
  },
  reap: (k, bus, t, p, pan) => k.hiss(bus, t, { freq: 4300, q: 0.9, peak: p * 0.55, attack: 0.05, decay: 0.13, sweep: 0.5, pan }),
  // The grain goes up, and rains down again.
  toss: (k, bus, t, p, pan) => {
    k.hiss(bus, t, { freq: 1900, q: 0.6, peak: p * 0.35, attack: 0.07, decay: 0.14, sweep: 1.5, pan });
    k.hiss(bus, t + 0.32, { freq: 4600, q: 0.5, peak: p * 0.4, attack: 0.07, decay: 0.26, sweep: 0.8, pan });
  },
  split: (k, bus, t, p, pan) => {
    k.tone(bus, t, { freq: rand(230, 265), peak: p * 0.7, attack: 0.002, decay: 0.12, bend: 1.8, bendTime: 0.02, pan });
    k.hiss(bus, t, { freq: 1300, peak: p * 0.26, decay: 0.05, pan });
    k.hiss(bus, t + 0.045, { freq: rand(2000, 2600), peak: p * 0.24, decay: 0.07, q: 2, pan });
  },
  shave: (k, bus, t, p, pan) => {
    k.hiss(bus, t, { freq: 1500, q: 0.9, peak: p * 0.6, attack: 0.018, decay: 0.12, sweep: 1.9, pan });
    k.tone(bus, t, { freq: 340, peak: p * 0.3, attack: 0.002, decay: 0.07, bend: 1.4, bendTime: 0.02, pan });
  },
  flake: (k, bus, t, p, pan) => {
    k.tone(bus, t, { freq: rand(2500, 3200), peak: p * 0.3, attack: 0.001, decay: 0.07, pan });
    k.hiss(bus, t, { freq: 4200, peak: p * 0.5, decay: 0.025, pan });
  },
  scrape: (k, bus, t, p, pan) => k.hiss(bus, t, { freq: rand(1250, 1600), q: 1, peak: p * 0.5, attack: 0.14, decay: 0.26, sweep: 1.5, pan }),
  grind: (k, bus, t, p, pan) => k.hiss(bus, t, { freq: rand(430, 560), q: 0.8, peak: p * 0.75, attack: 0.24, decay: 0.42, sweep: 1.4, pan }),
  pound: (k, bus, t, p, pan) => {
    k.tone(bus, t, { freq: rand(210, 235), peak: p * 0.5, attack: 0.003, decay: 0.09, bend: 1.3, pan });
    k.hiss(bus, t, { freq: 700, q: 0.7, peak: p * 0.5, attack: 0.004, decay: 0.2, sweep: 1.5, pan });
  },
  stir: (k, bus, t, p, pan) => {
    k.hiss(bus, t, { freq: 620, q: 1.1, peak: p * 0.35, attack: 0.3, decay: 0.45, sweep: 1.5, pan });
    k.tone(bus, t + rand(0.1, 0.4), { freq: rand(480, 760), peak: p * 0.16, attack: 0.012, decay: 0.09, bend: 0.65, bendTime: 0.06, pan });
  },
  sweep: (k, bus, t, p, pan) => k.hiss(bus, t, { freq: rand(2100, 2700), q: 0.5, peak: p * 0.4, attack: 0.22, decay: 0.42, sweep: 0.65, pan }),
  creak: (k, bus, t, p, pan) => k.creak(bus, t, { from: rand(58, 70), to: rand(92, 118), length: rand(0.35, 0.5), peak: p * 0.6, hollow: rand(850, 1200), pan }),
  drag: (k, bus, t, p, pan) => k.hiss(bus, t, { freq: 340, q: 0.6, peak: p * 0.6, attack: 0.28, decay: 0.5, sweep: 1.3, pan }),
  squelch: (k, bus, t, p, pan) => {
    k.hiss(bus, t, { freq: 700, type: 'lowpass', q: 3, peak: p * 0.6, attack: 0.03, decay: 0.14, sweep: 0.35, pan });
    k.tone(bus, t + 0.09, { freq: rand(230, 300), peak: p * 0.2, attack: 0.01, decay: 0.07, bend: 0.6, bendTime: 0.05, pan });
  },
  // In, and out through the fire.
  bellows: (k, bus, t, p, pan, turn) => k.hiss(bus, t, { freq: turn % 2 ? 380 : 620, q: 0.7, peak: p * (turn % 2 ? 0.4 : 0.8), attack: 0.16, decay: 0.42, sweep: turn % 2 ? 0.8 : 1.5, pan }),
  drum: (k, bus, t, p, pan, turn) => k.drum(bus, t, p * [1, 0.5, 0.62, 0.8, 0.9, 0.55, 0.7, 0.5][turn & 7]!, [0, 1, 1, 0, 0, 1, 0, 1][turn & 7] === 1, pan),
  clap: (k, bus, t, p, pan) => {
    k.hiss(bus, t, { freq: rand(1300, 1700), q: 1, peak: p * 0.75, decay: 0.05, pan });
    k.hiss(bus, t + 0.011, { freq: rand(2100, 2700), q: 1, peak: p * 0.4, decay: 0.035, pan });
  },
  dance: (k, bus, t, p, pan) => k.hiss(bus, t, { freq: rand(170, 230), type: 'lowpass', q: 0.8, peak: p * 0.6, attack: 0.004, decay: 0.09, pan }),
  rustle: (k, bus, t, p, pan) => k.hiss(bus, t, { freq: rand(3000, 4300), q: 0.6, peak: p * 0.45, attack: rand(0.03, 0.08), decay: rand(0.12, 0.22), sweep: rand(0.7, 1.3), pan }),
  tap: (k, bus, t, p, pan) => {
    k.tone(bus, t, { freq: rand(820, 980), peak: p * 0.4, attack: 0.001, decay: 0.045, bend: 1.3, bendTime: 0.012, pan });
    k.hiss(bus, t, { freq: 2500, peak: p * 0.35, decay: 0.02, pan });
  },
  spin: (k, bus, t, p, pan) => k.hiss(bus, t, { freq: rand(820, 960), q: 5, peak: p * 0.8, attack: 0.35, decay: 0.5, sweep: 1.15, pan }),
  splash: (k, bus, t, p, pan) => {
    k.hiss(bus, t, { freq: rand(1500, 2100), q: 0.5, peak: p * 0.45, attack: 0.02, decay: 0.24, sweep: 0.6, pan });
    k.tone(bus, t + rand(0.04, 0.12), { freq: rand(620, 900), peak: p * 0.2, attack: 0.006, decay: 0.08, bend: 0.6, bendTime: 0.05, pan });
    k.tone(bus, t + rand(0.16, 0.3), { freq: rand(800, 1250), peak: p * 0.13, attack: 0.006, decay: 0.07, bend: 0.62, bendTime: 0.045, pan });
  },
  cast: (k, bus, t, p, pan) => {
    k.hiss(bus, t, { freq: 3400, q: 0.8, peak: p * 0.2, attack: 0.12, decay: 0.16, sweep: 0.5, pan });
    k.tone(bus, t + 0.42, { freq: 520, peak: p * 0.4, attack: 0.005, decay: 0.12, bend: 0.5, bendTime: 0.07, pan });
    k.hiss(bus, t + 0.42, { freq: 1500, q: 0.7, peak: p * 0.22, attack: 0.006, decay: 0.16, pan });
  },
  laugh: (k, bus, t, p, pan) => laugh(k, bus, t, p * 0.7, pan),
  // It groans, goes, and comes down a second and a half later with all its leaves.
  fell: (k, bus, t, p, pan) => {
    k.creak(bus, t + 0.1, { from: 46, to: 105, length: 1.05, peak: p * 0.55, hollow: 780, pan });
    k.hiss(bus, t + 0.5, { freq: 2200, q: 0.5, peak: p * 0.22, attack: 0.85, decay: 0.3, sweep: 1.8, pan });
    k.tone(bus, t + 1.42, { freq: 52, peak: p * 0.8, attack: 0.004, decay: 0.5, bend: 1.7, bendTime: 0.06, pan });
    k.hiss(bus, t + 1.42, { freq: 520, type: 'lowpass', q: 0.4, peak: p * 0.4, attack: 0.004, decay: 0.32, pan });
    k.hiss(bus, t + 1.45, { freq: 3100, q: 0.5, peak: p * 0.35, attack: 0.02, decay: 0.75, sweep: 0.7, pan });
  },
};

export class Foley {
  private readonly last = new Map<Din, number>();
  private readonly turns = new Map<Din, number>();
  /** How much of each has been heard lately. */
  private readonly heard = new Map<Din, number>();
  /** Until the next sound of what goes on by itself. */
  private readonly due = new Map<Hum, number>();

  constructor(
    private readonly kit: Kit,
    /** Right there, and further off: duller, and with more of the room. */
    private readonly near: AudioNode,
    private readonly far: AudioNode,
  ) {}

  /** What the hands and the feet of this frame sound like. */
  play(noises: readonly Noise[], now: number): void {
    if (noises.length === 0) return;
    const { kit } = this;
    const loud = noises
      .map((n) => ({ n, peak: LOUD * n.near ** 1.35 * n.force * LEVEL[n.din][0] }))
      .filter(({ peak }) => peak > FAINT * LOUD)
      .sort((a, b) => b.peak - a.peak);
    let started = 0;
    kit.as('foley', () => {
      for (const { n, peak } of loud) {
        if (started >= AT_ONCE) break;
        if (now - (this.last.get(n.din) ?? -9) < LEVEL[n.din][1] || !kit.room(3)) continue;
        const turn = (this.turns.get(n.din) ?? 0) + 1;
        const used = 1 + (this.heard.get(n.din) ?? 0) * Math.exp(((this.last.get(n.din) ?? now) - now) / FORGETS);
        this.heard.set(n.din, used);
        this.last.set(n.din, now);
        this.turns.set(n.din, turn);
        MAKE[n.din](kit, n.near > CLOSE ? this.near : this.far, now + rand(0.004, 0.012), peak * rand(0.65, 1.05) * Math.max(REMAINS, 1 / (0.9 + 0.1 * used)), n.pan, turn);
        started++;
      }
    });
  }

  /** What the places of the village do without anybody's help. */
  hum(scape: Scape, night: number, now: number, dt: number): void {
    const { kit } = this;
    for (const [kind, { pan, near }] of scape.hums) {
      const song = SONGS[kind];
      if (!song) continue;
      const left = (this.due.get(kind) ?? rand(0.5, song.every[1])) - dt;
      if (left > 0) {
        this.due.set(kind, left);
        continue;
      }
      this.due.set(kind, rand(...song.every));
      if (near < 0.08 || song.by(night) < Math.random() || !kit.room(4, 'foley')) continue;
      kit.as('foley', () => song.make(kit, near > CLOSE ? this.near : this.far, now + 0.02, LOUD * 0.9 * near ** 1.3, pan, 0));
    }
  }
}

const byDay = (night: number): number => (night < 0.4 ? 1 : 0);
const SONGS: Partial<Record<Hum, { every: readonly [number, number]; by: (night: number) => number; make: Make }>> = {
  water: {
    every: [0.35, 1.5],
    by: () => 1,
    make: (k, bus, t, p, pan) => {
      const f = rand(700, 1500);
      k.tone(bus, t, { freq: f, peak: p * 0.22, attack: 0.004, decay: 0.09, bend: 0.62, bendTime: 0.045, pan });
      if (Math.random() < 0.4) k.tone(bus, t + rand(0.09, 0.2), { freq: f * rand(1.1, 1.5), peak: p * 0.14, attack: 0.004, decay: 0.07, bend: 0.62, bendTime: 0.04, pan });
    },
  },
  brew: {
    every: [0.5, 1.8],
    by: () => 1,
    make: (k, bus, t, p, pan) => [0, 0.11, 0.19].forEach((at) => k.tone(bus, t + at + rand(0, 0.04), { freq: rand(280, 460), peak: p * 0.2, attack: 0.008, decay: 0.07, bend: 0.55, bendTime: 0.05, pan })),
  },
  sheep: {
    every: [9, 26],
    by: byDay,
    make: (k, bus, t, p, pan) => {
      // The voice shakes: a dozen little strokes on the same note.
      const f = rand(330, 470);
      const n = 9 + Math.floor(Math.random() * 5);
      k.line(bus, t, Array.from({ length: n }, (_, i) => ({ from: f * (1.02 - i * 0.008), to: f * (0.98 - i * 0.008), length: 0.055, gap: 0.004, level: Math.min(1, 0.4 + i * 0.3) * (1 - (i / n) ** 3) })), { peak: p * 0.75, wave: 'sawtooth', pan, through: [k.filter('bandpass', 980, 1.3)] });
    },
  },
  hens: {
    every: [3.5, 12],
    by: byDay,
    make: (k, bus, t, p, pan) => {
      const f = rand(560, 700);
      const n = 2 + Math.floor(Math.random() * 4);
      const cackle = Math.random() < 0.3;
      const strokes = Array.from({ length: n }, () => ({ from: f * rand(1, 1.12), to: f * 0.72, length: 0.055, gap: rand(0.07, 0.2), level: rand(0.6, 0.9) }));
      if (cackle) strokes.push({ from: f * 1.1, to: f * 1.75, length: 0.26, gap: 0, level: 1 });
      k.line(bus, t, strokes, { peak: p * 0.42, wave: 'sawtooth', pan, through: [k.filter('bandpass', 1250, 1.5)] });
    },
  },
  ox: {
    every: [22, 60],
    by: byDay,
    make: (k, bus, t, p, pan) => k.line(bus, t, [{ from: 88, to: 128, length: 0.45, level: 0.9 }, { from: 128, to: 92, length: 1, level: 1 }], { peak: p * 0.8, wave: 'sawtooth', pan, rise: 0.5, through: [k.filter('lowpass', 520, 2)] }),
  },
  school: {
    every: [11, 24],
    by: byDay,
    make: (k, bus, t, p, pan) => {
      // The same three notes after the one who teaches, not quite together.
      const root = 330;
      [0, 0.02, 0.045].forEach((late, who) => k.line(bus, t + late, [0, 2, 4, 2].map((s) => ({ from: root * 2 ** (s / 12) * (1 + who * 0.006), to: root * 2 ** (s / 12) * (1 + who * 0.006) * 0.985, length: 0.24, gap: 0.05 })), { peak: p * 0.2, wave: 'sawtooth', pan: pan + (who - 1) * 0.12, through: [k.filter('bandpass', 760 + who * 120, 2)] }));
    },
  },
  sleep: {
    every: [3.6, 4.8],
    by: (night) => (night > 0.5 ? 1 : 0.4),
    make: (k, bus, t, p, pan) => {
      k.hiss(bus, t, { freq: 210, q: 2.5, peak: p * 0.4, attack: 0.75, decay: 0.4, sweep: 1.3, pan });
      k.hiss(bus, t + 1.7, { freq: 620, q: 0.8, peak: p * 0.12, attack: 0.35, decay: 0.8, sweep: 0.6, pan });
    },
  },
};
