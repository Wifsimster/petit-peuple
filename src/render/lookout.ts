import type { GameState } from '../sim/types';
import { isWorkshop } from '../sim/workshops';
import { tileAt } from '../sim/world';
import { PLACE_TOP } from './assets/workshops';

/**
 * Where to stand to see someone: from low down, a house or a tree on the near
 * side hides whoever is behind it. One turns around them first, and rises when
 * there is no clear side. This only looks at the plan of the island.
 */

/** Something that stands: where it is from someone, how wide on each side, and how tall. */
interface Screen {
  dx: number;
  dy: number;
  wide: number;
  tall: number;
}

/** What one sees over. */
const FLAT = new Set(['farm', 'campfire']);
const HOUSE = { wide: 0.68, tall: 1.4 };
const TREE = { wide: 0.6, tall: 1.75 };
/** Tiles beyond which nothing hides anyone. */
const FAR = 4;
/** How steeply the eye looks down when it is close, and how much more it may. */
const LOW = 0.5;
const RISES = [0, 0.18, 0.36] as const;

function around(state: GameState, x: number, y: number): Screen[] {
  const out: Screen[] = [];
  for (const b of state.buildings) {
    if (FLAT.has(b.kind) || Math.hypot(b.x - x, b.y - y) >= FAR) continue;
    out.push({ dx: b.x - x, dy: b.y - y, wide: HOUSE.wide, tall: isWorkshop(b.kind) ? PLACE_TOP[b.kind] : HOUSE.tall });
  }
  for (let ty = Math.ceil(y - FAR); ty <= y + FAR; ty++) {
    for (let tx = Math.ceil(x - FAR); tx <= x + FAR; tx++) {
      if (tileAt(state, tx, ty)?.node?.kind === 'tree') out.push({ dx: tx - x, dy: ty - y, ...TREE });
    }
  }
  return out;
}

function behind(screens: readonly Screen[], yaw: number, rise: number): number {
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  const slope = Math.tan(LOW + rise);
  let sum = 0;
  for (const o of screens) {
    const along = o.dx * s + o.dy * c;
    const reach = o.tall / slope;
    if (along < 0.15 || along > reach) continue;
    const across = Math.abs(o.dx * c - o.dy * s);
    sum += Math.min(1, Math.max(0, (o.wide + 0.35 - across) / 0.35)) * (1 - (along / reach) ** 3);
  }
  return sum;
}

/** How much stands in the way when (x, y) is seen from the side of `yaw`: 0 when nothing does, about 1 behind a wall. */
export function hidden(state: GameState, x: number, y: number, yaw: number, rise = 0): number {
  return behind(around(state, x, y), yaw, rise);
}

/** From where someone is best seen, given the way they are looking: their face, two people in profile, or over a shoulder what they look at. */
export interface Regard {
  face: number;
  side: 'front' | 'profile' | 'back';
}

/** What it costs to miss the good side: 0 there, 1 at the worst. */
function missed(regard: Regard | null, yaw: number): number {
  if (!regard) return 0;
  const c = Math.cos(yaw - regard.face);
  return regard.side === 'profile' ? c * c : (regard.side === 'front' ? 1 - c : 1 + c) / 2;
}

/** From which side to look at (x, y), as near as possible to `from`, and how much to rise above the usual height. */
export function vantage(state: GameState, x: number, y: number, from: number, regard: Regard | null = null): { yaw: number; tilt: number } {
  const screens = around(state, x, y);
  const half = 16;
  let best = { yaw: from, tilt: 0 };
  let least = Infinity;
  for (const tilt of RISES) {
    for (let k = -half + 1; k <= half; k++) {
      const turn = (k * Math.PI) / half;
      // To be seen comes first, then the good side; then not to turn, nor rise, for nothing.
      const cost = behind(screens, from + turn, tilt) * 1.8 + missed(regard, from + turn) * 0.7 + Math.abs(turn) * 0.13 + tilt * 3;
      if (cost < least - 1e-9) {
        least = cost;
        best = { yaw: from + turn, tilt };
      }
    }
  }
  return best;
}
