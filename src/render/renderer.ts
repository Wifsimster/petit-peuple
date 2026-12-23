import { CLEARING, type Scape, type Whence } from '../audio/scape';
import { localDaughter } from '../sim/realm';
import { ADULT_AGE, dayPhase } from '../sim/sim';
import { SEASON_IDS, seasonOf } from '../sim/seasons';
import type { Building, Colony, GameEvent, GameState, Settler } from '../sim/types';
import { isWorkshop } from '../sim/workshops';
import { MODELS } from './assets';
import { PLACE_TOP } from './assets/workshops';
import type { Sheet } from './bubbles';
import { Camera, ZOOM_CLOSE, ZOOM_MIN } from './camera';
import type { GL } from './engine/gl';
import { clamp, ease, type Vec3 } from './engine/math';
import { Stage } from './engine/stage';
import { Ear, type Heard, type Speech } from './hearing';
import { earshot, scapeOf } from './noises';
import { Overlay } from './overlay';
import { loadQuality, Pace, saveQuality, TIERS, type Quality, type Tier } from './quality';
import { FILE_GAP, Scene, type Farewell } from './scene';
import { darkness, lightAt } from './sky';

/**
 * The world, painted: reads the state and never changes it. This class holds
 * the camera, the hour and what is under the pointer; `Scene` lays out what
 * there is to see, `Stage` has the graphics card paint it.
 */

/** Seconds a season takes to turn into the next one, on screen. */
const SEASON_FADE = 4;
/** Seconds of simulated time during which it visibly rains after a storm breaks. */
const STORM_RAIN = 60;

/** How high each building of their own can be clicked, in tiles. */
const HEIGHTS: Record<string, number> = { tower: 2.6, hall: 1.7, library: 1.5, forge: 1.5, market: 1.2, well: 1.1, statue: 1.1, garden: 0.5, pier: 0.5 };

export class Renderer {
  /** Id of the settler who is working out what the creator said. */
  thinking: number | null = null;
  /** Id of the settler whose card is open: they get a soft ring at their feet. */
  selected: number | null = null;
  /** Id of someone the eye stays on, wherever they go. A hand that slides the ground lets go of them. */
  following: number | null = null;
  private readonly peek: { at: Vec3; much: number } = { at: [0, 0, 0], much: 0 };
  /** How far above the middle what is looked at stands, in half heights: a sheet may take the bottom of a phone. */
  lift = 0;
  /** Pixels the top bar covers: nothing is said behind it. */
  headroom = 0;
  /** What the panels cover, in pixels: whoever speaks next to one is read beside it. */
  sheets: readonly Sheet[] = [];
  /** Times the ground was slid by hand: whoever moves the eye on their own steps aside. */
  slides = 0;
  /** Nobody has lived here for years: moss, ivy and grass have the village to themselves. */
  set wild(on: boolean) {
    this.overgrown = on;
    this.scene.wild = on;
  }
  private overgrown = false;
  /** The world map lies over the village: one frame a second is enough for the rim that still shows. */
  covered = false;
  private missed = 0;
  /** Changing the size of the canvas wipes it: the next frame cannot wait. */
  private wiped = false;
  /** Behind the home menu the camera drifts slowly around the village. */
  get cinematic(): boolean {
    return this.drifting;
  }
  set cinematic(on: boolean) {
    // The village starts from its usual side, however far the camera has wandered.
    if (this.drifting && !on) this.camera.straighten();
    this.drifting = on;
  }
  private drifting = false;

