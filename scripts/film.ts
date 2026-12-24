// First, as in the game: the modules of the simulation lean on each other, and only stand up in this order.
import '../src/ui/explain';
import { Band } from '../src/audio/band';
import { DANCE_BEAT } from '../src/audio/scape';
import { compose, type Note, type Setting } from '../src/audio/score';
import { Sound } from '../src/audio/sound';
import type { Camera } from '../src/render/camera';
import { vantage, type Regard } from '../src/render/lookout';
import type { Overlay } from '../src/render/overlay';
import { Renderer } from '../src/render/renderer';
import { DREAMS, TRAITS } from '../src/sim/people';
import { population, rankDef } from '../src/sim/ranks';
import { longAfter } from '../src/sim/saga';
import { deserialize } from '../src/sim/save';
import { DAY_LENGTH, PACE, SEASON_IDS, SEASON_LENGTH, seasonIndex } from '../src/sim/seasons';
import { ADULT_AGE, createGame, litFire, step } from '../src/sim/sim';
import type { GameEvent, GameState, SeasonId } from '../src/sim/types';

/**
 * The trailer. Nothing in it is drawn for the occasion: it is the game itself,
 * with its people, its engine, its noises and its composer, shot one frame at
 * a time. `film.mjs` opens this page and puts what it sends back together.
 *
 * One and the same people from beginning to end. Every cut falls on a bar of
 * the piece the village plays when it dances.
 */

const query = new URLSearchParams(location.search);
const W = Number(query.get('w') ?? 1080);
const H = Number(query.get('h') ?? 1080);
const FPS = Number(query.get('fps') ?? 60);
/** One step of the world in the game, in simulated seconds: the one its history was lived with. */
const TICK = PACE / 30;
const BAR = DANCE_BEAT * 4;

// A window of the right size, whatever the browser thinks of its own, and twice as fine as the film.
for (const [k, v] of Object.entries({ innerWidth: W, innerHeight: H, devicePixelRatio: 2 })) Object.defineProperty(window, k, { value: v, configurable: true });
localStorage.setItem('petit-peuple-graphics', 'ultra');

