import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHANNELS, Sound } from '../src/audio/sound';
import { Air } from '../src/audio/air';
import { Band } from '../src/audio/band';
import { happens } from '../src/audio/events';
import { Foley } from '../src/audio/foley';
import { Kit, MAX_SOURCES } from '../src/audio/kit';
import { CLEARING, type Din, type Hum, type Scape } from '../src/audio/scape';
import { DAY_LENGTH, createGame } from '../src/sim/sim';
import { SEASON_IDS } from '../src/sim/seasons';
import type { GameEvent } from '../src/sim/types';

const EVENTS: GameEvent[] = [
  { type: 'heart', x: 1, y: 1 },
  { type: 'sparkle', x: 2, y: 2 },
  { type: 'learn', skill: 'fire' },
  { type: 'invent', name: 'la roue' },
  { type: 'built', kind: 'hut' },
  { type: 'birth', name: 'Lia' },
];

/** What the seasons, the elders and History added: each has a sound of its own. */
const LATER: GameEvent[] = [
  { type: 'season', season: 'spring' },
  { type: 'season', season: 'summer' },
  { type: 'season', season: 'autumn' },
  { type: 'season', season: 'winter' },
  { type: 'happening', kind: 'storm' },
  { type: 'happening', kind: 'cold' },
  { type: 'happening', kind: 'dry' },
  { type: 'happening', kind: 'frost' },
  { type: 'happening', kind: 'shoal' },
  { type: 'happening', kind: 'bumper' },
  { type: 'happening', kind: 'rainbow' },
  { type: 'farewell', name: 'Mamie Lune' },
  { type: 'colony', name: 'Port-Lilas' },
  { type: 'merge', name: 'Port-Lilas' },
  { type: 'trade', x: 3, y: 3 },
  { type: 'rank', rank: 4, name: 'bourg' },
  { type: 'rank', rank: 8, name: 'mégalopole' },
  { type: 'departure', walkers: [], route: [], bySea: false },
  { type: 'incident', kind: 'storm' },
  { type: 'incident', kind: 'crossing' },
  { type: 'incident', kind: 'omen' },
];

function exercise(sound: Sound): void {
  const state = createGame(1);
  sound.unlock();
  sound.unlock();
  sound.volume = 0.5;
  sound.muted = true;
  sound.muted = false;
  sound.update(state, 0.016, true);
  sound.update(state, 0.016, false);
  sound.emit(EVENTS);
  sound.emit([]);
  sound.babble(3, 'Bonjour, il fait beau ?', false);
  sound.babble(4, '', true);
  for (const kind of ['click', 'open', 'deny', 'send'] as const) sound.ui(kind);
}

/** A stand-in for Web Audio: just enough nodes for the module, with a clock the test moves by hand. */
class FakeParam {
  value = 0;
  setValueAtTime(): this { return this; }
  linearRampToValueAtTime(): this { return this; }
  exponentialRampToValueAtTime(): this { return this; }
  setTargetAtTime(): this { return this; }
  cancelScheduledValues(): this { return this; }
}

class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  Q = new FakeParam();
  playbackRate = new FakeParam();
  pan = new FakeParam();
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
  type = '';
  buffer: unknown = null;
  loop = false;
  onended: (() => void) | null = null;
  started = 0;
  stopAt = Infinity;
  connect(): void {}
  disconnect(): void {}
  start(): void { this.started++; }
  stop(when = 0): void { this.stopAt = when; }
}

class FakeContext {
  static last: FakeContext | null = null;
  currentTime = 0;
  sampleRate = 8000;
  state: 'running' | 'suspended' = 'suspended';
  destination = new FakeNode();
  sources: FakeNode[] = [];
  nodes = 0;
  constructor() { FakeContext.last = this; }
  private node(): FakeNode { this.nodes++; return new FakeNode(); }
  private source(): FakeNode { const n = this.node(); this.sources.push(n); return n; }
  createGain(): FakeNode { return this.node(); }
  createBiquadFilter(): FakeNode { return this.node(); }
  createDynamicsCompressor(): FakeNode { return this.node(); }
  createConvolver(): FakeNode { return this.node(); }
  createStereoPanner(): FakeNode { return this.node(); }
  createOscillator(): FakeNode { return this.source(); }
  createBufferSource(): FakeNode { return this.source(); }
  createBuffer(channels: number, length: number): { getChannelData(c: number): Float32Array } {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { getChannelData: (c) => data[c] as Float32Array };
  }
  resume(): Promise<void> { this.state = 'running'; return Promise.resolve(); }
  suspend(): Promise<void> { this.state = 'suspended'; return Promise.resolve(); }
  /** Moves the clock and ends what was due, as a real context would. */
  advance(seconds: number): void {
    this.currentTime += seconds;
    this.sources = this.sources.filter((s) => {
      if (s.stopAt > this.currentTime) return true;
      s.onended?.();
      return false;
    });
  }
}

