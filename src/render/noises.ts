import { DANCE_BEAT, type Din, type Hum, type Scape, type Whence } from '../audio/scape';
import { litFire } from '../sim/sim';
import { TOWN } from '../sim/ranks';
import type { Building, GameState, WorkshopKind } from '../sim/types';
import { ZOOM_CLOSE, ZOOM_MIN, type Camera } from './camera';
import { BLOW, LANDS, type Doing } from './doings';
import { clamp, hash, smoothstep } from './engine/math';
import type { Scene } from './scene';

/**
 * What the picture sounds like. Every gesture of `folk.ts` swings to a rhythm
 * of its own; here the same rhythm is counted in turns, so that the axe is
 * heard when it is in the wood and not a moment before.
 */

const TURN = Math.PI * 2;

const GEARED: Partial<Record<NonNullable<Doing['gear']>, Din>> = {
  digger: 'dig', pick: 'pick', wedge: 'split', adze: 'shave', sickle: 'reap', winnow: 'toss',
  scraper: 'scrape', pestle: 'pound', needle: 'rustle', packframe: 'rustle', drill: 'grind', net: 'splash', trap: 'tap', paddle: 'splash', drum: 'drum',
  sledge: 'drag', rope: 'rustle', pot: 'stir', spindle: 'spin', shaduf: 'creak', mold: 'squelch', gnomon: 'tap', potwheel: 'spin', bellows: 'bellows', bronze: 'scrape', stylus: 'tap',
};
const IN_HAND: Partial<Record<NonNullable<Doing['held']>, Din>> = { blade: 'flake', weave: 'rustle', stick: 'scrape', cloth: 'scrape', bowl: 'grind', jar: 'spin', slab: 'tap', flowers: 'rustle', shells: 'tap' };

/** What someone's hands are at, and how many times they have been at it since the world began; null when it makes no noise. */
export function pulse(id: number, how: Doing, t: number): { din: Din; turn: number } | null {
  const { pose, gesture, tool, gear, held } = how;
  // The same shift from one to the next as in the picture.
  const s = hash(id, 11) * 9;
  const geared = gear && GEARED[gear];
  if (pose === 'swing') return { din: geared ?? (tool === 'axe' ? 'chop' : tool === 'pick' ? 'pick' : tool === 'hoe' ? 'dig' : 'knock'), turn: Math.floor(t / BLOW + hash(id, 3) - LANDS) };
  if (pose === 'fish') return { din: 'cast', turn: Math.floor(t / 7 + hash(id, 4)) };
  if (pose === 'reach') return held ? null : { din: 'rustle', turn: Math.floor((t * 5) / TURN + hash(id, 9)) };
  switch (gesture) {
    case 'craft': {
      const din = geared ?? (held && IN_HAND[held]);
      return din ? { din, turn: Math.floor((t * 6.5 + s) / TURN) } : null;
    }
    // A stroke begins where the hand turns back.
    case 'grind':
      return { din: held === 'cloth' ? 'splash' : (geared ?? 'grind'), turn: Math.floor((t * 3.6 + s) / Math.PI - 0.5) };
    case 'sweep':
      return { din: geared ?? 'sweep', turn: Math.floor((t * 2.6 + s) / Math.PI - 0.5) };
    case 'haul':
      return { din: held === 'cloth' ? 'rustle' : (geared ?? 'creak'), turn: Math.floor((t * 3.1 + s) / Math.PI - 0.5) };
    case 'stir':
      return { din: geared ?? 'stir', turn: Math.floor((t * 2.7 + s) / Math.PI) };
    case 'stomp':
      return { din: geared ?? 'squelch', turn: Math.floor((t * 4.4 + s) / Math.PI) };
    case 'beat':
      return { din: 'drum', turn: Math.floor((t * 5 + s) / (Math.PI / 2)) };
    case 'dance':
      return { din: 'dance', turn: Math.floor(t / DANCE_BEAT) };
    case 'clap':
      return { din: 'clap', turn: Math.floor(t / DANCE_BEAT) };
    case 'pump':
      return { din: 'creak', turn: Math.floor((t * 2.2) / TURN) };
    case 'touch':
      return { din: tool === 'pail' ? 'splash' : (geared ?? 'rustle'), turn: Math.floor((t * 4.2 + s) / TURN) };
    case 'glee':
      return { din: 'laugh', turn: Math.floor(t / 6.5 + hash(id, 9)) };
    default:
      return null;
  }
}

