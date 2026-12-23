import type { SeasonId } from '../sim/types';
import type { Scape } from './scape';
import { clamp01, midi, pick, ramp, rand, type Kit, type Stroke } from './kit';
import { murmur } from './voices';

/**
 * What is there before anybody does anything: the wind, the trees, the sea on
 * the sand, the rain, the fire, and whoever sings according to the season and
 * the hour. The beds hold for ever and only their strength moves; the
 * creatures come one by one, and each knows when it is its turn.
 */

export interface Hour {
  /** 0 by day, 1 in the dead of night. */
  night: number;
  /** 0..1 through the day, from sunrise to sunrise. */
  phase: number;
  season: SeasonId;
  /** They keep hens, so somebody wakes the village up. */
  tame: boolean;
  /** A storm is right above. */
  storm: boolean;
  /** Nobody lives here any more. */
  empty: boolean;
}

/** Where each kind of thing goes: the beds stay dry, what calls from afar comes back from the hills. */
export interface AirBuses {
  beds: AudioNode;
  birds: AudioNode;
  afar: AudioNode;
}

interface Bed {
  level: GainNode;
  tone?: BiquadFilterNode;
}

const SEA_WAVES = 2;
/** How loud whoever sings is over what only blows. */
const CHOIR = 1.7;

export class Air {
  private readonly wind: Bed;
  private readonly howl: Bed;
  private readonly leaves: Bed;
  private readonly still: Bed;
  private readonly rain: Bed;
  private readonly drops: Bed;
  private readonly fire: Bed;
  private readonly surf: Bed[] = [];
  private bees: Bed | null = null;
  private crowd: Bed | null = null;
  private readonly hiss: AudioBufferSourceNode;

  private slow = 0;
  private gustIn = 0;
  private waveIn = 0;
  private wave = 0;
  private thunderIn = rand(6, 14);
  private readonly due = new Map<string, number>();

  constructor(
    private readonly kit: Kit,
    private readonly to: AirBuses,
  ) {
    const { ctx } = kit;
    // One loop of white noise feeds every bed; the filters make wind, leaves, sea, rain and embers out of it.
    this.hiss = ctx.createBufferSource();
    this.hiss.buffer = kit.noise;
    this.hiss.loop = true;
    this.wind = this.bed('lowpass', 420, 0.4, 'highpass', 140);
    this.howl = this.bed('bandpass', 520, 9);
    this.leaves = this.bed('bandpass', 3200, 0.6);
    this.still = this.bed('lowpass', 230, 0.4);
    this.rain = this.bed('bandpass', 5200, 0.35);
    this.drops = this.bed('lowpass', 900, 0.3);
    for (let k = 0; k < SEA_WAVES; k++) this.surf.push(this.bed('lowpass', 420, 0.3, 'highpass', 90, k ? 0.45 : -0.45));

    // The fire: a low breath from the same noise, and a long loop of pops written sample by sample.
    const level = kit.gain(0);
    level.connect(to.beds);
    const breath = kit.filter('lowpass', 160, 0.5);
    const breathGain = kit.gain(0.5);
    this.hiss.connect(breath);
    breath.connect(breathGain);
    breathGain.connect(level);
    const crackle = kit.loop(11, (pop, rate) => {
      for (let n = 0; n < 11 * 9; n++) {
        const at = Math.floor(Math.random() * (pop.length - rate * 0.05));
        const size = Math.random() ** 3 * 0.9 + 0.05;
        const tail = rate * rand(0.0008, 0.006);
        for (let i = 0; i < tail * 6 && at + i < pop.length; i++) pop[at + i] = (pop[at + i] as number) + (Math.random() * 2 - 1) * size * Math.exp(-i / tail);
      }
    });
    const crackleTone = kit.filter('bandpass', 1900, 0.5);
    const crackleGain = kit.gain(0.6);
    crackle.connect(crackleTone);
    crackleTone.connect(crackleGain);
    crackleGain.connect(level);
    this.fire = { level };
    this.hiss.start();
  }