function withFakeAudio(): { sound: Sound; ctx: FakeContext } {
  vi.stubGlobal('AudioContext', FakeContext);
  const sound = new Sound();
  sound.unlock();
  const ctx = FakeContext.last;
  if (!ctx) throw new Error('the fake context was not created');
  return { sound, ctx };
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeContext.last = null;
});

describe('Sound without Web Audio', () => {
  it('does nothing, and never throws', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    expect(() => exercise(new Sound())).not.toThrow();
  });

  it('is silent before unlock() even when Web Audio exists', () => {
    vi.stubGlobal('AudioContext', FakeContext);
    const sound = new Sound();
    sound.update(createGame(1), 0.016, true);
    sound.emit(EVENTS);
    sound.babble(1, 'Bonjour', false);
    sound.ui('click');
    expect(FakeContext.last).toBeNull();
  });

  it('survives a context that cannot be built', () => {
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no audio device'); } });
    expect(() => exercise(new Sound())).not.toThrow();
  });
});

describe('volume and mute', () => {
  it('clamp, and ignore nonsense', () => {
    vi.stubGlobal('localStorage', undefined);
    const sound = new Sound();
    expect(sound.volume).toBeGreaterThan(0);
    expect(sound.volume).toBeLessThanOrEqual(1);
    expect(sound.muted).toBe(false);
    sound.volume = 7;
    expect(sound.volume).toBe(1);
    sound.volume = -3;
    expect(sound.volume).toBe(0);
    sound.volume = 0.3;
    sound.volume = Number.NaN;
    expect(sound.volume).toBe(0.3);
    sound.muted = true;
    expect(sound.muted).toBe(true);
  });

  it('survive a storage that throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('full'); },
    });
    const sound = new Sound();
    expect(() => { sound.volume = 0.4; sound.muted = true; }).not.toThrow();
    expect(sound.volume).toBe(0.4);
  });

  it('survive a corrupt setting', () => {
    vi.stubGlobal('localStorage', { getItem: () => '{"volume":"loud","muted":3', setItem: () => undefined });
    expect(new Sound().volume).toBeGreaterThan(0);
  });

  it('are remembered under petit-peuple-sound', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    const first = new Sound();
    first.volume = 0.25;
    first.muted = true;
    expect(JSON.parse(store.get('petit-peuple-sound') ?? '{}')).toEqual({ volume: 0.25, muted: true, music: 1, nature: 1, village: 1 });
    first.setLevel('music', 0.3);
    first.setLevel('nature', 7);
    first.setLevel('village', NaN);
    const second = new Sound();
    expect(second.volume).toBe(0.25);
    expect(second.muted).toBe(true);
    expect(CHANNELS.map((c) => second.level(c))).toEqual([0.3, 1, 1]);
    // What was saved before there were three of them.
    store.set('petit-peuple-sound', '{"volume":0.5,"muted":false,"music":"loud"}');
    expect(CHANNELS.map((c) => new Sound().level(c))).toEqual([1, 1, 1]);
  });
});

