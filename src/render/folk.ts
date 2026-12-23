import { ADULT_AGE, BUILDINGS } from '../sim/sim';
import type { Building, GameState, Settler, Task, ThingId, Tile, WorkKind, WorkshopKind } from '../sim/types';
import { WAY, type GearId } from './assets/gear';
import type { Hat, Held, Tool } from './assets/people';
import { HAND, HIP, NECK, SHIN, SHOULDER, THIGH } from './assets/people';
import { DANCE_BEAT, type Din } from '../audio/scape';
import { AT_PLACE, blowAt, doingOf, making, type Doing, type Gesture, type Pose } from './doings';
import { cadence, gaitOf, hipOn, running, stepAt, type Gait, type Leg } from './gait';
import { ink, type Look } from './engine/gl';
import { clamp, compose, ease, hash, lerp, placed, rotX, rotY, rotZ, smoothstep, translation, type Affine } from './engine/math';
import { sandy, type Land } from './land';
import { pulse } from './noises';
import type { Shelf } from './studio';
import { Tracks } from './tracks';

/**
 * The people, as they are seen. The simulation moves them from tile to tile;
 * here they keep to their side of a lane, walk around houses and trees, stand
 * beside what they work on, turn their heads and swing their arms. Nothing
 * here ever goes back to the simulation.
 */

export const SKIN = ['#ffd9b8', '#f3c29b', '#d9a074', '#a8744f'] as const;
export const HAIR = ['#5a3a22', '#2e2a28', '#c98a3a', '#e8c66a', '#a14a2a', '#8d8d99'] as const;
export const TUNIC = ['#e4572e', '#4f86c6', '#76b041', '#e8a93a', '#a56cc1', '#3fb8af', '#e77fa1', '#8a6f4d'] as const;
const WHITE_HAIR = '#f1f1ee';

/** Height of a grown-up, in tiles. */
export const TALL = 0.56;

/** What each trade wears on its head. */
export const HATS: Partial<Record<WorkKind, Hat>> = { forage: 'wreath', wood: 'felt', stone: 'helmet', farm: 'straw', fish: 'bucket', build: 'helmet', shrine: 'hood' };

/** What a thing looks like in someone's hands. */
const IN_HAND: Record<ThingId, Held> = {
  shells: 'shells', crown: 'flowers', doll: 'doll', whistle: 'stick', flute: 'stick', blade: 'blade', basket: 'weave', soup: 'bowl', coat: 'cloth', boots: 'cloth',
  painted: 'slab', notches: 'stick', jar: 'jar', honey: 'jar', bread: 'bowl', cart: 'cart', letter: 'slab',
};
type Life = Extract<Task, { kind: 'life' }>;
interface Spot extends Doing {
  x: number;
  z: number;
  face: number | null;
  /** So near someone else on purpose that they are not to be pushed apart. */
  close?: boolean;
  /** Still on the way: this spot moves with them, being on it is not having arrived. */
  going?: boolean;
}

export interface Person {
  id: number;
  x: number;
  /** Height of the ground under the feet. */
  y: number;
  z: number;
  yaw: number;
  size: number;
  child: boolean;
  /** How far a child has grown, from 0 to 1. */
  grown: number;
  look: Settler['look'];
  elder: boolean;
  pose: Pose;
  gesture: Gesture | null;
  held: Held | null;
  /** Angle of the stride, how much of a walk it is, and how much of a run. */
  stride: number;
  pace: number;
  run: number;
  /** Leaning into a bend, to the right. */
  bank: number;
  tool: Tool | null;
  /** One of the tools they make, when that is what they are at. */
  gear: GearId | null;
  hat: Hat | null;
  scarf: boolean;
  carrying: 'food' | 'wood' | 'stone' | null;
  bundle: boolean;
  talking: boolean;
  sad: boolean;
  sick: boolean;
  cold: boolean;
  /** Head bowed: someone is mourned. */
  bowed: boolean;
  alpha: number;
}

interface Body {
  x: number;
  z: number;
  yaw: number;
  stride: number;
  pace: number;
  run: number;
  bank: number;
  /** The foot that has just come down flat: 1, -1, or 0 for none. */
  fell: number;
  /** What the body was doing, since when, how it was held just before, and how it is held now. */
  doing: string;
  since: number;
  before: Joints | null;
  joints: Joints | null;
  /** What their hands were last heard doing, and which stroke it was. */
  din: string;
  stroke: number;
  seen: number;
}

/**
 * How a body is held, in one row so that one way melts into the next: hips
 * (height, to the right), trunk (lean, turn, tilt), head (nod, turn), arms
 * (right, left, away from the body), legs (thigh, knee and foot of each), then
 * how far off the ground, how much the whole leans, and how much it lies down.
 */
type Joints = number[];
const FLAT = Math.PI / 2;
/** Seconds to go from one way of holding oneself to another; lying down takes longer. */
const MELT = 0.32;
const LIE_DOWN = 0.75;
/** What rests on the shoulder on the way there, a hand on the handle. */
const SHOULDERED: ReadonlySet<Tool> = new Set(['hammer', 'axe', 'pick', 'hoe', 'rod']);

/** How a tool rises slowly and falls at once: 1 is up, 0 is on the wood. */
const blow = (t: number): number => (t < 0.62 ? smoothstep(0, 0.55, t) : 1 - smoothstep(0.62, 0.74, t));

const spread = (id: number): number => hash(id, 17);

/** How high the arm is that keeps a tool on the shoulder. */
const RESTED = 1.05;
/** A tool in the hand, its handle over the shoulder and its head behind, clear of the ears. */
const rested = (right: Affine, raised: number, out: number): Affine =>
  compose(right, compose(translation(HAND[0], HAND[1], HAND[2]), compose(compose(rotZ(-out), rotX(raised)), compose(rotZ(-0.42), rotX(-0.85)))));

export class Folk {
  private readonly bodies = new Map<number, Body>();
  private t = 0;
  /** Tiles someone is striking right now, and how far the blow is: what stands there trembles. */
  readonly struck = new Map<number, number>();
  /** Every step and every blow of this frame, where it was struck. */
  readonly noises: Array<{ din: Din; x: number; y: number; z: number; force: number }> = [];
  /** Tiles where the ground is stone. */
  street: ReadonlySet<number> = new Set();
  /** What their feet leave behind. */
  readonly tracks = new Tracks();
  /** Where each settler was drawn, for the pointer and for what floats above heads. */
  readonly drawn = new Map<number, { x: number; y: number; z: number; tall: number; yaw: number }>();

  constructor(
    private readonly stage: Shelf,
    private land: Land,
  ) {}

  settle(land: Land): void {
    this.land = land;
    this.bodies.clear();
    this.tracks.clear();
  }

  begin(t: number): void {
    this.t = t;
    this.struck.clear();
    this.drawn.clear();
    this.noises.length = 0;
  }
  /** Forgets those who have not been seen for a while. */
  end(): void {
    for (const [id, b] of this.bodies) if (this.t - b.seen > 2) this.bodies.delete(id);
  }