  private bed(type: BiquadFilterType, freq: number, q: number, then?: BiquadFilterType, at = 0, pan = 0): Bed {
    const { kit } = this;
    const tone = kit.filter(type, freq, q);
    const level = kit.gain(0);
    this.hiss.connect(tone);
    let last: AudioNode = tone;
    if (then) {
      const more = kit.filter(then, at, 0.4);
      tone.connect(more);
      last = more;
    }
    last.connect(level);
    kit.route(level, this.to.beds, pan);
    return { level, tone };
  }

  update(hour: Hour, scape: Scape, now: number, dt: number): void {
    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 0.25;
      this.levels(hour, scape, now);
    }
    this.gustIn -= dt;
    if (this.gustIn <= 0) {
      this.gustIn = rand(2.5, 7);
      this.gust(hour, scape, now);
    }
    this.waveIn -= dt;
    if (this.waveIn <= 0) {
      this.waveIn = rand(3.2, 5.2);
      this.break(scape, now);
    }
    if (hour.storm || scape.rain > 0.5) {
      this.thunderIn -= dt;
      if (this.thunderIn <= 0 && this.kit.room(3, 'background')) {
        this.thunderIn = rand(14, 38);
        this.kit.as('background', () => thunder(this.kit, this.to.afar, now + 0.05, rand(0.3, 0.9)));
      }
    }
    this.creatures(hour, scape, now, dt);
  }

  /** Slow levels, set four times a second. */
  private levels({ night, season, phase, empty }: Hour, { close, rain, crowd, hums }: Scape, now: number): void {
    const set = ({ level }: Bed, value: number, glide: number): void => void level.gain.setTargetAtTime(value, now, glide);
    set(this.still, 0.12 * night, 0.8);
    set(this.rain, 0.06 * rain * (0.6 + 0.4 * close), 1);
    set(this.drops, 0.12 * rain, 1);
    set(this.fire, 0.95 * (hums.get('fire')?.near ?? 0) ** 1.2 * (0.45 + 0.55 * night), 0.7);
    const bees = hums.get('bees');
    const busy = bees && season !== 'winter' && night < 0.3 && rain < 0.4 ? bees.near ** 1.5 : 0;
    if (busy > 0.05 && !this.bees) this.bees = this.swarm();
    if (this.bees) set(this.bees, busy * 0.12, 0.8);
    // Voices from everywhere at once: only where there are enough of them, and while they are up.
    const about = empty ? 0 : ramp(0.45, 0.95, crowd) * (1 - 0.85 * night) * (phase < 0.03 ? 0.4 : 1);
    if (about > 0.05 && !this.crowd) this.crowd = this.people();
    if (this.crowd) set(this.crowd, about * (0.03 + 0.06 * close), 1.4);
  }

  /** The wind never holds still: every few seconds it picks a new strength and colour and drifts there. */
  private gust({ night, season, storm }: Hour, { close, woods, snow, rain }: Scape, now: number): void {
    const day = 1 - night;
    const wild = storm || rain > 0.5 ? 0.35 : 0;
    const force = Math.random() * (1 - wild) + wild * 1.2;
    const drift = rand(1.2, 2.6);
    const go = (p: AudioParam | undefined, v: number, slow = 1): void => void p?.setTargetAtTime(v, now, drift * slow);
    const seasonal = { spring: 0.8, summer: 0.6, autumn: 1.15, winter: 1.1 }[season];
    // From high up there is hardly anything else.
    go(this.wind.level.gain, (0.05 + 0.45 * force * force) * seasonal * (0.4 + 0.6 * day) * (1.4 - 0.75 * close));
    go(this.wind.tone?.frequency, 280 + 420 * force);
    go(this.howl.level.gain, 0.55 * force ** 2 * clamp01(Math.max(snow, wild * 1.4)) * (1.2 - 0.6 * close));
    go(this.howl.tone?.frequency, 330 + 420 * force, 1.3);
    // Leaves only rustle when it blows, and there are none left in winter.
    const leafy = { spring: 0.8, summer: 1, autumn: 1.25, winter: 0.1 }[season];
    go(this.leaves.level.gain, 0.07 * force * force * leafy * (0.25 + 0.75 * woods) * (0.4 + 0.6 * day) * (0.5 + 0.5 * close), 0.7);
    go(this.leaves.tone?.frequency, season === 'autumn' ? 4200 : 3000);
  }

  /** One wave after the other, first on one side, then on the other: it swells, breaks, and draws back over the sand. */
  private break({ sea, close }: Scape, now: number): void {
    const surf = this.surf[this.wave++ % SEA_WAVES];
    if (!surf) return;
    const size = rand(0.6, 1);
    const top = 0.55 * sea ** 1.4 * size * (0.45 + 0.55 * close) + 0.05 * sea;
    const up = rand(1.3, 2.1);
    surf.level.gain.setTargetAtTime(top, now, up / 2.5);
    surf.level.gain.setTargetAtTime(top * 0.12, now + up, 1.25);
    surf.tone?.frequency.setTargetAtTime(700 + 1300 * size * sea, now, up / 2);
    surf.tone?.frequency.setTargetAtTime(330, now + up, 0.9);
  }

  private swarm(): Bed {
    const { kit } = this;
    const level = kit.gain(0);
    const soft = kit.filter('lowpass', 1100, 0.8);
    for (const f of [196, 211, 233]) {
      const osc = kit.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      osc.connect(soft);
      osc.start();
    }
    const amount = kit.gain(0.3);
    soft.connect(amount);
    amount.connect(level);
    level.connect(this.to.beds);
    return { level };
  }

  private people(): Bed {
    const { kit } = this;
    const level = kit.gain(0);
    const far = kit.filter('lowpass', 1500, 0.4);
    murmur(kit).connect(far);
    far.connect(level);
    level.connect(this.to.beds);
    return { level };
  }

  // ------------------------------------------------------- who sings, and when

  private creatures(hour: Hour, scape: Scape, now: number, dt: number): void {
    const { kit } = this;
    for (const c of CREATURES) {
      const keen = c.when(hour, scape);
      const left = (this.due.get(c.name) ?? rand(0.3, 1) * c.every[1]) - dt * (keen > 0 ? Math.max(0.35, keen) : 1);
      if (left > 0) {
        this.due.set(c.name, left);
        continue;
      }
      this.due.set(c.name, rand(...c.every));
      if (keen <= 0 || !kit.room(2, 'background')) continue;
      // Up close the village covers them, from the sky they are too far below.
      const level = CHOIR * c.level * (0.6 + 0.4 * scape.close) * Math.min(1, 0.55 + keen * 0.45);
      kit.as('background', () => c.sing(kit, c.afar ? this.to.afar : this.to.birds, now + 0.02, level, rand(-0.8, 0.8)));
    }
  }
}