/** The same dice every time: both cuts show the same thing, and so does the next one. */
let dice = 20261224;
Math.random = () => {
  dice = (dice + 0x6d2b79f5) | 0;
  let t = Math.imul(dice ^ (dice >>> 15), 1 | dice);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const canvas = document.getElementById('world') as HTMLCanvasElement;
canvas.style.width = `${W}px`;
canvas.style.height = `${H}px`;

// ---------------------------------------------------------------- the script

interface Words {
  text: string;
  /** A line under it, smaller. */
  under?: string;
}
interface Shot {
  bars: number;
  /** An hour of their history, as `film.mjs` keeps them, and how long to live on from there, in simulated seconds. */
  world: string;
  skip?: number;
  /** Who it is about: the eye stays with the first. Without anyone, it looks at the fire. */
  who?: number[];
  side?: Regard['side'];
  /** How close, from the first frame to the last. */
  zoom: [number, number];
  /** Closer still, for a face. */
  near?: number;
  /** Added to the side one looks from, and how much one walks around, in radians. */
  yaw?: number;
  drift?: number;
  tilt?: number;
  /** What the light is, when it is not that of the moment: a season, an hour of the day (0..1). */
  season?: SeasonId;
  hour?: number;
  /** What they say is written over their heads. */
  talk?: boolean;
  dance?: boolean;
  /** Thirty years after the last fire, seen from where the shot before was. */
  ruins?: boolean;
  /** Seconds the shot before takes to fade into this one. */
  melt?: number;
  words?: Words | ((s: GameState) => Words);
  /** The words go on from the shot before: they do not come in again. */
  still?: boolean;
  title?: boolean;
}

const card = (id: number) => (state: GameState): Words => {
  const s = state.settlers.find((x) => x.id === id)!;
  return { text: s.name, under: `${TRAITS[s.trait].label} · ${DREAMS[s.dream].label}` };
};
const size = (state: GameState): Words => {
  const name = rankDef(state.rank).name;
  const people = population(state);
  return { text: `${name.charAt(0).toUpperCase()}${name.slice(1)}`, under: `${Math.floor(people > 1e4 ? Math.round(people / 1000) * 1000 : people).toLocaleString('fr')} habitants` };
};
const LIVE: Words = { text: 'Regarde-les vivre.' };

const SHOTS: Shot[] = [
  { bars: 2, world: 'h0', skip: 4, who: [1, 2], side: 'profile', near: 1.35, zoom: [3.9, 4.4], yaw: Math.PI, hour: 0.45, words: { text: 'Ils sont deux.\nIls ne savent rien.' } },
  { bars: 2, world: 'h1', skip: 276, zoom: [2.8, 3.4], drift: 0.15, words: { text: 'Apprends-leur le feu.' } },
  { bars: 2, world: 'h9', skip: 102, who: [428, 46], side: 'profile', near: 1.1, zoom: [4, 4.4], talk: true, words: { text: 'Le reste, ils l’inventent.', under: 'Leur esprit est une IA : Claude, ChatGPT, Ollama…' } },
  { bars: 1, world: 'h3', skip: 20, who: [153], side: 'front', near: 1.2, zoom: [4, 4.3], words: LIVE },
  { bars: 1, world: 'h7', skip: 110, who: [56, 86], side: 'profile', near: 1.2, zoom: [4, 4.3], words: LIVE, still: true },
  { bars: 1, world: 'h5', skip: 140, who: [529], side: 'front', near: 1.2, zoom: [3.6, 3.9], words: LIVE, still: true },
  { bars: 1, world: 'h5', skip: 64, who: [109, 153], side: 'back', near: 1.2, zoom: [3.6, 3.9], words: LIVE, still: true },
  { bars: 1, world: 'h7', skip: 40, who: [46], side: 'front', near: 1.5, zoom: [4.1, 4.4], words: card(46) },
  { bars: 1, world: 'h3', skip: 56, who: [2], side: 'front', near: 1.5, zoom: [4.1, 4.4], words: card(2) },
  { bars: 1, world: 'h5', skip: 188, who: [1], side: 'front', near: 1.5, zoom: [4.1, 4.4], words: card(1) },
  { bars: 1, world: 'h1', skip: 100, zoom: [1.5, 1.42], season: 'spring', words: size },
  { bars: 1, world: 'h3', skip: 100, zoom: [1.3, 1.23], season: 'summer', words: size },
  { bars: 1, world: 'h12', skip: 130, zoom: [1.1, 1.04], season: 'autumn', words: size },
  { bars: 1, world: 'h90', skip: 100, zoom: [0.8, 0.72], season: 'winter', words: size },
  { bars: 3, world: 'h12', skip: 285, zoom: [2.5, 3.6], drift: 0.3, dance: true, words: { text: 'Le soir, on danse.' } },
  { bars: 1, world: 'h12', skip: 132, zoom: [1.7, 1.75], season: 'summer', hour: 0.2, words: { text: 'Veille sur eux.' } },
  { bars: 2, world: 'h12', skip: 132, zoom: [1.75, 1.85], ruins: true, melt: 1.6, words: { text: 'Un peuple peut s’éteindre.' } },
  { bars: 4, world: 'h12', skip: 150, zoom: [1.35, 1.6], drift: 0.12, season: 'autumn', hour: 0.45, melt: 0.5, title: true },
];
/** The music stops when they do, and comes back for the end: [bar of the film, bars of the piece from, to]. */
const HUSH = SHOTS.slice(0, SHOTS.findIndex((s) => s.dance) + 1).reduce((n, s) => n + s.bars, 0);
const BACK = SHOTS.slice(0, -1).reduce((n, s) => n + s.bars, 0);
const MUSIC: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, HUSH],
  [BACK, 42, 46],
];
const LENGTH = SHOTS.reduce((n, s) => n + s.bars, 0) * BAR;

// ------------------------------------------------------------------ the page

const post = (path: string, body: BodyInit): Promise<Response> => fetch(`/film/${path}`, { method: 'POST', body });
const log = (...a: unknown[]): Promise<Response> => post('log', a.map(String).join(' '));
const jpeg = (from: HTMLCanvasElement, quality: number): Promise<Blob> => new Promise((done, fail) => from.toBlob((b) => (b ? done(b) : fail(new Error('no picture'))), 'image/jpeg', quality));
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (v: number): number => clamp(v) ** 2 * (3 - 2 * clamp(v));

