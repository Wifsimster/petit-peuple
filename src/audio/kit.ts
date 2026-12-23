/**
 * The instruments and the tools of the bruiteur, all made of oscillators and
 * noise: nothing is ever loaded. Everything that sounds goes through `run`,
 * which counts the voices, so that no burst of events can drown the mix or
 * starve the music.
 */

/** Sources allowed to sound at once; past this, new one-shots are simply dropped. */
export const MAX_SOURCES = 72;
/** What the music and the ambience may use, so that a burst of events cannot starve them (nor the reverse). */
export const MAX_BACKGROUND = 46;

/** What must be heard whatever happens, what is always there, and what the hands of the village do. */
export type Rank = 'event' | 'background' | 'foley';
const ROOM: Record<Rank, number> = { event: 34, background: MAX_BACKGROUND, foley: 22 };

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const rand = (a: number, b: number): number => a + Math.random() * (b - a);
export const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] as T;
export const midi = (note: number): number => 440 * 2 ** ((note - 69) / 12);
export const ramp = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export interface Tone {
  freq: number;
  peak: number;
  attack: number;
  /** Seconds until the note has all but vanished. */
  decay: number;
  wave?: 'sine' | 'triangle' | 'sawtooth';
  /** Start this many times the frequency and glide to it: the "tok" of wood, the lift of a voice. */
  bend?: number;
  bendTime?: number;
  pan?: number;
}

/** A burst of noise through a filter: whatever is dry, wet, rough or breathy. */
export interface Burst {
  freq: number;
  peak: number;
  decay: number;
  attack?: number;
  q?: number;
  type?: BiquadFilterType;
  /** Where the filter glides to, as a share of `freq`, over the whole sound. */
  sweep?: number;
  pan?: number;
}

/** One stroke of a pitch being drawn: from here to there, then a silence. */
export interface Stroke {
  from: number;
  to: number;
  length: number;
  /** Without one, the voice slides into the next stroke without letting go. */
  gap?: number;
  /** Against the others, 1 by default. */
  level?: number;
}

/** One pitch in four has its own string; the others are the same one played a little faster or slower. */
const STRING_STEP = 3;
const STRING_SECONDS = 2.4;

export class Kit {
  /** White noise, five seconds of it, different in each ear. */
  readonly noise: AudioBuffer;
  /** End times of the sources currently sounding. Counted by the clock rather than by `onended`, which never comes while the context is suspended. */
  private ends: Record<Rank, number[]> = { event: [], background: [], foley: [] };
  private readonly strings = new Map<number, { buffer: AudioBuffer; freq: number }>();
  rank: Rank = 'event';