  /** Eases someone towards where they should stand; `face` is where to look once arrived. */
  private body(id: number, x: number, z: number, face: number | null, size: number, gait: Gait, dt: number, rate = 9): Body {
    let b = this.bodies.get(id);
    if (!b) this.bodies.set(id, (b = { x, z, yaw: face ?? hash(id, 5) * 6.28, stride: hash(id, 7) * 6.28, pace: 0, run: 0, bank: 0, fell: 0, doing: '', since: 0, before: null, joints: null, din: '', stroke: 0, seen: this.t }));
    if (Math.hypot(x - b.x, z - b.z) > 3.5) {
      b.x = x;
      b.z = z;
    }
    const f = ease(rate, dt);
    const dx = (x - b.x) * f;
    const dz = (z - b.z) * f;
    b.x += dx;
    b.z += dz;
    const gone = Math.hypot(dx, dz);
    const speed = dt > 0 ? gone / dt : 0;
    b.pace += (clamp(speed / 0.6, 0, 1) - b.pace) * ease(10, dt);
    b.run += (running(speed / size) - b.run) * ease(6, dt);
    const was = b.stride;
    b.stride = (b.stride + cadence(speed / size, gait) * dt * Math.PI * 2) % (Math.PI * 2);
    // A quarter of a turn after it landed, a foot lies flat right under its hip.
    b.fell = b.pace < 0.3 ? 0 : was < FLAT && b.stride >= FLAT ? 1 : was < FLAT + Math.PI && b.stride >= FLAT + Math.PI ? -1 : 0;
    let bend = 0;
    const towards = speed > 0.12 ? Math.atan2(dx, dz) : face;
    if (towards !== null) {
      let turn = towards - b.yaw;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      turn *= ease(speed > 0.12 ? 11 : 6, dt);
      b.yaw += turn;
      if (dt > 0) bend = clamp((turn / dt) * 0.035, -0.16, 0.16) * b.pace;
    }
    b.bank += (bend - b.bank) * ease(8, dt);
    b.seen = this.t;
    return b;
  }

  // ----------------------------------------------------- where they stand

  /** What the town has put on tiles the rules know nothing of, and how far around it one walks. */
  solid: ReadonlyMap<number, number> = new Map();
  private readonly obstacles: Array<{ x: number; y: number; r: number; own: boolean }> = [];

  /** What cannot be walked through around a point. */
  private around(state: GameState, byId: ReadonlyMap<number, Building>, x: number, y: number, own: number): void {
    this.obstacles.length = 0;
    const cx = Math.round(x);
    const cy = Math.round(y);
    for (let j = cy - 1; j <= cy + 1; j++) {
      for (let i = cx - 1; i <= cx + 1; i++) {
        if (i < 0 || j < 0 || i >= state.w || j >= state.h) continue;
        const k = j * state.w + i;
        const tile = state.tiles[k] as Tile;
        let r = 0;
        if (tile.building !== null) {
          const b = byId.get(tile.building);
          if (!b || b.kind === 'farm' || b.monument?.shape === 'garden') continue;
          r = b.kind === 'campfire' ? 0.5 : b.kind === 'hut' ? 0.66 : 0.74;
        } else if (tile.node) r = tile.node.kind === 'tree' ? 0.34 : 0.44;
        else r = this.solid.get(k) ?? 0;
        if (r > 0) this.obstacles.push({ x: i, y: j, r, own: k === own });
      }
    }
  }

  // ------------------------------------------------------ with each other

  private readonly who = new Map<number, Settler>();
  /** Who sits where around the fire: nobody changes seats because someone else joins. */
  private readonly seats = new Map<number, number>();

  /** The way from one to the other, the same seen from both sides, even when they stand on the same tile. */
  private static towards(a: Settler, b: Settler): number {
    if (Math.hypot(b.x - a.x, b.y - a.y) > 0.3) return Math.atan2(b.x - a.x, b.y - a.y);
    return hash(Math.min(a.id, b.id), Math.max(a.id, b.id)) * 6.28 + (a.id < b.id ? 0 : Math.PI);
  }

  /** Facing someone, at arm's length: halfway between the two when both are at it, else beside wherever the other is. */
  private facing(s: Settler, o: Settler, gap: number, together: boolean): { x: number; z: number; face: number } {
    const at = together ? undefined : this.bodies.get(o.id);
    const a = at && Math.hypot(at.x - s.x, at.z - s.y) > 0.3 ? Math.atan2(at.x - s.x, at.z - s.y) : Folk.towards(s, o);
    const x = at ? at.x - Math.sin(a) * gap : (s.x + o.x) / 2;
    const z = at ? at.z - Math.cos(a) * gap : (s.y + o.y) / 2;
    return { x: x - Math.sin(a) * gap, z: z - Math.cos(a) * gap, face: a };
  }

  /** Where the sea is from here, or null inland. */
  private static seaward(state: GameState, x: number, y: number): number | null {
    let sx = 0;
    let sy = 0;
    for (let j = -3; j <= 3; j++) {
      for (let i = -3; i <= 3; i++) {
        const tx = Math.round(x) + i;
        const ty = Math.round(y) + j;
        const d = i * i + j * j;
        if (!d || (tx >= 0 && ty >= 0 && tx < state.w && ty < state.h && state.tiles[ty * state.w + tx].terrain !== 'water')) continue;
        sx += i / d;
        sy += j / d;
      }
    }
    return Math.hypot(sx, sy) < 0.4 ? null : Math.atan2(sx, sy);
  }

  /** The finished building someone stands at the door of, or in the middle of. */
  private static at(state: GameState, byId: ReadonlyMap<number, Building>, x: number, y: number): Building | undefined {
    const id = state.tiles[Math.round(y) * state.w + Math.round(x)]?.building;
    const b = id == null ? undefined : byId.get(id);
    return b && b.progress >= 1 ? b : undefined;
  }

  /** At work in a place of the village: where exactly one stands there, or in front of it. */
  private posted(state: GameState, byId: ReadonlyMap<number, Building>, s: Settler, doing: Doing, front: (b: Building) => number): Spot {
    const b = doing.at && Folk.at(state, byId, s.x, s.y);
    if (!b || !doing.at || AT_PLACE[b.kind as WorkshopKind] !== doing) return { ...this.beside(state, byId, s, front), ...doing };
    const yaw = front(b);
    const [x, , z] = doing.at;
    return { ...doing, x: b.x + Math.cos(yaw) * x + Math.sin(yaw) * z, z: b.y - Math.sin(yaw) * x + Math.cos(yaw) * z, face: yaw + (doing.turn ?? 0) };
  }

  /** How far above the ground one is there: up the ladder of the tower, or in the vat. */
  private static raised(state: GameState, byId: ReadonlyMap<number, Building>, x: number, z: number): number {
    const b = Folk.at(state, byId, x, z);
    const at = b && AT_PLACE[b.kind as WorkshopKind]?.at;
    if (!b || !at || at[1] < 0.05) return 0;
    const d = Math.hypot(x - b.x, z - b.y);
    return at[1] * (b.kind === 'lookout' ? smoothstep(0.66, 0.26, d) : smoothstep(0.52, 0.34, d));
  }

