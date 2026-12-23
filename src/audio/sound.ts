import { NIGHT_START, averageMood, dayPhase, litFire } from '../sim/sim';
import type { GameEvent, GameState } from '../sim/types';

/**
 * All the sound of the game, synthesised with the Web Audio API: there is no
 * audio file anywhere. Nothing here belongs to the simulation: it only reads
 * the state, and its randomness is Math.random on purpose, so that listening
 * never changes what happens in the village.
 *
 * Every public method is a quiet no-op without an AudioContext (Node, old
 * browsers) or before `unlock()`, and none of them may throw: sound is a
 * comfort, it must never be able to break a frame.
 */

const STORE_KEY = 'petit-peuple-sound';
const DEFAULT_VOLUME = 0.6;

/** What the mix is made of: each has its own slider, under the volume. */
export type Channel = 'music' | 'nature' | 'village';
/** How loud each one is when its slider is at the top. */
const MIX: Record<Channel, number> = { music: 0.6, nature: 0.55, village: 0.7 };
export const CHANNELS = Object.keys(MIX) as Channel[];
/** Birds are far away in the trees: more room than voice. */
const BIRDS_ROOM = 0.5;

/** Sources allowed to sound at once; past this, new one-shots are simply dropped. */
const MAX_SOURCES = 40;
/** What the music and the ambience may use, so that a burst of events cannot starve them (nor the reverse). */
const MAX_BACKGROUND = 28;

/** Shortest time between two sounds of the same kind: a burst collapses into one. */
const MIN_GAP: Record<GameEvent['type'], number> = {
  death: 2,
  calamity: 3,
  fallen: 10,
  heart: 0.16,
  sparkle: 0.14,
  learn: 0.9,
  invent: 1.2,
  built: 0.35,
  made: 1.0,
  birth: 1.0,
  arrival: 1.0,
  union: 1.5,
  feast: 2.0,
  season: 1.0,
  happening: 1.0,
  farewell: 1.0,
  colony: 1.5,
  merge: 1.5,
  trade: 1.0,
  rank: 2.0,
  departure: 1.5,
  incident: 1.0,
};
const UI_GAP = 0.045;
const BABBLE_GAP = 0.13;
const MAX_BABBLES = 3;

/** Major pentatonic: no semitone, so any two notes sound fine together, whatever chance picks. */
const PENT = [0, 2, 4, 7, 9] as const;
/** Tonics the music drifts between, each a fifth or a fourth from its neighbours. */
const TONICS = [60, 65, 67, 62] as const;

export type UiSound = 'click' | 'open' | 'deny' | 'send';

type Wave = 'sine' | 'triangle';

interface Tone {
  freq: number;
  peak: number;
  attack: number;
  /** Seconds until the note has all but vanished. */
  decay: number;
  wave?: Wave;
  /** Start this many times the frequency and glide to it: the "tok" of wood, the lift of a voice. */
  bend?: number;
  bendTime?: number;
  pan?: number;
}

interface Graph {
  ctx: AudioContext;
  /** Volume and mute, after the limiter so that turning down never changes the mix. */
  out: GainNode;
  /** Everything that belongs to the living world; fades out on the home screen and when paused. */
  world: GainNode;
  music: GainNode;
  sfx: GainNode;
  ambient: GainNode;
  /** The echo of the birds, which does not go through the ambience: it is turned down along with it. */
  birdsRoom: GainNode;
  /** Never faded by `playing`: a click must answer on the home screen too. */
  uiBus: GainNode;
  birds: GainNode;
  crickets: GainNode;
  wind: GainNode;
  windTone: BiquadFilterNode;
  leaves: GainNode;
  nightBed: GainNode;
  fire: GainNode;
  noise: AudioBuffer;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] as T;
const midi = (note: number): number => 440 * 2 ** ((note - 69) / 12);
const ramp = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** 0 by day, 1 in the dead of night; the same dusk and dawn as the picture, so the ear and the eye agree. */
function nightAmount(state: GameState): number {
  const phase = dayPhase(state);
  return Math.min(ramp(NIGHT_START - 0.05, NIGHT_START + 0.03, phase), 1 - ramp(0.95, 1, phase));
}

function contextClass(): typeof AudioContext | null {
  const g = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const found = g.AudioContext ?? g.webkitAudioContext;
  return typeof found === 'function' ? found : null;
}

function storage(): Storage | null {
  // Merely reading the global can throw (privacy modes, sandboxed frames, Node without a storage file).
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage;
    return s && typeof s.getItem === 'function' && typeof s.setItem === 'function' ? s : null;
  } catch {
    return null;
  }
}

function hidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

export class Sound {
  private graph: Graph | null = null;
  /** Set once building the graph has failed, so we do not retry on every click. */
  private broken = false;
  private vol = DEFAULT_VOLUME;
  private mute = false;
  private readonly levels: Record<Channel, number> = { music: 1, nature: 1, village: 1 };

  /** End times of the sources currently sounding. Counted by the clock rather than by `onended`, which never comes while the context is suspended. */
  private ends: number[] = [];
  /** The same, for the music and the ambience alone. */
  private backgroundEnds: number[] = [];
  private lastEvent: Partial<Record<GameEvent['type'], number>> = {};
  private lastUi = -1;
  private lastBabble = -1;
  /** Until when each settler is still talking, so that nobody speaks over themselves. */
  private talking = new Map<number, number>();

  private worldOn = false;
  private slow = 0;
  private birdIn = rand(2, 6);
  private cricketIn = 1;
  private gustIn = 0;
  private musicIn = rand(3, 6);
  private tonic = 0;
  private phrasesLeft = 6;
  /** The last little tune, sometimes taken up again from another note: it sounds composed, yet never loops. */
  private motif: { steps: number[]; beats: number[] } | null = null;

