import { caravanAt, hamletPlots } from '../sim/history';
import { BOROUGH, CITY } from '../sim/ranks';
import { localDaughter } from '../sim/realm';
import { DAY_LENGTH } from '../sim/seasons';
import type { Building, Colony, GameState, Settler, Speciality, Tile, WorkshopKind } from '../sim/types';
import { isWorkshop } from '../sim/workshops';
import { flue } from './assets/homes';
import { forgeFire, forgeFlue, shrineFire } from './assets/monuments';
import { lampLight } from './assets/props';
import { PLACE_LIFE } from './assets/workshops';
import type { Camera } from './camera';
import { ink, type Look } from './engine/gl';
import { clamp, compose, ease, framing, hash, inFrame, lerp, placed, rotX, rotY, rotZ, smoothstep, translation, type Affine, type Framing, type Vec3 } from './engine/math';
import { mix } from './engine/mesh';
import type { Rgb, Stage } from './engine/stage';
import { Folk, TALL } from './folk';
import { paintWays, shapeLand, WAY_FINE, type Land } from './land';
import { frontOf, HAMLET, heading, METROPOLIS, planTown, townKey, type Town, type Yard } from './town';
import { Veil, type Tuft } from './veil';

/**
 * Sets the scene for one frame: reads the state of the world and lays out
 * every tree, roof, light, beast and person it calls for. What only exists for
 * the eye (a chimney's smoke, a hen, a falling tree) is worked out from the
 * hour, or remembered here and never told to the simulation.
 */

export const ROOFS = ['#6d8fb4', '#d9a04c', '#5f9f8e', '#b8553f'] as const;
export const ROOF = '#cb6142';
/** The cloths and roofs of the places of every day: warmer than the houses, so that they stand out from their rows. */
export const PLACE_ROOFS = ['#d9583b', '#e2a03a', '#4f8fb0', '#5f9f6e', '#a86a9c'] as const;
export const SHUTTERS = ['#4f8f86', '#c4543a', '#5b7fb0', '#7a9a4e', '#e0b050'] as const;
const CLOTHS = ['#e4572e', '#3f8fb5', '#e8a93a', '#76b041'] as const;
const FIRE: Rgb = [1, 0.46, 0.14];
const LANTERN: Rgb = [1, 0.58, 0.24];

/** What each season paints the leaves of a tree with; the rest of the way is mixed from one to the next. */
export const OAK = [['#8ed45c', '#7cc855', '#a2dc6a'], ['#68b548', '#57a645', '#7cbd4c'], ['#ee9433', '#dc5a30', '#f3c240'], ['#b58a5a', '#a87c50', '#c09a68']] as const;
export const BIRCHES = [['#b4e272', '#a6dc6c', '#c2e884'], ['#8ecb58', '#82c254', '#9ed464'], ['#f6cd46', '#f3b43c', '#f9dc6a'], ['#c8b078', '#c0a870', '#d0ba88']] as const;
const BUSHES = [['#8dcf5e', '#80c65a', '#9cd86c'], ['#64ad4a', '#589f48', '#74b850'], ['#d8873c', '#c56a3a', '#d8a848'], ['#a89878', '#a08f70', '#b0a080']] as const;
export const PINES = ['#4d9668', '#43895f', '#5aa06c'] as const;

/** Where the stones of the ancestors stand around the sanctuary, in tiles from its centre. */
const STONE_SPOTS: ReadonlyArray<readonly [number, number]> = [[0.95, 0.35], [0.35, 0.95], [1.05, -0.35], [-0.35, 1.05], [0.85, 0.85], [-0.95, 0.5], [0.5, -0.95], [-0.85, -0.6]];

/** What a cart or a boat carries, and in what colour. */
export const LOADS: Record<Speciality | 'out', readonly [string, string]> = {
  out: ['#e9d9b0', '#d9c38f'],
  fishers: ['#8fb8cf', '#d9c38f'],
  farmers: ['#e8c356', '#e2b04a'],
  woodcutters: ['#a8763c', '#c9a46a'],
  quarriers: ['#aab2bb', '#c3cbd3'],
  artisans: ['#c0562c', '#4f86a6'],
  scholars: ['#f0dcb4', '#a5573a'],
};

export interface Farewell {
  walkers: Array<Settler['look']>;
  /** x, y pairs, and the distance walked at each. */
  pts: number[];
  cum: number[];
  length: number;
  speed: number;
  t: number;
  end: number;
  boat: { x: number; y: number; dx: number; dy: number } | null;
  nextHeart: number;
}
/** Tiles between two pioneers walking in a line. */
export const FILE_GAP = 0.7;
/** Seconds the boat stays in sight once the last pioneer is aboard. */
export const SAIL_AWAY = 6;

/** What is drawn over the picture rather than in it. */
export interface Mark {
  x: number;
  y: number;
  z: number;
  text: string;
}

export interface Weather {
  season: readonly [number, number, number, number];
  rain: number;
  frost: number;
  dark: number;
  /** Towards the sun, or the moon. */
  sun: Vec3;
}

interface Place {
  x: number;
  y: number;
  z: number;
  h: number;
  yaw: number;
  size: number;
}
interface Plant extends Place {
  model: string;
  tile: number;
  tint?: number;
  /** Only while the leaves are out. */
  green?: boolean;
  /** Wears the colours of the season: those of the oaks (0) or of the bushes (2). */
  leaf?: 0 | 2;
}
interface Memory {
  lit: number;
  built: boolean;
  /** Seconds since it was finished. */
  since: number;
  progress: number;
}

export class Scene {
  land: Land | null = null;
  town: Town | null = null;
  readonly folk: Folk;
  /** Names to write above places, and sleepers' breath above roofs. */
  names: Mark[] = [];
  sleepers: Array<Mark & { id: number }> = [];
  farewells: Farewell[] = [];
  /** Where the hens and the sheep are, for whoever listens. */
  hens: Array<{ x: number; z: number }> = [];
  sheep: Array<{ x: number; z: number }> = [];
  hearts: (x: number, y: number, n: number) => void = () => undefined;
  /** Nobody has lived here for years: the wild takes the village back. */
  wild = false;
  /** 1 while someone keeps the fires, 0 once the last one has gone out. */
  hearth = 1;

  private tiles: Tile[] | null = null;
  private key = '';
  private places: Place[] = [];
  private plants: Plant[] = [];
  private fronts = new Map<number, number>();
  /** The clouds over what nobody has seen, and the mist under them, one texel a tile. */
  private readonly veil = new Veil();
  private mist = new Uint8Array(0);
  /** For each tile, how much of it shows. */
  private get cleared(): Float32Array {
    return this.veil.cleared;
  }
  /** How much of a grown tree stands on each tile, and the falling ones. */
  private grown = new Float32Array(0);
  private falling = new Map<number, number>();
  private memories = new Map<number, Memory>();
  private caravan: { x: number; z: number; yaw: number; roll: number } | null = null;
  private t = 0;
  private dt = 0;
  private weather: Weather = { season: [1, 0, 0, 0], rain: 0, frost: 0, dark: 0, sun: [0, 1, 0] };
  private leafy: string[][] = [];
  private inSight: (x: number, z: number, r?: number) => boolean = () => true;
  private frame: Framing = { sides: [], cast: [0, 0] };

  constructor(
    private readonly stage: Stage,
    /** Tufts of grass per tile. */
    public lush: number,
  ) {
    this.folk = new Folk(stage, null as unknown as Land);
  }

  /** The ground must be modelled again: another quality, or a lost graphics card. */
  forget(): void {
    this.tiles = null;
    this.key = '';
  }

  // ----------------------------------------------------- a new island

  private settle(state: GameState): void {
    const land = shapeLand(state.tiles, state.w, state.h, state.seed, state.camp);
    this.land = land;
    this.stage.setLand(land);
    this.folk.settle(land);
    this.tiles = state.tiles;
    this.key = '';
    this.falling.clear();
    this.memories.clear();
    this.caravan = null;
    this.farewells = [];
    const n = state.tiles.length;
    this.grown = Float32Array.from({ length: n }, (_, i) => ((state.tiles[i].node?.amount ?? 0) >= 3 ? 1 : 0));
    this.places = state.tiles.map((_, i) => {
      const x = i % state.w;
      const y = (i - x) / state.w;
      const h = hash(x + 3, y + 7);
      const px = x + (hash(x, y + 50) - 0.5) * 0.36;
      const pz = y + (hash(x + 50, y) - 0.5) * 0.36;
      return { x: px, z: pz, y: land.height(px, pz), h, yaw: hash(y, x) * 6.283, size: 0.88 + hash(x + 9, y + 2) * 0.28 };
    });
    this.veil.lay(state, (x, y) => state.town?.kind === 'coast' && state.tiles[clamp(y, 0, state.h - 1) * state.w + clamp(x, 0, state.w - 1)].terrain === 'water', (x, z) => land.height(x, z));
    this.mist = new Uint8Array(n * 4);
  }