  /** Beside what stands on the tile where they went: a tree, a door, a row of the field, or the open ground. */
  private beside(state: GameState, byId: ReadonlyMap<number, Building>, s: Settler, front: (b: Building) => number): { x: number; z: number; face: number | null } {
    const side = spread(s.id);
    const x = Math.round(s.x);
    const y = Math.round(s.y);
    const tile = state.tiles[y * state.w + x];
    const b = tile?.building != null ? byId.get(tile.building) : undefined;
    if (b && b.kind !== 'farm') {
      const a = front(b) + ((s.id % 5) - 2) * 0.42 + (side - 0.5) * 0.2;
      const r = b.kind === 'campfire' ? 0.62 : 0.84;
      return { x: x + Math.sin(a) * r, z: y + Math.cos(a) * r, face: a + Math.PI };
    }
    if (b) return { x: x + (Math.floor(side * 4) - 1.5) * 0.18, z: y + (hash(s.id, 6) - 0.5) * 0.6, face: side * 6.28 };
    if (tile?.node) {
      const a = side * 1.9 - 0.15;
      const r = tile.node.kind === 'tree' ? 0.42 : 0.52;
      return { x: x + Math.sin(a) * r, z: y + Math.cos(a) * r, face: a + Math.PI };
    }
    return { x: s.x + (side - 0.5) * 0.5, z: s.y + (hash(s.id, 2) - 0.5) * 0.5, face: Folk.seaward(state, s.x, s.y) };
  }

  /** The seats around the fire: two on each of its three logs, then the ground behind them. */
  private seat(id: number, fire: { x: number; y: number }, front: number): { x: number; z: number; face: number; pose: Pose } {
    let k = this.seats.get(id);
    if (k === undefined) {
      const taken = new Set(this.seats.values());
      k = 0;
      while (taken.has(k)) k++;
      this.seats.set(id, k);
    }
    const ring = k < 6 ? 0 : k < 16 ? 1 : 2;
    const a = front + (ring === 0 ? [0.5, 2.5, 4.5][k >> 1] + ((k & 1) - 0.5) * 0.36 : ring === 1 ? ((k - 6) * Math.PI) / 5 + 0.2 : ((k - 16) * Math.PI) / 7 + 0.45);
    const r = [0.56, 0.98, 1.32][ring];
    return { x: fire.x + Math.sin(a) * r, z: fire.y + Math.cos(a) * r, face: a + Math.PI, pose: ring === 0 ? 'sit' : 'ground' };
  }

  /** The evening by the fire: one tells or sings, the others listen, and on great days everyone dances. */
  private evening(state: GameState, s: Settler, fire: Building, front: number): Spot {
    const seat = this.seat(s.id, fire, front);
    const v = state.vigil;
    if (!v) return seat;
    if (v.kind === 'dance') {
      if (s.elder) return { ...seat, gesture: 'clap' };
      const n = Math.max(6, this.seats.size);
      const a = ((this.seats.get(s.id) as number) / n) * Math.PI * 2 + this.t * 0.45;
      const r = n > 12 && s.id % 2 ? 1.3 : 1.02;
      return { x: fire.x + Math.sin(a) * r, z: fire.y + Math.cos(a) * r, face: a + Math.PI / 2, pose: 'stand', gesture: 'dance' };
    }
    if (v.kind === 'tale' || v.kind === 'song') {
      if (v.who !== s.id) return { ...seat, ...(v.kind === 'song' ? { gesture: 'sway' as const } : {}) };
      const a = front + 1.5;
      return { x: fire.x + Math.sin(a) * 0.66, z: fire.y + Math.cos(a) * 0.66, face: a + Math.PI, pose: 'stand', gesture: v.kind === 'tale' ? 'tell' : 'sing' };
    }
    return seat;
  }

  /** What someone does with their own time, as it is seen. Null when it looks like nothing in particular. */
  private pastime(state: GameState, byId: ReadonlyMap<number, Building>, s: Settler, task: Life, fire: Building | undefined, front: (b: Building) => number): Spot | null {
    const o = task.other === undefined ? undefined : this.who.get(task.other);
    switch (task.act) {
      case 'chat': {
        if (!o) return null;
        const both = o.task.kind === 'life' && o.task.act === 'chat' && o.task.other === s.id;
        const embrace = task.mood === 'makeup' && task.timer < 3;
        const fond = task.mood === 'tender' || task.mood === 'couple' || task.mood === 'makeup';
        const spot = this.facing(s, o, embrace ? 0.115 : fond ? 0.17 : task.mood === 'quarrel' ? 0.25 : 0.22, both);
        return { ...spot, pose: 'stand', close: fond, ...(embrace ? { gesture: 'hug' as const } : task.mood === 'quarrel' ? { gesture: 'angry' as const } : {}) };
      }
      case 'gift':
      case 'care':
        return o ? { ...this.facing(s, o, 0.2, false), pose: 'stand', gesture: 'offer', held: task.act === 'care' ? 'bowl' : IN_HAND[task.thing ?? 'crown'], close: true } : null;
      case 'craft':
        return { ...this.beside(state, byId, s, front), pose: 'ground', gesture: 'craft', held: IN_HAND[task.thing ?? 'crown'] };
      case 'tend':
        return this.posted(state, byId, s, doingOf(task.chore ?? 'water'), front);
      case 'make':
        return { ...this.beside(state, byId, s, front), ...making(task.tool ?? 'basket') };
      case 'study': {
        // They look, crouch to try something, stand up again and think.
        const trying = (this.t * 0.09 + spread(s.id)) % 1 < 0.45;
        return { ...this.beside(state, byId, s, front), pose: trying ? 'kneel' : 'stand', gesture: trying ? 'touch' : 'think' };
      }
      case 'walk': {
        // Side by side on the grass, looking the same way.
        const face = Folk.seaward(state, task.x, task.y) ?? 0.8;
        const k = o && s.id > o.id ? 0.13 : -0.13;
        return { x: task.x + Math.cos(face) * k, z: task.y - Math.sin(face) * k, face, pose: 'ground', close: true };
      }
      case 'muse': {
        const at = this.beside(state, byId, s, front);
        return { ...at, face: Folk.seaward(state, s.x, s.y) ?? at.face, pose: s.id % 2 ? 'ground' : 'stand', ...(s.dream === 'singer' ? { gesture: 'sway' as const } : {}) };
      }
      case 'visit':
        return { ...this.beside(state, byId, s, front), pose: 'stand', gesture: 'offer', held: 'flowers' };
      case 'watch':
        return o ? { ...this.facing(s, o, 0.26, false), pose: 'stand' } : null;
      case 'play':
        return { x: s.x + (spread(s.id) - 0.5) * 0.4, z: s.y + (hash(s.id, 2) - 0.5) * 0.4, face: o ? Folk.towards(s, o) : null, pose: 'stand', gesture: 'glee' };
      case 'vigil':
        return fire ? this.evening(state, s, fire, front(fire)) : null;
    }
  }