  constructor() {
    try {
      const raw = storage()?.getItem(STORE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as ({ volume?: unknown; muted?: unknown } & Partial<Record<Channel, unknown>>) | null;
        if (saved && typeof saved.volume === 'number' && Number.isFinite(saved.volume)) this.vol = clamp01(saved.volume);
        if (saved && typeof saved.muted === 'boolean') this.mute = saved.muted;
        for (const c of CHANNELS) {
          const level = saved?.[c];
          if (typeof level === 'number' && Number.isFinite(level)) this.levels[c] = clamp01(level);
        }
      }
    } catch {
      // A corrupt or unreadable setting is not worth more than the defaults.
    }
  }

  get volume(): number {
    return this.vol;
  }

  set volume(value: number) {
    if (typeof value !== 'number' || Number.isNaN(value)) return;
    this.vol = clamp01(value);
    this.persist();
    this.applyVolume();
  }

  get muted(): boolean {
    return this.mute;
  }

  set muted(value: boolean) {
    this.mute = Boolean(value);
    this.persist();
    this.applyVolume();
  }

  /** 0..1, next to the others and under the volume. */
  level(channel: Channel): number {
    return this.levels[channel];
  }

  setLevel(channel: Channel, value: number): void {
    if (typeof value !== 'number' || Number.isNaN(value)) return;
    this.levels[channel] = clamp01(value);
    this.persist();
    const g = this.graph;
    if (!g) return;
    try {
      this.applyLevels(g, g.ctx.currentTime, 0.04);
    } catch {
      // See update().
    }
  }