  constructor(readonly ctx: AudioContext) {
    const { sampleRate: rate } = ctx;
    this.noise = ctx.createBuffer(2, Math.floor(rate * 5), rate);
    for (let c = 0; c < 2; c++) {
      const data = this.noise.getChannelData(c);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
  }

  // --- voices ------------------------------------------------------------

  /** Whether `n` more sources may start now. */
  room(n: number, rank: Rank = this.rank): boolean {
    const now = this.ctx.currentTime;
    let all = 0;
    for (const r of Object.keys(ROOM) as Rank[]) {
      if (this.ends[r].length) this.ends[r] = this.ends[r].filter((end) => end > now);
      all += this.ends[r].length;
    }
    return this.ends[rank].length + n <= ROOM[rank] && all + n <= MAX_SOURCES;
  }

  /** Plays what `make` asks for as this kind of voice. */
  as<T>(rank: Rank, make: () => T): T {
    const before = this.rank;
    this.rank = rank;
    try {
      return make();
    } finally {
      this.rank = before;
    }
  }

  /** Starts a source, stops it at `end`, and takes its nodes apart once it has ended so nothing lingers in the graph. */
  run(source: AudioScheduledSourceNode, nodes: AudioNode[], start: number, end: number, offset?: number): void {
    this.ends[this.rank].push(end);
    source.onended = () => {
      for (const node of nodes) {
        try {
          node.disconnect();
        } catch {
          // Already gone.
        }
      }
    };
    if (offset === undefined) source.start(start);
    else (source as AudioBufferSourceNode).start(start, offset);
    source.stop(end);
  }

  /** Connects to a bus, through a panner when the browser has one and the sound is off-centre. */
  route(from: AudioNode, to: AudioNode, pan = 0): AudioNode[] {
    if (pan !== 0 && typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      from.connect(panner);
      panner.connect(to);
      return [panner];
    }
    from.connect(to);
    return [];
  }

  gain(value: number): GainNode {
    const node = this.ctx.createGain();
    node.gain.value = value;
    return node;
  }

  filter(type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
    const node = this.ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = freq;
    node.Q.value = q;
    return node;
  }

  /** A buffer written sample by sample, played round and round: a bed. */
  loop(seconds: number, write: (data: Float32Array, rate: number) => void, rate = this.ctx.sampleRate): AudioBufferSourceNode {
    const { ctx } = this;
    const buffer = ctx.createBuffer(1, Math.floor(rate * seconds), rate);
    write(buffer.getChannelData(0), rate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.start();
    return source;
  }

  // --- bricks ------------------------------------------------------------

  /** One enveloped oscillator: the brick every melodic sound is made of. */
  tone(bus: AudioNode, t: number, tone: Tone): void {
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = tone.wave ?? 'sine';
    if (tone.bend !== undefined) {
      osc.frequency.setValueAtTime(tone.freq * tone.bend, t);
      osc.frequency.exponentialRampToValueAtTime(tone.freq, t + (tone.bendTime ?? 0.03));
    } else {
      osc.frequency.setValueAtTime(tone.freq, t);
    }
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(tone.peak, t + tone.attack);
    // An exponential fall towards zero: after `decay` it is 2% of the peak, and the stop below cannot click.
    amp.gain.setTargetAtTime(0, t + tone.attack, tone.decay / 4);
    osc.connect(amp);
    const extra = this.route(amp, bus, tone.pan ?? 0);
    this.run(osc, [osc, amp, ...extra], t, t + tone.attack + tone.decay * 1.4);
  }

  burst(bus: AudioNode, t: number, b: Burst): void {
    const src = this.ctx.createBufferSource();
    const band = this.filter(b.type ?? 'bandpass', b.freq, b.q ?? 1.2);
    const amp = this.ctx.createGain();
    const attack = b.attack ?? 0.001;
    src.buffer = this.noise;
    band.frequency.setValueAtTime(b.freq, t);
    if (b.sweep !== undefined) band.frequency.exponentialRampToValueAtTime(Math.max(20, b.freq * b.sweep), t + attack + b.decay);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(b.peak, t + attack);
    amp.gain.setTargetAtTime(0, t + attack, b.decay / 4);
    src.connect(band);
    band.connect(amp);
    const extra = this.route(amp, bus, b.pan ?? 0);
    const end = t + attack + b.decay * 1.4;
    // Start anywhere in the noise so that two knocks are never the same sample.
    this.run(src, [src, band, amp, ...extra], t, end, Math.random() * Math.max(0.1, 4.8 - (end - t)));
  }

  /** The same, as loud as its `peak` says: a filter that lets little through gets more to begin with. */
  hiss(bus: AudioNode, t: number, b: Burst): void {
    const wide = 1.57 * (b.type === 'lowpass' ? b.freq : b.freq / (b.q ?? 1.2));
    this.burst(bus, t, { ...b, peak: b.peak * Math.min(8, Math.sqrt(20000 / wide)) });
  }

  /** A pitch drawn stroke after stroke by a single voice: the call of a bird. Returns when it is over. */
  line(bus: AudioNode, t: number, strokes: readonly Stroke[], o: { peak: number; wave?: OscillatorType; pan?: number; /** How much of a stroke it takes to come in. */ rise?: number; through?: readonly AudioNode[] }): number {
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = o.wave ?? 'sine';
    amp.gain.setValueAtTime(0, t);
    let at = t;
    let tied = false;
    strokes.forEach(({ from, to, length, gap = 0, level = 1 }, i) => {
      osc.frequency.setValueAtTime(from, at);
      osc.frequency.exponentialRampToValueAtTime(to, at + length);
      if (!tied) amp.gain.setValueAtTime(0, at);
      amp.gain.linearRampToValueAtTime(o.peak * level, at + length * (o.rise ?? 0.3));
      tied = !gap && i < strokes.length - 1;
      amp.gain.linearRampToValueAtTime(tied ? o.peak * level : 0, at + length);
      at += length + gap;
    });
    const chain = [osc, ...(o.through ?? []), amp];
    chain.slice(1).forEach((node, i) => (chain[i] as AudioNode).connect(node));
    this.run(osc, [...chain, ...this.route(amp, bus, o.pan ?? 0)], t, at + 0.02);
    return at;
  }

  /** Something dry that sticks and slips: a rope on its beam, a hinge, a trunk about to give way. */
  creak(bus: AudioNode, t: number, o: { from: number; to: number; length: number; peak: number; hollow: number; pan?: number }): void {
    this.line(bus, t, [{ from: o.from, to: o.to, length: o.length }], { peak: o.peak, wave: 'sawtooth', pan: o.pan, rise: 0.45, through: [this.filter('bandpass', o.hollow, 5)] });
  }

  /** The dry part of a knock. */
  thud(bus: AudioNode, t: number, freq: number, peak: number, decay: number, pan = 0): void {
    this.burst(bus, t, { freq, peak, decay, pan });
  }

  // --- instruments -------------------------------------------------------

  /** A struck wooden bar: the fundamental, and the fourth harmonic that dies at once and gives the mallet. */
  mallet(bus: AudioNode, t: number, freq: number, peak: number, decay: number, bright: number, pan = 0): void {
    this.tone(bus, t, { freq, peak, attack: 0.004, decay, pan });
    this.tone(bus, t, { freq: freq * 4, peak: peak * 0.22 * bright, attack: 0.002, decay: decay * 0.22, pan });
  }

  /** A breathy pipe: slow attack, a hint of octave. */
  pipe(bus: AudioNode, t: number, freq: number, peak: number, hold: number, pan = 0): void {
    this.tone(bus, t, { freq, peak, attack: 0.09, decay: hold, bend: 0.985, bendTime: 0.12, pan });
    this.tone(bus, t, { freq: freq * 2, peak: peak * 0.12, attack: 0.12, decay: hold * 0.7, pan });
  }

  /** A held note under one envelope, with a slow shake of the pitch that comes once it has settled. */
  private held(bus: AudioNode, t: number, freq: number, peak: number, length: number, o: { attack: number; release: number; waves: Array<[OscillatorType, number, number]>; shake: number; speed: number; pan: number; through?: (from: AudioNode) => AudioNode[] }): void {
    const amp = this.ctx.createGain();
    const lfo = this.ctx.createOscillator();
    const depth = this.ctx.createGain();
    const end = t + length + o.release;
    lfo.frequency.value = o.speed * rand(0.94, 1.06);
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(freq * o.shake, t + Math.min(0.6, length * 0.7));
    lfo.connect(depth);
    const attack = Math.min(o.attack, length * 0.6);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + attack);
    amp.gain.setTargetAtTime(peak * 0.75, t + attack, Math.max(0.05, length / 2));
    amp.gain.setTargetAtTime(0, t + length, o.release / 4);
    const mix = this.ctx.createGain();
    mix.gain.value = 1;
    const chain = o.through?.(mix) ?? [];
    for (const last of chain.length ? chain : [mix]) last.connect(amp);
    const extra = this.route(amp, bus, o.pan);
    o.waves.forEach(([wave, ratio, level], k) => {
      const osc = this.ctx.createOscillator();
      const part = this.ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq * ratio * (k === 0 ? 0.988 : 1), t);
      osc.frequency.linearRampToValueAtTime(freq * ratio, t + Math.min(0.09, attack));
      depth.connect(osc.frequency);
      part.gain.value = level;
      osc.connect(part);
      part.connect(mix);
      this.run(osc, k === 0 ? [osc, part, mix, amp, ...chain, ...extra] : [osc, part], t, end);
    });
    this.run(lfo, [lfo, depth], t, end);
  }