  /** The streets, the meadow and the undergrowth: again whenever the village changes. */
  private dress(state: GameState, hamlet: { x: number; y: number } | undefined, homes: ReadonlyArray<{ x: number; y: number }>): void {
    const land = this.land as Land;
    const town = planTown(state, hamlet);
    this.town = town;
    this.fronts.clear();
    for (const b of state.buildings) this.fronts.set(b.id, b.monument?.shape === 'pier' ? waterSide(state, b) : frontOf(state, town, b));

    const worn: Array<{ x: number; y: number; r: number; k?: number }> = state.buildings.length > 0 ? [{ x: state.camp.x, y: state.camp.y, r: 2.4 }] : [];
    for (const b of state.buildings) if (b.kind !== 'farm') worn.push({ x: b.x, y: b.y, r: b.kind === 'campfire' ? 1.7 : 1.05, k: b.kind === 'campfire' ? 1 : 0.75 });
    if (hamlet) worn.push({ x: hamlet.x, y: hamlet.y, r: 1.8 }, ...homes.map((p) => ({ x: p.x, y: p.y, r: 1, k: 0.75 })));
    const ways = paintWays(land, town.streets ? { edges: town.streets.edges, trails: town.streets.trails, width: town.width, square: town.square } : null, worn);
    this.stage.setWays(ways.size, ways.data);
    const { wild } = this;
    const trodden = (x: number, z: number): number => {
      if (wild) return 0;
      const i = clamp(Math.floor((x - land.origin) * WAY_FINE), 0, ways.size - 1);
      const j = clamp(Math.floor((z - land.origin) * WAY_FINE), 0, ways.size - 1);
      const k = (j * ways.size + i) * 4;
      return Math.max(ways.data[k] * 1.5, ways.data[k + 1] * 0.95) / 255;
    };

    const taken = new Set<number>();
    for (const o of town.outskirts) taken.add(o.y * state.w + o.x);
    for (const s of town.stalls) taken.add(s.y * state.w + s.x);
    const solid = new Map<number, number>();
    for (const o of town.outskirts) solid.set(o.y * state.w + o.x, 0.74);
    for (const s of town.stalls) solid.set(s.y * state.w + s.x, 0.5);
    for (const o of town.yards) {
      taken.add(o.y * state.w + o.x);
      solid.set(o.y * state.w + o.x, o.kind === 'home' ? 0.74 : 0.5);
    }
    this.folk.solid = solid;
    this.folk.street = this.town?.paved && this.town.streets ? this.town.streets.tiles : new Set();
    for (const p of homes) taken.add(p.y * state.w + p.x);
    const tufts: number[] = [];
    const farms = new Set(state.buildings.filter((b) => b.kind === 'farm').map((b) => b.id));
    this.plants = [];
    for (let i = 0; i < state.tiles.length; i++) {
      const tile = state.tiles[i];
      const x = i % state.w;
      const y = (i - x) / state.w;
      const h = hash(x + 23, y + 61);
      const at = (dx: number, dz: number): { x: number; y: number; z: number } => ({ x: x + dx, z: y + dz, y: land.height(x + dx, y + dz) });
      const plant = (model: string, dx: number, dz: number, size: number, more: Partial<Plant> = {}): void => {
        const p = at(dx, dz);
        if (trodden(p.x, p.z) > 0.45) return;
        this.plants.push({ model, tile: i, h: hash(i, 3), yaw: hash(i, 9) * 6.283, size, ...p, ...more });
      };
      if (tile.terrain === 'water') {
        const coast = land.coast(x, y);
        if (coast > -2.4 && coast < -0.5 && h > 0.93) this.plants.push({ model: `seaRock${Math.floor(hash(i, 2) * 2)}`, tile: i, h, yaw: h * 60, size: 0.7 + hash(i, 5) * 0.7, x, z: y, y: Math.max(-0.55, land.height(x, y)) * 0.55 });
        continue;
      }
      const busy = tile.building !== null || taken.has(i);
      const dx = hash(i, 14) - 0.5;
      const dz = hash(i, 15) - 0.5;
      if (tile.terrain === 'sand') {
        if (busy) continue;
        const coast = land.coast(x + dx, y + dz);
        if (h > 0.8) plant('shells', dx, dz, 1.1);
        else if (h < 0.14 && coast < 0.9) plant('reeds', dx, dz, 1);
        continue;
      }
      if (this.lush > 0) {
        const n = busy ? Math.round(this.lush * 0.5) : this.lush;
        for (let k = 0; k < n; k++) {
          const gx = x + hash(i * 1.31, k * 7.7) - 0.5;
          const gz = y + hash(k * 3.3, i * 0.77) - 0.5;
          if (trodden(gx, gz) + hash(k, i) * 0.3 > 0.55) continue;
          if (busy && Math.max(Math.abs(gx - x), Math.abs(gz - y)) < 0.47 && tile.building !== null && !(wild && farms.has(tile.building))) continue;
          const u = clamp(Math.round((gx - land.origin) * 8 - 0.5), 0, land.size - 1);
          const v = clamp(Math.round((gz - land.origin) * 8 - 0.5), 0, land.size - 1);
          if (land.shape[(v * land.size + u) * 4 + 1] > 0.42) continue;
          tufts.push(gx, land.height(gx, gz) - 0.01, gz, hash(gx * 3.1, gz * 5.7));
        }
      }
      if (wild && !tile.node) this.overgrow(i, x, y, tile.building !== null && !farms.has(tile.building) ? 'walls' : busy ? 'yard' : 'open', plant);
      if (busy) continue;
      let woods = 0;
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if (state.tiles[(y + j) * state.w + x + k]?.node?.kind === 'tree') woods++;
      if (tile.node?.kind === 'tree') {
        if (h < 0.3) plant('fern', dx * 0.9, dz * 0.9 + 0.1, 1 + h, { tint: ink('#5f9c4a') });
        else if (h > 0.88) plant('mushrooms', 0.24, 0.3, 1);
      } else if (!tile.node) {
        if (woods >= 2 && h < 0.4) plant('fern', dx * 0.8, dz * 0.8, 0.9 + h, { tint: ink('#6aa84e') });
        else if (h > 0.62) {
          // Flowers come in drifts of the same colour.
          const kind = Math.floor(hash(Math.floor(x / 4), Math.floor(y / 4) + 9) * 6);
          plant(`flowers${kind}`, dx * 0.7, dz * 0.7, 0.9 + h * 0.3, { green: true });
          if (h > 0.84) plant(`flowers${(kind + 2) % 6}`, -dx * 0.8, -dz * 0.8, 1, { green: true });
        }
      }
    }
    this.stage.setMeadow(new Float32Array(tufts));
  }

  /** What comes up where people lived: ivy along the walls, a bush in the doorway, young trees in the street. */
  private overgrow(i: number, x: number, y: number, ground: 'walls' | 'yard' | 'open', plant: (model: string, dx: number, dz: number, size: number, more?: Partial<Plant>) => void): void {
    const h = hash(x + 71, y + 29);
    if (ground === 'walls') {
      // On the sides one sees, against the walls, and never on all of them.
      for (const [k, dx, dz] of [[0, 0, 0.46], [1, 0.46, 0], [2, -0.46, 0.1], [3, 0.1, -0.46]] as const) {
        const g = hash(i, 60 + k);
        if (g < 0.34) continue;
        const slide = (hash(i, 70 + k) - 0.5) * 0.4;
        plant('ivy', dx + (dx ? 0 : slide), dz + (dz ? 0 : slide), 0.8 + g * 0.65, { leaf: 2, yaw: Math.atan2(dx, dz) });
      }
      if (h > 0.6) plant('fern', 0.4, 0.44, 1.1, { tint: ink('#5f9c4a') });
      return;
    }
    const dx = (hash(i, 81) - 0.5) * 0.7;
    const dz = (hash(i, 82) - 0.5) * 0.7;
    const paved = this.town?.streets?.tiles.has(i) ?? false;
    if (ground === 'open' && !paved && h > 0.16) return;
    if (h < 0.2) {
      const v = Math.floor(h * 1000) % 3;
      const size = 0.34 + hash(i, 83) * 0.36;
      const yaw = h * 60;
      plant(`oakTrunk${v}`, dx, dz, size, { yaw });
      plant(`oak${v}`, dx, dz, size, { leaf: 0, green: true, yaw });
    } else if (h < 0.42) plant(`bush${h > 0.31 ? 1 : 0}`, dx, dz, 0.55 + h, { leaf: 2, green: true });
    else if (h < 0.62) plant('fern', dx, dz, 1 + h * 0.4, { tint: ink('#6aa84e') });
    else if (h < 0.86) plant(`flowers${Math.floor(hash(Math.floor(x / 3), Math.floor(y / 3)) * 6)}`, dx, dz, 1.1, { green: true });
  }

  /** What years without anyone do to a house: it leans, and now and then only its walls are left. */
  private aged(m: Affine, y: number, top: number, seed: number): { m: Affine; clip: number } {
    if (!this.wild) return { m, clip: 1e4 };
    const k = hash(seed * 91, 17);
    return { m: compose(m, compose(rotZ((hash(seed * 53, 5) - 0.5) * 0.12), rotX((hash(7, seed * 37) - 0.5) * 0.08))), clip: k < 0.42 ? y + top * (0.62 + k * 0.6) : 1e4 };
  }

  // ------------------------------------------------------- one frame

  set(state: GameState, camera: Camera, weather: Weather, t: number, dt: number): void {
    this.t = t;
    this.dt = dt;
    this.weather = weather;
    const alone = state.doom.fallen !== null;
    if (this.tiles !== state.tiles) {
      this.settle(state);
      this.hearth = alone ? 0 : 1;
    }
    this.hearth = lerp(this.hearth, alone ? 0 : 1, ease(0.7, dt));
    if (alone && this.hearth < 0.01) this.hearth = 0;
    const colony = localDaughter(state);
    const hamlet = colony?.local;
    const plots = colony && hamlet ? hamletPlots(state, colony) : null;
    const key = `${townKey(state, hamlet)}|${plots?.homes.length ?? 0}|${this.lush}|${state.tiles.length}|${this.wild}`;
    if (key !== this.key) {
      this.key = key;
      this.dress(state, hamlet, plots?.homes ?? []);
    }
    const { target, radius } = camera.view;
    const reach = radius + 2.5;
    this.inSight = (x, z, r = 0) => (x - target[0]) ** 2 + (z - target[2]) ** 2 < (reach + r) ** 2;
    this.frame = framing(camera.view.matrix, weather.sun);
    this.leafy = [OAK, BIRCHES, BUSHES].map((all) => [0, 1, 2].map((v) => {
      let c = all[0][v] as string;
      let sum = weather.season[0];
      for (let k = 1; k < 4; k++) {
        sum += weather.season[k];
        if (sum > 0) c = mix(c, all[k][v], weather.season[k] / sum);
      }
      return c;
    }));
    this.names = [];
    this.sleepers = [];
    this.hens = [];
    this.sheep = [];

    const byId = new Map<number, Building>();
    for (const b of state.buildings) byId.set(b.id, b);
    const front = (b: Building): number => this.fronts.get(b.id) ?? 0.8;
    this.folk.begin(t);
    this.folk.settlers(state, byId, front, weather.season[3], dt);
    this.folk.tracks.draw(this.stage, t);
    this.clouds(state, camera);
    this.nature(state);
    const inside = new Map<number, number>();
    for (const s of state.settlers) {
      const b = Folk.indoors(state, byId, s);
      if (b) inside.set(b.id, (inside.get(b.id) ?? 0) + 1);
    }
    for (const b of state.buildings) this.building(state, b, front(b), inside.get(b.id) ?? 0);
    for (const id of this.memories.keys()) if (!byId.has(id)) this.memories.delete(id);
    this.streets(state);
    if (!this.wild) this.stores(state);
    if (colony && hamlet && plots) this.hamlet(state, colony, hamlet, plots);
    if (!alone) this.travellers(state, colony);
    this.leaving(state);
    this.graves(state);
    this.beasts(state);
    this.air(state, camera);
    if (!state.town && !alone) for (const q of state.realm.quarters) this.name(q.x, q.y, q.name, 1.7);
    this.folk.end();
  }