  /** Call from the first user gesture; safe to call repeatedly. Creates/resumes the AudioContext. */
  unlock(): void {
    try {
      if (!this.graph && !this.broken) {
        const Ctx = contextClass();
        if (!Ctx) return;
        try {
          this.graph = this.build(new Ctx());
        } catch {
          this.broken = true;
          return;
        }
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility);
      }
      this.wake();
    } catch {
      // Never let sound break the gesture that asked for it.
    }
  }

  /** Called every frame with the state and real elapsed seconds; `playing` is false on the home screen or when paused. */
  update(state: GameState, dt: number, playing: boolean): void {
    const g = this.graph;
    if (!g) return;
    try {
      const now = g.ctx.currentTime;
      const on = playing && !hidden();
      if (on !== this.worldOn) {
        this.worldOn = on;
        // Out a little faster than in: a pause should feel immediate, a return gentle.
        g.world.gain.setTargetAtTime(on ? 1 : 0, now, on ? 0.35 : 0.12);
      }
      // A suspended clock does not move: anything scheduled now would pile up and burst out on resume.
      if (!on || g.ctx.state !== 'running') return;
      // A frame after a long stall must not fire every timer at once.
      const step = Math.min(Math.max(dt, 0), 0.1);
      const night = nightAmount(state);
      const mood = clamp01(averageMood(state) / 100);

      this.slow -= step;
      if (this.slow <= 0) {
        this.slow = 0.25;
        this.ambience(g, now, night, litFire(state) !== null);
      }
      this.gustIn -= step;
      if (this.gustIn <= 0) {
        this.gustIn = rand(2.5, 7);
        this.gust(g, now, night);
      }
      this.birdIn -= step;
      if (this.birdIn <= 0) {
        // Birds are busiest just after dawn, and fall silent at dusk.
        const dawn = 1 - ramp(0, 0.15, dayPhase(state));
        this.birdIn = rand(4, 15) * (1 - 0.55 * dawn);
        if (night < 0.35) this.bird(g, now, 1 - night);
      }
      this.cricketIn -= step;
      if (this.cricketIn <= 0) {
        this.cricketIn = rand(0.7, 2.6);
        if (night > 0.3) this.cricket(g, now, night);
      }
      this.musicIn -= step;
      if (this.musicIn <= 0) this.musicIn = this.phrase(g, now, night, mood);
    } catch {
      // A failed frame of sound is silence, nothing more.
    }
  }

  /** One-shot sounds for what just happened. */
  emit(events: readonly GameEvent[]): void {
    const g = this.graph;
    if (!g || events.length === 0) return;
    try {
      if (!this.worldOn || g.ctx.state !== 'running') return;
      const now = g.ctx.currentTime;
      for (const event of events) {
        const last = this.lastEvent[event.type];
        if (last !== undefined && now - last < MIN_GAP[event.type]) continue;
        if (this.oneShot(g, now, event)) this.lastEvent[event.type] = now;
      }
    } catch {
      // See update().
    }
  }

  /** A settler speaks: soft blips, pitch stable per settler id, length following the text; children higher-pitched. */
  babble(settlerId: number, text: string, child: boolean): void {
    const g = this.graph;
    if (!g) return;
    try {
      if (!this.worldOn || g.ctx.state !== 'running') return;
      const now = g.ctx.currentTime;
      if (now - this.lastBabble < BABBLE_GAP) return;
      let speaking = 0;
      for (const [id, until] of this.talking) {
        if (until <= now) this.talking.delete(id);
        else speaking++;
      }
      if (speaking >= MAX_BABBLES || this.talking.has(settlerId) || !this.room(1)) return;

      const letters = String(text ?? '');
      const count = Math.min(9, Math.max(2, Math.ceil(letters.length / 4)));
      // Each settler keeps one voice for life: the id alone picks it, spread by the golden ratio.
      const seat = (Math.abs(Math.trunc(settlerId)) * 0.618034) % 1;
      const base = (child ? 520 : 250) * 2 ** (seat * (child ? 0.45 : 0.7));
      const blip = child ? 0.062 : 0.075;
      const asks = /\?\s*$/.test(letters);
      const loud = /!\s*$/.test(letters) ? 1.25 : 1;

      const osc = g.ctx.createOscillator();
      const amp = g.ctx.createGain();
      const soft = g.ctx.createBiquadFilter();
      osc.type = 'triangle';
      soft.type = 'lowpass';
      soft.frequency.value = base * 3.2;
      amp.gain.value = 0;
      const t0 = now + 0.02;
      let t = t0;
      for (let i = 0; i < count; i++) {
        // The melody comes from the text itself: the same sentence is always said the same way.
        const code = letters.charCodeAt((i * 4) % Math.max(1, letters.length)) || 0;
        let degree = (code + i * 3) % 5;
        if (i === count - 1) degree = asks ? 4 : Math.min(degree, 1);
        const freq = base * 2 ** ((PENT[degree] as number) / 12);
        osc.frequency.setValueAtTime(freq * 0.94, t);
        osc.frequency.linearRampToValueAtTime(freq * (asks && i === count - 1 ? 1.12 : 1), t + blip * 0.6);
        amp.gain.setValueAtTime(0, t);
        amp.gain.linearRampToValueAtTime(0.05 * loud, t + 0.012);
        amp.gain.setTargetAtTime(0, t + blip * 0.45, blip * 0.22);
        // A space in the text is a breath between two words.
        t += blip * (letters.charAt(i * 4 + 3) === ' ' ? 1.9 : 1.25);
      }
      const end = t + 0.08;
      osc.connect(soft);
      soft.connect(amp);
      this.route(g, amp, g.sfx, (seat - 0.5) * 0.5);
      this.run(osc, [osc, soft, amp], t0, end);
      this.talking.set(settlerId, end);
      this.lastBabble = now;
    } catch {
      // See update().
    }
  }

  /** UI feedback. */
  ui(kind: UiSound): void {
    const g = this.graph;
    if (!g) return;
    try {
      if (hidden()) return;
      // Unlike the world, the interface may speak while the context is still waking up from the very click that unlocked it.
      const now = g.ctx.currentTime;
      if (this.lastUi >= 0 && now - this.lastUi < UI_GAP) return;
      if (!this.room(2)) return;
      this.lastUi = now;
      const t = now + 0.005;
      const bus = g.uiBus;
      switch (kind) {
        case 'click':
          this.tone(g, bus, t, { freq: 720, peak: 0.07, attack: 0.002, decay: 0.07, bend: 1.5, bendTime: 0.02 });
          break;
        case 'open':
          this.tone(g, bus, t, { freq: midi(72), peak: 0.055, attack: 0.004, decay: 0.16 });
          this.tone(g, bus, t + 0.07, { freq: midi(79), peak: 0.055, attack: 0.004, decay: 0.22 });
          break;
        case 'deny':
          this.tone(g, bus, t, { freq: midi(58), peak: 0.07, attack: 0.008, decay: 0.16, wave: 'triangle' });
          this.tone(g, bus, t + 0.11, { freq: midi(55), peak: 0.07, attack: 0.008, decay: 0.24, wave: 'triangle' });
          break;
        case 'send':
          this.tone(g, bus, t, { freq: midi(76), peak: 0.055, attack: 0.02, decay: 0.3, bend: 0.5, bendTime: 0.16 });
          this.tone(g, bus, t + 0.16, { freq: midi(88), peak: 0.03, attack: 0.004, decay: 0.3 });
          break;
      }
    } catch {
      // See update().
    }
  }

  // --- the graph ---------------------------------------------------------

  private build(ctx: AudioContext): Graph {
    const gain = (value: number): GainNode => {
      const node = ctx.createGain();
      node.gain.value = value;
      return node;
    };
    const filter = (type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode => {
      const node = ctx.createBiquadFilter();
      node.type = type;
      node.frequency.value = freq;
      node.Q.value = q;
      return node;
    };

    // The limiter comes last but one: whatever piles up before it, the peak stays far from clipping.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -20;
    limiter.knee.value = 12;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.25;
    const ceiling = gain(0.8);
    const out = gain(0);
    limiter.connect(ceiling);
    ceiling.connect(out);
    out.connect(ctx.destination);

    const world = gain(0);
    const uiBus = gain(0.9);
    world.connect(limiter);
    uiBus.connect(limiter);

    // A light room, from a generated impulse response: decaying noise, a little darker than white.
    const reverb = gain(0);
    try {
      const rate = ctx.sampleRate;
      const length = Math.floor(rate * 2.4);
      const impulse = ctx.createBuffer(2, length, rate);
      for (let c = 0; c < 2; c++) {
        const data = impulse.getChannelData(c);
        let prev = 0;
        for (let i = 0; i < length; i++) {
          const k = i / length;
          prev = prev * 0.55 + (Math.random() * 2 - 1) * 0.45;
          data[i] = prev * (1 - k) ** 2.6 * Math.min(1, i / (rate * 0.004));
        }
      }
      const room = ctx.createConvolver();
      room.buffer = impulse;
      reverb.gain.value = 1;
      reverb.connect(room);
      room.connect(world);
    } catch {
      // No convolver: the game simply sounds drier.
    }

    const music = gain(0);
    const sfx = gain(0);
    const ambient = gain(0);
    const birds = gain(1);
    const crickets = gain(0);
    for (const bus of [music, sfx, ambient]) bus.connect(world);
    birds.connect(ambient);
    crickets.connect(ambient);
    const send = (from: AudioNode, amount: number): GainNode => {
      const tap = gain(amount);
      from.connect(tap);
      tap.connect(reverb);
      return tap;
    };
    send(music, 0.4);
    send(sfx, 0.2);
    const birdsRoom = send(birds, 0);

    // One loop of white noise feeds every bed; the filters make wind, leaves, night air and embers out of it.
    const rate = ctx.sampleRate;
    const noise = ctx.createBuffer(1, Math.floor(rate * 5), rate);
    const white = noise.getChannelData(0);
    for (let i = 0; i < white.length; i++) white[i] = Math.random() * 2 - 1;
    const hiss = ctx.createBufferSource();
    hiss.buffer = noise;
    hiss.loop = true;

    const windTone = filter('lowpass', 420, 0.4);
    const windSoft = filter('lowpass', 700, 0.4);
    const wind = gain(0);
    hiss.connect(windTone);
    windTone.connect(windSoft);
    windSoft.connect(wind);
    wind.connect(ambient);

    const leafBand = filter('bandpass', 3200, 0.6);
    const leaves = gain(0);
    hiss.connect(leafBand);
    leafBand.connect(leaves);
    leaves.connect(ambient);

    const nightTone = filter('lowpass', 230, 0.4);
    const nightBed = gain(0);
    hiss.connect(nightTone);
    nightTone.connect(nightBed);
    nightBed.connect(ambient);

    // The fire: a low breath from the same noise, and a long loop of pops written sample by sample.
    const fire = gain(0);
    fire.connect(ambient);
    const breath = filter('lowpass', 160, 0.5);
    const breathGain = gain(0.5);
    hiss.connect(breath);
    breath.connect(breathGain);
    breathGain.connect(fire);
    const pops = ctx.createBuffer(1, Math.floor(rate * 11), rate);
    const pop = pops.getChannelData(0);
    for (let n = 0; n < 11 * 9; n++) {
      const at = Math.floor(Math.random() * (pop.length - rate * 0.05));
      const size = Math.random() ** 3 * 0.9 + 0.05;
      const tail = rate * rand(0.0008, 0.006);
      for (let i = 0; i < tail * 6 && at + i < pop.length; i++) {
        pop[at + i] = (pop[at + i] as number) + (Math.random() * 2 - 1) * size * Math.exp(-i / tail);
      }
    }
    const crackle = ctx.createBufferSource();
    crackle.buffer = pops;
    crackle.loop = true;
    const crackleTone = filter('bandpass', 1900, 0.5);
    const crackleGain = gain(0.55);
    crackle.connect(crackleTone);
    crackleTone.connect(crackleGain);
    crackleGain.connect(fire);

    hiss.start();
    crackle.start();

    const graph: Graph = { ctx, out, world, music, sfx, ambient, birdsRoom, uiBus, birds, crickets, wind, windTone, leaves, nightBed, fire, noise };
    this.applyLevels(graph, 0, 0);
    return graph;
  }

  /** Squared like the volume. Without `glide`, there and then: nothing sounds yet. */
  private applyLevels(g: Graph, now: number, glide: number): void {
    const { music, nature, village } = this.levels;
    const set = (node: GainNode, value: number): void => void (glide ? node.gain.setTargetAtTime(value, now, glide) : (node.gain.value = value));
    set(g.music, MIX.music * music * music);
    set(g.sfx, MIX.village * village * village);
    set(g.ambient, MIX.nature * nature * nature);
    set(g.birdsRoom, BIRDS_ROOM * nature * nature);
  }

  private persist(): void {
    try {
      storage()?.setItem(STORE_KEY, JSON.stringify({ volume: this.vol, muted: this.mute, ...this.levels }));
    } catch {
      // Full or forbidden storage: the setting lasts for this session only.
    }
  }

  private applyVolume(): void {
    const g = this.graph;
    if (!g) return;
    try {
      // Squared: a slider feels even when loudness, not amplitude, moves evenly.
      const level = this.mute || hidden() ? 0 : this.vol * this.vol;
      g.out.gain.setTargetAtTime(level, g.ctx.currentTime, 0.04);
    } catch {
      // See update().
    }
  }

  private wake(): void {
    const g = this.graph;
    if (!g || hidden()) return;
    if (g.ctx.state !== 'running' && g.ctx.state !== 'closed') void g.ctx.resume().catch(() => undefined);
    this.applyVolume();
  }

  /** Frames stop coming when the tab is hidden, so the fade cannot wait for update(). */
  private onVisibility = (): void => {
    const g = this.graph;
    if (!g) return;
    try {
      if (hidden()) {
        this.applyVolume();
        // Once faded, stop the clock too: a hidden tab should cost nothing.
        setTimeout(() => {
          if (hidden() && g.ctx.state === 'running') void g.ctx.suspend().catch(() => undefined);
        }, 400);
      } else {
        this.wake();
      }
    } catch {
      // See update().
    }
  };

  // --- voices ------------------------------------------------------------

  /** Whether `n` more sources may start now. */
  private room(n: number, background = false): boolean {
    const g = this.graph;
    if (!g) return false;
    const now = g.ctx.currentTime;
    if (this.ends.length) this.ends = this.ends.filter((end) => end > now);
    if (this.backgroundEnds.length) this.backgroundEnds = this.backgroundEnds.filter((end) => end > now);
    if (background) return this.backgroundEnds.length + n <= MAX_BACKGROUND && this.ends.length + n <= MAX_SOURCES;
    return this.ends.length + n <= MAX_SOURCES;
  }

  /** Starts a source, stops it at `end`, and takes its nodes apart once it has ended so nothing lingers in the graph. */
  private run(source: AudioScheduledSourceNode, nodes: AudioNode[], start: number, end: number, background = false): void {
    this.ends.push(end);
    if (background) this.backgroundEnds.push(end);
    source.onended = () => {
      for (const node of nodes) {
        try {
          node.disconnect();
        } catch {
          // Already gone.
        }
      }
    };
    source.start(start);
    source.stop(end);
  }

  /** Connects to a bus, through a panner when the browser has one and the sound is off-centre. */
  private route(g: Graph, from: AudioNode, to: AudioNode, pan = 0): AudioNode[] {
    if (pan !== 0 && typeof g.ctx.createStereoPanner === 'function') {
      const panner = g.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      from.connect(panner);
      panner.connect(to);
      return [panner];
    }
    from.connect(to);
    return [];
  }

  /** One enveloped oscillator: the brick every melodic sound is made of. */
  private tone(g: Graph, bus: AudioNode, t: number, tone: Tone, background = false): void {
    const osc = g.ctx.createOscillator();
    const amp = g.ctx.createGain();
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
    const extra = this.route(g, amp, bus, tone.pan ?? 0);
    this.run(osc, [osc, amp, ...extra], t, t + tone.attack + tone.decay * 1.4, background);
  }

  /** A struck wooden bar: the fundamental, and the fourth harmonic that dies at once and gives the mallet. */
  private mallet(g: Graph, bus: AudioNode, t: number, freq: number, peak: number, decay: number, bright: number, background = false): void {
    this.tone(g, bus, t, { freq, peak, attack: 0.004, decay }, background);
    this.tone(g, bus, t, { freq: freq * 4, peak: peak * 0.22 * bright, attack: 0.002, decay: decay * 0.22 }, background);
  }

  /** A breathy pipe: slow attack, a hint of octave. */
  private pipe(g: Graph, bus: AudioNode, t: number, freq: number, peak: number, hold: number, background = false): void {
    this.tone(g, bus, t, { freq, peak, attack: 0.09, decay: hold, bend: 0.985, bendTime: 0.12 }, background);
    this.tone(g, bus, t, { freq: freq * 2, peak: peak * 0.12, attack: 0.12, decay: hold * 0.7 }, background);
  }

  /** A short burst of the shared noise through a band: the dry part of a knock. */
  private thud(g: Graph, bus: AudioNode, t: number, freq: number, peak: number, decay: number): void {
    const src = g.ctx.createBufferSource();
    const band = g.ctx.createBiquadFilter();
    const amp = g.ctx.createGain();
    src.buffer = g.noise;
    band.type = 'bandpass';
    band.frequency.value = freq;
    band.Q.value = 1.2;
    amp.gain.setValueAtTime(peak, t);
    amp.gain.setTargetAtTime(0, t, decay / 4);
    src.connect(band);
    band.connect(amp);
    amp.connect(bus);
    this.ends.push(t + decay * 1.4);
    src.onended = () => {
      for (const node of [src, band, amp]) node.disconnect();
    };
    // Start anywhere in the noise so that two knocks are never the same sample.
    src.start(t, Math.random() * 4);
    src.stop(t + decay * 1.4);
  }

  private oneShot(g: Graph, now: number, event: GameEvent): boolean {
    const t = now + 0.01;
    const bus = g.sfx;
    switch (event.type) {
      case 'heart':
        // Two warm notes, a fourth apart, like a contented sigh.
        if (!this.room(4)) return false;
        this.tone(g, bus, t, { freq: midi(67), peak: 0.075, attack: 0.015, decay: 0.4 });
        this.tone(g, bus, t, { freq: midi(67), peak: 0.02, attack: 0.02, decay: 0.3, wave: 'triangle' });
        this.tone(g, bus, t + 0.15, { freq: midi(72), peak: 0.075, attack: 0.015, decay: 0.6 });
        this.tone(g, bus, t + 0.15, { freq: midi(72), peak: 0.02, attack: 0.02, decay: 0.45, wave: 'triangle' });
        return true;
      case 'sparkle': {
        // Tiny glitter: three very high, very short pings, different every time.
        if (!this.room(3)) return false;
        const pan = rand(-0.5, 0.5);
        for (let i = 0; i < 3; i++) {
          const note = 96 + (pick(PENT) as number) + (Math.random() < 0.4 ? 12 : 0);
          this.tone(g, bus, t + i * rand(0.04, 0.06), { freq: midi(note), peak: 0.022, attack: 0.002, decay: 0.16, pan });
        }
        return true;
      }
      case 'learn': {
        // A rising little fanfare up the major chord, the last note left to ring.
        if (!this.room(8)) return false;
        const notes = [72, 76, 79, 84];
        notes.forEach((note, i) => this.mallet(g, bus, t + i * 0.11, midi(note), 0.085, i === notes.length - 1 ? 1.1 : 0.35, 1));
        return true;
      }
      case 'invent': {
        // A fuller chime: stacked fifths over a low root, each with a bell's inharmonic shimmer.
        if (!this.room(9)) return false;
        this.tone(g, bus, t, { freq: midi(60), peak: 0.06, attack: 0.02, decay: 1.8 });
        [72, 79, 86, 88].forEach((note, i) => {
          const at = t + i * 0.045;
          this.tone(g, bus, at, { freq: midi(note), peak: 0.055, attack: 0.004, decay: 1.9 - i * 0.2 });
          this.tone(g, bus, at, { freq: midi(note) * 2.76, peak: 0.012, attack: 0.003, decay: 0.6 });
        });
        return true;
      }
      case 'built':
        // Two wooden knocks: a pitch that drops at once, plus a dry burst of noise.
        if (!this.room(4)) return false;
        [0, 0.17].forEach((delay, i) => {
          const freq = 310 + i * 45 + rand(-12, 12);
          this.tone(g, bus, t + delay, { freq, peak: 0.13, attack: 0.002, decay: 0.11, bend: 1.7, bendTime: 0.025 });
          this.thud(g, bus, t + delay, 1100 + i * 200, 0.07, 0.05);
        });
        return true;
      case 'made':
        // Something new in someone's hands: a knock, then three wooden notes going up.
        if (!this.room(5)) return false;
        this.thud(g, bus, t, 1300, 0.06, 0.05);
        [67, 72, 76].forEach((note, i) => this.mallet(g, bus, t + 0.12 + i * 0.1, midi(note), 0.07, i === 2 ? 0.8 : 0.3, 0.7));
        return true;
      case 'birth':
        // A tender ascending arpeggio, slow and soft-edged, left to bloom in the room.
        if (!this.room(5)) return false;
        [60, 64, 67, 72, 76].forEach((note, i) => {
          this.tone(g, bus, t + i * 0.17, { freq: midi(note), peak: 0.06, attack: 0.03, decay: 0.9 + i * 0.25 });
        });
        return true;
      case 'arrival':
        // Someone at the edge of the village: two shy notes, then a door that opens.
        if (!this.room(5)) return false;
        this.pipe(g, bus, t, midi(64), 0.045, 0.5);
        this.pipe(g, bus, t + 0.3, midi(67), 0.045, 0.6);
        [72, 76, 79].forEach((note, i) => this.mallet(g, bus, t + 0.75 + i * 0.09, midi(note), 0.06, 0.8, 0.8));
        return true;
      case 'union':
        // Two voices that start apart and end on the same note.
        if (!this.room(8)) return false;
        [60, 64, 67, 72].forEach((note, i) => this.pipe(g, bus, t + i * 0.24, midi(note), 0.045, i === 3 ? 1.8 : 0.5));
        [84, 79, 76, 72].forEach((note, i) => this.tone(g, bus, t + i * 0.24, { freq: midi(note), peak: 0.045, attack: 0.02, decay: i === 3 ? 1.8 : 0.5 }));
        return true;
      case 'feast': {
        // Feet and hands around the fire: a little round on three notes, over a drum.
        if (!this.room(16)) return false;
        [0, 0.36, 0.72, 0.9, 1.08].forEach((at) => this.thud(g, bus, t + at, 180, 0.1, 0.14));
        [67, 72, 76, 72, 79, 76, 72].forEach((note, i) => this.mallet(g, bus, t + i * 0.18, midi(note), 0.06, i === 6 ? 1 : 0.28, 0.9));
        return true;
      }
      case 'season': {
        // The year turns: three breathy pipe notes. They climb towards the warm seasons, and come down towards the cold ones.
        if (!this.room(6)) return false;
        const notes = { spring: [67, 72, 76], summer: [72, 76, 79], autumn: [76, 72, 69], winter: [72, 69, 64] }[event.season];
        notes.forEach((note, i) => this.pipe(g, bus, t + i * 0.26, midi(note), 0.05, i === notes.length - 1 ? 1.4 : 0.5));
        return true;
      }
      case 'happening': {
        if (event.kind === 'storm') {
          // Thunder far away: two low rolls of noise under a falling note.
          if (!this.room(3)) return false;
          this.thud(g, bus, t, 110, 0.16, 0.9);
          this.thud(g, bus, t + 0.32, 75, 0.12, 1.3);
          this.tone(g, bus, t, { freq: 58, peak: 0.07, attack: 0.03, decay: 1.2, bend: 1.5, bendTime: 0.5 });
          return true;
        }
        if (event.kind === 'cold') {
          // « Atchoum ! » : a little breath in, then a quick drop.
          if (!this.room(3)) return false;
          this.tone(g, bus, t, { freq: midi(79), peak: 0.045, attack: 0.09, decay: 0.12, bend: 0.8, bendTime: 0.1 });
          this.tone(g, bus, t + 0.2, { freq: midi(67), peak: 0.07, attack: 0.004, decay: 0.2, bend: 1.9, bendTime: 0.06, wave: 'triangle' });
          this.thud(g, bus, t + 0.2, 2400, 0.05, 0.12);
          return true;
        }
        if (event.kind === 'dry' || event.kind === 'frost') {
          // A worry: two notes going down, left hanging. Lower and rounder for the dry spell, thin and glassy for the frost.
          if (!this.room(4)) return false;
          const high = event.kind === 'frost' ? 12 : 0;
          [69, 64].forEach((note, i) => {
            const at = t + i * 0.3;
            this.pipe(g, bus, at, midi(note + high), 0.045, 0.9);
          });
          return true;
        }
        // A gift (a shoal, an abundance, a rainbow): a bright run up the pentatonic scale, like a hand along chimes.
        const top = event.kind === 'rainbow' ? 6 : 5;
        if (!this.room(top * 2)) return false;
        for (let i = 0; i < top; i++) {
          const note = 72 + (PENT[i % PENT.length] as number) + 12 * Math.floor(i / PENT.length);
          this.mallet(g, bus, t + i * 0.075, midi(note), 0.05, i === top - 1 ? 1.2 : 0.4, 0.7);
        }
        return true;
      }
      case 'death':
        // Someone is gone before their time: two low notes falling, nothing held.
        if (!this.room(3)) return false;
        this.tone(g, bus, t, { freq: midi(45), peak: 0.05, attack: 0.2, decay: 2.4 });
        this.pipe(g, bus, t + 0.1, midi(60), 0.045, 0.9);
        this.pipe(g, bus, t + 0.8, midi(56), 0.045, 1.8);
        return true;
      case 'calamity':
        // A calamity: a deep roll and a note that sinks.
        if (!this.room(4)) return false;
        this.thud(g, bus, t, 90, 0.18, 1.4);
        this.thud(g, bus, t + 0.4, 60, 0.14, 1.8);
        this.tone(g, bus, t, { freq: 62, peak: 0.08, attack: 0.05, decay: 2, bend: 1.6, bendTime: 0.9 });
        return true;
      case 'fallen':
        // Nobody is left: one long low note, alone.
        if (!this.room(2)) return false;
        this.tone(g, bus, t, { freq: midi(40), peak: 0.06, attack: 0.8, decay: 6 });
        this.pipe(g, bus, t + 1.2, midi(52), 0.04, 4);
        return true;
      case 'farewell':
        // A slow, soft farewell: three low notes coming down to rest, with a quiet fifth held underneath.
        if (!this.room(7)) return false;
        this.tone(g, bus, t, { freq: midi(48), peak: 0.04, attack: 0.3, decay: 3.2 });
        [67, 64, 60].forEach((note, i) => this.pipe(g, bus, t + i * 0.55, midi(note), 0.05, i === 2 ? 2.4 : 0.9));
        return true;
      case 'colony':
      case 'merge':
        // They set off, or two places become one: a little march of mallets, up a fifth and away, over one warm low note.
        if (!this.room(11)) return false;
        this.tone(g, bus, t, { freq: midi(55), peak: 0.05, attack: 0.03, decay: 1.6 });
        [67, 67, 72, 74, 79].forEach((note, i) => this.mallet(g, bus, t + i * 0.15, midi(note), 0.07, i === 4 ? 1.3 : 0.3, 0.9));
        return true;
      case 'rank': {
        // The place has grown: a broad, bright chord that opens upward, one more note for each rank climbed.
        if (!this.room(12)) return false;
        const steps = Math.max(3, Math.min(5, 2 + Math.floor(event.rank / 2)));
        this.tone(g, bus, t, { freq: midi(48), peak: 0.05, attack: 0.05, decay: 2.6 });
        this.tone(g, bus, t, { freq: midi(55), peak: 0.035, attack: 0.08, decay: 2.4 });
        [60, 64, 67, 72, 76].slice(0, steps).forEach((note, i) => this.mallet(g, bus, t + i * 0.13, midi(note), 0.065, i === steps - 1 ? 1.6 : 0.5, 0.9));
        return true;
      }
      case 'departure':
        // They walk away: a few steady steps on the path, and a little tune that waves goodbye and stays hopeful.
        if (!this.room(9)) return false;
        [0, 0.28, 0.56].forEach((dt) => this.thud(g, bus, t + dt, 520, 0.035, 0.05));
        [64, 67, 72].forEach((note, i) => this.pipe(g, bus, t + 0.14 + i * 0.28, midi(note), 0.045, i === 2 ? 1.8 : 0.5));
        this.tone(g, bus, t, { freq: midi(52), peak: 0.035, attack: 0.2, decay: 2.2 });
        return true;
      case 'incident':
        if (!this.room(5)) return false;
        if (event.kind === 'omen') {
          // Cranes overhead: three bright calls, rising.
          [84, 88, 91].forEach((note, i) => this.tone(g, bus, t + i * 0.16, { freq: midi(note), peak: 0.03, attack: 0.01, decay: 0.35, wave: 'triangle', pan: -0.4 + i * 0.4 }));
        } else if (event.kind === 'storm') {
          // Far thunder: a low roll, nothing sharp.
          this.thud(g, bus, t, 140, 0.09, 0.7);
          this.tone(g, bus, t + 0.05, { freq: 58, peak: 0.07, attack: 0.05, decay: 1.4, bend: 0.8, bendTime: 0.9 });
        } else {
          // Water in the way: two soft plops and a splash.
          this.tone(g, bus, t, { freq: 420, peak: 0.05, attack: 0.004, decay: 0.16, bend: 1.7, bendTime: 0.08 });
          this.tone(g, bus, t + 0.22, { freq: 520, peak: 0.045, attack: 0.004, decay: 0.18, bend: 1.6, bendTime: 0.08 });
          this.thud(g, bus, t + 0.4, 2400, 0.03, 0.25);
        }
        return true;
      case 'trade': {
        // The caravan is back: two little bells on its harness, and a knock as the load is set down.
        if (!this.room(5)) return false;
        const pan = rand(-0.3, 0.3);
        this.tone(g, bus, t, { freq: midi(88), peak: 0.035, attack: 0.003, decay: 0.5, pan });
        this.tone(g, bus, t + 0.13, { freq: midi(93), peak: 0.035, attack: 0.003, decay: 0.7, pan });
        this.tone(g, bus, t + 0.34, { freq: 240, peak: 0.09, attack: 0.002, decay: 0.12, bend: 1.6, bendTime: 0.025 });
        this.thud(g, bus, t + 0.34, 900, 0.05, 0.06);
        return true;
      }
    }
  }

  // --- ambience ----------------------------------------------------------

  /** Slow levels, set four times a second: day into night, and the fire when it burns in the dark. */
  private ambience(g: Graph, now: number, night: number, fireLit: boolean): void {
    g.nightBed.gain.setTargetAtTime(0.55 * night, now, 0.8);
    g.crickets.gain.setTargetAtTime(night, now, 0.8);
    g.fire.gain.setTargetAtTime(fireLit ? 0.5 * night : 0, now, 1.2);
  }

  /** The wind never holds still: every few seconds it picks a new strength and colour and drifts there. */
  private gust(g: Graph, now: number, night: number): void {
    const day = 1 - night;
    const force = Math.random();
    const drift = rand(1.2, 2.6);
    g.wind.gain.setTargetAtTime((0.22 + 0.3 * force) * (0.25 + 0.75 * day), now, drift);
    g.windTone.frequency.setTargetAtTime(300 + 420 * force, now, drift);
    // Leaves only rustle when it blows, and the night is stiller.
    g.leaves.gain.setTargetAtTime(0.045 * force * force * day, now, drift * 0.7);
  }

  /** One bird call: a single oscillator whose pitch is drawn as a few quick strokes. */
  private bird(g: Graph, now: number, day: number): void {
    if (!this.room(1, true)) return;
    const osc = g.ctx.createOscillator();
    const amp = g.ctx.createGain();
    osc.type = 'sine';
    amp.gain.value = 0;
    const base = rand(2300, 3900);
    const peak = rand(0.018, 0.04) * day;
    const t0 = now + 0.02;
    let t = t0;
    const stroke = (from: number, to: number, length: number): void => {
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + length);
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(peak, t + length * 0.3);
      amp.gain.linearRampToValueAtTime(0, t + length);
      t += length;
    };
    const song = Math.random();
    if (song < 0.4) {
      // "Tweet": a few upward flicks.
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        stroke(base, base * rand(1.25, 1.5), rand(0.06, 0.09));
        t += rand(0.07, 0.13);
      }
    } else if (song < 0.75) {
      // A trill between two close notes.
      const n = 5 + Math.floor(Math.random() * 6);
      const up = rand(1.1, 1.22);
      for (let i = 0; i < n; i++) {
        stroke(base * (i % 2 ? up : 1), base * (i % 2 ? up : 1) * 1.04, 0.045);
        t += 0.02;
      }
    } else {
      // Two falling notes, the cuckoo's cousin.
      stroke(base * 0.8, base * 0.74, 0.16);
      t += 0.09;
      stroke(base * 0.64, base * 0.6, 0.22);
    }
    osc.connect(amp);
    const extra = this.route(g, amp, g.birds, rand(-0.8, 0.8));
    this.run(osc, [osc, amp, ...extra], t0, t + 0.05, true);
  }

  /** One cricket phrase: bursts of three quick pulses, the way a cricket's wing really sounds. */
  private cricket(g: Graph, now: number, night: number): void {
    if (!this.room(1, true)) return;
    const osc = g.ctx.createOscillator();
    const amp = g.ctx.createGain();
    // Three crickets, each with its own pitch and place, taking turns.
    const who = Math.floor(Math.random() * 3);
    osc.type = 'sine';
    osc.frequency.value = 4100 + who * 310 + rand(-25, 25);
    amp.gain.value = 0;
    const peak = (0.009 + 0.004 * who) * (0.5 + 0.5 * night);
    const t0 = now + 0.02;
    let t = t0;
    const chirps = 2 + Math.floor(Math.random() * 4);
    for (let c = 0; c < chirps; c++) {
      for (let p = 0; p < 3; p++) {
        amp.gain.setValueAtTime(0, t);
        amp.gain.linearRampToValueAtTime(peak, t + 0.006);
        amp.gain.linearRampToValueAtTime(0, t + 0.02);
        t += 0.034;
      }
      t += rand(0.16, 0.24);
    }
    osc.connect(amp);
    const extra = this.route(g, amp, g.crickets, [-0.7, 0.5, 0.1][who] ?? 0);
    this.run(osc, [osc, amp, ...extra], t0, t, true);
  }

  // --- music -------------------------------------------------------------

  /**
   * Schedules one short phrase and returns how long to wait before the next.
   * There is no score and no loop: a slow random walk on a pentatonic ladder,
   * a handful of notes, then a long silence. What keeps it from wearing thin
   * over an hour is mostly what it does not play.
   */
  private phrase(g: Graph, now: number, night: number, mood: number): number {
    const day = 1 - night;
    const rest = (night > 0.5 ? rand(9, 22) : rand(5, 13)) * (1.15 - 0.3 * mood);
    if (!this.room(10, true)) return rest;

    if (--this.phrasesLeft <= 0) {
      // Now and then the whole thing moves to a neighbouring key: the same mood in a new light.
      this.phrasesLeft = 5 + Math.floor(Math.random() * 6);
      this.tonic = (this.tonic + (Math.random() < 0.5 ? 1 : TONICS.length - 1)) % TONICS.length;
    }
    const root = TONICS[this.tonic] ?? 60;
    // Rung 5 is the octave above the tonic. Happy days sit higher, nights a good deal lower.
    const centre = 5 + Math.round(mood * 3) - Math.round(night * 4);
    const pitch = (rung: number): number => midi(root + 12 * Math.floor(rung / 5) + (PENT[((rung % 5) + 5) % 5] as number));

    let steps: number[];
    let beats: number[];
    if (this.motif && Math.random() < 0.35) {
      ({ steps, beats } = this.motif);
    } else {
      const count = 2 + Math.floor(Math.random() * Math.random() * 5);
      steps = [];
      beats = [];
      for (let i = 0; i < count; i++) {
        steps.push(pick([-2, -1, -1, 1, 1, 2, 0]));
        beats.push(pick([1, 1, 1, 2, 2, 3]));
      }
      this.motif = { steps, beats };
    }

    const beat = rand(0.5, 0.72) * (1 + 0.3 * night);
    const piping = Math.random() < 0.25 + 0.4 * night;
    const peak = (0.085 + 0.025 * mood) * (0.55 + 0.45 * day);
    const bright = 0.4 + 0.9 * mood * day;
    let rung = centre + Math.floor(rand(-2, 3));
    let t = now + 0.05;
    const start = t;
    for (let i = 0; i < steps.length; i++) {
      rung += steps[i] ?? 0;
      // Wander, but never far from home.
      if (rung > centre + 4) rung -= 2;
      if (rung < centre - 4) rung += 2;
      const last = i === steps.length - 1;
      const length = beat * (beats[i] ?? 1);
      // A hand is never perfectly even, and neither is this one.
      const at = t + rand(-0.012, 0.012);
      const level = peak * rand(0.75, 1);
      if (piping) this.pipe(g, g.music, at, pitch(rung), level * 0.7, last ? length * 2.2 : length * 1.2, true);
      else this.mallet(g, g.music, at, pitch(rung), level, last ? 2.2 : 1.1, bright, true);
      t += length;
    }
    if (Math.random() < 0.35) {
      // Sometimes a low, slow note underneath: the tonic or its fifth, barely there.
      const low = root - 12 + (Math.random() < 0.6 ? 0 : 7);
      this.tone(g, g.music, start, { freq: midi(low), peak: peak * 0.5, attack: 0.35, decay: 3.2 }, true);
    }
    return t - start + rest;
  }
}