  /** A bone flute: nearly pure, with its breath around it. Three sources and one more for the shake. */
  flute(bus: AudioNode, t: number, freq: number, peak: number, length: number, pan = 0): void {
    this.held(bus, t, freq, peak, length, { attack: 0.07, release: 0.22, waves: [['sine', 1, 1], ['triangle', 2, 0.1]], shake: 0.006, speed: 5, pan });
    this.burst(bus, t, { freq: freq * 2, peak: peak * 0.32, attack: 0.02, decay: Math.min(0.3, length), q: 3, pan });
  }

  /** Mouths closed, or nearly: a voice is a rough wave through two hollows. */
  hum(bus: AudioNode, t: number, freq: number, peak: number, length: number, open = 0, pan = 0): void {
    const through = (from: AudioNode): AudioNode[] => [[300 + open * 380, 4, 1], [820 + open * 280, 6, 0.4 + open * 0.3]].map(([f, q, level]) => {
      const hollow = this.filter('bandpass', Math.max(f as number, freq * 1.05), q);
      const amount = this.gain(level as number);
      from.connect(hollow);
      hollow.connect(amount);
      return amount;
    });
    this.held(bus, t, freq, peak * 1.9, length, { attack: 0.24, release: 0.5, waves: [['sawtooth', 1, 0.55], ['sawtooth', 1.006, 0.45]], shake: 0.008, speed: 4.6, pan, through });
  }