const worlds = new Map<string, string>();
async function open(name: string): Promise<GameState> {
  if (name === 'h0') return createGame(41);
  if (!worlds.has(name)) worlds.set(name, await (await fetch(`/film/world/${name}`)).text());
  return deserialize(worlds.get(name)!) as GameState;
}

/** What is private to the game and handy to a film: the camera, and the sheet the bubbles are drawn on. */
type Insides = { camera: Camera; overlay: Overlay };

/** Closer than a player ever comes, and larger letters: it is watched on a telephone. */
const NEAR = 2.1;
const UI = 1.7;

class Stage {
  private readonly renderer = new Renderer(canvas);
  private readonly inside = this.renderer as unknown as Insides;
  readonly events: GameEvent[] = [];
  private shot!: Shot;
  state!: GameState;
  private shift = 0;
  private acc = 0;
  private yaw = 0;
  private readonly said = new Map<number, string>();

  constructor() {
    this.renderer.scaleTo(UI, NEAR);
  }

  /** The state as it is shown: at another hour, or in another season. */
  shown(): GameState {
    return this.shift ? { ...this.state, time: this.state.time + this.shift } : this.state;
  }

  private live(seconds: number): void {
    for (this.acc += seconds * PACE; this.acc >= TICK; this.acc -= TICK) if (!this.shot.ruins) step(this.state, TICK, this.events);
  }

  async enter(shot: Shot, at: number): Promise<void> {
    const before = this.shot && { ...this.inside.camera.goal };
    this.shot = shot;
    this.state = await open(shot.world);
    for (let i = 0; i < (shot.skip ?? 0) * 30; i++) step(this.state, 1 / 30, this.events);
    const { state, renderer } = this;
    const fire = litFire(state) ?? state.camp;
    if (shot.dance) state.vigil = { kind: 'dance', who: state.settlers[0]!.id, until: state.time + 200, about: '' };
    if (shot.ruins) {
      state.doom.fallen = { time: state.time, cause: 'hunger', days: 1, peak: 0, name: '' };
      state.settlers = [];
      state.crowd = 0;
      for (const b of state.buildings) if (b.kind === 'campfire') b.fuel = 0;
    }
    renderer.wild = !!shot.ruins;
    const season = shot.season ? ((SEASON_IDS.indexOf(shot.season) - seasonIndex(state) + 4) % 4) * SEASON_LENGTH : 0;
    const hour = shot.hour === undefined ? 0 : shot.hour * DAY_LENGTH - (state.time % DAY_LENGTH);
    this.shift = shot.ruins ? longAfter(state.time) - state.time : season + hour;
    const lead = state.settlers.find((s) => s.id === shot.who?.[0]);
    if (shot.who && !lead) throw new Error(`${shot.world}: nobody is number ${shot.who[0]}`);
    renderer.following = null;
    renderer.scaleTo(shot.talk ? UI * 1.6 : UI, NEAR * (shot.near ?? 1));
    renderer.selected = null;
    renderer.centerOn(lead?.x ?? fire.x, lead?.y ?? fire.y);
    renderer.lift = shot.title ? -0.1 : shot.who ? 0.12 : 0.06;
    // They take their places, and the camera its own, before anything is shot. The dancers land on the beat.
    this.aim(0);
    renderer.arrive();
    this.draw(1 / 30);
    this.look(before);
    renderer.arrive();
    for (let i = 0; i < 45; i++) {
      this.live(1 / 30);
      this.follow();
      this.draw(1 / 30);
    }
    this.look(before);
    this.follow();
    renderer.arrive();
    const late = ((at / DANCE_BEAT - renderer.listen().beat) % 1 + 1) % 1;
    this.draw(late * DANCE_BEAT);
    renderer.listen();
    this.events.length = 0;
  }