  private name(x: number, z: number, text: string, up: number): void {
    this.names.push({ x, y: this.height(x, z) + up, z, text });
  }
  private height(x: number, z: number): number {
    return (this.land as Land).height(x, z);
  }
  private put(model: string, m: Affine, look?: Look): void {
    if (inFrame(this.frame, m[3], m[7], m[11])) this.stage.batch(model).add(m, look);
  }

  // ------------------------------------------------------- the unknown

  private clouds(state: GameState, camera: Camera): void {
    const { veil, stage, dt } = this;
    veil.tick(state, dt);
    if (veil.stale) {
      veil.paint(this.mist);
      stage.setVeil(state.w, state.h, this.mist);
    }
    const { eye, target } = camera.view;
    const [ax, ay, az] = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
    const tufts: Array<Tuft & { far: number }> = [];
    for (const b of veil.banks) {
      if (!this.inSight(b.x, b.z, 1)) continue;
      veil.tufts(b, (t) => void tufts.push({ ...t, far: t.x * ax + t.y * ay + t.z * az }));
      const left = b.going === null ? 1 : 1 - smoothstep(0, 1.4, b.going);
      if (left > 0.05 && veil.isEdge(b) && (!b.spare || b.near > 0.5)) stage.puff(b.h > 0.5 ? 1 : 0, b.x, b.y, b.z, b.size * 0.8, b.h * 6.283, b.h, left, 0.78);
    }
    // The nearest ones over the others.
    tufts.sort((p, q) => q.far - p.far);
    for (const t of tufts) stage.fluff(t.x, t.y, t.z, t.size, t.turn, t.seed, t.gone);
  }

  // ----------------------------------------------------------- nature

  private nature(state: GameState): void {
    const { folk, weather, dt, cleared, grown, leafy } = this;
    const winter = weather.season[3];
    for (let i = 0; i < state.tiles.length; i++) {
      const { node } = state.tiles[i];
      if (!node || cleared[i] < 0.35) {
        this.falling.delete(i);
        continue;
      }
      const p = this.places[i];
      const { x, y, z, h } = p;
      if (!this.inSight(x, z)) {
        if (node.kind === 'tree') grown[i] = node.amount >= 3 ? 1 : 0;
        continue;
      }
      const appear = smoothstep(0, 0.45, cleared[i]);
      const strike = folk.struck.get(i);
      if (node.kind === 'tree') {
        const stands = node.amount >= 3;
        if (!stands && grown[i] >= 0.6 && !this.falling.has(i)) {
          this.falling.set(i, 0);
          folk.noises.push({ din: 'fell', x, y, z, force: 1 });
        }
        if (stands) grown[i] = Math.min(1, grown[i] + dt * 0.35);
        const fall = this.falling.get(i);
        if (!stands && fall === undefined) grown[i] = 0;
        if (fall !== undefined) {
          const next = fall + dt / 1.5;
          if (next >= 1.6 || stands) {
            this.falling.delete(i);
            if (!stands) grown[i] = 0;
          } else this.falling.set(i, next);
        }
        const drop = fall === undefined ? 0 : fall;
        if (stands || drop > 0 || fall !== undefined) this.tree(p, i, grown[i] * appear * (0.92 + Math.min(node.amount, 6) * 0.013), drop, strike);
        if (!stands) {
          this.put('stump', placed(x, y, z, p.yaw, 0.95 * appear), { seed: h });
          this.put('sprout', placed(x + 0.12, y, z + 0.14, p.yaw, (0.5 + node.amount * 0.35) * (1 - winter * 0.6)), { a: ink(leafy[0][1]), seed: h });
        }
      } else if (node.kind === 'bush') {
        const v = h > 0.5 ? 1 : 0;
        const look: Look = { a: ink(leafy[2][Math.floor(h * 30) % 3]), seed: h, shake: strike !== undefined ? 0.02 : 0 };
        const leaves = 1 - smoothstep(0.35, 0.95, winter);
        const m = placed(x, y, z, p.yaw, p.size * 1.05 * appear);
        if (leaves > 0.03) this.put(`bush${v}`, m, { ...look, alpha: leaves });
        if (winter > 0.2) this.put('twigs', placed(x, y, z, p.yaw, p.size * 1.15 * appear), look);
        if (leaves > 0.4) for (let k = 0; k < Math.min(4, node.amount); k++) this.put(`berries${k}`, m, look);
      } else {
        this.put(`rock${Math.floor(h * 2.99)}`, placed(x, y - 0.02, z, p.yaw, (p.size + 0.12) * appear), { seed: h, shake: strike !== undefined && strike > 0.7 && strike < 0.82 ? 0.012 : 0 });
        if (strike !== undefined && strike > 0.72 && strike < 0.95) this.chips(x, y + 0.3, z, (strike - 0.72) / 0.23, '#e8e2d6', i);
      }
    }
    for (const p of this.plants) {
      if ((cleared[p.tile] ?? 1) < 0.5 || !this.inSight(p.x, p.z)) continue;
      let size = p.size;
      if (p.green) size *= 1 - smoothstep(0.2, 0.8, winter + weather.season[2] * 0.6 * (p.h > 0.4 ? 1 : 0));
      else if (p.model === 'fern' || p.model === 'ivy') size *= 1 - winter * (p.model === 'ivy' ? 0.2 : 0.45);
      else if (p.model === 'mushrooms') size *= clamp(weather.season[2] * 1.2 + 0.25 - winter, 0, 1);
      if (size > 0.08) this.put(p.model, placed(p.x, p.y, p.z, p.yaw, size), { a: p.leaf !== undefined ? ink(leafy[p.leaf][Math.floor(p.h * 3)]) : p.model === 'fern' ? ink(mix(leafy[0][1], '#4f8a48', 0.35)) : p.tint, seed: p.h });
    }
  }

  private tree(p: Place, i: number, size: number, drop: number, strike: number | undefined): void {
    const { weather, leafy } = this;
    const [spring, , , winter] = weather.season;
    const { x, y, z, h } = p;
    const hit = strike !== undefined && strike > 0.72 && strike < 0.86;
    const shake = hit ? 0.022 : 0;
    if (hit) this.chips(x, y + 0.28, z, (strike - 0.72) / 0.14, '#f0d3a2', i);
    const s = p.size * size * 1.05;
    let m = placed(x, y - 0.03, z, p.yaw, s, s * (0.94 + hash(i, 4) * 0.16));
    let alpha = 1;
    if (drop > 0) {
      // It leans, goes down faster and faster, bounces once, and is carried away.
      const f = Math.min(1, drop) ** 2.6;
      const bounce = drop > 1 ? Math.sin((drop - 1) * 9) * 0.05 * (1.6 - drop) : 0;
      m = compose(translation(x, y, z), compose(compose(rotY(0.8), rotX(f * 1.5 - bounce)), compose(rotY(-0.8), placed(0, 0, 0, p.yaw, s))));
      alpha = clamp((1.6 - drop) / 0.35, 0, 1);
      if (drop > 0.94 && drop < 1.12) for (let k = 0; k < 5; k++) this.stage.speck(0, x + 0.3 + k * 0.22, y + 0.12, z + 0.3 + k * 0.22, 0.2 + (drop - 0.9) * 1.4, [0.86, 0.8, 0.66], 0.35 * (1.12 - drop) * 5, 0, 1, k);
    }
    const look: Look = { seed: h, shake, alpha };
    if (h > 0.62) {
      const v = Math.floor(h * 100) % 2;
      this.put(`pineTrunk${v}`, m, look);
      this.put(`pine${v}`, m, { ...look, a: ink(PINES[Math.floor(h * 1000) % 3]) });
      return;
    }
    const birch = h < 0.17;
    const v = Math.floor(h * 1000) % (birch ? 2 : 3);
    const kind = birch ? 'birch' : 'oak';
    this.put(`${kind}Trunk${v}`, m, look);
    // Leaves fall tree by tree, and come back the same way.
    const bare = smoothstep(0.12 + hash(i, 6) * 0.45, 0.55 + hash(i, 6) * 0.45, winter);
    if (bare < 0.97) this.put(`${kind}${v}`, m, { ...look, a: ink(leafy[birch ? 1 : 0][Math.floor(h * 7000) % 3]), alpha: alpha * (1 - bare) });
    const bloom = spring * (hash(i, 8) < 0.42 ? 1 : 0);
    if (bloom > 0.25) this.put(`${kind}Bloom${v}`, m, { ...look, a: ink(hash(i, 12) > 0.45 ? '#ffc4dc' : '#fff4f6'), alpha: alpha * smoothstep(0.25, 0.9, bloom) });
  }