  /** Bowed strings, far back in the room. */
  bowed(bus: AudioNode, t: number, freq: number, peak: number, length: number, pan = 0): void {
    const through = (from: AudioNode): AudioNode[] => {
      const soft = this.filter('lowpass', Math.min(1500, 420 + freq * 1.6), 0.4);
      from.connect(soft);
      return [soft];
    };
    this.held(bus, t, freq, peak, length, { attack: 0.9, release: 1.1, waves: [['sawtooth', 1, 0.5], ['sawtooth', 1.004, 0.4]], shake: 0.003, speed: 4.2, pan, through });
  }

  /** The string this pitch is played on: a pluck that goes round and round and loses a little each time. */
  private stringFor(note: number): { buffer: AudioBuffer; freq: number } {
    const key = Math.round(note / STRING_STEP) * STRING_STEP;
    const known = this.strings.get(key);
    if (known) return known;
    const { ctx } = this;
    const rate = ctx.sampleRate;
    const period = Math.max(2, Math.round(rate / midi(key) - 0.5));
    const buffer = ctx.createBuffer(1, Math.floor(rate * STRING_SECONDS), rate);
    const data = buffer.getChannelData(0);
    // Plucked with the flesh of the finger, not the nail: the noise it starts from is softened first.
    const line = new Float32Array(period);
    let prev = 0;
    for (let i = 0; i < period; i++) line[i] = prev = prev * 0.6 + (Math.random() * 2 - 1) * 0.4;
    const mean = line.reduce((a, b) => a + b, 0) / period;
    const keep = 0.5 ** (1 / (midi(key) * (0.75 - 0.32 * clamp01((key - 48) / 40))));
    let top = 1e-6;
    let last = 0;
    for (let i = 0, k = 0; i < data.length; i++) {
      const v = (line[k] as number) - (i < period ? mean : 0);
      data[i] = v;
      if (Math.abs(v) > top) top = Math.abs(v);
      line[k] = (v + last) * 0.5 * keep;
      last = v;
      if (++k === period) k = 0;
    }
    for (let i = 0; i < data.length; i++) data[i] = ((data[i] as number) / top) * Math.min(1, (data.length - i) / (rate * 0.2));
    const string = { buffer, freq: rate / (period + 0.5) };
    this.strings.set(key, string);
    return string;
  }

  /** A lyre: one string, plucked and left alone. */
  pluck(bus: AudioNode, t: number, note: number, peak: number, length: number, pan = 0): void {
    const { buffer, freq } = this.stringFor(note);
    const src = this.ctx.createBufferSource();
    const amp = this.ctx.createGain();
    const wood = this.filter('lowpass', 2600, 0.5);
    const end = t + Math.min(STRING_SECONDS, length + 0.4);
    src.buffer = buffer;
    src.playbackRate.value = midi(note) / freq;
    amp.gain.setValueAtTime(peak, t);
    amp.gain.setTargetAtTime(0, Math.max(t, end - 0.35), 0.08);
    src.connect(wood);
    wood.connect(amp);
    const extra = this.route(amp, bus, pan);
    this.run(src, [src, wood, amp, ...extra], t, end, 0);
  }

  /** A small bell: partials that do not agree, the low ones last. */
  bell(bus: AudioNode, t: number, freq: number, peak: number, decay: number, pan = 0): void {
    this.tone(bus, t, { freq, peak, attack: 0.003, decay, pan });
    this.tone(bus, t, { freq: freq * 2.01, peak: peak * 0.42, attack: 0.002, decay: decay * 0.6, pan });
    this.tone(bus, t, { freq: freq * 2.76, peak: peak * 0.24, attack: 0.002, decay: decay * 0.36, pan });
  }

  /** A skin over a frame: `doum` in the middle, `tak` on the rim. */
  drum(bus: AudioNode, t: number, peak: number, rim = false, pan = 0): void {
    if (rim) {
      this.tone(bus, t, { freq: 340, peak: peak * 0.35, attack: 0.001, decay: 0.08, bend: 1.5, bendTime: 0.02, pan });
      this.burst(bus, t, { freq: 1500, peak: peak * 0.55, decay: 0.07, q: 0.9, pan });
    } else {
      this.tone(bus, t, { freq: 74, peak, attack: 0.003, decay: 0.42, bend: 1.7, bendTime: 0.05, pan });
      this.burst(bus, t, { freq: 240, peak: peak * 0.5, decay: 0.09, q: 0.8, pan });
    }
  }

  /** Seeds in a gourd. */
  shaker(bus: AudioNode, t: number, peak: number, pan = 0): void {
    this.burst(bus, t, { freq: 5200, peak, attack: 0.018, decay: 0.07, q: 0.8, pan });
  }
}