/** Far or near, it splits, then rolls from hill to hill. */
export function thunder(kit: Kit, bus: AudioNode, t: number, peak: number): void {
  kit.burst(bus, t, { freq: 900, type: 'lowpass', q: 0.3, peak: peak * 0.9, attack: 0.02, decay: 0.5, sweep: 0.2, pan: rand(-0.4, 0.4) });
  kit.burst(bus, t + 0.18, { freq: 190, type: 'lowpass', q: 0.5, peak: peak * 3.2, attack: 0.25, decay: 2.4, sweep: 0.6, pan: rand(-0.6, 0) });
  kit.burst(bus, t + rand(0.9, 1.5), { freq: 130, type: 'lowpass', q: 0.6, peak: peak * 2.8, attack: 0.5, decay: 3, sweep: 0.6, pan: rand(0, 0.6) });
}

interface Creature {
  name: string;
  every: readonly [number, number];
  level: number;
  /** 0 when it keeps quiet, 1 when it is its hour, more when it cannot stop. */
  when: (hour: Hour, scape: Scape) => number;
  afar?: boolean;
  sing: (kit: Kit, bus: AudioNode, t: number, level: number, pan: number) => void;
}

/** Just after sunrise everything sings at once. */
const dawn = (phase: number): number => 1 - ramp(0.02, 0.14, phase);
/** The last light. */
const dusk = (phase: number): number => ramp(0.58, 0.66, phase) * (1 - ramp(0.72, 0.76, phase));
const dry = (rain: number): number => (rain > 0.35 ? 0 : 1);
const is = (season: SeasonId, ...list: SeasonId[]): number => (list.includes(season) ? 1 : 0);
const by = (day: Hour): number => (day.night < 0.35 ? 1 : 0);