  private spotOf(state: GameState, byId: ReadonlyMap<number, Building>, s: Settler, fire: Building | undefined, front: (b: Building) => number): Spot {
    const { task } = s;
    const side = spread(s.id);
    if (s.path.length === 0) {
      if (task.kind === 'life' && task.phase === 'do') {
        const spot = this.pastime(state, byId, s, task, fire, front);
        if (spot) return spot;
      }
      if (task.kind === 'gather' && task.phase === 'work') {
        if (task.source === 'fish') {
          const yaw = Math.atan2(task.tx - s.x, task.ty - s.y);
          const reach = task.tx === s.x && task.ty === s.y ? 0 : 0.22;
          return { x: s.x + Math.sin(yaw) * reach + Math.cos(yaw) * (side - 0.5) * 0.6, z: s.y + Math.cos(yaw) * reach - Math.sin(yaw) * (side - 0.5) * 0.6, face: yaw, pose: 'fish' };
        }
        if (task.source === 'farm') {
          const row = (Math.floor(side * 4) - 1.5) * 0.18;
          return { x: task.tx + row, z: task.ty + Math.sin(this.t * 0.25 + s.id) * 0.3, face: Math.cos(this.t * 0.25 + s.id) > 0 ? 0 : Math.PI, pose: 'swing' };
        }
        // On the side of the viewer, so that the work shows.
        const a = side * 1.9 - 0.15;
        const r = task.source === 'tree' ? 0.36 : 0.45;
        return { x: task.tx + Math.sin(a) * r, z: task.ty + Math.cos(a) * r, face: a + Math.PI, pose: task.source === 'bush' ? 'reach' : 'swing' };
      }
      if (task.kind === 'build' && task.phase === 'work') {
        const b = byId.get(task.buildingId);
        if (b) {
          const flat = b.kind === 'farm' || b.kind === 'campfire';
          const a = front(b) + ((s.id % 5) - 2) * 0.55 + (side - 0.5) * 0.2;
          const r = flat ? 0.6 : 0.82;
          return { x: b.x + Math.sin(a) * r, z: b.y + Math.cos(a) * r, face: a + Math.PI, pose: 'swing' };
        }
      }
      if (fire && Math.hypot(s.x - fire.x, s.y - fire.y) < 2.6) {
        if (task.kind === 'eat' && task.phase === 'eat') {
          return { ...this.seat(s.id, fire, front(fire)), gesture: 'eat' };
        }
        if (task.kind === 'sleep' && task.phase === 'sleep') {
          const a = s.id * 2.4;
          const r = 0.95 + side * 0.25;
          return { x: fire.x + Math.sin(a) * r, z: fire.y + Math.cos(a) * r, face: a + 1.4, pose: 'lie' };
        }
      }
      if (task.kind === 'sleep' && task.phase === 'sleep') return { x: s.x + (side - 0.5) * 0.5, z: s.y + (hash(s.id, 2) - 0.5) * 0.5, face: s.id * 2.4, pose: 'lie' };
    }
    // On the way, or idle: on their own side of the lane, around whatever stands there.
    const next = s.path.length > 0 ? s.path[0] : -1;
    let dx = 0;
    let dy = 0;
    if (next >= 0) {
      const nx = next % state.w;
      dx = nx - s.x;
      dy = (next - nx) / state.w - s.y;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
    }
    const last = s.path.length > 0 ? (s.path[s.path.length - 1] as number) : Math.round(s.y) * state.w + Math.round(s.x);
    this.around(state, byId, s.x, s.y, last);
    const lane = next >= 0 ? 0.1 + side * 0.12 : 0;
    let x = s.x + dy * lane + (next < 0 ? (side - 0.5) * 0.5 : 0);
    let z = s.y - dx * lane + (next < 0 ? (hash(s.id, 2) - 0.5) * 0.5 : 0);
    for (const o of this.obstacles) {
      const ox = s.x - o.x;
      const oy = s.y - o.y;
      const d = Math.hypot(ox, oy);
      if (o.own || next < 0) {
        // This is where they are going: up to the door, not through the wall.
        const door = state.tiles[o.y * state.w + o.x].building;
        const b = door === null ? undefined : byId.get(door);
        const a = b ? front(b) + (side - 0.5) * 0.5 : side * 1.9;
        const k = smoothstep(1.15, 0.35, d);
        x = lerp(x, o.x + Math.sin(a) * o.r, k);
        z = lerp(z, o.y + Math.cos(a) * o.r, k);
        continue;
      }
      const along = ox * dx + oy * dy;
      const across = ox * dy - oy * dx;
      const reach = o.r + 0.55;
      if (Math.abs(along) > reach || Math.abs(across) > o.r) continue;
      const wide = o.r * (0.5 + 0.5 * Math.cos((along / reach) * Math.PI));
      const now = across + lane;
      if (now < wide) {
        x += dy * (wide - now);
        z -= dx * (wide - now);
      }
    }
    return { x, z, face: null, pose: 'stand', going: next >= 0, ...(task.kind === 'life' && task.act === 'play' ? { gesture: 'glee' as const } : {}) };
  }

  private toolOf(s: Settler): Tool | null {
    if (s.task.kind === 'build') return 'hammer';
    if (s.task.kind === 'life' && s.task.chore) return doingOf(s.task.chore).tool ?? null;
    if (s.task.kind !== 'gather' || s.task.phase === 'return') return s.elder ? 'cane' : null;
    switch (s.task.source) {
      case 'tree':
        return 'axe';
      case 'rock':
        return 'pick';
      case 'farm':
        return 'hoe';
      case 'fish':
        return 'rod';
      default:
        return 'basket';
    }
  }

  private static gearOf(s: Settler): GearId | null {
    if (s.task.kind !== 'life') return null;
    if (s.task.act === 'make') return s.task.phase === 'do' && s.task.tool ? (making(s.task.tool).gear ?? null) : null;
    return s.task.chore ? (doingOf(s.task.chore).gear ?? null) : null;
  }

  /** True when a settler is inside, asleep under a roof. */
  static indoors(state: GameState, byId: ReadonlyMap<number, Building>, s: Settler): Building | null {
    if (s.task.kind !== 'sleep' || s.task.phase !== 'sleep') return null;
    const id = state.tiles[Math.round(s.y) * state.w + Math.round(s.x)]?.building;
    const b = id === null || id === undefined ? undefined : byId.get(id);
    return b && b.progress >= 1 && BUILDINGS[b.kind].housing > 0 ? b : null;
  }

