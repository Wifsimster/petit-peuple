import { NIGHT_START, averageMood, dayPhase } from '../sim/sim';
import { seasonOf } from '../sim/seasons';
import type { GameEvent, GameState } from '../sim/types';
import { Air, type Hour } from './air';
import { Band } from './band';
import { happens } from './events';
import { Foley } from './foley';
import { Kit, clamp01, midi, ramp } from './kit';
import { CLEARING, type Scape, type Whence } from './scape';
import type { Setting } from './score';
import { speak } from './voices';

/**
 * All the sound of the game, synthesised with the Web Audio API: there is no
 * audio file anywhere. Nothing here belongs to the simulation: it only reads
 * the state, and its randomness is Math.random on purpose, so that listening
 * never changes what happens in the village.
 *
 * This class is the mixing desk: the volume, the three sliders and what goes
 * where. Those who make the noise are next door: `Air` is the weather and the
 * beasts, `Foley` the hands and the feet, `Band` the music that `score.ts`
 * writes, `events.ts` the news, `voices.ts` the talk, all of them played on the
 * instruments of `Kit`.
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
/** What makes everybody put their instruments down, and for how long. */
const SOLEMN: Partial<Record<GameEvent['type'], number>> = { death: 14, calamity: 20, fallen: 30, farewell: 14 };
const UI_GAP = 0.045;
const BABBLE_GAP = 0.13;
const MAX_BABBLES = 3;

export type UiSound = 'click' | 'open' | 'deny' | 'send';

interface Graph {
  ctx: AudioContext;
  kit: Kit;
  /** Volume and mute, after the limiter so that turning down never changes the mix. */
  out: GainNode;
  /** Everything that belongs to the living world; fades out when paused. */
  world: GainNode;
  music: GainNode;
  /** What happens, what is said, and what their hands are at. */
  sfx: GainNode;
  ambient: GainNode;
  /** The echo of what is far, which does not go through the two above: each is turned down along with its own. */
  airRoom: GainNode;
  farRoom: GainNode;
  /** Snow on the ground swallows the bright end of everything but the music. */
  muffle: BiquadFilterNode;
  /** Never faded by `playing`: a click must answer on the home screen too. */
  uiBus: GainNode;
  air: Air;
  band: Band;
  foley: Foley;
}

/** 0 by day, 1 in the dead of night; the same dusk and dawn as the picture, so the ear and the eye agree. */
function nightAmount(state: GameState): number {
  const phase = dayPhase(state);
  return Math.min(ramp(NIGHT_START - 0.05, NIGHT_START + 0.03, phase), 1 - ramp(0.95, 1, phase));
}

function hourOf(state: GameState): Hour {
  const { happening, doom } = state;
  return {
    night: nightAmount(state),
    phase: dayPhase(state),
    season: seasonOf(state),
    tame: state.known.includes('husbandry'),
    storm: happening?.kind === 'storm' || doom.calamity?.kind === 'tempest',
    empty: state.settlers.length === 0 || doom.fallen !== null,
  };
}