  private chips(x: number, y: number, z: number, f: number, colour: string, seed: number): void {
    const v = parseInt(colour.slice(1), 16);
    const c: Rgb = [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
    for (let k = 0; k < 6; k++) {
      const a = hash(k, seed) * 6.28;
      const r = 0.1 + f * (0.2 + hash(seed, k) * 0.25);
      this.stage.speck(2, x + Math.sin(a) * r + 0.12, y + f * 0.35 - f * f * 0.5, z + Math.cos(a) * r + 0.12, 0.032, c, 1 - f * 0.5, a + f * 9);
    }
  }

  // -------------------------------------------------------- buildings

  private memory(b: Building): Memory {
    let m = this.memories.get(b.id);
    if (!m) this.memories.set(b.id, (m = { lit: 0, built: b.progress >= 1, since: 9, progress: b.progress }));
    if (b.progress >= 1 && !m.built) m.since = 0;
    m.built = b.progress >= 1;
    m.since += this.dt;
    m.progress = m.built ? 1 : lerp(m.progress, b.progress, ease(5, this.dt));
    return m;
  }

  /** Floors, roof and the rest of a dwelling, from the rank of the place and a dice of its own. */
  private dwelling(b: Building, rank: number): { model: string; floors: number; plan: number; roof: string; upstairs: number; smokes: boolean } {
    const h = hash(b.x + 5, b.y + 9);
    const k = hash(b.y + 31, b.x + 12);
    const plan = Math.floor(h * 2.999);
    const floors = b.kind === 'hut' || rank < CITY ? 1 : rank === CITY ? 2 : rank === METROPOLIS ? (h < 0.5 ? 2 : 3) : h < 0.25 ? 2 : 3;
    const roof = rank < BOROUGH ? (k < 0.7 ? ROOF : ROOFS[3]) : k < 0.36 ? ROOF : ROOFS[Math.floor(((k - 0.36) / 0.64) * 3.999)];
    if (b.kind === 'hut') return rank < CITY ? { model: `hut${plan}`, floors: 1, plan, roof, upstairs: 0, smokes: false } : { model: `cottage${plan}`, floors: 1, plan, roof, upstairs: 0, smokes: false };
    return { model: `house${floors}_${plan}`, floors, plan, roof, upstairs: rank >= CITY && hash(b.x, b.y + 77) < 0.6 ? 1 : 0, smokes: rank >= METROPOLIS && k < 0.6 };
  }

  private building(state: GameState, b: Building, yaw: number, inside: number): void {
    const memory = this.memory(b);
    const { weather, t, stage } = this;
    const { dark } = weather;
    const built = b.progress >= 1;
    const x = b.x;
    const z = b.y;
    if (!this.inSight(x, z, 1)) return;
    const y = this.height(x, z);
    const seed = hash(b.id, 7);
    // What has just been finished settles with a little bounce.
    const pop = memory.since < 0.7 ? Math.sin((memory.since / 0.7) * Math.PI * 2) * 0.09 * (1 - memory.since / 0.7) : 0;
    const winter = weather.season[3];

    if (b.kind === 'farm') return this.farm(b, y, yaw, memory, winter);

    const home = this.dwelling(b, state.rank);
    const tier = state.known.includes('temple') ? 2 : state.known.includes('megaliths') ? 1 : 0;
    const work = isWorkshop(b.kind) ? b.kind : null;
    const model = work ? `place:${work}` : b.kind === 'campfire' ? 'campfire' : b.kind === 'granary' ? 'granary' : b.kind === 'shrine' ? `shrine${tier}` : b.kind === 'monument' ? (b.monument?.shape ?? 'statue') : home.model;
    const awake = b.kind === 'monument' || (work ? hash(b.id, Math.floor(state.time / DAY_LENGTH)) < 0.7 : home.upstairs > 0);
    const goal = built && dark > 0.3 && this.hearth > 0.5 && (inside > 0 || awake) ? (inside > 0 || b.kind === 'monument' ? 1 : 0.75) : 0;
    memory.lit = lerp(memory.lit, goal, ease(1.5, this.dt));
    const batch = stage.batch(model);
    const { top } = batch.mesh;
    let m = placed(x, y, z, yaw, 1 - pop * 0.5, 1 + pop);
    if (b.damaged) m = compose(m, rotZ(0.075));
    const pier = b.monument?.shape === 'pier';
    if (pier) m = placed(x, clamp(y - 0.12, 0, 0.16), z, yaw);
    const rising = !built && !b.damaged;
    const small = b.kind === 'campfire';
    const [paint, trim] = work === 'orchard' ? this.fruit() : work ? [PLACE_ROOFS[Math.floor(hash(b.id, 21) * PLACE_ROOFS.length)], ROOF] : [home.roof, SHUTTERS[Math.floor(hash(b.y, b.x + 40) * SHUTTERS.length)]];
    if (small && rising) m = placed(x, y, z, yaw, 0.25 + memory.progress * 0.75);
    const old = small || b.kind === 'shrine' || pier ? { m, clip: 1e4 } : this.aged(m, y, top, seed);
    m = old.m;
    batch.add(m, { a: ink(paint), b: ink(trim), lit: memory.lit, seed, clip: rising && !small ? y + top * (0.04 + 0.97 * memory.progress) : old.clip });
    if (!built && !small && !pier && !this.wild) {
      const high = clamp(top * 0.92, 0.6, 1.9) / 1.05;
      const wide = b.kind === 'hut' ? 1.06 : 1.24;
      this.put('scaffold', compose(placed(x, y, z, yaw), [wide, 0, 0, 0, 0, high * Math.min(1, 0.35 + memory.progress * 1.3), 0, 0, 0, 0, wide, 0]), { seed });
      this.put('materials', compose(placed(x, y, z, yaw), translation(-0.1, 0, 0.86)), { seed });
      if (hash(Math.floor(t * 1.2), b.id) > 0.5) this.smoke(x + 0.3, y + 0.15, z + 0.35, 0.12, seed, [0.85, 0.78, 0.66], 0.5);
    }

    const local = (p: readonly [number, number, number]): [number, number, number] => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
    if (memory.lit > 0.02) this.lantern(x + Math.sin(yaw) * 0.55, z + Math.cos(yaw) * 0.55, b.kind === 'monument' ? 2.3 : 1.7, 0.75 * memory.lit * dark);
    if (built && inside > 0) this.sleepers.push({ x: x + 0.15, y: y + top * 0.82, z, text: inside > 1 ? 'zz' : 'z', id: b.id });
    if (!built) return;

    const blaze = state.doom.calamity?.kind === 'blaze' && state.time < state.doom.calamity.until && hash(b.id, Math.floor(state.doom.calamity.started)) < 0.3 && b.kind !== 'campfire' && !pier;
    if (blaze) {
      this.fire(x + 0.1, y + top * 0.55, z + 0.1, 0.62, seed);
      this.fire(x - 0.25, y + top * 0.4, z + 0.3, 0.42, seed + 0.4);
      this.smoke(x, y + top, z, 0.4, seed, [0.22, 0.2, 0.2], 1);
    }
    if (work) this.life(work, b, yaw, local, seed);
    else if (b.kind === 'campfire') {
      if (state.known.includes('cooking')) this.put('cookpot', placed(x, y, z, yaw), { seed });
      if (b.fuel > 0) {
        this.fire(x, y + 0.03, z, 0.34, seed);
        this.smoke(x, y + 0.5, z, 0.17, seed, [0.8, 0.8, 0.82], 0.7);
      } else if (!this.wild) this.smoke(x, y + 0.15, z, 0.09, seed, [0.7, 0.7, 0.72], 0.35);
    } else if (b.kind === 'shrine') {
      for (const f of shrineFire(tier)) {
        const p = local(f.at);
        this.fire(p[0], p[1], p[2], f.size, seed + f.at[0]);
      }
      if (dark > 0.1) stage.glow(x, z, 2.6, [0.75, 0.72, 1], 0.3 * dark);
      // Something watches over the place: motes of light rise around it.
      for (let k = 0; k < 7; k++) {
        const f = (t * 0.13 + k / 7) % 1;
        const a = k * 2.4 + t * 0.25;
        stage.speck(3, x + Math.sin(a) * 0.62, y + 0.1 + f * 1.1, z + Math.cos(a) * 0.62, 0.028, [1, 0.88, 0.5], Math.sin(f * Math.PI) * (0.35 + dark * 0.65));
      }
    } else if (b.monument?.shape === 'forge') {
      const p = local(forgeFire);
      this.fire(p[0], p[1], p[2], 0.13, seed);
      const q = local(forgeFlue);
      this.smoke(q[0], q[1], q[2], 0.24, seed, [0.45, 0.43, 0.44], 1);
      if ((t * 0.7 + seed) % 1 < 0.25) for (let k = 0; k < 5; k++) stage.speck(3, p[0] + 0.12 + hash(k, 1) * 0.3 * ((t * 0.7 + seed) % 1) * 4, p[1] + 0.1 + hash(1, k) * 0.2, p[2] + 0.28, 0.02, [1, 0.7, 0.3], 1);
    } else if (pier) {
      this.moored(b, yaw, state);
    } else if (b.kind === 'house' || home.model.startsWith('cottage')) {
      if (winter > 0.4 || home.smokes) {
        const p = local(flue(home.floors, home.plan));
        this.smoke(p[0], p[1], p[2], 0.15, seed, [0.93, 0.93, 0.95], 0.8);
      }
    }
  }

  /** The leaves and the fruits of the orchard, as the season has them: pink, then green, then red. */
  private fruit(): readonly [string, string] {
    const [spring, , autumn, winter] = this.weather.season;
    const leaf = mix(mix('#7cbd4c', '#a8d86a', spring), mix('#7cbd4c', '#a89a72', winter), winter);
    return [mix(leaf, '#9cb04a', autumn), winter > 0.5 ? leaf : mix(mix('#b8d85a', '#ffc4dc', spring), '#e0364a', autumn)];
  }

  /** What stirs in a place of the village: its fire, its smoke, its beasts. */
  private life(kind: WorkshopKind, b: Building, yaw: number, local: (p: Vec3) => [number, number, number], seed: number): void {
    const { t, stage, weather } = this;
    const { fire, smoke, steam } = PLACE_LIFE[kind] ?? {};
    if (fire) {
      const p = local(fire.at);
      this.fire(p[0], p[1], p[2], fire.size, seed);
    }
    if (smoke) {
      const p = local(smoke);
      const dark = kind === 'foundry' || kind === 'potter';
      this.smoke(p[0], p[1], p[2], kind === 'smokehouse' ? 0.26 : 0.17, seed, dark ? [0.5, 0.48, 0.48] : [0.92, 0.92, 0.94], kind === 'smokehouse' ? 1 : 0.8);
    }
    if (steam) {
      const p = local(steam);
      for (let k = 0; k < (kind === 'baths' ? 4 : 1); k++) this.smoke(p[0] + Math.sin(k * 2.2) * 0.22 * (k ? 1 : 0), p[1], p[2] + Math.cos(k * 2.2) * 0.18 * (k ? 1 : 0), kind === 'baths' ? 0.11 : 0.08, seed + k * 0.23, [0.97, 0.98, 1], 0.6);
    }
    if (kind === 'pen' && !this.wild) {
      for (let k = 0; k < 3; k++) {
        const p = this.stroll(hash(b.id, k + 40), b.x, b.y, 0.26, 8 + k * 2.3);
        this.put('sheep', compose(placed(p.x, this.height(p.x, p.z) + p.moving * Math.abs(Math.sin(t * 7)) * 0.02, p.z, p.yaw, 0.95), rotX(p.moving ? 0 : 0.09 + Math.sin(t * 1.5 + k) * 0.05)), { seed: k * 0.4 });
      }
    } else if (kind === 'apiary') {
      const busy = (1 - weather.season[3]) * (1 - smoothstep(0.1, 0.4, weather.dark)) * (1 - weather.rain);
      if (busy > 0.05) {
        for (let k = 0; k < 14; k++) {
          const a = t * (0.9 + hash(k, 5) * 0.8) + k * 2.4;
          const r = 0.16 + hash(k, 9) * 0.42;
          stage.speck(3, b.x + Math.sin(a) * r, this.height(b.x, b.y) + 0.24 + Math.sin(a * 2.3 + k) * 0.13, b.y + Math.cos(a * 0.8) * r, 0.013, [1, 0.8, 0.2], busy * 0.95);
        }
      }
    } else if (kind === 'lookout' && weather.dark > 0.05) this.lantern(b.x, b.y, 2.4, 0.7 * weather.dark);
    else if ((kind === 'guesthouse' || kind === 'commons') && weather.dark > 0.05) this.lantern(b.x + Math.sin(yaw) * 0.7, b.y + Math.cos(yaw) * 0.7, 1.9, 0.8 * weather.dark);
  }

  private farm(b: Building, y: number, yaw: number, memory: Memory, winter: number): void {
    const { x, y: z } = b;
    const seed = hash(b.x + 1, b.y + 2);
    const kind = seed < 0.5 ? 'wheat' : seed < 0.76 ? 'cabbages' : 'pumpkins';
    const square = Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2);
    this.put('field', placed(x, y, z, square, 1, 0.3 + memory.progress * 0.7), { seed, alpha: b.progress >= 1 ? 1 : 0.35 + memory.progress * 0.65 });
    if (b.progress < 1 || this.wild) return;
    const growth = clamp(b.growth, 0, 1);
    const tall = lerp(0.12, 1, smoothstep(0, 0.85, growth)) * (1 - winter * 0.92);
    const ripe = smoothstep(0.6, 1, growth);
    if (tall > 0.09) {
      const leaf = kind === 'wheat' ? mix('#86bd4e', '#dcb648', ripe) : kind === 'cabbages' ? mix('#8cc866', '#a6d884', ripe) : '#6fae4c';
      const fruit = kind === 'wheat' ? mix('#a8cc62', '#f2c650', ripe) : mix('#a9c65a', '#f08a30', ripe);
      const wide = kind === 'wheat' ? 1 : 0.55 + tall * 0.45;
      this.put(kind, placed(x, y + 0.055, z, square, wide === 1 ? 1 : 0.96, tall), { a: ink(leaf), b: ink(fruit), seed });
    }
    if (hash(b.y, b.x + 8) > 0.6) this.put('scarecrow', placed(x + 0.36, y + 0.03, z - 0.36, 0.8, 1.05), { seed });
  }