  settlers(state: GameState, byId: ReadonlyMap<number, Building>, front: (b: Building) => number, winter: number, dt: number): void {
    const fire = state.buildings.find((b) => b.kind === 'campfire');
    const out: Array<{ s: Settler; spot: Spot }> = [];
    this.who.clear();
    for (const s of state.settlers) this.who.set(s.id, s);
    for (const id of this.seats.keys()) {
      const task = this.who.get(id)?.task;
      if (!task || !((task.kind === 'eat' && task.phase === 'eat') || (task.kind === 'life' && task.act === 'vigil' && task.phase === 'do'))) this.seats.delete(id);
    }
    for (const s of state.settlers) if (!Folk.indoors(state, byId, s)) out.push({ s, spot: this.spotOf(state, byId, s, fire, front) });
    // Nobody stands on anybody's toes.
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i].spot;
        const b = out[j].spot;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        const room = a.pose === 'lie' || b.pose === 'lie' ? 0.42 : a.close && b.close ? 0.16 : 0.27;
        if (d >= room) continue;
        const push = (room - d) / 2;
        const turn = d > 0.01 ? Math.atan2(dx, dz) : out[i].s.id * 2.4;
        a.x -= Math.sin(turn) * push;
        a.z -= Math.cos(turn) * push;
        b.x += Math.sin(turn) * push;
        b.z += Math.cos(turn) * push;
      }
    }
    for (const { s, spot } of out) {
      const child = s.age < ADULT_AGE;
      // A ladder is climbed one rung at a time.
      const was = this.bodies.get(s.id);
      const climbing = was !== undefined && Folk.at(state, byId, was.x, was.z)?.kind === 'lookout' && Math.hypot(spot.x - was.x, spot.z - was.z) < 1.5;
      // They grow day after day, until they stop looking up at everyone.
      const grown = clamp(s.age / ADULT_AGE, 0, 1);
      const size = TALL * (child ? lerp(0.5, 0.88, grown) : 0.95 + hash(s.id, 8) * 0.1);
      const sad = s.mood < 35;
      const gait = gaitOf({ seed: hash(s.id, 11), child, elder: s.elder, low: sad || s.sick > 0, laden: !!s.carrying, glee: spot.gesture === 'glee' });
      const b = this.body(s.id, spot.x, spot.z, spot.face, size, gait, dt, climbing ? 2.2 : 9);
      const there = !spot.going && Math.hypot(spot.x - b.x, spot.z - b.z) < 0.09;
      const pose: Pose = !there && b.pace > 0.3 ? 'walk' : spot.pose;
      const y = Math.max(0.02, this.land.height(b.x, b.z)) + Folk.raised(state, byId, b.x, b.z);
      if (b.fell) this.press(state, b, y, size, winter, pose === 'walk');
      const craft = child ? null : s.craft;
      if ((pose === 'swing' || pose === 'reach') && s.task.kind === 'gather') this.struck.set(s.task.ty * state.w + s.task.tx, pose === 'swing' ? blowAt(this.t, s.id) : 0.2);
      this.drawn.set(s.id, { x: b.x, y, z: b.z, tall: size * (pose === 'lie' ? 0.35 : pose === 'ground' || pose === 'kneel' ? 0.8 : 1), yaw: b.yaw });
      const [tool, gear] = [this.toolOf(s), Folk.gearOf(s)];
      this.strike(s.id, b, y, child ? 0.55 : 1, pose === 'walk' ? (spot.gesture === 'glee' ? { pose, gesture: 'glee' } : null) : { pose, gesture: spot.gesture, held: spot.held, tool: tool ?? undefined, gear: gear ?? undefined });
      this.person({
        id: s.id,
        x: b.x,
        y,
        z: b.z,
        yaw: b.yaw,
        size,
        child,
        grown,
        look: s.look,
        elder: s.elder,
        pose,
        gesture: spot.gesture ?? null,
        held: pose === 'walk' ? (s.task.kind === 'life' && s.task.act === 'gift' && s.task.thing ? IN_HAND[s.task.thing] : null) : (spot.held ?? null),
        stride: b.stride,
        pace: b.pace,
        run: b.run,
        bank: b.bank,
        tool,
        gear,
        hat: craft ? (HATS[craft] ?? null) : winter > 0.5 ? 'cap' : null,
        scarf: s.sick > 0 || winter > 0.55,
        carrying: s.carrying?.res ?? null,
        bundle: false,
        talking: !!s.say,
        sad,
        sick: s.sick > 0,
        cold: s.cold,
        bowed: state.mourning > state.time || (s.task.kind === 'life' && s.task.act === 'visit' && s.task.phase === 'do'),
        alpha: 1,
      });
    }
  }

  /** Is heard when the tool lands, or when the hand turns back. */
  private strike(id: number, b: Body, y: number, force: number, how: Doing | null): void {
    const beat = how && pulse(id, how, this.t);
    if (!beat) {
      b.din = '';
      return;
    }
    if (b.din === beat.din && b.stroke !== beat.turn) this.noises.push({ din: beat.din, x: b.x, y, z: b.z, force });
    b.din = beat.din;
    b.stroke = beat.turn;
  }

  /** The mark of the foot that has just come down, where the ground takes one. */
  private press(state: GameState, b: Body, y: number, size: number, winter: number, walks: boolean): void {
    const at = Math.round(b.z) * state.w + Math.round(b.x);
    const tile = state.tiles[at];
    const ground = winter > 0.5 ? 'snow' : sandy(this.land, b.x, b.z) > 0.6 ? 'sand' : 'grass';
    if (walks) this.noises.push({ din: this.street.has(at) ? 'street' : ground, x: b.x, y, z: b.z, force: (0.5 + b.run * 0.5) * (size / TALL) });
    if (tile && tile.building !== null) return;
    const side = b.fell * 0.055 * size;
    this.tracks.press({ x: b.x + Math.cos(b.yaw) * side, y, z: b.z - Math.sin(b.yaw) * side, yaw: b.yaw + b.fell * 0.12, size, ground, force: b.run, born: this.t });
  }

  /** Someone who only passes by: a pioneer leaving, a neighbour of the hamlet, whoever pulls the cart. */
  extra(id: number, x: number, z: number, look: Settler['look'], options: { bundle?: boolean; alpha?: number; winter?: number; hat?: Hat | null; face?: number | null }, dt: number): Body {
    const size = TALL * (0.95 + hash(id, 8) * 0.1);
    const b = this.body(id, x, z, options.face ?? null, size, gaitOf({ seed: hash(id, 11), child: false, elder: false, low: false, laden: false, glee: false }), dt, 14);
    const winter = options.winter ?? 0;
    this.person({
      id,
      x: b.x,
      y: Math.max(0.02, this.land.height(b.x, b.z)),
      z: b.z,
      yaw: b.yaw,
      size,
      child: false,
      grown: 1,
      look,
      elder: false,
      pose: b.pace > 0.15 ? 'walk' : 'stand',
      gesture: null,
      held: null,
      stride: b.stride,
      pace: b.pace,
      run: b.run,
      bank: b.bank,
      tool: null,
      gear: null,
      hat: options.hat ?? (winter > 0.5 ? 'cap' : null),
      scarf: winter > 0.55,
      carrying: null,
      bundle: options.bundle ?? false,
      talking: false,
      sad: false,
      sick: false,
      cold: false,
      bowed: false,
      alpha: options.alpha ?? 1,
    });
    return b;
  }

  // ------------------------------------------------------- how they move

  person(p: Person): void {
    const { stage, t } = this;
    const seed = hash(p.id, 11);
    const cloth: Look = { a: ink(TUNIC[p.look.tunic % TUNIC.length]), b: ink(SKIN[p.look.skin % SKIN.length]), alpha: p.alpha, seed, snow: 0.5, firm: true };
    const hairy: Look = { ...cloth, a: ink(p.elder ? WHITE_HAIR : HAIR[p.look.hair % HAIR.length]) };
    const walk = p.pose === 'walk' ? p.pace : 0;
    const step = stepAt(p.stride, gaitOf({ seed, child: p.child, elder: p.elder, low: p.sad || p.sick, laden: !!p.carrying, glee: p.gesture === 'glee' }), walk, p.run);
    const breath = Math.sin(t * 2.1 + seed * 20);
    const beat = blowAt(t, p.id);
    const up = blow(beat);
    const shiver = p.cold ? Math.sin(t * 38 + p.id) * 0.012 : 0;

    let base = placed(p.x + shiver, p.y, p.z, p.yaw, p.size);
    let hip = step.hip;
    let { lean, legs, arms, twist } = step;
    let out = 0.2;
    let nod = breath * 0.015 + step.bow;
    let look = Math.sin(t * 0.35 + seed * 40) * 0.35 * (1 - walk * 0.8);
    const eating = p.gesture === 'eat' && !p.talking;
    let hop = 0;
    let roll = 0;
    const one = p.tool === 'hammer' || p.gear === 'wedge' || p.gear === 'adze' || p.gear === 'sickle';
    if (p.pose === 'swing' && (p.tool || p.gear)) {
      const digs = p.tool === 'hoe' || p.tool === 'pick' || p.gear === 'digger' || p.gear === 'pick' || p.gear === 'sickle' || p.gear === 'winnow';
      const top = one ? 2.3 : p.gear === 'winnow' ? 2.2 : 2.75;
      const low = digs ? 0.65 : 1.05;
      const a = lerp(low, top, up);
      arms = one ? [a, 0.7] : [a, a - 0.12];
      out = one ? 0.12 : -0.18;
      lean = lerp(0.34, -0.08, up);
      // The weight goes onto the front foot with the blow.
      legs = [[0.34 - up * 0.12, 0.34 - up * 0.2, 0], [-0.3, 0.12 + up * 0.12, -0.2]];
      hip = hipOn(...legs);
      look = 0;
      nod = 0.12;
    } else if (p.pose === 'reach') {
      const r = Math.sin(t * 5 + seed * 9);
      lean = 0.5;
      legs = [[0.2, 0.34, 0], [-0.16, 0.16, -0.1]];
      hip = hipOn(...legs);
      arms = [1.25 + r * 0.35, 0.55];
      nod = 0.1;
      look = 0;
    } else if (p.pose === 'fish') {
      arms = [1.15 + breath * 0.04, 1.0];
      out = -0.1;
      look *= 0.4;
    } else if (p.pose === 'sit') {
      hip = 0.17;
      legs = [[1.32, 1.2, 0.05], [1.26, 1.34, 0]];
      arms = eating ? [1.2 + Math.max(0, Math.sin(t * 2.6 + seed * 7)) * 1.15, 0.8] : p.talking ? [1.35 + Math.sin(t * 5.3 + seed * 5) * 0.4, 0.8] : [0.9, 0.8];
      out = 0.05;
      look *= 0.6;
    } else if (p.pose === 'ground') {
      hip = 0.08;
      // Legs stretched out, or a knee up, or both, when there is nothing on their lap.
      const up = p.gesture || p.held || p.gear ? 0 : p.id % 3;
      const stretched: Leg = [1.48, 0.12, 1.25];
      const folded: Leg = [2.02, 1.72, 0.1];
      legs = up === 0 ? [stretched, [1.38, 0.05, 1.15]] : up === 1 ? [folded, stretched] : [folded, [1.95, 1.7, 0.08]];
      lean = -0.04;
      arms = eating ? [1.2 + Math.max(0, Math.sin(t * 2.6 + seed * 7)) * 1.15, 0.8] : p.talking ? [1.35 + Math.sin(t * 5.3 + seed * 5) * 0.4, 0.6] : [0.62, 0.55];
      out = 0.12;
    } else if (p.pose === 'kneel') {
      hip = 0.155;
      legs = [[1.3, 1.28, 0], [-0.15, 1.45, -2.7]];
      lean = 0.42;
      arms = [1.0, 0.75];
      look *= 0.4;
    } else if (p.carrying && p.pose !== 'lie') {
      arms = [1.12 + arms[0] * 0.1, 1.12 + arms[1] * 0.1];
      out = -0.08;
      look *= 0.3;
    } else if (p.talking) {
      // Hands speak too.
      arms = [1.5 + Math.sin(t * 5.3 + seed * 5) * 0.55, walk > 0.3 ? arms[1] : 0.35 + Math.sin(t * 3.7) * 0.25];
      out = 0.35;
      look = Math.sin(t * 1.7 + seed) * 0.2;
      nod = Math.sin(t * 6) * 0.05;
    } else if (p.pose === 'stand') {
      if (p.cold) {
        arms = [1.35, 1.35];
        out = -0.35;
      } else if ((t * 0.09 + seed) % 1 > 0.93) {
        // Now and then, a stretch.
        arms = [2.9, 2.9];
        out = 0.25;
        lean = -0.12;
      } else arms = [breath * 0.04, -breath * 0.04];
    }
    if (p.gesture && p.pose !== 'lie' && (p.pose !== 'walk' || p.gesture === 'glee')) {
      const s = seed * 9;
      switch (p.gesture) {
        case 'think':
          // A hand on the chin, the other holding the elbow.
          if (!p.talking) arms = [2.0, 0.95];
          out = -0.3;
          nod += 0.16 + Math.sin(t * 0.8 + s) * 0.06;
          break;
        case 'craft':
          arms = [1.12 + Math.sin(t * 6.5 + s) * 0.24, 1.08 - Math.sin(t * 6.5 + s) * 0.16];
          out = -0.22;
          nod += 0.3;
          look *= 0.2;
          break;
        case 'touch':
          arms = [1.1 + Math.sin(t * 4.2 + s) * 0.32, 0.85];
          nod += 0.12;
          break;
        case 'offer':
          arms = [1.32, 1.32];
          out = -0.1;
          lean += 0.12;
          look = 0;
          break;
        case 'angry':
          // The one who speaks jabs the air; the other folds their arms and looks elsewhere.
          if (p.talking) {
            arms = [1.55 + Math.sin(t * 11 + s) * 0.35, 0.5 + Math.sin(t * 9) * 0.3];
            lean = 0.2 + Math.sin(t * 11 + s) * 0.05;
            out = 0.3;
          } else {
            arms = [1.2, 1.28];
            out = -0.55;
            look = 0.55;
            nod -= 0.12;
          }
          break;
        case 'hug':
          arms = [1.5, 1.42];
          out = 0.12;
          lean = 0.14;
          look = 0.35;
          nod += 0.14;
          break;
        case 'tell':
          arms = [1.55 + Math.sin(t * 1.9 + s) * 0.85, 1.55 + Math.sin(t * 1.45 + s + 1.2) * 0.85];
          out = 0.55;
          lean = Math.sin(t * 1.1 + s) * 0.12;
          look = Math.sin(t * 0.7) * 0.5;
          break;
        case 'sing':
          arms = [0.95 + breath * 0.15, 0.95 - breath * 0.15];
          out = 0.45;
          nod -= 0.16;
          roll = Math.sin(t * 1.9) * 0.09;
          break;
        case 'dance': {
          // All on the same beat, the one the music is played on; every other one starts with the left foot.
          const kick = Math.sin((t / DANCE_BEAT) * Math.PI) * (p.id % 2 ? 1 : -1);
          arms = [2.55 + kick * 0.35, 2.55 - kick * 0.35];
          out = 0.45;
          hop = Math.abs(kick) * 0.075;
          twist = Math.sin((t / DANCE_BEAT) * (Math.PI / 2) + s) * 0.45;
          legs = [[kick * 0.5, 0.2 + Math.max(0, -kick) * 0.8, Math.min(0, kick) * 0.6], [-kick * 0.5, 0.2 + Math.max(0, kick) * 0.8, Math.min(0, -kick) * 0.6]];
          hip = hipOn(...legs);
          break;
        }
        case 'clap':
          arms = [1.35, 1.35];
          out = -0.28 + Math.abs(Math.sin((t / DANCE_BEAT) * Math.PI)) * 0.42;
          roll = Math.sin(t * 3.15 + s) * 0.05;
          break;
        case 'sway':
          roll = Math.sin(t * 1.9 + s * 0.2) * 0.09;
          break;
        case 'glee':
          // Whoever plays runs with their arms in the air, and hops on the spot when there is nowhere to run.
          arms = [2.35 + arms[1] * 0.5, 2.35 + arms[0] * 0.5];
          out = 0.5;
          if (p.pose !== 'walk') hop = Math.max(0, Math.sin(t * 7 + s)) * 0.13;
          break;
        case 'sweep':
          twist = Math.sin(t * 2.6 + s) * 0.55;
          arms = [1.05, 1.2];
          out = -0.25;
          lean = 0.16;
          break;
        case 'stomp': {
          hop = Math.abs(Math.sin(t * 4.4 + s)) * 0.05;
          const knees = [Math.max(0, Math.sin(t * 4.4 + s)), Math.max(0, -Math.sin(t * 4.4 + s))];
          legs = [[knees[0] * 1.15, knees[0] * 1.2, 0], [knees[1] * 1.15, knees[1] * 1.2, 0]];
          out = 0.4;
          arms = [0.4, 0.4];
          break;
        }
        case 'scan':
          // A hand above the eyes, and the whole horizon to go through.
          arms = [2.35, 0.1];
          out = -0.22;
          look = Math.sin(t * 0.45 + s) * 0.75;
          twist = look * 0.25;
          break;
        case 'haul': {
          // Hand over hand, the whole weight leaning back.
          const pull = Math.sin(t * 3.1 + s);
          arms = [1.35 + pull * 0.45, 1.35 - pull * 0.45];
          out = -0.16;
          lean = -0.06 + pull * 0.05;
          look = 0;
          nod += 0.08;
          break;
        }
        case 'grind': {
          // Away and back, with the shoulders in it.
          const push = Math.sin(t * 3.6 + s);
          arms = [1.12 + push * 0.2, 1.12 + push * 0.2];
          out = -0.12;
          lean += push * 0.13;
          look *= 0.2;
          nod += 0.16;
          break;
        }
        case 'stir':
          arms = [1.12 + Math.sin(t * 2.7 + s) * 0.18, 1.02 + Math.cos(t * 2.7 + s) * 0.18];
          out = -0.16;
          twist = Math.cos(t * 2.7 + s) * 0.18;
          lean += 0.14;
          nod += 0.18;
          look *= 0.2;
          break;
        case 'beat':
          arms = [1.0 + Math.abs(Math.sin(t * 5 + s)) * 0.5, 1.0 + Math.abs(Math.cos(t * 5 + s)) * 0.5];
          out = -0.06;
          nod += Math.sin(t * 5 + s) * 0.07;
          roll = Math.sin(t * 2.5 + s) * 0.04;
          break;
        case 'pump': {
          // Behind the swing: both palms forward, and again when it comes back.
          const give = Math.max(0, Math.sin(t * 2.2));
          arms = [1.05 + give * 0.55, 1.05 + give * 0.55];
          out = -0.05;
          lean = give * 0.2;
          look = 0;
          break;
        }
        default:
      }
    }
    const upright = p.pose === 'walk' || p.pose === 'stand';
    if ((p.held || (p.gear && WAY[p.gear] === 'held')) && upright && !p.gesture) arms = [1.2, 1.2];
    else if (upright && (p.pose === 'walk' || !p.gesture) && !p.carrying && !p.bundle && ((p.tool && SHOULDERED.has(p.tool)) || (p.gear && WAY[p.gear] === 'swing'))) arms = [RESTED, arms[1]];
    if (p.gear && WAY[p.gear] === 'shoulder' && p.pose !== 'ground' && !p.carrying) {
      arms = [0.35, 0.35];
      out = 1.15;
    }
    if (p.bundle) arms = [arms[0], 1.7];
    if (p.bowed) nod += 0.38;
    if (p.sad) nod += 0.14;
    if (p.pose === 'lie') {
      hip = HIP;
      legs = [[0.18, 0.12, 0.1], [-0.02, 0.05, -0.1]];
      arms = [0.5, 0.2];
      look = 0.3;
      nod = 0.1;
      lean = 0;
      twist = 0;
    }

    const lying = p.pose === 'lie' ? 1 : 0;
    const j = this.melt(p, [hip, step.side, lean, twist, step.roll, nod, look, arms[0], arms[1], out, ...legs[0], ...legs[1], hop, roll - p.bank, lying]);
    // On their back, the feet towards where they were facing.
    if (j[18] > 0.001) base = compose(base, compose(translation(0, 0.17 * j[18], 0.4 * j[18]), rotX((-Math.PI / 2) * j[18])));
    if (j[16] || j[17]) base = compose(base, compose(translation(0, j[16], 0), rotZ(j[17])));

    const pelvis = compose(base, translation(j[1], j[0], 0));
    const trunk = compose(pelvis, compose(rotZ(-j[4]), compose(rotY(j[3]), rotX(j[2]))));
    stage.batch(`torso${p.id % 3}`).add(compose(trunk, [1, 0, 0, 0, 0, 1 + breath * 0.012, 0, 0, 0, 0, 1, 0]), cloth);
    for (const [side, at] of [[0.066, 10], [-0.066, 13]] as const) {
      const [thigh, knee, foot] = [j[at], j[at + 1], j[at + 2]];
      const upper = compose(pelvis, compose(translation(side, 0, 0), rotX(-thigh)));
      stage.batch('thigh').add(upper, cloth);
      const lower = compose(upper, compose(translation(0, -THIGH, 0), rotX(knee)));
      stage.batch('shin').add(lower, cloth);
      stage.batch('foot').add(compose(lower, compose(translation(0, -SHIN, 0), rotX(thigh - knee - foot))), cloth);
    }
    const arm = stage.batch('arm');
    const right = compose(trunk, compose(translation(SHOULDER[0], SHOULDER[1], 0), compose(rotX(-j[7]), rotZ(j[9]))));
    const left = compose(trunk, compose(translation(-SHOULDER[0], SHOULDER[1], 0), compose(rotX(-j[8]), rotZ(-j[9]))));
    arm.add(right, cloth);
    arm.add(left, cloth);

    // A little one is mostly head.
    const big = p.child ? lerp(1.3, 1.04, p.grown) : 1;
    const headAt = compose(trunk, compose(translation(0, NECK, 0.006), compose(compose(rotZ(j[4] * 0.75), compose(rotY(j[6] - j[3] * 0.8), rotX(j[5] - j[2] * 0.6))), [big, 0, 0, 0, 0, big, 0, 0, 0, 0, big, 0])));
    stage.batch('head').add(headAt, cloth);
    const asleep = p.pose === 'lie' || (t * 0.27 + seed) % 1 > 0.968;
    stage.batch(asleep ? 'eyesShut' : 'eyes').add(headAt, cloth);
    const speaking = p.talking && Math.sin(t * 15 + seed * 9) > -0.2;
    stage.batch(speaking || (eating && Math.sin(t * 7) > 0.2) ? 'mouth:talk' : p.sad || p.sick ? 'mouth:sad' : 'mouth:smile').add(headAt, cloth);
    if (p.sick) stage.batch('redNose').add(headAt, cloth);
    stage.batch(`hair${Math.floor(hash(p.id, 23) * 8)}`).add(headAt, hairy);
    if (p.elder && p.id % 2 === 0) stage.batch('beard').add(headAt, hairy);
    if (p.hat && p.pose !== 'lie') stage.batch(`hat:${p.hat}`).add(compose(headAt, [1.1, 0, 0, 0, 0, 1.06, 0, 0, 0, 0, 1.1, 0]), cloth);
    if (p.scarf) stage.batch('hat:scarf').add(compose(trunk, translation(0, NECK, 0)), cloth);

    if (p.pose !== 'lie') this.hands(p, right, left, trunk, cloth, j[7], j[9]);
  }

  /** One way of holding oneself becomes the next in a third of a second, instead of from one picture to the next. */
  private melt(p: Person, now: Joints): Joints {
    const b = this.bodies.get(p.id);
    if (!b) return now;
    const doing = `${p.pose} ${p.gesture} ${p.held ?? p.carrying ?? p.gear ?? p.tool} ${p.talking}`;
    if (doing !== b.doing) {
      b.before = b.joints;
      b.since = this.t;
      b.doing = doing;
    }
    if (b.before) {
      const f = (this.t - b.since) / (b.before[18] > 0.5 || now[18] > 0.5 ? LIE_DOWN : MELT);
      if (f >= 1 || f < 0) b.before = null;
      else {
        const k = smoothstep(0, 1, f);
        for (let i = 0; i < now.length; i++) now[i] = lerp(b.before[i], now[i], k);
      }
    }
    return (b.joints = now);
  }

  private hands(p: Person, right: Affine, left: Affine, trunk: Affine, cloth: Look, raised: number, out: number): void {
    const { stage } = this;
    if (p.carrying) {
      stage.batch(`carried:${p.carrying}`).add(compose(trunk, compose(translation(0, 0.045, 0.225), [0.82, 0, 0, 0, 0, 0.82, 0, 0, 0, 0, 0.82, 0])), cloth);
      return;
    }
    if (p.bundle) {
      stage.batch('bundle').add(compose(trunk, translation(-0.13, 0.24, 0.02)), cloth);
      return;
    }
    if (p.gear && this.geared(p, p.gear, right, trunk, cloth, raised, out)) return;
    if (p.held) {
      // Between the two hands, or on the lap of whoever sits.
      const out = p.gesture === 'offer' ? 0.25 : 0.2;
      stage.batch(`held:${p.held}`).add(compose(trunk, compose(translation(0, p.pose === 'ground' ? 0.06 : 0.1, out), [1.05, 0, 0, 0, 0, 1.05, 0, 0, 0, 0, 1.05, 0])), cloth);
      return;
    }
    if (!p.tool || p.pose === 'sit' || p.pose === 'ground') return;
    const grip = translation(HAND[0], HAND[1], HAND[2]);
    if (p.tool === 'broom') {
      stage.batch('tool:broom').add(compose(right, compose(grip, rotX(p.gesture === 'sweep' ? raised - 0.35 : raised + 2.6))), cloth);
    } else if (p.tool === 'basket' || p.tool === 'pail') {
      stage.batch(`tool:${p.tool}`).add(compose(left, compose(translation(-HAND[0], HAND[1], HAND[2]), rotX(0))), cloth);
    } else if (p.tool === 'cane') {
      stage.batch('tool:cane').add(compose(right, compose(grip, rotX(0.1))), cloth);
    } else if (p.tool === 'rod' && p.pose === 'fish') {
      stage.batch('tool:rod').add(compose(right, compose(grip, rotX(0.75))), cloth);
    } else if (p.pose === 'swing') {
      stage.batch(`tool:${p.tool}`).add(compose(right, compose(grip, rotX(Math.PI / 2 - 0.25))), cloth);
    } else {
      // On the way there, over the shoulder.
      stage.batch(`tool:${p.tool}`).add(rested(right, raised, out), cloth);
    }
  }

  /** One of their own tools, wherever it belongs; false when there is nothing of it to see yet. */
  private geared(p: Person, id: GearId, right: Affine, trunk: Affine, cloth: Look, raised: number, out: number): boolean {
    const batch = this.stage.batch(`gear:${id}`);
    const way = WAY[id];
    const lap = p.pose === 'ground';
    if (way === 'ground') {
      // It stays on the spot whatever the body does: too big to come along.
      if (p.pose === 'walk') return false;
      const [away, turn] = id === 'shaduf' ? [0.98, Math.PI] : id === 'sledge' ? [0.92, Math.PI] : id === 'bellows' ? [lap ? 0.5 : 0.1, 0] : [lap ? 0.56 : p.pose === 'kneel' ? 0.42 : 0.4, 0];
      batch.add(compose(placed(p.x, p.y, p.z, p.yaw, p.size), compose(translation(0, 0, away), rotY(turn))), cloth);
    } else if (way === 'held') {
      batch.add(compose(trunk, translation(0, lap ? 0.09 : 0.11, p.gesture === 'offer' ? 0.26 : 0.21)), cloth);
    } else if (lap) {
      // Half made, across the knees.
      const long = way === 'shoulder' ? 0.6 : 0.85;
      batch.add(compose(trunk, compose(translation(way === 'swing' ? 0.17 : 0, way === 'shoulder' ? 0.16 : 0.07, 0.21), compose(rotZ(way === 'shoulder' ? 0 : Math.PI / 2), [long, 0, 0, 0, 0, long, 0, 0, 0, 0, long, 0]))), cloth);
    } else if (way === 'shoulder') {
      batch.add(compose(trunk, translation(0, 0.232, -0.045)), cloth);
    } else if (way === 'pole') {
      batch.add(compose(right, compose(translation(HAND[0], HAND[1], HAND[2]), rotX(p.gesture === 'sweep' ? raised - 0.35 : raised + 2.6))), cloth);
    } else if (p.pose === 'swing') {
      batch.add(compose(right, compose(translation(HAND[0], HAND[1], HAND[2]), rotX(Math.PI / 2 - 0.25))), cloth);
    } else batch.add(rested(right, raised, out), cloth);
    return true;
  }
}

// --------------------------------------------------------- for a picture

/** Somebody standing there, for a picture. */
export const someone = (id: number, skin: number, hair: number, tunic: number, more: Partial<Person> = {}): Person => ({
  id, x: 0, y: 0, z: 0, yaw: 0, size: 1, child: false, grown: 0.45, look: { skin, hair, tunic }, elder: false, pose: 'stand', gesture: null, held: null, stride: 0, pace: 0, run: 0, bank: 0, tool: null, gear: null, hat: null, scarf: false,
  carrying: null, bundle: false, talking: false, sad: false, sick: false, cold: false, bowed: false, alpha: 1, ...more,
});
/** Poses people as the island does, caught at a moment when their eyes are open. */
export function pose(shelf: Shelf, people: readonly Person[]): void {
  const folk = new Folk(shelf, null as never);
  folk.begin(4);
  for (const p of people) folk.person(p);
}