/** From where the eye is, how near something sounds and on which side. */
export function earshot(camera: Camera, x: number, y: number, z: number): Whence {
  const at = camera.screen(x, y, z);
  const [w, h] = camera.size;
  const across = (at.x / w) * 2 - 1;
  const down = (at.y / h) * 2 - 1;
  if (!(at.k > 0)) return { pan: 0, near: 0 };
  return { pan: clamp(across, -1, 1) * 0.75, near: (0.05 + 0.95 * closeness(camera.zoom) ** 1.3) * (1 - smoothstep(0.3, 1.5, Math.hypot(across, down))) };
}
const closeness = (zoom: number): number => clamp(Math.log(zoom / ZOOM_MIN) / Math.log(ZOOM_CLOSE / ZOOM_MIN), 0, 1);

/** What goes on by itself in the places of the village. */
const HUMS: Partial<Record<WorkshopKind, readonly Hum[]>> = {
  healer: ['fire'], oven: ['fire'], smokehouse: ['fire'], foundry: ['fire'], brewery: ['fire', 'brew'],
  well: ['water'], washhouse: ['water'], baths: ['water'],
  apiary: ['bees'], pen: ['sheep'], stable: ['ox'], schoolhouse: ['school'],
};
/** How far around the eye the trees are counted, in tiles, and how many make a wood. */
const AROUND = 6;
const A_WOOD = 34;

/** Everything there is to hear from where the eye is, at this frame. */
export function scapeOf(state: GameState, scene: Scene, camera: Camera, rain: number, snow: number, t: number): Scape {
  const hums = new Map<Hum, Whence>();
  const hum = (kind: Hum, x: number, y: number, z: number): void => {
    const at = earshot(camera, x, y, z);
    if (at.near > (hums.get(kind)?.near ?? 0.01)) hums.set(kind, at);
  };
  const from = (b: Building, kind: Hum): void => hum(kind, b.x, 0.3, b.y);
  const lit = litFire(state);
  if (lit) from(lit, 'fire');
  for (const b of state.buildings) {
    if (b.progress < 1) continue;
    for (const kind of HUMS[b.kind as WorkshopKind] ?? []) from(b, kind);
    if (b.monument?.shape === 'well') from(b, 'water');
    else if (b.monument?.shape === 'forge') from(b, 'fire');
  }
  for (const h of scene.hens) hum('hens', h.x, 0.1, h.z);
  for (const s of scene.sheep) hum('sheep', s.x, 0.1, s.z);
  for (const z of scene.sleepers) hum('sleep', z.x, z.y, z.z);

  let crowd = state.rank >= TOWN ? 2 + (state.rank - TOWN) * 2 : 0;
  for (const s of state.settlers) {
    const d = scene.folk.drawn.get(s.id);
    if (d && !(s.task.kind === 'sleep' && s.task.phase === 'sleep')) crowd += earshot(camera, d.x, d.y, d.z).near * 2;
  }

  let trees = 0;
  const cx = Math.round(camera.x);
  const cy = Math.round(camera.y);
  for (let y = Math.max(0, cy - AROUND); y <= Math.min(state.h - 1, cy + AROUND); y++) {
    for (let x = Math.max(0, cx - AROUND); x <= Math.min(state.w - 1, cx + AROUND); x++) {
      const { node } = state.tiles[y * state.w + x];
      if (node?.kind === 'tree' && node.amount >= 3) trees++;
    }
  }

  return {
    close: closeness(camera.zoom),
    sea: 1 - smoothstep(-2, 7, scene.land?.coast(camera.x, camera.y) ?? 7),
    woods: Math.min(1, trees / A_WOOD),
    rain,
    snow,
    crowd: 1 - Math.exp(-crowd / 26),
    hums,
    noises: scene.folk.noises.flatMap(({ din, x, y, z, force }) => {
      const at = earshot(camera, x, y, z);
      return at.near > 0.02 ? [{ din, force, ...at }] : [];
    }),
    beat: (t / DANCE_BEAT) % 1,
  };
}