  private readonly camera = new Camera();
  private readonly overlay: Overlay;
  private readonly ear = new Ear();
  /** What is said for all to hear, from its first word on. */
  private readonly loud = new WeakSet<object>();
  /** What is written over whose head: one conversation at a time (see hearing.ts). */
  heard: ReadonlyMap<number, Heard> = new Map();
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly pace: Pace;
  private quality: Quality;
  private stage: Stage;
  private scene: Scene;
  private season: [number, number, number, number] | null = null;
  private rain = 0;
  private dry = 0;
  private frost = 0;
  private world: unknown = null;
  private pending: GameEvent[] = [];
  private t = 0;
  private last = 0;
  private width = 0;
  private height = 0;
  /** How large the interface is drawn: what is written over the picture follows. */
  private ui = 1;
  private lost = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }) as GL | null;
    if (!gl) throw new Error('WebGL2 indisponible');
    this.quality = loadQuality();
    this.stage = new Stage(gl, MODELS, TIERS.low);
    this.pace = new Pace(this.stage.card);
    this.stage.setTier(this.tier);
    this.scene = this.enter();
    this.overlay = new Overlay(canvas);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      // Everything that was on the card is gone: it is all built again from here.
      this.stage = new Stage(gl, MODELS, this.tier);
      this.scene = this.enter();
      this.lost = false;
      this.resize();
    });
    this.resize();
  }

  private enter(): Scene {
    const scene = new Scene(this.stage, this.tier.grass);
    scene.wild = this.overgrown;
    scene.hearts = (x, y, n) => this.overlay.burst('heart', x, 0.4, y, '#ff5c8a', n);
    return scene;
  }

  // ---------------------------------------------------------- quality

  private get tier(): Tier {
    return TIERS[this.quality === 'auto' ? this.pace.tier : this.quality];
  }
  /** What the player chose, and what it comes down to on this machine. */
  get graphics(): { choice: Quality; tier: Tier['id'] } {
    return { choice: this.quality, tier: this.tier.id };
  }
  setQuality(q: Quality): void {
    this.quality = q;
    saveQuality(q);
    this.retune();
  }
  private retune(): void {
    this.stage.setTier(this.tier);
    this.scene.lush = this.tier.grass;
    this.scene.forget();
    this.resize();
  }

  // ----------------------------------------------------------- camera

  /** How large what is written over the picture is, and how much larger than usual the window it is seen in. */
  scaleTo(ui: number, ample: number): void {
    this.ui = ui;
    this.overlay.ui = ui;
    this.camera.ample = ample;
  }
  resize(): void {
    this.width = this.canvas.clientWidth || 1;
    this.height = this.canvas.clientHeight || 1;
    const dpr = Math.min(this.tier.dpr, window.devicePixelRatio || 1) * (this.quality === 'auto' ? this.pace.squeeze : 1);
    this.canvas.width = Math.max(1, Math.round(this.width * dpr));
    this.canvas.height = Math.max(1, Math.round(this.height * dpr));
    this.wiped = true;
    this.stage.pixels = dpr;
    this.stage.resize(this.canvas.width, this.canvas.height);
    this.camera.resize(this.width, this.height);
    this.overlay.resize(this.width, this.height, Math.min(2, window.devicePixelRatio || 1));
  }
  /** Turns the eye to a place, in tiles; `glide` takes a moment to get there. */
  centerOn(x: number, y: number, glide = false): void {
    if (glide) this.camera.glide(x, y);
    else this.camera.jump(x, y);
  }
  pan(dxPixels: number, dyPixels: number): void {
    this.following = null;
    this.slides++;
    this.camera.pan(dxPixels, dyPixels);
  }
  /** Where to end up, without a hand: how close, from which side (by the shorter way round), and how high. `haste` below 1 takes its time. */
  aim(to: { zoom?: number; yaw?: number; tilt?: number; haste?: number }): void {
    const { goal } = this.camera;
    if (to.zoom !== undefined) goal.zoom = clamp(to.zoom, ZOOM_MIN, ZOOM_CLOSE);
    if (to.yaw !== undefined) goal.yaw += Math.atan2(Math.sin(to.yaw - goal.yaw), Math.cos(to.yaw - goal.yaw));
    if (to.tilt !== undefined) goal.tilt = to.tilt;
    if (to.haste !== undefined) this.camera.haste = to.haste;
  }
  /** Walks around what is looked at, on its own: not for whoever asked for less movement. */
  drift(yaw: number): void {
    if (!this.calm.matches) this.camera.goal.yaw += yaw;
  }
  /** Gets there at once: behind a veil, nobody sees the way. */
  arrive(): void {
    this.camera.arrive();
  }
  /** Where someone stands on the island as they are drawn, beside their neighbour or in front of their door, and which way they look. */
  standing(id: number): { x: number; y: number; face: number } | null {
    const at = this.scene.folk.drawn.get(id);
    return at ? { x: at.x, y: at.z, face: at.yaw } : null;
  }
  /** The village as the next frame draws it, without a word over it; null when there is nothing to draw with. */
  picture(wide = 1280, tall = 460): Promise<HTMLCanvasElement | null> {
    return new Promise((done) => (this.asked = { wide, tall, done }));
  }
  private asked: { wide: number; tall: number; done: (picture: HTMLCanvasElement | null) => void } | null = null;
  private pose(): void {
    if (!this.asked) return;
    const { wide, tall, done } = this.asked;
    this.asked = null;
    const picture = Object.assign(document.createElement('canvas'), { width: wide, height: tall });
    const { width, height } = this.canvas;
    const k = Math.max(wide / width, tall / height);
    picture.getContext('2d')?.drawImage(this.canvas, (wide - width * k) / 2, (tall - height * k) / 2, width * k, height * k);
    done(picture);
  }
  /** What there is to hear since it was last asked: each noise is told once. */
  listen(): Scape {
    const { scape } = this;
    this.scape = { ...scape, noises: [] };
    // Behind the map, only the wind is left.
    return this.covered ? { ...scape, close: 0, crowd: 0, hums: new Map(), noises: [] } : scape;
  }
  private scape: Scape = CLEARING;
  /** On which side someone is, and how near. */
  earshot(id: number): Whence {
    const at = this.scene.folk.drawn.get(id);
    return at ? earshot(this.camera, at.x, at.y + at.tall, at.z) : { pan: 0, near: 0.4 };
  }
  /** Where someone stands on screen, or null when they are not to be seen. */
  whereIs(id: number): { x: number; y: number } | null {
    const at = this.scene.folk.drawn.get(id);
    if (!at) return null;
    const { x, y } = this.camera.screen(at.x, at.y + at.tall * 0.5, at.z);
    return { x, y };
  }
  zoomAt(px: number, py: number, factor: number): void {
    this.camera.zoomAt(px, py, factor);
  }
  /** Walks around what is looked at; angles in radians. */
  turn(yaw: number, tilt = 0): void {
    this.camera.turn(yaw, tilt);
  }
  straighten(): void {
    this.camera.straighten();
  }
  /** How the view stands, for whoever wants to keep it or show it. */
  get eye(): { x: number; y: number; zoom: number; yaw: number; tilt: number } {
    const { x, y, zoom, yaw, tilt } = this.camera;
    return { x, y, zoom, yaw, tilt };
  }

  // ---------------------------------------------------- the pointer

  private on(x: number, z: number, up: number): { x: number; y: number; k: number } {
    return this.camera.screen(x, (this.scene.land?.height(x, z) ?? 0) + up, z);
  }
  /** True when a pixel falls on something `wide` tiles across that stands `tall` over (x, z). */
  private hits(px: number, py: number, x: number, z: number, wide: number, tall: number): boolean {
    const foot = this.on(x, z, 0);
    const top = this.on(x, z, tall);
    const r = wide * this.camera.view.scale * foot.k;
    return Math.abs(px - foot.x) < r && py < foot.y + r * 0.45 && py > top.y - r * 0.25;
  }

  /** Whoever speaks where one can see them, neither off the picture nor behind a panel. */
  private speeches(state: GameState): Speech[] {
    const near = this.following ?? this.selected;
    return state.settlers.flatMap((s) => {
      const d = s.say && this.scene.folk.drawn.get(s.id);
      if (!s.say || !d) return [];
      const at = this.camera.screen(d.x, d.y + d.tall, d.z);
      const hidden = at.x < 24 || at.y < this.headroom + 24 || at.x > innerWidth - 24 || at.y > innerHeight - 8 || this.sheets.some((p) => at.x > p.x0 && at.x < p.x1 && at.y > p.y0 && at.y < p.y1);
      const first = s.id === near || (near !== null && s.task.kind === 'life' && s.task.other === near);
      if (hidden && !first) return [];
      const other = s.task.kind === 'life' ? s.task.other : undefined;
      const circle = s.task.kind === 'life' && s.task.act === 'vigil' ? 'fire' : other === undefined ? `${s.id}` : `${Math.min(s.id, other)}-${Math.max(s.id, other)}`;
      if (s.say.ttl > 5.5 && other === undefined) this.loud.add(s.say);
      return [{ id: s.id, text: s.say.text, first, aloud: this.loud.has(s.say), circle, far: Math.hypot(at.x - innerWidth / 2, at.y - innerHeight / 2) }];
    });
  }

  /** True when the pointer is on the sanctuary. */
  shrineAt(state: GameState, px: number, py: number): boolean {
    return state.buildings.some((b) => b.kind === 'shrine' && b.progress >= 1 && this.hits(px, py, b.x, b.y, 0.6, 0.95));
  }

  /** What stands under the pointer besides the sanctuary: a building of their own, a place of every day, or the daughter village. */
  landmarkAt(state: GameState, px: number, py: number): { building: Building } | { colony: Colony } | null {
    for (const b of state.buildings) {
      const tall = b.monument ? (HEIGHTS[b.monument.shape] ?? 1) : isWorkshop(b.kind) ? PLACE_TOP[b.kind] : 0;
      if (tall && this.hits(px, py, b.x, b.y, 0.62, tall)) return { building: b };
    }
    const c = localDaughter(state);
    const at = c?.local;
    if (c && at) {
      // The whole of it: its roofs stand up to two tiles from its hearth, its fields three.
      const p = this.on(at.x, at.y, 0.2);
      const r = 2.6 * this.camera.view.scale * p.k;
      if (Math.hypot(px - p.x, (py - p.y) * 1.45) < r) return { colony: c };
    }
    return null;
  }

  /** The settler under the pointer, if any. */
  settlerAt(state: GameState, px: number, py: number): Settler | null {
    let best: Settler | null = null;
    let nearest = Math.max(15, this.camera.view.scale * 0.3);
    for (const s of state.settlers) {
      const at = this.scene.folk.drawn.get(s.id);
      if (!at) continue;
      const p = this.camera.screen(at.x, at.y + at.tall * 0.55, at.z);
      const d = Math.hypot(px - p.x, (py - p.y) * 0.8);
      if (d < nearest) {
        nearest = d;
        best = s;
      }
    }
    return best;
  }

  // --------------------------------------------------------- events

  emit(events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.type === 'heart') this.overlay.burst('heart', e.x, this.scene.land?.height(e.x, e.y) ?? 0, e.y, '#ff5c8a', 3);
      else if (e.type === 'sparkle') this.overlay.burst('star', e.x, this.scene.land?.height(e.x, e.y) ?? 0, e.y, '#ffd23f', 7);
      else if (e.type === 'calamity' && e.kind === 'quake') this.camera.shake(4);
      else if (e.type === 'departure' || e.type === 'rank') this.pending.push(e);
    }
  }

  /** Turns the events kept by `emit` into scenes, now that the state is at hand. */
  private play(state: GameState): void {
    const { camp, w, h } = state;
    for (const e of this.pending) {
      if (e.type === 'rank') {
        const name = e.name.trim();
        this.overlay.announce(`${name.charAt(0).toLocaleUpperCase('fr')}${name.slice(1)}\u00a0!`);
        this.overlay.confetti(camp.x, camp.y, this.scene.land?.height(camp.x, camp.y) ?? 0);
      } else if (e.type === 'departure' && e.walkers.length > 0) {
        const pts = [camp.x, camp.y];
        for (const i of e.route) {
          if (!Number.isInteger(i) || i < 0 || i >= w * h) continue;
          const x = i % w;
          const y = (i - x) / w;
          if (x !== pts[pts.length - 2] || y !== pts[pts.length - 1]) pts.push(x, y);
        }
        const cum = [0];
        for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
        const length = cum[cum.length - 1];
        const walkers = e.walkers.slice(0, 8).map((k) => k.look);
        // A real way out takes 12 to 20 seconds whatever its length; a few steps take a few seconds, so that nobody
        // crawls; with nowhere to go at all, they fade where they stand.
        const speed = length > 0 ? length / Math.min(20, Math.max(length / 1.5, Math.min(12, 3 + length * 1.1))) : 1;
        const end = length > 0 ? (length + (walkers.length - 1) * FILE_GAP) / speed : 4;
        let boat: Farewell['boat'] = null;
        if (e.bySea && length > 0) {
          const lx = pts[pts.length - 2];
          const ly = pts[pts.length - 1];
          for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
            const x = lx + dx;
            const y = ly + dy;
            if (x >= 0 && y >= 0 && x < w && y < h && state.tiles[y * w + x].terrain !== 'water') continue;
            // Beside the boat that is moored there for good, not on top of it.
            boat = { x: lx + dx * 1.75 - dy * 0.3, y: ly + dy * 1.75 + dx * 0.3, dx, dy };
            break;
          }
        }
        this.scene.farewells.push({ walkers, pts, cum, length, speed, t: 0, end, boat, nextHeart: 0.4 });
        if (this.scene.farewells.length > 6) this.scene.farewells.shift();
      }
    }
    this.pending.length = 0;
  }

  // ---------------------------------------------------------- weather

  /** Seasons and weather never jump: they come and go in a few seconds. */
  private breathe(state: GameState, dt: number): void {
    const now = SEASON_IDS.indexOf(seasonOf(state));
    const fresh = this.world !== state.tiles;
    this.world = state.tiles;
    if (fresh) this.ear.clear();
    if (!this.season || fresh) this.season = [0, 1, 2, 3].map((k) => (k === now ? 1 : 0)) as [number, number, number, number];
    const step = dt / SEASON_FADE;
    for (let k = 0; k < 4; k++) this.season[k] = clamp(this.season[k] + (k === now ? step : -step), 0, 1);
    const sum = this.season.reduce((a, b) => a + b, 0) || 1;
    for (let k = 0; k < 4; k++) this.season[k] /= sum;
    const h = state.happening;
    const c = state.doom.calamity && state.time < state.doom.calamity.until ? state.doom.calamity : null;
    const raining = (h?.kind === 'storm' && state.time - h.started < STORM_RAIN) || (c?.kind === 'tempest' && state.time - c.started < STORM_RAIN);
    const f = fresh ? 1 : ease(0.9, dt);
    this.rain += ((raining ? 1 : 0) - this.rain) * f;
    this.dry += ((h?.kind === 'dry' || c?.kind === 'famine' ? 1 : 0) - this.dry) * f;
    this.frost += ((h?.kind === 'frost' || h?.kind === 'cold' || c?.kind === 'deepwinter' ? 1 : 0) - this.frost) * f;
  }

  draw(state: GameState, dt: number): void {
    const clock = performance.now();
    const real = this.last > 0 ? (clock - this.last) / 1000 : 0;
    this.last = clock;
    if (this.lost) {
      this.asked?.done(null);
      this.asked = null;
      return;
    }
    this.missed += dt;
    if (this.covered && this.missed < 1 && !this.wiped) return;
    this.wiped = false;
    dt = this.missed;
    this.missed = 0;
    if (this.quality === 'auto' && !this.covered && !document.hidden && this.pace.tick(real)) {
      if (this.pace.squeeze < 1) this.resize();
      else this.retune();
    }
    this.t += dt;
    const { t, camera, stage, scene, overlay } = this;
    this.breathe(state, dt);
    const season = this.season as [number, number, number, number];
    const phase = dayPhase(state);
    const dark = darkness(phase);

    const margin = 3;
    camera.limits = { x0: -margin, y0: -margin, x1: state.w - 1 + margin, y1: state.h - 1 + margin };
    if (this.cinematic && !this.calm.matches) camera.goal.yaw += dt * 0.035;
    if (this.following !== null) {
      const who = state.settlers.find((s) => s.id === this.following);
      const at = who && scene.folk.drawn.get(who.id);
      if (who) camera.glide(at?.x ?? who.x, at?.z ?? who.y);
      else this.following = null;
    }
    // Whoever is followed is never lost behind a roof.
    const kept = this.following === null ? undefined : scene.folk.drawn.get(this.following);
    if (kept) this.peek.at = [kept.x, kept.y + kept.tall * 0.5, kept.z];
    this.peek.much = clamp(this.peek.much + (kept ? dt : -dt) * 2.5, 0, 0.92);
    // The title screen keeps its left side for the menu.
    camera.goal.aside = this.cinematic && innerWidth > 760 ? Math.min(0.3, (300 * this.ui) / innerWidth) : 0;
    camera.goal.lift = this.lift;
    camera.step(dt, (x, y) => scene.land?.height(x, y) ?? 0, this.calm.matches);

    const light = lightAt(phase, { season, rain: this.rain, dry: this.dry, frost: this.frost });
    stage.clear();
    scene.set(state, camera, { season, rain: this.rain, frost: this.frost, dark, sun: light.sun }, t, dt);
    if (this.pending.length > 0) this.play(state);
    this.scape = scapeOf(state, scene, camera, this.rain, season[3], t);
    const chosen = this.selected === null ? undefined : scene.folk.drawn.get(this.selected);
    if (chosen) scene.halo(chosen.x, chosen.y, chosen.z, 0.36 + Math.sin(t * 3) * 0.02, dark);
    stage.focus = this.cinematic ? 1.25 : clamp((camera.zoom - 0.75) / 1.4, 0, 1);
    stage.render({
      time: t,
      view: camera.view,
      light,
      camp: state.camp,
      paved: scene.town?.paved ?? false,
      square: scene.town?.square?.r ?? 0,
      meadow: 0.62,
      peek: this.peek,
      out: 1 - scene.hearth,
      wild: this.overgrown ? 1 : 0,
    });
    // At once: the card forgets a picture as soon as it is shown.
    this.pose();

    // Above the night: what must stay readable.
    overlay.begin(t);
    this.heard = this.cinematic ? new Map() : this.ear.listen(this.speeches(state), dt);
    if (!this.cinematic) {
      const { zoom } = camera;
      for (const z of scene.sleepers) overlay.sleep(camera.screen(z.x, z.y, z.z), z.text, t, z.id, zoom);
      for (const n of scene.names) overlay.place(camera.screen(n.x, n.y, n.z), n.text, 0.95);
      const notion = state.notion?.holders;
      const near = this.following ?? this.selected;
      for (const s of state.settlers) {
        const d = scene.folk.drawn.get(s.id);
        if (!d) continue;
        const line = this.heard.get(s.id);
        const talks = !!line || this.thinking === s.id;
        if (!talks && !notion?.includes(s.id)) continue;
        const at = camera.screen(d.x, d.y + d.tall * (s.age < ADULT_AGE ? 1.16 : 1.06), d.z);
        const first = s.id === near || (near !== null && s.task.kind === 'life' && s.task.other === near);
        if (line) overlay.bubble(s.id, at, line.text, line.alpha, first);
        else if (talks) overlay.bubble(s.id, at, null, 1, first);
        else overlay.idea(at, t, s.id);
      }
    }
    overlay.headroom = this.headroom;
    overlay.sheets = this.sheets;
    overlay.end(dt, this.on(state.camp.x, state.camp.y, 0.5), (x, y, z) => camera.screen(x, y, z));
  }
}