const CREATURES: readonly Creature[] = [
  {
    // "Tweet": a few upward flicks, or a trill between two close notes.
    name: 'sparrow', every: [4, 12], level: 0.032,
    when: (h, s) => by(h) * dry(s.rain) * (is(h.season, 'winter') ? 0.4 : 0.8 + 1.6 * dawn(h.phase)),
    sing: (k, bus, t, level, pan) => {
      const f = rand(2700, 3800);
      const trill = Math.random() < 0.45;
      const n = trill ? 5 + Math.floor(Math.random() * 7) : 2 + Math.floor(Math.random() * 3);
      const up = rand(1.1, 1.22);
      k.line(bus, t, Array.from({ length: n }, (_, i): Stroke => (trill ? { from: f * (i % 2 ? up : 1), to: f * (i % 2 ? up : 1) * 1.04, length: 0.045, gap: 0.018, level: 0.8 } : { from: f, to: f * rand(1.2, 1.45), length: rand(0.05, 0.085), gap: rand(0.06, 0.13) })), { peak: level, pan });
    },
  },
  {
    // The tit's saw: two notes, over and over, the bright one first.
    name: 'tit', every: [8, 22], level: 0.03,
    when: (h, s) => by(h) * dry(s.rain) * (0.3 + 0.7 * s.woods) * (is(h.season, 'winter', 'spring') ? 1 : 0.35),
    sing: (k, bus, t, level, pan) => {
      const f = rand(4100, 4700);
      const n = 3 + Math.floor(Math.random() * 3);
      k.line(bus, t, Array.from({ length: n * 2 }, (_, i): Stroke => (i % 2 ? { from: f * 0.79, to: f * 0.78, length: 0.13, gap: 0.05, level: 0.85 } : { from: f * 1.01, to: f, length: 0.09, gap: 0.03 })), { peak: level, pan });
    },
  },
  {
    // The blackbird, first up and last to bed: slow round notes that slide, then a scribble.
    name: 'blackbird', every: [7, 18], level: 0.05,
    when: (h, s) => dry(s.rain) * is(h.season, 'spring', 'summer') * (by(h) * 0.25 + 2.2 * dawn(h.phase) * by(h) + 1.8 * dusk(h.phase)),
    sing: (k, bus, t, level, pan) => {
      const scale = [1, 1.122, 1.26, 1.335, 1.498, 1.682, 1.888];
      const root = rand(1500, 1800);
      const strokes: Stroke[] = [];
      let at = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < 4 + Math.floor(Math.random() * 4); i++) {
        const f = root * (scale[at] as number);
        at = Math.max(0, Math.min(6, at + pick([-2, -1, 1, 2, 3])));
        strokes.push({ from: f * rand(0.94, 1.06), to: root * (scale[at] as number), length: rand(0.1, 0.24), gap: rand(0.015, 0.07) });
      }
      for (let i = 0; i < 5; i++) strokes.push({ from: rand(3200, 5200), to: rand(3200, 5600), length: 0.035, gap: 0.012, level: 0.32 });
      k.line(bus, t, strokes, { peak: level, pan });
    },
  },
  {
    name: 'cuckoo', every: [38, 95], level: 0.045, afar: true,
    when: (h, s) => by(h) * dry(s.rain) * is(h.season, 'spring') * (0.3 + 0.7 * s.woods),
    sing: (k, bus, t, level, pan) => {
      const n = 3 + Math.floor(Math.random() * 4);
      k.line(bus, t, Array.from({ length: n * 2 }, (_, i): Stroke => (i % 2 ? { from: 556, to: 548, length: 0.3, gap: 0.62, level: 0.9 } : { from: 662, to: 656, length: 0.17, gap: 0.13 })), { peak: level, pan, rise: 0.2 });
    },
  },
  {
    // The wood pigeon: five notes through the nose, on a warm afternoon.
    name: 'dove', every: [24, 60], level: 0.05, afar: true,
    when: (h, s) => by(h) * dry(s.rain) * is(h.season, 'summer', 'spring') * (0.3 + 0.7 * s.woods) * (is(h.season, 'summer') ? 1 : 0.4),
    sing: (k, bus, t, level, pan) => {
      const coo = [[0.22, 0.09, 0.8], [0.42, 0.1, 1], [0.34, 0.16, 0.95], [0.18, 0.09, 0.7], [0.2, 0.35, 0.75]] as const;
      k.line(bus, t, [0, 1].flatMap(() => coo.map(([length, gap, l]): Stroke => ({ from: 468 * (0.96 + l * 0.05), to: 455 * (0.96 + l * 0.05), length, gap, level: l }))), { peak: level, wave: 'triangle', pan, rise: 0.35, through: [k.filter('lowpass', 800, 0.7)] });
    },
  },
  {
    name: 'swift', every: [16, 45], level: 0.014,
    when: (h, s) => by(h) * dry(s.rain) * is(h.season, 'summer') * (0.5 + dusk(h.phase)),
    sing: (k, bus, t, level, pan) => void k.line(bus, t, [{ from: 5200, to: 6100, length: 0.14, gap: 0, level: 0.7 }, { from: 6100, to: 4700, length: 0.5, gap: 0.1 }], { peak: level, pan }),
  },
  {
    name: 'crow', every: [20, 55], level: 0.075, afar: true,
    when: (h) => by(h) * (is(h.season, 'autumn', 'winter') ? 1 : 0) + (h.empty ? 1 : 0) * by(h),
    sing: (k, bus, t, level, pan) => {
      const f = rand(400, 480);
      const n = 2 + Math.floor(Math.random() * 3);
      // Hoarse: the note is chopped so finely that one hears a rasp.
      const strokes = Array.from({ length: n }, (_, i) => Array.from({ length: 14 }, (_, j): Stroke => ({ from: f * (1.08 - j * 0.013), to: f * (1.07 - j * 0.013), length: 0.017, gap: j === 13 ? rand(0.18, 0.35) : 0.003, level: Math.min(1, 0.35 + j * 0.25) * (1 - (j / 14) ** 3) * (1 - i * 0.12) }))).flat();
      k.line(bus, t, strokes, { peak: level, wave: 'sawtooth', pan, through: [k.filter('bandpass', 1250, 1.1)] });
    },
  },
  {
    name: 'gull', every: [9, 30], level: 0.05,
    when: (h, s) => by(h) * ramp(0.25, 0.7, s.sea),
    sing: (k, bus, t, level, pan) => {
      const f = rand(1050, 1250);
      const n = 2 + Math.floor(Math.random() * 5);
      k.line(bus, t, Array.from({ length: n }, (_, i): Stroke[] => [{ from: f * 0.82, to: f * 1.12, length: 0.08, level: 0.8 - i * 0.06 }, { from: f * 1.12, to: f * 0.8, length: 0.22 - i * 0.015, gap: 0.07, level: 1 - i * 0.09 }]).flat(), { peak: level, wave: 'triangle', pan, rise: 0.25 });
    },
  },
  {
    // Three crickets, each with its own pitch and place: bursts of three quick pulses, the way a wing really sounds.
    name: 'cricket', every: [0.6, 2.2], level: 0.019,
    when: (h, s) => (h.night > 0.3 ? h.night : 0) * dry(s.rain) * { spring: 0.4, summer: 1.2, autumn: 0.6, winter: 0 }[h.season],
    sing: (k, bus, t, level) => {
      const who = Math.floor(Math.random() * 3);
      const f = 4100 + who * 310 + rand(-25, 25);
      const chirps = 2 + Math.floor(Math.random() * 4);
      k.line(bus, t, Array.from({ length: chirps * 3 }, (_, i): Stroke => ({ from: f, to: f, length: 0.02, gap: i % 3 === 2 ? rand(0.16, 0.24) : 0.014 })), { peak: level * (0.7 + who * 0.2), pan: [-0.7, 0.5, 0.1][who] });
    },
  },
  {
    // Grasshoppers in the grass, at the hottest of the day.
    name: 'grasshopper', every: [3, 9], level: 0.008,
    when: (h, s) => by(h) * dry(s.rain) * is(h.season, 'summer') * ramp(0.12, 0.25, h.phase) * (1 - ramp(0.55, 0.65, h.phase)),
    sing: (k, bus, t, level, pan) => void k.burst(bus, t, { freq: rand(6200, 7400), q: 9, peak: level * 9, attack: rand(0.3, 0.9), decay: 0.35, pan }),
  },
  {
    name: 'owl', every: [26, 70], level: 0.06, afar: true,
    when: (h, s) => (h.night > 0.6 ? 1 : 0) * dry(s.rain) * (0.3 + 0.7 * s.woods) * (is(h.season, 'summer') ? 0.5 : 1),
    sing: (k, bus, t, level, pan) => void k.line(bus, t, [{ from: 372, to: 392, length: 0.5, gap: 0.55, level: 0.85 }, { from: 385, to: 378, length: 0.1, gap: 0.09, level: 0.5 }, { from: 388, to: 380, length: 0.1, gap: 0.07, level: 0.6 }, { from: 398, to: 362, length: 0.85, level: 1 }], { peak: level, wave: 'triangle', pan, through: [k.filter('lowpass', 700, 0.7)] }),
  },
  {
    // Frogs, one starting the others, on wet nights and warm ones.
    name: 'frog', every: [5, 16], level: 0.035,
    when: (h, s) => (h.night > 0.5 ? 1 : 0) * is(h.season, 'spring', 'summer') * (0.25 + 0.75 * Math.max(s.rain, s.sea * 0.6)),
    sing: (k, bus, t, level, pan) => {
      const f = pick([150, 178, 205]);
      const n = 2 + Math.floor(Math.random() * 4);
      k.line(bus, t, Array.from({ length: n * 7 }, (_, i): Stroke => ({ from: f, to: f * 1.08, length: 0.02, gap: i % 7 === 6 ? rand(0.24, 0.4) : 0.008, level: 0.6 + (i % 7) * 0.06 })), { peak: level * 1.6, wave: 'sawtooth', pan, through: [k.filter('bandpass', 950, 2.2)] });
    },
  },
  {
    name: 'wolf', every: [90, 240], level: 0.05, afar: true,
    when: (h) => (h.night > 0.7 ? 1 : 0) * is(h.season, 'winter', 'autumn') * (h.season === 'winter' ? 1 : 0.3),
    sing: (k, bus, t, level, pan) => {
      const f = rand(330, 390);
      const howl = (at: number, r: number, l: number): void => void k.line(bus, at, [{ from: f * r * 0.7, to: f * r * 1.12, length: 0.7, level: 0.9 }, { from: f * r * 1.12, to: f * r * 1.05, length: 1.5, level: 1 }, { from: f * r * 1.05, to: f * r * 0.72, length: 0.8, level: 0.6 }], { peak: level * l, wave: 'triangle', pan, rise: 0.4, through: [k.filter('lowpass', 1100, 0.7)] });
      howl(t, 1, 1);
      if (Math.random() < 0.6) howl(t + 1.7, 1.19, 0.55);
    },
  },
  {
    // The rooster, for as long as it takes to have everybody up.
    name: 'rooster', every: [9, 24], level: 0.055,
    when: (h) => (h.tame && !h.empty ? 1 : 0) * (h.phase < 0.1 || h.phase > 0.985 ? 1 : 0),
    sing: (k, bus, t, level, pan) => {
      const f = rand(560, 640);
      k.line(bus, t, [{ from: f, to: f * 1.2, length: 0.15, gap: 0.05, level: 0.7 }, { from: f * 1.2, to: f * 1.32, length: 0.13, gap: 0.04, level: 0.8 }, { from: f * 1.3, to: f * 1.62, length: 0.22, level: 0.95 }, { from: f * 1.62, to: f * 1.12, length: 0.62, level: 1 }], { peak: level, wave: 'sawtooth', pan, rise: 0.2, through: [k.filter('bandpass', 1500, 0.9)] });
    },
  },
];

/** A flight passing over, calling to each other. */
export function cranes(kit: Kit, bus: AudioNode, t: number): void {
  for (let i = 0; i < 4; i++) kit.line(bus, t + i * rand(0.24, 0.34), [{ from: midi(74 + (i % 3) * 2), to: midi(77 + (i % 3) * 2), length: 0.12, level: 0.8 }, { from: midi(77 + (i % 3) * 2), to: midi(74 + (i % 3) * 2), length: 0.2 }], { peak: 0.07, wave: 'sawtooth', pan: -0.6 + i * 0.4, through: [kit.filter('bandpass', 1500, 1.2)] });
}