describe('Sound on a fake AudioContext', () => {
  it('builds once, resumes, and runs every method', () => {
    const { sound, ctx } = withFakeAudio();
    expect(ctx.state).toBe('running');
    const built = ctx.nodes;
    sound.unlock();
    expect(FakeContext.last).toBe(ctx);
    expect(ctx.nodes).toBe(built);
    expect(() => exercise(sound)).not.toThrow();
  });

  it('plays one-shots only while the world is playing', () => {
    const { sound, ctx } = withFakeAudio();
    const state = createGame(1);
    const beds = ctx.sources.length;
    sound.emit(EVENTS);
    sound.babble(1, 'Bonjour', false);
    expect(ctx.sources.length).toBe(beds);
    sound.update(state, 0.016, true);
    sound.emit(EVENTS);
    expect(ctx.sources.length).toBeGreaterThan(beds);
    const playing = ctx.sources.length;
    sound.update(state, 0.016, false);
    ctx.advance(5);
    sound.emit(EVENTS);
    expect(ctx.sources.length).toBeLessThan(playing);
  });

  it('keeps a burst of 200 events to a bounded number of sources', () => {
    const { sound, ctx } = withFakeAudio();
    const state = createGame(1);
    sound.update(state, 0.016, true);
    const before = ctx.sources.length;
    const burst: GameEvent[] = [];
    for (let i = 0; i < 200; i++) burst.push(EVENTS[i % EVENTS.length] as GameEvent);
    sound.emit(burst);
    expect(ctx.sources.length - before).toBeGreaterThan(0);
    expect(ctx.sources.length - before).toBeLessThanOrEqual(40);
    // The same burst again in the same instant adds nothing.
    const after = ctx.sources.length;
    sound.emit(burst);
    expect(ctx.sources.length).toBe(after);
  });

  it('gives a sound to every season, happening, farewell, founding and caravan, within the same limits', () => {
    for (const event of LATER) {
      const { sound, ctx } = withFakeAudio();
      sound.update(createGame(1), 0.016, true);
      const before = ctx.sources.length;
      sound.emit([event]);
      const voices = ctx.sources.length - before;
      expect(voices, JSON.stringify(event)).toBeGreaterThan(0);
      expect(voices, JSON.stringify(event)).toBeLessThanOrEqual(12);
      // The same thing again in the same instant is not played twice.
      sound.emit([event]);
      expect(ctx.sources.length - before).toBe(voices);
      FakeContext.last = null;
    }
    // All of them at once, on top of everything else: still under the cap.
    const { sound, ctx } = withFakeAudio();
    sound.update(createGame(1), 0.016, true);
    const before = ctx.sources.length;
    for (let i = 0; i < 20; i++) sound.emit([...EVENTS, ...LATER]);
    expect(ctx.sources.length - before).toBeLessThanOrEqual(40);
    expect(() => {
      sound.update(createGame(1), 0.016, false);
      sound.emit(LATER);
    }).not.toThrow();
  });

  it('stays bounded through a long fast-forward full of events, speech and clicks', () => {
    const { sound, ctx } = withFakeAudio();
    const state = createGame(1);
    const sparkles: GameEvent[] = Array.from({ length: 30 }, (_, i) => ({ type: 'sparkle' as const, x: i, y: i }));
    const beds = ctx.sources.length;
    let most = 0;
    // Ten minutes of frames, crossing day and night, with 30 sparkles and the rest in each of them.
    for (let frame = 0; frame < 36000; frame++) {
      state.time += (DAY_LENGTH * 4) / 36000;
      sound.update(state, 1 / 60, true);
      sound.emit(sparkles);
      sound.emit(EVENTS);
      sound.emit(LATER);
      sound.babble(frame % 12, 'Oh ! Une idée qui brille.', frame % 5 === 0);
      sound.ui('click');
      ctx.advance(1 / 60);
      most = Math.max(most, ctx.sources.length);
    }
    // What never stops (the beds, a swarm, a crowd), plus at most the cap of voices.
    expect(most).toBeLessThanOrEqual(beds + 4 + MAX_SOURCES);
    expect(most).toBeGreaterThan(beds);
  });

  it('never touches the state it listens to', () => {
    const { sound, ctx } = withFakeAudio();
    const state = createGame(7);
    const before = JSON.stringify(state);
    for (let i = 0; i < 2000; i++) {
      sound.update(state, 1 / 60, true);
      ctx.advance(1 / 60);
    }
    expect(JSON.stringify(state)).toBe(before);
  });
});