/** What the composer has to know of the village. */
function settingOf(state: GameState, { season, night, empty }: Hour): Setting {
  const { vigil, doom, town } = state;
  return {
    season,
    night,
    mood: clamp01(averageMood(state) / 100),
    rank: state.rank,
    vigil: vigil?.kind === 'song' || vigil?.kind === 'dance' ? vigil.kind : null,
    trouble: empty || doom.calamity !== null || state.mourning > state.time,
    // A daughter village has a tune of its own.
    theme: state.seed + (town?.id ?? 0) * 7919,
  };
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

  private lastEvent: Partial<Record<GameEvent['type'], number>> = {};
  private lastUi = -1;
  private lastBabble = -1;
  /** Until when each settler is still talking, so that nobody speaks over themselves. */
  private talking = new Map<number, number>();

  private worldOn = false;
  private snow = -1;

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

  /** Called every frame with the state and real elapsed seconds; `playing` is false when paused; `scape` is what there is to hear from where the eye is. */
  update(state: GameState, dt: number, playing: boolean, scape: Scape = CLEARING): void {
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
      const hour = hourOf(state);
      if (Math.abs(scape.snow - this.snow) > 0.04) {
        this.snow = scape.snow;
        g.muffle.frequency.setTargetAtTime(20000 * 0.33 ** scape.snow, now, 0.5);
      }
      g.air.update(hour, scape, now, step);
      g.foley.play(scape.noises, now);
      g.foley.hum(scape, hour.night, now, step);
      g.band.update(settingOf(state, hour), now, step, scape.beat);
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
        if (!happens(g.kit, g.sfx, now + 0.01, event)) continue;
        this.lastEvent[event.type] = now;
        const silence = SOLEMN[event.type];
        if (silence) g.band.hush(silence);
      }
    } catch {
      // See update().
    }
  }

  /** A settler speaks: a voice of their own, that follows the vowels of what is written; children higher-pitched. */
  babble(settlerId: number, text: string, child: boolean, at: Whence = { pan: 0, near: 0.4 }): void {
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
      if (speaking >= MAX_BABBLES || this.talking.has(settlerId) || !g.kit.room(1)) return;
      this.talking.set(settlerId, speak(g.kit, g.sfx, now + 0.02, settlerId, String(text ?? ''), child, at));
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
      const { kit } = g;
      if (!kit.room(2)) return;
      this.lastUi = now;
      const t = now + 0.005;
      const bus = g.uiBus;
      switch (kind) {
        case 'click':
          kit.tone(bus, t, { freq: 720, peak: 0.07, attack: 0.002, decay: 0.07, bend: 1.5, bendTime: 0.02 });
          break;
        case 'open':
          kit.tone(bus, t, { freq: midi(72), peak: 0.055, attack: 0.004, decay: 0.16 });
          kit.tone(bus, t + 0.07, { freq: midi(79), peak: 0.055, attack: 0.004, decay: 0.22 });
          break;
        case 'deny':
          kit.tone(bus, t, { freq: midi(58), peak: 0.07, attack: 0.008, decay: 0.16, wave: 'triangle' });
          kit.tone(bus, t + 0.11, { freq: midi(55), peak: 0.07, attack: 0.008, decay: 0.24, wave: 'triangle' });
          break;
        case 'send':
          kit.tone(bus, t, { freq: midi(76), peak: 0.055, attack: 0.02, decay: 0.3, bend: 0.5, bendTime: 0.16 });
          kit.tone(bus, t + 0.16, { freq: midi(88), peak: 0.03, attack: 0.004, decay: 0.3 });
          break;
      }
    } catch {
      // See update().
    }
  }

  // --- the graph ---------------------------------------------------------

  private build(ctx: AudioContext): Graph {
    const kit = new Kit(ctx);

    // The limiter comes last but one: whatever piles up before it, the peak stays far from clipping.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 10;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.25;
    const ceiling = kit.gain(1.1);
    const out = kit.gain(0);
    limiter.connect(ceiling);
    ceiling.connect(out);
    out.connect(ctx.destination);

    const world = kit.gain(0);
    const uiBus = kit.gain(0.9);
    world.connect(limiter);
    uiBus.connect(limiter);

    // A light room, from a generated impulse response: decaying noise, a little darker than white, darker still as it dies.
    const reverb = kit.gain(0);
    try {
      const rate = ctx.sampleRate;
      const length = Math.floor(rate * 2.6);
      const impulse = ctx.createBuffer(2, length, rate);
      for (let c = 0; c < 2; c++) {
        const data = impulse.getChannelData(c);
        let prev = 0;
        for (let i = 0; i < length; i++) {
          const k = i / length;
          const dull = 0.5 + 0.35 * k;
          prev = prev * dull + (Math.random() * 2 - 1) * (1 - dull);
          data[i] = prev * (1 - k) ** 2.8 * Math.min(1, i / (rate * 0.006));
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

    const music = kit.gain(0);
    const sfx = kit.gain(0);
    const ambient = kit.gain(0);
    const airRoom = kit.gain(0);
    const farRoom = kit.gain(0);
    const muffle = kit.filter('lowpass', 20000, 0.3);
    music.connect(world);
    sfx.connect(muffle);
    ambient.connect(muffle);
    muffle.connect(world);
    airRoom.connect(reverb);
    farRoom.connect(reverb);
    const send = (from: AudioNode, amount: number, to: AudioNode = reverb): void => {
      const tap = kit.gain(amount);
      from.connect(tap);
      tap.connect(to);
    };
    send(music, 0.42);
    send(sfx, 0.16);

    const birds = kit.gain(1);
    const afar = kit.gain(0.55);
    birds.connect(ambient);
    afar.connect(ambient);
    // Birds are up in the trees: more room than voice. What calls from the hills is nearly all echo.
    send(birds, 0.5, airRoom);
    send(afar, 1.5, airRoom);

    const near = kit.gain(1);
    const far = kit.filter('lowpass', 1700, 0.4);
    near.connect(sfx);
    far.connect(sfx);
    send(far, 0.5, farRoom);

    const graph: Graph = {
      ctx, kit, out, world, music, sfx, ambient, airRoom, farRoom, muffle, uiBus,
      air: new Air(kit, { beds: ambient, birds, afar }),
      band: new Band(kit, music),
      foley: new Foley(kit, near, far),
    };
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
    set(g.airRoom, nature * nature);
    set(g.farRoom, village * village);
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
}