  /** From which side: the best one for whoever it is about, or the usual one. */
  private look(before: { yaw: number } | undefined): void {
    const { shot, state, renderer } = this;
    const id = shot.who?.[0];
    const at = id === undefined ? null : renderer.standing(id);
    const from = at ? vantage(state, at.x, at.y, Math.PI / 4, shot.side ? { face: at.face, side: shot.side } : null) : { yaw: Math.PI / 4, tilt: 0 };
    this.yaw = shot.ruins && before ? before.yaw : from.yaw + (shot.yaw ?? 0);
    renderer.aim({ yaw: this.yaw, tilt: from.tilt + (shot.tilt ?? 0) });
  }
  /** The middle of those it is about. */
  private follow(): void {
    const [a, b = a] = (this.shot.who ?? []).flatMap((id) => this.renderer.standing(id) ?? []);
    if (!a || !b) return;
    // Someone who has walked away is not worth looking at the grass in between.
    const near = Math.hypot(a.x - b.x, a.y - b.y) < 2.5 ? 0.5 : 0;
    this.renderer.centerOn(a.x + (b.x - a.x) * near, a.y + (b.y - a.y) * near, true);
  }
  private aim(along: number): void {
    const [from, to] = this.shot.zoom;
    this.renderer.aim({ zoom: from * (to / from) ** along, haste: 0.5, ...(along ? { yaw: this.yaw + (this.shot.drift ?? 0.04) * along } : {}) });
  }
  private draw(dt: number): void {
    this.renderer.draw(this.shown(), dt);
  }

  /** One frame, `along` the shot from 0 to 1. */
  play(dt: number, along: number, sound: Sound | null): void {
    this.live(dt);
    const { renderer, events, state } = this;
    renderer.emit(events.filter((e) => e.type === 'heart' || e.type === 'sparkle'));
    sound?.emit(events.filter((e) => e.type === 'heart' || e.type === 'sparkle' || e.type === 'made' || e.type === 'built'));
    events.length = 0;
    this.follow();
    this.aim(along);
    this.draw(dt);
    if (this.shot.talk && sound) {
      for (const [id, { text }] of renderer.heard) {
        if (this.said.get(id) === text) continue;
        this.said.set(id, text);
        const who = state.settlers.find((s) => s.id === id);
        if (who) sound.babble(id, text, who.age < ADULT_AGE, renderer.earshot(id));
      }
    }
    sound?.update(this.shown(), dt, true, renderer.listen());
  }

  paint(c: CanvasRenderingContext2D): void {
    c.imageSmoothingQuality = 'high';
    c.drawImage(canvas, 0, 0, W, H);
    if (this.shot.talk) c.drawImage(this.inside.overlay.canvas, 0, 0, W, H);
  }
}

// ----------------------------------------------------------------- the words

const U = H / 1080;
const INK = '#fff8e6';

function line(c: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, weight: number, font = 'Fredoka', depth = 0): void {
  c.font = `${weight} ${px}px ${font}`;
  c.textAlign = 'center';
  c.lineJoin = 'round';
  c.save();
  c.shadowColor = 'rgba(34,20,8,.75)';
  c.shadowBlur = px * 0.32;
  c.shadowOffsetY = px * 0.05;
  c.strokeStyle = 'rgba(52,32,14,.55)';
  c.lineWidth = px * 0.09;
  c.strokeText(text, x, y);
  c.restore();
  // The letters of the title stand out of the picture, as on the cover.
  c.fillStyle = '#d9a03c';
  for (let d = depth; d > 0; d--) c.fillText(text, x, y + d);
  c.fillStyle = INK;
  c.fillText(text, x, y);
}

/** A shade under the words, so that they can be read over snow as over grass. */
function shade(c: CanvasRenderingContext2D, from: number, to: number, much: number): void {
  const g = c.createLinearGradient(0, from, 0, to);
  g.addColorStop(0, 'rgba(30,18,8,0)');
  g.addColorStop(1, `rgba(30,18,8,${much})`);
  c.fillStyle = g;
  c.fillRect(0, Math.min(from, to), W, Math.abs(to - from));
}