  /** Flames, their light and their sparks. */
  private fire(x: number, y: number, z: number, size: number, seed: number): void {
    const { stage, t, weather, hearth: alive } = this;
    if (alive < 0.03) return;
    size *= Math.sqrt(alive);
    const flicker = 1 + Math.sin(t * 11 + seed * 40) * 0.06 + Math.sin(t * 17.3 + seed * 9) * 0.05;
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1 + seed * 5;
      const s = size * (k === 0 ? 1 : 0.72);
      stage.speck(5, x + Math.sin(a) * size * 0.28 * (k ? 1 : 0), y + s * 1.25, z + Math.cos(a) * size * 0.28 * (k ? 1 : 0), s, [1, 0.6, 0.2], 1, 0, 1.45 * flicker, (seed * 7 + k * 0.37) % 1);
    }
    const night = 0.32 + weather.dark * 1.5;
    stage.glow(x, z, size * 15 * flicker, FIRE, night * Math.min(1, size * 3.4) * flicker * alive);
    stage.speck(6, x, y + size, z, size * 3.4, [1, 0.5, 0.18], (0.05 + weather.dark * 0.14) * flicker);
    const sparks = size > 0.2 ? 9 : 3;
    for (let k = 0; k < sparks; k++) {
      const f = (t * (0.35 + hash(k, 2) * 0.3) + hash(k, seed * 100)) % 1;
      stage.speck(3, x + Math.sin(t * 1.3 + k * 2) * 0.12 * f + (hash(k, 4) - 0.5) * size, y + size + f * size * 5, z + Math.cos(t * 1.1 + k * 3) * 0.12 * f + (hash(4, k) - 0.5) * size, 0.014 + size * 0.018, [1, 0.62, 0.2], (1 - f) * 0.95);
    }
  }

  /** The light of a window or a lamp on the ground in front of it, for as long as someone lights them. */
  private lantern(x: number, z: number, radius: number, power: number): void {
    if (this.hearth > 0.02) this.stage.glow(x, z, radius, LANTERN, power * this.hearth);
  }

  private smoke(x: number, y: number, z: number, size: number, seed: number, colour: Rgb, alpha: number): void {
    alpha *= Math.max(this.hearth, this.wild ? 0 : 0.3);
    if (alpha < 0.02) return;
    const n = 7;
    for (let k = 0; k < n; k++) {
      const f = (this.t * 0.14 + seed + k / n) % 1;
      const drift = f * f;
      this.stage.speck(0, x + drift * 0.85 + Math.sin(f * 7 + seed * 20) * 0.05, y + f * (0.9 + size * 3), z + drift * 0.45, size * (0.45 + f * 1.7), colour, alpha * 0.5 * smoothstep(0, 0.12, f) * (1 - f) ** 1.3, f * 2 + k, 1, (seed + k * 0.31) % 1);
    }
  }

  // ------------------------------------------------------------- boats

  private boat(x: number, z: number, yaw: number, load: readonly [string, string] | null, stripe: string, seed: number, alpha = 1): void {
    const { t } = this;
    const sway = Math.sin(t * 1.1 + seed * 9);
    const m = compose(placed(x, 0.015 + Math.sin(t * 0.9 + seed * 5) * 0.012, z, yaw, 1.12), compose(rotZ(sway * 0.05), rotX(Math.sin(t * 0.8 + seed) * 0.03)));
    this.put('boat', m, { seed, alpha });
    this.put('sail', m, { a: ink(stripe), seed, alpha });
    if (load) this.put('load', compose(m, compose(translation(0, 0.03, -0.18), [0.8, 0, 0, 0, 0, 0.8, 0, 0, 0, 0, 0.8, 0])), { a: ink(load[0]), b: ink(load[1]), seed, alpha });
    for (let k = 0; k < 2; k++) {
      const f = (t * 0.3 + k / 2 + seed) % 1;
      this.stage.speck(8, x, 0.02, z, 0.3 + f * 0.45, [0.9, 0.97, 1], (1 - f) * 0.3 * alpha, 0, 1);
    }
  }
  private moored(b: Building, yaw: number, state: GameState): void {
    if (this.wild) return;
    const seed = hash(b.id, 3);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    // Alongside, on the free side of the planks; there none in winter's ice but the one, asleep.
    this.boat(b.x + s * 0.95 - c * 0.62, b.y + c * 0.95 + s * 0.62, yaw + 0.06, null, CLOTHS[b.id % CLOTHS.length], seed);
    if (state.rank >= BOROUGH) this.boat(b.x + s * 1.9 + c * 0.35, b.y + c * 1.9 - s * 0.35, yaw + 1.7, null, CLOTHS[(b.id + 1) % CLOTHS.length], seed + 0.4);
    if (this.weather.dark > 0.05) this.lantern(b.x + s * 1.4 - c * 0.2, b.y + c * 1.4 + s * 0.2, 2, 0.8 * this.weather.dark);
  }

  // ----------------------------------------------------------- streets

  private streets(state: GameState): void {
    const { town, stage, weather, t } = this;
    if (!town) return;
    const { dark } = weather;
    const { camp } = state;
    const lit = smoothstep(0.1, 0.6, dark) * this.hearth;
    const stone = town.wallKind === 'stone';
    for (const w of town.wall) {
      if (!this.inSight(w.x, w.y)) continue;
      const yaw = w.side === 'x' ? (w.y < camp.y ? Math.PI : 0) : w.x < camp.x ? -Math.PI / 2 : Math.PI / 2;
      const y = this.height(w.x, w.y);
      this.put(stone ? (w.gate ? 'wallGate' : 'wall') : w.gate ? 'palisadeGate' : 'palisade', placed(w.x, y, w.y, yaw), { seed: hash(w.x, w.y) });
      if (w.gate && lit > 0) this.lantern(w.x, w.y, 1.7, 0.7 * lit);
    }
    const flag = Math.atan2(-0.5, 0.86);
    town.towers.forEach((w, k) => {
      if (!this.inSight(w.x, w.y)) return;
      const y = this.height(w.x, w.y);
      if (stone) {
        this.put('wallTower', placed(w.x, y, w.y, 0.4 + k), { lit, seed: hash(w.x, w.y) });
        if (!this.wild) this.put('pennant', placed(w.x, y + 2.03, w.y, flag + Math.sin(t * 1.4 + k) * 0.18, 1.2), { a: ink(CLOTHS[k % 4]), seed: k * 0.23 });
      } else {
        this.put('palisade', placed(w.x, y + 0.1, w.y, 0.78, 0.5, 1.15), { seed: k });
        this.put('palisade', placed(w.x, y + 0.1, w.y, -0.78, 0.5, 1.15), { seed: k });
      }
    });
    for (const s of town.stalls) {
      if (!this.inSight(s.x, s.y)) continue;
      this.put(`stall${s.colour % 3}`, this.aged(placed(s.x, this.height(s.x, s.y), s.y, s.yaw, 1.25), 0, 1, hash(s.x, s.y)).m, { a: ink(CLOTHS[s.colour % 4]), seed: s.colour * 0.3 });
    }
    for (const l of town.lamps) {
      if (!this.inSight(l.x, l.y)) continue;
      const y = this.height(l.x, l.y);
      this.put('lamp', this.aged(placed(l.x, y, l.y, -0.78, 1.15), 0, 1, hash(l.y, l.x)).m, { seed: hash(l.x, l.y) });
      if (lit > 0) {
        const gx = l.x + lampLight[0] * 0.8;
        const gz = l.y + lampLight[0] * 0.8;
        this.lantern(gx, gz, 2.1, 0.95 * lit);
        stage.speck(6, gx, y + 0.53, gz, 0.42, [1, 0.62, 0.28], 0.2 * lit);
      }
    }
    for (const o of town.yards) if (this.inSight(o.x, o.y, 1)) this.yard(o, state.rank, lit);
    for (const o of town.outskirts) {
      if (!this.inSight(o.x, o.y, 1) || this.cleared[o.y * state.w + o.x] < 0.5) continue;
      const y = this.height(o.x, o.y);
      const model = o.kind === 'home' ? `farHome${Math.floor(o.seed * 2.99)}` : o.kind === 'tower' ? 'farTower' : o.kind === 'dome' ? 'farDome' : 'lighthouse';
      const roof = o.kind === 'dome' ? '#5aa39a' : o.kind === 'tower' ? '#5f7f99' : hash(o.x, o.y + 4) < 0.4 ? ROOF : ROOFS[Math.floor(hash(o.y, o.x) * 4)];
      const awake = hash(o.x + 7, o.y) < 0.75 ? lit : 0;
      this.put(model, placed(o.x, y, o.y, o.yaw), { a: ink(roof), lit: awake, seed: o.seed });
      if (awake > 0) this.lantern(o.x + Math.sin(o.yaw) * 0.6, o.y + Math.cos(o.yaw) * 0.6, 1.5, 0.5 * awake);
      if (o.kind === 'lighthouse' && lit > 0) {
        // Its beam goes round over the sea.
        stage.speck(6, o.x, y + 1.9, o.y, 1.1, [1, 0.85, 0.5], 0.45 * lit);
        const a = t * 0.6;
        for (let k = 1; k < 9; k++) stage.speck(6, o.x + Math.sin(a) * k * 0.7, y + 1.9 - k * 0.03, o.y + Math.cos(a) * k * 0.7, 0.35 + k * 0.17, [1, 0.88, 0.55], 0.13 * lit * (1 - k / 10));
      } else if (o.kind === 'home' && o.seed > 0.55) this.smoke(o.x + 0.12, y + 1.5, o.y - 0.1, 0.12, o.seed, [0.93, 0.93, 0.95], 0.6);
    }
  }

  /** A plot of the crowd: a house of the town, or a corner of its daily life. */
  private yard(o: Yard, rank: number, lit: number): void {
    const { x, y: z, yaw, seed } = o;
    const y = this.height(x, z);
    const { weather } = this;
    if (o.kind === 'home') {
      const h = hash(x + 5, z + 9);
      const floors = rank < CITY ? 1 : h < 0.45 ? 1 : h < 0.85 || rank === CITY ? 2 : 3;
      const plan = Math.floor(seed * 2.999);
      const model = floors === 1 && h < 0.25 ? `cottage${plan}` : `house${floors}_${plan}`;
      const awake = hash(z + 3, x) < 0.7 ? lit : 0;
      const old = this.aged(placed(x, y, z, yaw), y, 0.8 + floors * 0.45, seed);
      this.put(model, old.m, { a: ink(ROOFS[Math.floor(hash(z, x + 6) * 4)]), b: ink(SHUTTERS[Math.floor(hash(z, x + 40) * SHUTTERS.length)]), lit: awake, seed, clip: old.clip });
      if (awake > 0) this.lantern(x + Math.sin(yaw) * 0.55, z + Math.cos(yaw) * 0.55, 1.7, 0.6 * awake);
      if (weather.season[3] > 0.4 || seed > 0.6) {
        const f = flue(floors, plan);
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        this.smoke(x + f[0] * c + f[2] * s, y + f[1], z - f[0] * s + f[2] * c, 0.14, seed, [0.93, 0.93, 0.95], 0.75);
      }
      return;
    }
    if (o.kind === 'orchard') {
      // Two small fruit trees behind a fence.
      const { leafy } = this;
      const bare = smoothstep(0.2, 0.8, weather.season[3]);
      for (const s of [-1, 1]) {
        const v = s > 0 ? 0 : 1;
        const m = compose(placed(x, y, z, yaw), placed(s * 0.24, 0, s * 0.16, seed * 9 + s, 0.52));
        const look: Look = { seed: seed + s * 0.1 };
        this.put(`oakTrunk${v}`, m, look);
        if (bare < 0.97) this.put(`oak${v}`, m, { ...look, a: ink(leafy[0][v]), alpha: 1 - bare });
        if (weather.season[0] > 0.25) this.put(`oakBloom${v}`, m, { ...look, a: ink('#ffd3e4'), alpha: smoothstep(0.25, 0.9, weather.season[0]) });
      }
      for (const k of [0, 2]) this.put('fence', compose(placed(x, y, z, yaw + (k * Math.PI) / 2), translation(0, 0, 0.44)), { seed });
      return;
    }
    if (this.wild && o.kind === 'laundry') return;
    this.put(o.kind, placed(x, y, z, yaw + (seed - 0.5) * 0.4, o.kind === 'topiary' ? 1.25 : 1.1), { a: ink(CLOTHS[Math.floor(seed * 40) % 4]), b: ink(CLOTHS[Math.floor(seed * 90) % 4]), seed });
  }

  private stores(state: GameState): void {
    const { camp, stock } = state;
    const fire = state.buildings.find((b) => b.kind === 'campfire');
    // Beside the fire rather than in it.
    const near = !!fire && Math.hypot(fire.x - camp.x, fire.y - camp.y) < 0.8;
    const at = (dx: number, dz: number): [number, number] => (near ? [camp.x + dx * 2.1, camp.y + dz * 2.1] : [camp.x + dx, camp.y + dz]);
    const level = (n: number, step: number): number => clamp(Math.ceil(n / step) - 1, 0, 2);
    const lay = (model: string, spot: [number, number], yaw: number): void => this.put(model, placed(spot[0], this.height(...spot), spot[1], yaw, 1.05), { seed: hash(spot[0], 1) });
    if (stock.wood >= 1) lay(`woodpile${level(stock.wood, 9)}`, at(0.34, -0.3), 0.5);
    if (stock.stone >= 1) lay(`stonepile${level(stock.stone, 8)}`, at(-0.38, -0.12), 1.1);
    if (stock.food >= 1) lay(`foodpile${level(stock.food, 10)}`, at(0.08, 0.38), 0.8);
  }

  // ------------------------------------------------------- neighbours

  private hamlet(state: GameState, colony: Colony, at: { x: number; y: number }, plots: ReturnType<typeof hamletPlots>): void {
    const { weather, t, dt } = this;
    this.name(at.x, at.y, colony.name, 1.9);
    if (!this.inSight(at.x, at.y, 4)) return;
    const lit = smoothstep(0.1, 0.6, weather.dark) * this.hearth;
    const winter = weather.season[3];
    const stone = state.known.includes('masonry');
    const y = this.height(at.x, at.y);
    const seed = hash(colony.id, 6);
    this.put('campfire', placed(at.x, y, at.y, seed * 6, 0.85), { seed });
    this.fire(at.x, y + 0.02, at.y, 0.25, seed);
    this.smoke(at.x, y + 0.4, at.y, 0.13, seed, [0.8, 0.8, 0.82], 0.6);
    this.put(`trade:${colony.speciality}`, placed(at.x - 0.75, this.height(at.x - 0.75, at.y + 0.45), at.y + 0.45, 0.6), { seed });
    this.put('sign', placed(at.x + 0.8, this.height(at.x + 0.8, at.y + 0.7), at.y + 0.7, 0.4, 1.1), { seed });
    this.put('pennant', placed(at.x + 0.8, this.height(at.x + 0.8, at.y + 0.7) + 0.62, at.y + 0.7, -0.53 + Math.sin(t * 1.3) * 0.2, 0.9), { a: ink(CLOTHS[colony.id % 4]), seed });
    for (const p of plots.homes) {
      const h = this.height(p.x, p.y);
      const yaw = Math.abs(at.x - p.x) > Math.abs(at.y - p.y) ? heading(Math.sign(at.x - p.x), 0) : heading(0, Math.sign(at.y - p.y) || 1);
      const plan = Math.floor(hash(p.x + 5, p.y + 9) * 2.999);
      this.put(stone ? `house1_${plan}` : `hut${plan}`, placed(p.x, h, p.y, yaw), { a: ink(ROOFS[(plan + colony.id) % 4]), b: ink(SHUTTERS[plan]), lit, seed: hash(p.x, p.y) });
      if (lit > 0) this.lantern(p.x + Math.sin(yaw) * 0.55, p.y + Math.cos(yaw) * 0.55, 1.6, 0.7 * lit);
      if (stone && winter > 0.4) this.smoke(p.x, h + 1.3, p.y, 0.13, hash(p.x, p.y), [0.93, 0.93, 0.95], 0.7);
    }
    plots.fields.forEach((p, k) => {
      const growth = Math.min(1, ((state.time / 150 + hash(p.x, p.y) * 0.8 + k * 0.13) % 1) * 1.3);
      const b = { id: -1 - k, kind: 'farm', x: p.x, y: p.y, progress: 1, fuel: 0, growth } as Building;
      this.farm(b, this.height(p.x, p.y), 0, { lit: 0, built: true, since: 9, progress: 1 }, winter);
    });
    // By day they are out and about; at night everyone is home.
    if (weather.dark > 0.3 || this.hearth < 0.5) return;
    const n = Math.min(4, plots.homes.length, Math.floor(colony.pop / 4));
    for (let i = 0; i < n; i++) {
      const door = plots.homes[(i * 3 + 1) % plots.homes.length];
      const swing = Math.sin(t * (0.16 + i * 0.023) + i * 1.9);
      const f = clamp(swing * 0.9 + 0.5, 0, 1);
      const side = (i % 2 ? 1 : -1) * 0.5;
      this.folk.extra(
        9500 + colony.id * 16 + i,
        at.x + side + (door.x - at.x) * 0.66 * f,
        at.y - side + (door.y - at.y) * 0.66 * f,
        { skin: Math.floor(hash(colony.id + i, 5) * 4), hair: Math.floor(hash(colony.id + i, 9) * 6), tunic: Math.floor(hash(colony.id + i, 13) * 8) },
        { winter, hat: i === 0 ? 'straw' : null },
        dt,
      );
    }
  }

  private travellers(state: GameState, colony: Colony | null | undefined): void {
    const c = caravanAt(state);
    if (!colony || !c) {
      this.caravan = null;
      return;
    }
    const { dt } = this;
    const load = LOADS[c.back ? colony.speciality : 'out'];
    const now = (this.caravan ??= { x: c.x, z: c.y, yaw: 0.8, roll: 0 });
    const dx = c.x - now.x;
    const dz = c.y - now.z;
    const gone = Math.hypot(dx, dz);
    if (gone > 0.0008) {
      let turn = Math.atan2(dx, dz) - now.yaw;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      now.yaw += turn * ease(5, dt);
    }
    now.x = c.x;
    now.z = c.y;
    now.roll += gone / 0.15;
    if (!this.inSight(c.x, c.y)) return;
    if (c.boat && this.land && this.land.coast(c.x, c.y) < 0.35) {
      this.boat(c.x, c.y, now.yaw, load, CLOTHS[colony.id % 4], 0.3);
      return;
    }
    const s = Math.sin(now.yaw);
    const k = Math.cos(now.yaw);
    this.folk.extra(9400 + colony.id, c.x + s * 0.42, c.y + k * 0.42, { skin: 1, hair: 0, tunic: colony.id % 8 }, { winter: this.weather.season[3], hat: 'straw', face: now.yaw }, dt);
    const cx = c.x - s * 0.2;
    const cz = c.y - k * 0.2;
    const slope = Math.atan2(this.height(cx + s * 0.3, cz + k * 0.3) - this.height(cx - s * 0.3, cz - k * 0.3), 0.6);
    const m = compose(placed(cx, this.height(cx, cz) - 0.01, cz, now.yaw, 1), rotX(-slope));
    this.put('cart', m);
    for (const side of [-1, 1]) this.put('wheel', compose(m, compose(translation(side * 0.2, 0.15, -0.1), rotX(now.roll))));
    this.put('load', compose(m, translation(0, 0.21, -0.1)), { a: ink(load[0]), b: ink(load[1]) });
  }

  /** Where someone who has walked `d` tiles of a farewell stands. */
  private along(f: Farewell, d: number): [number, number] {
    const { pts, cum } = f;
    if (pts.length < 4) return [pts[0], pts[1]];
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const k = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return [pts[i * 2 - 2] + (pts[i * 2] - pts[i * 2 - 2]) * k, pts[i * 2 - 1] + (pts[i * 2 + 1] - pts[i * 2 - 1]) * k];
  }

  private leaving(state: GameState): void {
    const { dt } = this;
    this.farewells.forEach((f, n) => {
      f.t += dt;
      if (f.t >= f.nextHeart && f.t < f.end) {
        f.nextHeart = f.t + 1.6 + Math.random() * 1.4;
        this.hearts(state.camp.x + (Math.random() - 0.5) * 7, state.camp.y + (Math.random() - 0.5) * 7, 1 + Math.floor(Math.random() * 2));
      }
      f.walkers.forEach((look, i) => {
        // Until their turn comes they wait in line behind the first steps of the way.
        const d = f.length > 0 ? f.t * f.speed - i * FILE_GAP : 0;
        const left = f.length > 0 ? f.length - d : (f.end - f.t) * 0.5;
        if (left <= 0) return;
        let [x, z] = this.along(f, d);
        if (f.length <= 0) {
          x += 0.7 + (i % 3) * 0.45;
          z += 0.4 + Math.floor(i / 3) * 0.5 - (i % 3) * 0.2;
        }
        this.folk.extra(9000 + i * 3 + n * 31, x, z, look, { bundle: true, alpha: Math.min(1, f.t / 0.6, left / 0.8), winter: this.weather.season[3] }, dt);
      });
      if (f.boat) {
        // It comes alongside as they near the shore, and sails off once the last one is aboard.
        const gone = Math.max(0, f.t - f.end);
        const alpha = Math.min(1, (f.t - (f.end - 6)) / 1.5, (SAIL_AWAY - gone) / 1.5);
        const far = gone * gone * 0.16 + gone * 0.25;
        if (alpha > 0) this.boat(f.boat.x + f.boat.dx * far, f.boat.y + f.boat.dy * far, heading(f.boat.dx, f.boat.dy), LOADS.out, '#e4572e', 0.7, alpha);
      }
    });
    if (this.farewells.length > 0) this.farewells = this.farewells.filter((f) => f.t < f.end + (f.boat ? SAIL_AWAY : 0));
  }

  /** Those who joined the ancestors rest around the sanctuary, or the camp should it ever be gone. */
  private graves(state: GameState): void {
    const at = state.buildings.find((b) => b.kind === 'shrine' && b.progress >= 1) ?? state.camp;
    state.ancestors.slice(-STONE_SPOTS.length).forEach((a, i) => {
      const x = at.x + STONE_SPOTS[i][0];
      const z = at.y + STONE_SPOTS[i][1];
      this.put('memorial', placed(x, this.height(x, z), z, 0.78 + (hash(i, 3) - 0.5) * 0.5, 1.15), { a: ink(['#e4572e', '#6f9fe0', '#9ad05a', '#f3bd4a', '#c58ce0', '#5fd0c6', '#f59ab8', '#c8a07a'][a.tunic % 8]), seed: hash(i, 9) });
    });
  }

  // ------------------------------------------------------------ beasts

  /** Wanders around a spot, going and stopping; nothing to remember. */
  private stroll(seed: number, x: number, z: number, reach: number, beat: number): { x: number; z: number; yaw: number; moving: number; f: number } {
    const at = this.t / beat + seed * 37;
    const k = Math.floor(at);
    const f = at - k;
    const spot = (n: number): [number, number] => [x + (hash(n, seed * 91) - 0.5) * 2 * reach, z + (hash(seed * 57, n) - 0.5) * 2 * reach];
    const [ax, az] = spot(k);
    const [bx, bz] = spot(k + 1);
    const g = smoothstep(0, 0.42, f);
    return { x: lerp(ax, bx, g), z: lerp(az, bz, g), yaw: Math.atan2(bx - ax, bz - az), moving: f < 0.42 ? 1 : 0, f };
  }

  private beasts(state: GameState): void {
    const { t, weather, stage } = this;
    const day = 1 - smoothstep(0.15, 0.5, weather.dark);
    const tame = state.known.includes('husbandry') || state.rank >= HAMLET;
    if (tame && day > 0.05 && !this.wild) {
      let hens = 0;
      for (const b of state.buildings) {
        if (b.progress < 1 || (b.kind !== 'hut' && b.kind !== 'house' && b.kind !== 'granary')) continue;
        const h = hash(b.x + 90, b.y + 14);
        if (h > 0.42 || hens > 16) continue;
        const yaw = this.fronts.get(b.id) ?? 0;
        const n = h < 0.15 ? 3 : 2;
        for (let k = 0; k < n; k++) {
          hens++;
          const p = this.stroll(h + k * 0.31, b.x + Math.sin(yaw) * 0.95, b.y + Math.cos(yaw) * 0.95, 0.34, 3.4 + k);
          if (!this.inSight(p.x, p.z)) continue;
          this.hens.push(p);
          const peck = !p.moving && Math.sin(t * 2 + k * 3 + h * 50) > 0 ? Math.max(0, Math.sin(t * 9 + k)) * 0.75 : 0;
          this.put(`chicken${(k + Math.floor(h * 20)) % 3}`, compose(placed(p.x, this.height(p.x, p.z) + p.moving * Math.abs(Math.sin(t * 14)) * 0.015, p.z, p.yaw, 1.05), rotX(peck)), { alpha: day });
        }
      }
    }
    if (state.known.includes('husbandry')) {
      // A few sheep graze on free grass beside the fields.
      let flock = 0;
      for (const b of state.buildings) {
        if (b.kind !== 'farm' || flock >= 9 || hash(b.x, b.y + 60) > 0.55) continue;
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
          const tile = state.tiles[(b.y + dy) * state.w + b.x + dx];
          if (!tile || tile.terrain !== 'grass' || tile.building !== null || tile.node) continue;
          for (let k = 0; k < 2; k++) {
            flock++;
            const p = this.stroll(hash(b.id, k), b.x + dx, b.y + dy, 0.36, 9 + k * 2);
            if (!this.inSight(p.x, p.z)) continue;
            this.sheep.push(p);
            this.put('sheep', compose(placed(p.x, this.height(p.x, p.z) + p.moving * Math.abs(Math.sin(t * 7)) * 0.02, p.z, p.yaw, 1.1), rotX(p.moving ? 0 : 0.09 + Math.sin(t * 1.5 + k) * 0.05)), { seed: k * 0.4 });
          }
          break;
        }
      }
    }
    const [spring, summer, , winter] = weather.season;
    const warm = (spring + summer) * day * (1 - weather.rain);
    let shown = 0;
    for (const p of this.plants) {
      if (!p.model.startsWith('flowers') || (this.cleared[p.tile] ?? 0) < 1 || !this.inSight(p.x, p.z)) continue;
      if (p.h > 0.82 && warm > 0.3 && shown < 26) {
        shown++;
        const a = t * (0.5 + p.h * 0.3) + p.h * 30;
        const x = p.x + Math.sin(a) * 0.4 + Math.sin(a * 2.7) * 0.12;
        const z = p.z + Math.cos(a * 0.8) * 0.4;
        const m = placed(x, p.y + 0.32 + Math.sin(a * 1.9) * 0.12, z, a, 1.35);
        const flap = 0.35 + Math.abs(Math.sin(t * 13 + p.h * 40)) * 1.05;
        const look: Look = { a: ink(['#ffd84f', '#ff9a5c', '#ffffff', '#8fc7ff'][Math.floor(p.h * 1000) % 4]) };
        this.put('flutter', compose(m, rotZ(flap)), look);
        this.put('flutter', compose(m, compose(rotY(Math.PI), rotZ(flap))), look);
      } else if (p.h < (this.wild ? 0.14 : 0.05) && winter < 0.5) {
        const r = this.stroll(p.h * 13, p.x, p.z, 0.55, 5);
        const hop = r.moving ? Math.abs(Math.sin(r.f * 40)) * 0.075 : 0;
        if (this.land && this.land.coast(r.x, r.z) > 0.6) this.put('rabbit', compose(placed(r.x, this.height(r.x, r.z) + hop, r.z, r.yaw, 1.25), rotX(r.moving ? (hop - 0.035) * -5 : 0)));
      }
    }
    if (day > 0.05 && weather.rain < 0.6) {
      for (let k = 0; k < 7; k++) {
        const a = t * (0.075 + k * 0.006) + k * 1.9;
        const r = 9 + (k % 3) * 4.5 + Math.sin(t * 0.11 + k) * 2.5;
        const cx = state.w / 2 + Math.sin(k * 2.3) * 8;
        const cz = state.h / 2 + Math.cos(k * 1.7) * 8;
        const x = cx + Math.sin(a) * r;
        const z = cz + Math.cos(a) * r;
        if (!this.inSight(x, z)) continue;
        const m = compose(placed(x, 3.1 + Math.sin(t * 0.4 + k) * 0.5, z, a + Math.PI / 2, 1.5), rotZ(-0.25));
        const glide = Math.sin(t * 0.35 + k * 2) > 0.1 ? 0.12 + Math.sin(t) * 0.05 : Math.sin(t * 8 + k) * 0.62;
        this.put('gull', m, { alpha: day });
        this.put('gullWing', compose(m, rotZ(glide)), { alpha: day });
        this.put('gullWing', compose(m, compose(rotY(Math.PI), rotZ(glide))), { alpha: day });
      }
    }
    // Fireflies, on warm nights.
    const glowing = (spring * 0.5 + summer) * weather.dark * (1 - weather.rain);
    if (glowing > 0.1) {
      let lit = 0;
      for (const p of this.plants) {
        if (lit > 60 || p.h < 0.45 || p.model === 'shells' || p.model.startsWith('sea') || !this.inSight(p.x, p.z) || (this.cleared[p.tile] ?? 0) < 1) continue;
        lit++;
        const a = t * 0.4 + p.h * 40;
        const blink = Math.max(0, Math.sin(t * 1.6 + p.h * 90));
        stage.speck(3, p.x + Math.sin(a) * 0.5, p.y + 0.3 + Math.sin(a * 1.7) * 0.2, p.z + Math.cos(a * 1.2) * 0.5, 0.05, [0.85, 1, 0.35], blink * glowing);
      }
    }
  }

  // -------------------------------------------------------- in the air

  private air(state: GameState, camera: Camera): void {
    const { stage, weather, t } = this;
    const [spring, , autumn, winter] = weather.season;
    const { target, radius } = camera.view;
    const span = Math.min(26, radius * 1.5);
    const wrap = (v: number, middle: number): number => middle + (((v - middle) % span) + span * 1.5) % span - span / 2;
    if (weather.rain > 0.03) {
      const n = Math.round(620 * weather.rain);
      for (let k = 0; k < n; k++) {
        const f = (t * (1.5 + hash(k, 3) * 0.5) + hash(k, 1)) % 1;
        const x = wrap(hash(k, 5) * span, target[0]) + (1 - f) * -0.9;
        const z = wrap(hash(5, k) * span, target[2]) + (1 - f) * -0.5;
        stage.speck(4, x, target[1] + (1 - f) * 7, z, 0.011, [0.86, 0.93, 1], 0.42, 0.12, 24);
        if (k % 4 === 0) {
          const g = (t * 1.7 + hash(k, 9)) % 1;
          const rx = wrap(hash(k, 15) * span + Math.floor(t * 1.7 + hash(k, 9)) * 3.7, target[0]);
          const rz = wrap(hash(15, k) * span + Math.floor(t * 1.7 + hash(k, 9)) * 5.3, target[2]);
          stage.speck(8, rx, Math.max(0.02, this.height(rx, rz)) + 0.03, rz, 0.03 + g * 0.1, [0.9, 0.96, 1], (1 - g) * 0.5, 0, 0.5);
        }
      }
    }
    const flakes = Math.round(330 * smoothstep(0.35, 0.9, winter) * (1 + weather.frost * 0.6));
    for (let k = 0; k < flakes; k++) {
      const f = (t * (0.055 + hash(k, 3) * 0.05) + hash(k, 1)) % 1;
      const x = wrap(hash(k, 5) * span + Math.sin(t * 0.6 + k) * 0.35 + t * 0.35, target[0]);
      const z = wrap(hash(5, k) * span + Math.cos(t * 0.5 + k) * 0.35 + t * 0.2, target[2]);
      stage.speck(1, x, target[1] + (1 - f) * 7, z, 0.022 + hash(k, 8) * 0.026, [1, 1, 1], 0.9 * smoothstep(0, 0.1, f) * smoothstep(1, 0.94, f));
    }
    const petals = Math.round(46 * Math.max(spring * 0.8, autumn) * (1 - weather.rain));
    for (let k = 0; k < petals; k++) {
      const f = (t * (0.05 + hash(k, 3) * 0.035) + hash(k, 1)) % 1;
      const x = wrap(hash(k, 5) * span + Math.sin(t * 0.9 + k) * 0.6 + t * 0.55, target[0]);
      const z = wrap(hash(5, k) * span + Math.cos(t * 0.7 + k) * 0.5 + t * 0.3, target[2]);
      const c: Rgb = spring > autumn ? (k % 3 ? [1, 0.77, 0.87] : [1, 0.97, 0.98]) : ([[0.92, 0.5, 0.16], [0.82, 0.3, 0.16], [0.95, 0.74, 0.22]] as const)[k % 3];
      stage.speck(2, x, target[1] + (1 - f) * 3.6, z, spring > autumn ? 0.05 : 0.07, c, 0.95 * smoothstep(0, 0.1, f) * smoothstep(1, 0.92, f), t * (1 + hash(k, 2)) + k, 1);
    }
    const h = state.happening;
    if (h?.kind === 'rainbow') {
      const age = state.time - h.started;
      const alpha = Math.min(1, age / 4, (h.until - state.time) / 6) * (1 - weather.dark);
      if (alpha > 0) stage.speck(9, state.camp.x - 3, 0, state.camp.y - 3, 9.5, [1, 1, 1], 0.5 * alpha);
    }
    // Fish leap where the shoal is, and rings spread around the lines of those who fish.
    for (const s of state.settlers) {
      if (s.task.kind !== 'gather' || s.task.source !== 'fish' || s.task.phase !== 'work') continue;
      const d = this.folk.drawn.get(s.id);
      if (!d) continue;
      const yaw = Math.atan2(s.task.tx - s.x, s.task.ty - s.y);
      const x = d.x + Math.sin(yaw) * TALL * 1.5;
      const z = d.z + Math.cos(yaw) * TALL * 1.5;
      for (let k = 0; k < 2; k++) {
        const f = (t * 0.45 + k / 2 + hash(s.id, 4)) % 1;
        stage.speck(8, x, 0.025, z, 0.06 + f * 0.22, [1, 1, 1], (1 - f) * 0.7);
      }
      stage.speck(1, x, 0.05 + Math.sin(t * 3) * 0.012, z, 0.028, [1, 0.3, 0.2], 1);
    }
  }

  /** A soft ring on the ground around someone. */
  halo(x: number, y: number, z: number, size: number, dark: number): void {
    this.stage.speck(7, x, y + 0.035, z, size, [1, 0.86, 0.42], 0.85 + dark * 0.15, 0, 1);
  }
}

/** The way from a building on the shore to the water next to it: where a pier points. */
function waterSide(state: GameState, b: Building): number {
  // Towards the viewer first: a pier that runs behind its own crates would hardly be seen.
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
    const x = b.x + dx;
    const y = b.y + dy;
    if (x < 0 || y < 0 || x >= state.w || y >= state.h) continue;
    if (state.tiles[y * state.w + x].terrain === 'water') return heading(dx, dy);
  }
  return heading(1, 0);
}
