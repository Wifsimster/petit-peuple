import { ADULT_AGE, BUILDINGS } from '../sim/sim';
import type { Building, GameState, Settler, Tile, WorkKind } from '../sim/types';
import type { Hat, Tool } from './assets/people';
import { HAND, HIP, NECK, SHOULDER } from './assets/people';
import { ink, type Look } from './engine/gl';
import { clamp, compose, ease, hash, lerp, placed, rotX, rotY, rotZ, smoothstep, translation, type Affine } from './engine/math';
import type { Land } from './land';
import type { Shelf } from './studio';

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
export const CHILD = 0.66;

/** Seconds between two blows of a tool. */
const BLOW = 0.95;

/** What each trade wears on its head. */
export const HATS: Partial<Record<WorkKind, Hat>> = { forage: 'wreath', wood: 'felt', stone: 'helmet', farm: 'straw', fish: 'bucket', build: 'helmet', shrine: 'hood' };

export type Pose = 'stand' | 'walk' | 'swing' | 'reach' | 'fish' | 'sit' | 'lie';

export interface Person {
  id: number;
  x: number;
  /** Height of the ground under the feet. */
  y: number;
  z: number;
  yaw: number;
  size: number;
  child: boolean;
  look: Settler['look'];
  elder: boolean;
  pose: Pose;
  /** Angle of the stride, and how much of a walk it is. */
  stride: number;
  pace: number;
  tool: Tool | null;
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
  seen: number;
}

/** How a tool rises slowly and falls at once: 1 is up, 0 is on the wood. */
const blow = (t: number): number => (t < 0.62 ? smoothstep(0, 0.55, t) : 1 - smoothstep(0.62, 0.74, t));
export const blowAt = (t: number, id: number): number => (t / BLOW + hash(id, 3)) % 1;

const spread = (id: number): number => hash(id, 17);

export class Folk {
  private readonly bodies = new Map<number, Body>();
  private t = 0;
  /** Tiles someone is striking right now, and how far the blow is: what stands there trembles. */
  readonly struck = new Map<number, number>();
  /** Where each settler was drawn, for the pointer and for what floats above heads. */
  readonly drawn = new Map<number, { x: number; y: number; z: number; tall: number }>();

  constructor(
    private readonly stage: Shelf,
    private land: Land,
  ) {}

  settle(land: Land): void {
    this.land = land;
    this.bodies.clear();
  }

  begin(t: number): void {
    this.t = t;
    this.struck.clear();
    this.drawn.clear();
  }
  /** Forgets those who have not been seen for a while. */
  end(): void {
    for (const [id, b] of this.bodies) if (this.t - b.seen > 2) this.bodies.delete(id);
  }