// In the game a sound that fails is only a silence: here the ones who play are called directly, so that a mistake shows.
describe('those who play', () => {
  const HUMS: Hum[] = ['fire', 'water', 'bees', 'sheep', 'hens', 'ox', 'brew', 'school', 'sleep'];
  const DINS: Din[] = ['grass', 'sand', 'snow', 'street', 'chop', 'pick', 'knock', 'dig', 'reap', 'toss', 'split', 'shave', 'flake', 'scrape', 'grind', 'pound', 'stir', 'sweep', 'creak', 'drag', 'squelch', 'bellows', 'drum', 'clap', 'dance', 'rustle', 'tap', 'spin', 'splash', 'cast', 'laugh', 'fell'];
  const full: Scape = { ...CLEARING, close: 0.8, sea: 0.8, woods: 1, crowd: 1, hums: new Map(HUMS.map((h) => [h, { pan: 0.2, near: 0.8 }])) };
  const desk = (): { ctx: FakeContext; kit: Kit; bus: AudioNode } => {
    const ctx = new FakeContext();
    return { ctx, kit: new Kit(ctx as unknown as AudioContext), bus: new FakeNode() as unknown as AudioNode };
  };

  it('the air goes through every season, every hour and every weather', () => {
    for (const season of SEASON_IDS) {
      const { ctx, kit, bus } = desk();
      const air = new Air(kit, { beds: bus, birds: bus, afar: bus });
      const beds = ctx.sources.length;
      let sung = 0;
      for (let k = 0; k < 6000; k++) {
        const phase = (k / 1500) % 1;
        const before = ctx.sources.length;
        air.update({ night: phase > 0.72 ? 1 : 0, phase, season, tame: true, storm: k % 1500 > 1200, empty: k > 5000 }, { ...full, rain: k % 3000 > 2400 ? 1 : 0, snow: season === 'winter' ? 1 : 0 }, ctx.currentTime, 0.1);
        sung += Math.max(0, ctx.sources.length - before);
        ctx.advance(0.1);
      }
      expect(sung, season).toBeGreaterThan(20);
      ctx.advance(60);
      // Nothing is left behind but the beds, the swarm and the crowd.
      expect(ctx.sources.length - beds, season).toBeLessThanOrEqual(4);
    }
  });

  it('every gesture is heard up close, and none from the clouds', () => {
    for (const din of DINS) {
      const { ctx, kit, bus } = desk();
      const foley = new Foley(kit, bus, bus);
      foley.play([{ din, pan: 0, near: 0.001, force: 1 }], 1);
      expect(ctx.sources.length, din).toBe(0);
      foley.play([{ din, pan: 0, near: 1, force: 1 }], 2);
      const voices = ctx.sources.length;
      expect(voices, din).toBeGreaterThan(0);
      expect(voices, din).toBeLessThanOrEqual(5);
      // Twice in the same instant is once.
      foley.play([{ din, pan: 0, near: 1, force: 1 }], 2);
      expect(ctx.sources.length, din).toBe(voices);
    }
  });

  it('a crowd at work never takes the voices of the music', () => {
    const { ctx, kit, bus } = desk();
    const foley = new Foley(kit, bus, bus);
    for (let k = 0; k < 900; k++) {
      foley.play(DINS.flatMap((din) => [1, 2, 3].map((n) => ({ din, pan: 0, near: 1 / n, force: 1 }))), ctx.currentTime);
      foley.hum(full, 0, ctx.currentTime, 1 / 60);
      expect(kit.room(8, 'background')).toBe(true);
      expect(kit.room(8, 'event')).toBe(true);
      ctx.advance(1 / 60);
    }
  });

  it('the band plays a piece, keeps quiet, and stops when something happens', () => {
    const { ctx, kit, bus } = desk();
    const band = new Band(kit, bus);
    const setting = { season: 'spring' as const, night: 0, mood: 0.7, rank: 5, theme: 9 };
    const played = (seconds: number, vigil: 'dance' | null = null): number => {
      let n = 0;
      for (let t = 0; t < seconds; t += 0.05) {
        const before = ctx.sources.length;
        band.update({ ...setting, vigil }, ctx.currentTime, 0.05, 0.5);
        n += ctx.sources.length - before;
        ctx.advance(0.05);
      }
      return n;
    };
    expect(played(30)).toBeGreaterThan(20);
    band.hush(20);
    expect(played(19)).toBe(0);
    expect(played(3, 'dance')).toBeGreaterThan(3);
    // An hour of it is mostly silence and birds.
    let quiet = 0;
    for (let k = 0; k < 720; k++) if (played(5) === 0) quiet++;
    expect(quiet / 720).toBeGreaterThan(0.25);
    expect(quiet / 720).toBeLessThan(0.7);
  });

  it('every piece of news has its sound', () => {
    for (const event of [...EVENTS, ...LATER, { type: 'death', name: 'x', cause: 'cold' }, { type: 'fallen' }, { type: 'calamity', kind: 'quake' }, { type: 'calamity', kind: 'raid' }, { type: 'calamity', kind: 'famine' }, { type: 'feast' }, { type: 'arrival' }, { type: 'union' }, { type: 'made' }] as GameEvent[]) {
      const { ctx, kit, bus } = desk();
      expect(happens(kit, bus, 0, event), event.type).toBe(true);
      expect(ctx.sources.length, event.type).toBeGreaterThan(0);
    }
  });
});