function write(c: CanvasRenderingContext2D, words: Words, age: number, left: number): void {
  const come = smooth(age / 0.28);
  const go = smooth(left / 0.16);
  shade(c, H * 0.55, H, 0.55 * Math.min(come, 1));
  const lines = words.text.split('\n');
  c.font = `600 ${88 * U}px Fredoka`;
  const px = 88 * U * Math.min(1, (W * 0.9) / Math.max(...lines.map((l) => c.measureText(l).width)));
  const lead = px * 1.12;
  // Clear of the time and the sound button X writes over the bottom of the picture.
  const base = H * (words.under ? 0.8 : 0.84) - (lines.length - 1) * lead;
  c.save();
  c.globalAlpha = Math.min(come, go);
  c.translate(0, (1 - come) * 26 * U);
  lines.forEach((text, i) => line(c, text, W / 2, base + i * lead, px, 600));
  if (words.under) {
    c.globalAlpha = Math.min(smooth((age - 0.12) / 0.28), go);
    line(c, words.under, W / 2, base + (lines.length - 1) * lead + 62 * U, 42 * U, 800, 'Nunito');
  }
  c.restore();
}

function title(c: CanvasRenderingContext2D, age: number, left: number): void {
  const at = (from: number): number => smooth((age - from) / 0.45);
  shade(c, H * 0.6, 0, 0.42 * at(0));
  shade(c, H * 0.6, H, 0.6 * at(0));
  c.save();
  const pop = at(0.05);
  c.globalAlpha = pop;
  c.translate(W / 2, H * 0.3);
  c.scale(0.9 + 0.1 * pop, 0.9 + 0.1 * pop);
  line(c, 'Petit Peuple', 0, 0, 172 * U, 700, 'Fredoka', Math.round(12 * U));
  c.restore();
  c.globalAlpha = at(0.5);
  line(c, 'Veille sur eux, regarde-les vivre', W / 2, H * 0.3 + 88 * U, 52 * U, 600);
  c.globalAlpha = at(1);
  line(c, 'Un jeu de civilisation tout doux, pour Windows', W / 2, H * 0.79, 42 * U, 800, 'Nunito');
  line(c, 'github.com/Wifsimster/petit-peuple', W / 2, H * 0.79 + 62 * U, 50 * U, 600);
  line(c, 'Se joue avec ton assistant IA : Claude, ChatGPT, Copilot, Ollama…', W / 2, H * 0.79 + 118 * U, 31 * U, 700, 'Nunito');
  c.globalAlpha = 1 - smooth(left / 0.35);
  c.fillStyle = '#1c1108';
  c.fillRect(0, 0, W, H);
  c.globalAlpha = 1;
}

// ----------------------------------------------------------------- the sound

/** The piece they dance to, cut to the length of the film. */
function score(theme: number): { notes: Note[]; seconds: number } {
  const setting: Setting = { season: 'spring', night: 0, mood: 1, rank: 5, vigil: 'dance', theme };
  const { notes } = compose(setting, Math.random);
  const cut = MUSIC.flatMap(([to, a, b]) => notes.filter((n) => n.at >= a * BAR - 1e-3 && n.at < b * BAR - 1e-3).map((n) => ({ ...n, at: n.at + (to - a) * BAR })));
  return { notes: cut.sort((x, y) => x.at - y.at), seconds: LENGTH + 9 };
}

/** The game's own mixing desk, on a clock that waits for the pictures. */
function desk(clock: OfflineAudioContext, theme: number): Sound {
  // While it waits between two frames, it calls itself suspended: the game would keep quiet.
  Object.defineProperty(clock, 'state', { get: () => 'running' });
  Object.assign(window, { AudioContext: function () { return clock; } });
  Object.defineProperty(document, 'visibilityState', { get: () => 'visible' });
  const sound = new Sound();
  sound.volume = 1;
  sound.setLevel('nature', 0.8);
  sound.unlock();
  const band = (sound as unknown as { graph: { band: Band } }).graph.band;
  Object.assign(band, { vigil: 'dance', piece: score(theme), origin: 0.02, next: 0 });
  const update = band.update.bind(band);
  band.update = (setting, now, dt, beat) => update({ ...setting, vigil: 'dance' }, now, dt, beat);
  band.hush = () => undefined;
  return sound;
}