  /** Eases someone towards where they should stand; `face` is where to look once arrived. */
  private body(id: number, x: number, z: number, face: number | null, dt: number, rate = 9): Body {
    let b = this.bodies.get(id);
    if (!b) this.bodies.set(id, (b = { x, z, yaw: face ?? hash(id, 5) * 6.28, stride: 0, pace: 0, seen: this.t }));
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
    b.pace += (clamp(speed / 0.75, 0, 1) - b.pace) * ease(10, dt);
    b.stride += gone * 11.5;
    const towards = speed > 0.12 ? Math.atan2(dx, dz) : face;
    if (towards !== null) {
      let turn = towards - b.yaw;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      b.yaw += turn * ease(speed > 0.12 ? 11 : 6, dt);
    }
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

  private spotOf(state: GameState, byId: ReadonlyMap<number, Building>, s: Settler, fire: Building | undefined, front: (b: Building) => number): { x: number; z: number; face: number | null; pose: Pose } {
    const { task } = s;
    const side = spread(s.id);
    if (s.path.length === 0) {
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
          // Two seats on each of the three logs around the fire; the others stand behind.
          const seat = s.id % 9;
          const a = front(fire) + (seat < 6 ? [0.5, 2.5, 4.5][seat >> 1] + ((seat & 1) - 0.5) * 0.36 : seat * 1.7);
          const r = seat < 6 ? 0.56 : 0.86;
          return { x: fire.x + Math.sin(a) * r, z: fire.y + Math.cos(a) * r, face: a + Math.PI, pose: seat < 6 ? 'sit' : 'stand' };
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
    return { x, z, face: null, pose: 'stand' };
  }

  private toolOf(s: Settler): Tool | null {
    if (s.task.kind === 'build') return 'hammer';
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

  /** True when a settler is inside, asleep under a roof. */
  static indoors(state: GameState, byId: ReadonlyMap<number, Building>, s: Settler): Building | null {
    if (s.task.kind !== 'sleep' || s.task.phase !== 'sleep') return null;
    const id = state.tiles[Math.round(s.y) * state.w + Math.round(s.x)]?.building;
    const b = id === null || id === undefined ? undefined : byId.get(id);
    return b && b.progress >= 1 && BUILDINGS[b.kind].housing > 0 ? b : null;
  }

  settlers(state: GameState, byId: ReadonlyMap<number, Building>, front: (b: Building) => number, winter: number, dt: number): void {
    const fire = state.buildings.find((b) => b.kind === 'campfire');
    const out: Array<{ s: Settler; spot: ReturnType<Folk['spotOf']> }> = [];
    for (const s of state.settlers) if (!Folk.indoors(state, byId, s)) out.push({ s, spot: this.spotOf(state, byId, s, fire, front) });
    // Nobody stands on anybody's toes.
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i].spot;
        const b = out[j].spot;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        const room = a.pose === 'lie' || b.pose === 'lie' ? 0.42 : 0.27;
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
      const b = this.body(s.id, spot.x, spot.z, spot.face, dt);
      const there = Math.hypot(spot.x - b.x, spot.z - b.z) < 0.16;
      const pose: Pose = !there && b.pace > 0.3 ? 'walk' : spot.pose;
      const size = TALL * (child ? CHILD : 0.95 + hash(s.id, 8) * 0.1);
      const y = Math.max(0.02, this.land.height(b.x, b.z));
      const craft = child ? null : s.craft;
      if ((pose === 'swing' || pose === 'reach') && s.task.kind === 'gather') this.struck.set(s.task.ty * state.w + s.task.tx, pose === 'swing' ? blowAt(this.t, s.id) : 0.2);
      this.drawn.set(s.id, { x: b.x, y, z: b.z, tall: size * (pose === 'lie' ? 0.35 : 1) });
      this.person({
        id: s.id,
        x: b.x,
        y,
        z: b.z,
        yaw: b.yaw,
        size,
        child,
        look: s.look,
        elder: s.elder,
        pose,
        stride: b.stride,
        pace: b.pace,
        tool: this.toolOf(s),
        hat: craft ? (HATS[craft] ?? null) : winter > 0.5 ? 'cap' : null,
        scarf: s.sick > 0 || winter > 0.55,
        carrying: s.carrying?.res ?? null,
        bundle: false,
        talking: !!s.say,
        sad: s.mood < 35,
        sick: s.sick > 0,
        cold: s.cold,
        bowed: state.mourning > state.time,
        alpha: 1,
      });
    }
  }

  /** Someone who only passes by: a pioneer leaving, a neighbour of the hamlet, whoever pulls the cart. */
  extra(id: number, x: number, z: number, look: Settler['look'], options: { bundle?: boolean; alpha?: number; winter?: number; hat?: Hat | null; face?: number | null }, dt: number): Body {
    const b = this.body(id, x, z, options.face ?? null, dt, 14);
    const winter = options.winter ?? 0;
    this.person({
      id,
      x: b.x,
      y: Math.max(0.02, this.land.height(b.x, b.z)),
      z: b.z,
      yaw: b.yaw,
      size: TALL * (0.95 + hash(id, 8) * 0.1),
      child: false,
      look,
      elder: false,
      pose: b.pace > 0.15 ? 'walk' : 'stand',
      stride: b.stride,
      pace: b.pace,
      tool: null,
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
    const cloth: Look = { a: ink(TUNIC[p.look.tunic % TUNIC.length]), b: ink(SKIN[p.look.skin % SKIN.length]), alpha: p.alpha, seed, snow: 0.5 };
    const hairy: Look = { ...cloth, a: ink(p.elder ? WHITE_HAIR : HAIR[p.look.hair % HAIR.length]) };
    const walk = p.pose === 'walk' ? p.pace : 0;
    const swing = Math.sin(p.stride) * 0.85 * walk;
    const breath = Math.sin(t * 2.1 + seed * 20);
    const beat = blowAt(t, p.id);
    const up = blow(beat);
    const shiver = p.cold ? Math.sin(t * 38 + p.id) * 0.012 : 0;

    let base = placed(p.x + shiver, p.y, p.z, p.yaw, p.size);
    let hip = HIP + Math.abs(Math.cos(p.stride)) * 0.035 * walk;
    let lean = 0.1 * walk;
    let legs: readonly [number, number] = [swing, -swing];
    let arms: readonly [number, number] = [-swing * 0.8, swing * 0.8];
    let out = 0.2;
    let nod = breath * 0.015;
    let look = Math.sin(t * 0.35 + seed * 40) * 0.35 * (1 - walk);
    let twist = swing * 0.12;
    const eating = p.pose === 'sit' && !p.talking;
    if (p.pose === 'swing' && p.tool) {
      const top = p.tool === 'hammer' ? 2.3 : 2.75;
      const low = p.tool === 'hoe' || p.tool === 'pick' ? 0.65 : 1.05;
      const a = lerp(low, top, up);
      arms = p.tool === 'hammer' ? [a, 0.7] : [a, a - 0.12];
      out = p.tool === 'hammer' ? 0.12 : -0.18;
      lean = lerp(0.34, -0.08, up);
      legs = [0.22, -0.26];
      look = 0;
      nod = 0.12;
    } else if (p.pose === 'reach') {
      const r = Math.sin(t * 5 + seed * 9);
      lean = 0.5;
      arms = [1.25 + r * 0.35, 0.55];
      nod = 0.1;
      look = 0;
    } else if (p.pose === 'fish') {
      arms = [1.15 + breath * 0.04, 1.0];
      out = -0.1;
      look *= 0.4;
    } else if (p.pose === 'sit') {
      hip = 0.17;
      legs = [1.35, 1.25];
      arms = eating ? [1.2 + Math.max(0, Math.sin(t * 2.6 + seed * 7)) * 1.15, 0.8] : [0.9, 0.8];
      out = 0.05;
      look *= 0.6;
    } else if (p.carrying && p.pose !== 'lie') {
      arms = [1.12, 1.12];
      out = -0.08;
      lean += 0.02;
      look *= 0.3;
    } else if (p.talking) {
      // Hands speak too.
      arms = [1.5 + Math.sin(t * 5.3 + seed * 5) * 0.55, 0.35 + Math.sin(t * 3.7) * 0.25];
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
    if (p.bundle) arms = [arms[0], 1.7];
    if (p.bowed) nod += 0.38;
    if (p.sad) nod += 0.14;
    if (p.pose === 'lie') {
      // On their back, the feet towards where they were facing.
      base = compose(base, compose(translation(0, 0.17, 0.4), rotX(-Math.PI / 2)));
      hip = HIP;
      legs = [0.18, -0.12];
      arms = [0.5, 0.2];
      look = 0.3;
      nod = 0.1;
      lean = 0;
    }

    const pelvis = compose(base, translation(0, hip, 0));
    const trunk = compose(pelvis, compose(rotY(twist), rotX(lean)));
    stage.batch(`torso${p.id % 3}`).add(compose(trunk, [1, 0, 0, 0, 0, 1 + breath * 0.012, 0, 0, 0, 0, 1, 0]), cloth);
    const leg = stage.batch('leg');
    leg.add(compose(pelvis, compose(translation(0.066, 0, 0), rotX(-legs[0]))), cloth);
    leg.add(compose(pelvis, compose(translation(-0.066, 0, 0), rotX(-legs[1]))), cloth);
    const arm = stage.batch('arm');
    const right = compose(trunk, compose(translation(SHOULDER[0], SHOULDER[1], 0), compose(rotX(-arms[0]), rotZ(out))));
    const left = compose(trunk, compose(translation(-SHOULDER[0], SHOULDER[1], 0), compose(rotX(-arms[1]), rotZ(-out))));
    arm.add(right, cloth);
    arm.add(left, cloth);

    const big = p.child ? 1.16 : 1;
    const headAt = compose(trunk, compose(translation(0, NECK, 0.006), compose(compose(rotY(look), rotX(nod - lean * 0.6)), [big, 0, 0, 0, 0, big, 0, 0, 0, 0, big, 0])));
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

    if (p.pose !== 'lie') this.hands(p, right, left, trunk, cloth);
  }

  private hands(p: Person, right: Affine, left: Affine, trunk: Affine, cloth: Look): void {
    const { stage } = this;
    if (p.carrying) {
      stage.batch(`carried:${p.carrying}`).add(compose(trunk, compose(translation(0, 0.045, 0.225), [0.82, 0, 0, 0, 0, 0.82, 0, 0, 0, 0, 0.82, 0])), cloth);
      return;
    }
    if (p.bundle) {
      stage.batch('bundle').add(compose(trunk, translation(-0.13, 0.24, 0.02)), cloth);
      return;
    }
    if (!p.tool || p.pose === 'sit') return;
    const grip = translation(HAND[0], HAND[1], HAND[2]);
    if (p.tool === 'basket') {
      stage.batch('tool:basket').add(compose(left, compose(translation(-HAND[0], HAND[1], HAND[2]), rotX(0))), cloth);
    } else if (p.tool === 'cane') {
      stage.batch('tool:cane').add(compose(right, compose(grip, rotX(0.1))), cloth);
    } else if (p.tool === 'rod' && p.pose === 'fish') {
      stage.batch('tool:rod').add(compose(right, compose(grip, rotX(0.75))), cloth);
    } else if (p.pose === 'swing') {
      stage.batch(`tool:${p.tool}`).add(compose(right, compose(grip, rotX(Math.PI / 2 - 0.25))), cloth);
    } else {
      // On the way there, over the shoulder.
      stage.batch(`tool:${p.tool}`).add(compose(trunk, compose(translation(0.13, 0.12, -0.02), rotX(-0.55))), cloth);
    }
  }
}

// --------------------------------------------------------- for a picture

/** Somebody standing there, for a picture. */
export const someone = (id: number, skin: number, hair: number, tunic: number, more: Partial<Person> = {}): Person => ({
  id, x: 0, y: 0, z: 0, yaw: 0, size: 1, child: false, look: { skin, hair, tunic }, elder: false, pose: 'stand', stride: 0, pace: 0, tool: null, hat: null, scarf: false,
  carrying: null, bundle: false, talking: false, sad: false, sick: false, cold: false, bowed: false, alpha: 1, ...more,
});
/** Poses people as the island does, caught at a moment when their eyes are open. */
export function pose(shelf: Shelf, people: readonly Person[]): void {
  const folk = new Folk(shelf, null as never);
  folk.begin(4);
  for (const p of people) folk.person(p);
}