function wav(sound: AudioBuffer): Blob {
  const n = sound.length;
  const data = new DataView(new ArrayBuffer(44 + n * 4));
  const text = (at: number, s: string): void => [...s].forEach((ch, i) => data.setUint8(at + i, ch.charCodeAt(0)));
  text(0, 'RIFF');
  data.setUint32(4, 36 + n * 4, true);
  text(8, 'WAVEfmt ');
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 2, true);
  data.setUint32(24, sound.sampleRate, true);
  data.setUint32(28, sound.sampleRate * 4, true);
  data.setUint16(32, 4, true);
  data.setUint16(34, 16, true);
  text(36, 'data');
  data.setUint32(40, n * 4, true);
  for (let ch = 0; ch < 2; ch++) sound.getChannelData(ch).forEach((v, i) => data.setInt16(44 + i * 4 + ch * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return new Blob([data]);
}

// --------------------------------------------------------------- the shooting

async function shoot(stills: boolean): Promise<void> {
  const fps = stills ? 30 : FPS;
  const frames = Math.round(LENGTH * fps);
  const film = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const c = film.getContext('2d')!;
  /** The last picture of the shot before, without its words. */
  const last = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const clock = new OfflineAudioContext(2, Math.ceil(LENGTH * 48000), 48000);
  const set = new Stage();
  const sound = stills ? null : desk(clock, 41);
  const starts: number[] = [];
  SHOTS.reduce((t, s) => (starts.push(t), t + s.bars * BAR), 0);
  const sheet = Object.assign(document.createElement('canvas'), { width: 6 * 400, height: Math.ceil(SHOTS.length / 3) * ((400 * H) / W) });
  let now = -1;
  let since = 0;

  const frame = async (i: number): Promise<void> => {
    const t = i / fps;
    const next = starts.findLastIndex((s) => s <= t + 1e-6);
    const shot = SHOTS[next]!;
    const start = starts[next]!;
    const length = shot.bars * BAR;
    if (next !== now) {
      if (shot.melt) last.getContext('2d')!.drawImage(clean, 0, 0);
      now = next;
      if (!shot.still) since = start;
      await set.enter(shot, t);
    }
    set.play(1 / fps, (t - start) / length, sound);
    set.paint(c);
    if (shot.melt && t - start < shot.melt) {
      c.globalAlpha = 1 - smooth((t - start) / shot.melt);
      c.drawImage(last, 0, 0);
      c.globalAlpha = 1;
    }
    const more = SHOTS[next + 1];
    if (more?.melt && start + length - t < 1.5 / fps) clean.getContext('2d')!.drawImage(film, 0, 0);
    const words = typeof shot.words === 'function' ? shot.words(set.state) : shot.words;
    // The very first words are there from the very first frame: it is the one X shows before anyone presses play.
    if (words) write(c, words, next === 0 ? 9 : t - since, more?.still ? 9 : start + length - t);
    if (shot.title) title(c, t - start, LENGTH - t);
    if (stills) {
      const k = [0.3, 0.92].findIndex((p) => i === Math.round((start + length * p) * fps));
      if (k >= 0) {
        const cell = (next % 3) * 2 + k;
        const tall = (400 * H) / W;
        sheet.getContext('2d')!.drawImage(film, cell * 400, Math.floor(next / 3) * tall, 400, tall);
      }
    } else await post('frame', await jpeg(film, 0.97));
    if (i % (fps * 10) === 0) await log(`${Math.round(t)} s / ${Math.round(LENGTH)} s`);
  };
  const clean = Object.assign(document.createElement('canvas'), { width: W, height: H });

  if (stills) {
    for (let i = 0; i < frames; i++) await frame(i);
    return void (await post('file/planche.jpg', await jpeg(sheet, 0.9)));
  }
  // The sound waits at every frame for the picture to be taken, so that a step is heard when the foot lands.
  let failed: unknown = null;
  const book = (i: number): void => {
    if (i >= frames) return;
    void clock.suspend(i / fps).then(async () => {
      try {
        if (!failed) await frame(i);
      } catch (e) {
        failed = e;
      }
      book(i + 1);
      void clock.resume();
    });
  };
  book(0);
  const heard = await clock.startRendering();
  if (failed) throw failed;
  await post('file/son.wav', wav(heard));
}

async function main(): Promise<void> {
  await Promise.all(['600 40px Fredoka', '700 40px Fredoka', '700 40px Nunito', '800 40px Nunito'].map((f) => document.fonts.load(f)));
  await shoot(query.get('mode') === 'stills');
}
main().then(() => post('done', 'ok'), (e) => post('done', String(e?.stack ?? e)));
