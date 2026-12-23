import type { SiteKind, Speciality } from '../sim/types';
import { ink } from './engine/gl';
import { dice, placed } from './engine/math';
import { place, plots, rock, roomOf, tree, TREE_KINDS, trodden, vessel, walkers, type Pose } from './miniatures';
import { Studio } from './studio';

/**
 * A postcard of somewhere far away: what one would see, standing a little
 * above it, of a village, of those on the road, or of a land where nobody
 * lives. The sky and the ground are painted; what stands on them are the
 * models of the map and of the island, so that a hut is the same hut
 * everywhere. The same place at the same season always gives the same card.
 */

export interface View {
  /** What kind of land it is; those at sea have nothing but water around them. */
  land: SiteKind | 'sea';
  season: number;
  /** Tells two neighbours of the same kind apart. */
  seed: number;
  /** What stands in the middle of it, if anything does. */
  of?: { place: number; speciality: Speciality | null; twin: number } | { walkers: number; who: number } | { sail: string; crew: number; who: number };
}

/** The size of a card, and how many pixels each of its points is worth. */
const W = 320;
const H = 168;
const FINE = 2;
/** Where the sky meets the rest, and how steeply everything is looked down on. */
const FAR = 66;
const PITCH = 0.42;

/** By season: the sky from the top down, the grass from afar to near, the water from afar to near, and the haze over what is far. */
const SKY = [['#86cdf0', '#e4f5f1'], ['#63b8e8', '#d9f0f3'], ['#86b4d6', '#f8e2bd'], ['#a3bfd4', '#eff4f7']] as const;
const GRASS = [['#b3dc7c', '#7cc051'], ['#a2d168', '#66ad43'], ['#d8c36c', '#ab9a48'], ['#f5f9fc', '#d3e1ea']] as const;
const SEA = [['#a5e2e4', '#35a0c6'], ['#8fdbe2', '#2796c4'], ['#a9d6da', '#3a8fb4'], ['#c3e0e8', '#5b9ab8']] as const;
const HAZE = [['#9dc4c6', '#9cc58a'], ['#8dbdca', '#84b777'], ['#b4b5b4', '#c0a867'], ['#c4d3df', '#dde7ee']] as const;

/** Trees, rocks and fields already photographed: they come back on every card. */
interface Cut {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
  unit: number;
}
const cuts = new Map<string, Cut>();

/** Photographs a pose twice as fine as asked, and brings it down: at this size every edge counts. */
function cut(pose: Pose, unit: number, snow: number, shade: number, rough = true): Cut {
  const studio = Studio.shared;
  const photo = studio.shoot(pose, { unit: unit * 2, yaw: 0, pitch: PITCH, sun: 1.2, ground: shade, snow, rough });
  const { w, h } = studio.size;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w / 2);
  canvas.height = Math.ceil(h / 2);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo, 0, 0, w, h, 0, 0, w / 2, h / 2);
  return { canvas, x: studio.foot.x / 2, y: studio.foot.y / 2, unit };
}

const bush = (kind: number, season: number): Pose => (s) => s.batch(`bush${kind % 2}`).add(placed(0, 0, 0, kind), { a: ink(['#8dcf5e', '#64ad4a', '#c98a44', '#a89878'][season]) });
const flowers = (kind: number): Pose => (s) => {
  for (let k = 0; k < 4; k++) s.batch(`flowers${(kind + k) % 6}`).add(placed((k % 2) * 0.4 - 0.2, 0, k * 0.2 - 0.3, k * 2, 1.5));
};

/** Paints the card; `portrait` below keeps it. */
function paint({ land, season, seed, of }: View): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W * FINE;
  canvas.height = H * FINE;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(FINE, 0, 0, FINE, 0, 0);
  const roll = dice(seed * 131 + 7);
  const winter = season === 3;
  const fade = (from: number, to: number, [a, b]: readonly [string, string]): CanvasGradient => {
    const g = ctx.createLinearGradient(0, from, 0, to);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  };

  // The sky: a pale sun, a few clouds.
  ctx.fillStyle = fade(0, FAR + 8, SKY[season]);
  ctx.fillRect(0, 0, W, H);
  const sun = [W * (0.16 + roll() * 0.66), 20 + roll() * 12] as const;
  const glow = ctx.createRadialGradient(sun[0], sun[1], 3, sun[0], sun[1], 96);
  glow.addColorStop(0, 'rgba(255, 252, 232, 0.95)');
  glow.addColorStop(0.09, 'rgba(255, 246, 208, 0.42)');
  glow.addColorStop(0.4, 'rgba(255, 243, 204, 0.14)');
  glow.addColorStop(1, 'rgba(255, 240, 200, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, FAR + 20);
  for (let n = 0; n < 4; n++) {
    const x = roll() * W;
    const y = 10 + roll() * 34;
    const s = 5 + roll() * 7;
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.55 + roll() * 0.3).toFixed(2)})`;
    ctx.beginPath();
    for (const [dx, r] of [[-1.9, 0.62], [-0.9, 0.95], [0.25, 1.2], [1.3, 0.85], [2.2, 0.5]] as const) {
      ctx.moveTo(x + dx * s + r * s, y);
      ctx.arc(x + dx * s, y, r * s, Math.PI, 0);
    }
    ctx.fill();
  }

  /** A line of hills from one side to the other, everything under it filled. */
  const ridge = (base: number, rise: number, fill: string | CanvasGradient, sharp = 0): void => {
    const [a, b, c] = [roll() * 9, roll() * 9, roll() * 9];
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) {
      const soft = 0.5 + 0.32 * Math.sin(x / 41 + a) + 0.18 * Math.sin(x / 17 + b);
      const peak = Math.abs(Math.sin(x / 34 + c)) * 0.7 + Math.abs(Math.sin(x / 13 + a)) * 0.3;
      ctx.lineTo(x, base - rise * (soft * (1 - sharp) + peak * sharp));
    }
    ctx.lineTo(W, H);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const [haze, wood] = HAZE[season];
  const sea = (from: number): void => {
    ctx.fillStyle = fade(from, H, SEA[season]);
    ctx.fillRect(0, from, W, H - from);
    // The light lies on it in short strokes, longer as they come near.
    for (let n = 0; n < 46; n++) {
      const near = roll();
      const y = from + 2 + near * near * (H - from);
      const w = 4 + near * 22;
      const x = roll() * W;
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.16 + roll() * 0.24).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, w / 2, 0.5 + near * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  const meadow = fade(FAR, H, GRASS[season]);

  if (land === 'hills') {
    ridge(FAR + 6, 52, haze, 0.75);
    ridge(FAR + 10, 30, wood, 0.35);
  } else if (land !== 'island' && land !== 'sea' && land !== 'coast') {
    ridge(FAR + 4, 17, haze);
    ridge(FAR + 6, 8, wood);
  } else {
    ridge(FAR + 1, 9, haze);
    sea(FAR);
  }

  // The ground. On a coast the shore runs across; an island is all shore.
  const beach = winter ? '#e6e2d4' : '#f2dcaa';
  const isle = (rx: number, ry: number, fill: string | CanvasGradient, y: number): void => {
    ctx.beginPath();
    for (let k = 0; k <= 48; k++) {
      const f = (k / 48) * Math.PI * 2;
      const wave = 1 + 0.035 * Math.sin(f * 3 + seed) + 0.025 * Math.sin(f * 5 + seed * 2);
      ctx.lineTo(W / 2 + Math.cos(f) * rx * wave, y + Math.sin(f) * ry * wave);
    }
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const middle = 118;
  if (land === 'island') {
    isle(146, 49, 'rgba(255, 255, 255, 0.5)', middle + 2);
    isle(141, 46, beach, middle);
    isle(127, 38, meadow, middle - 3);
  } else if (land === 'coast') {
    const side = seed % 2 ? 1 : -1;
    const shore = (out: number, fill: string | CanvasGradient): void => {
      const X = (x: number): number => (side === 1 ? x : W - x);
      ctx.beginPath();
      ctx.moveTo(X(W), FAR + 6 - out * 0.3);
      ctx.bezierCurveTo(X(W * 0.66 - out), FAR + 9 - out * 0.3, X(W * 0.3 - out), FAR + 20 - out * 0.5, X(W * 0.13 - out), 116);
      ctx.bezierCurveTo(X(W * 0.05 - out), 138, X(W * 0.1 - out), 152, X(W * 0.02 - out), H);
      ctx.lineTo(X(W), H);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    shore(17, 'rgba(255, 255, 255, 0.5)');
    shore(12, beach);
    shore(0, meadow);
  } else if (land !== 'sea') ridge(FAR + 11, 7, meadow);

  if (land === 'river') {
    // It comes down from the hills and goes by in the foreground, wider and wider.
    const side = seed % 2 ? 1 : -1;
    const X = (x: number): number => W / 2 + side * x;
    const bed = (out: number, fill: string | CanvasGradient): void => {
      ctx.beginPath();
      ctx.moveTo(X(74 - out * 0.3), FAR + 8);
      ctx.bezierCurveTo(X(52 - out), 86, X(150 - out), 92, X(116 - out), 122);
      ctx.bezierCurveTo(X(98 - out), 138, X(66 - out), 146, X(40 - out), H);
      ctx.lineTo(X(126 + out), H);
      ctx.bezierCurveTo(X(134 + out), 148, X(170 + out), 134, X(158 + out), 114);
      ctx.bezierCurveTo(X(150 + out), 94, X(70 + out), 86, X(79 + out * 0.3), FAR + 8);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    bed(4, winter ? '#dfe4e4' : '#d8c88c');
    bed(0, fade(FAR, H, SEA[season]));
  }

  // What grows there, smaller as it is further away, and never where something else stands.
  const things: Array<{ y: number; draw: () => void }> = [];
  const put = (name: string, pose: () => Pose, x: number, y: number, size: number, shade = 0.26): void => {
    const near = 0.34 + 0.66 * ((y - FAR) / (H - FAR));
    things.push({
      y,
      draw: () => {
        const key = `${name}${winter ? ' snow' : ''}`;
        let c = cuts.get(key);
        if (!c) cuts.set(key, (c = cut(pose(), 44, winter ? 0.6 : 0, shade, shade > 0)));
        const s = (size * near * 24) / c.unit;
        ctx.drawImage(c.canvas, x - c.x * s, y - c.y * s, c.canvas.width * s, c.canvas.height * s);
      },
    });
  };
  const some = (kind: keyof typeof TREE_KINDS): number => TREE_KINDS[kind][0] + Math.floor(roll() * (TREE_KINDS[kind][1] - TREE_KINDS[kind][0]));
  const grown = (kind: number) => (): Pose => tree(kind, season);
  const foot = 122;
  const lived = of && 'place' in of ? roomOf(of.place) : null;
  /** Points of the card to a tile, for what stands in the middle. */
  const unit = lived ? Math.min(33, (W * 0.66) / (2 * lived.x), 74 / (lived.z * Math.sin(PITCH) + lived.y * 0.8)) : of && 'walkers' in of ? 62 : 58;
  const clear = lived ? { x: lived.x * unit * 1.06, y: lived.z * unit * Math.sin(PITCH) * 1.2 + 4 } : of ? { x: 78, y: 26 } : { x: 0, y: 0 };
  const open = (x: number, y: number): boolean => {
    if (((x - W / 2) / Math.max(1, clear.x)) ** 2 + ((y - foot) / Math.max(1, clear.y)) ** 2 < 1) return false;
    // Nothing right in front of a village either: it is what one came to see.
    if (clear.x && y > foot && Math.abs(x - W / 2) < clear.x * 0.8) return false;
    if (land === 'island') return ((x - W / 2) / 122) ** 2 + ((y - middle + 3) / 35) ** 2 < 0.94;
    if (land === 'coast') return (seed % 2 ? x : W - x) > W * (0.2 + 0.62 * Math.max(0, 1 - (y - FAR - 6) / 40));
    if (land === 'river') {
      const u = (x - W / 2) * (seed % 2 ? 1 : -1);
      return u < 42 || (u > 150 && y < 92);
    }
    return true;
  };
  const spread = (count: number, from: number, to: number, f: (x: number, y: number) => void): void => {
    for (let n = 0, tries = 0; n < count && tries < count * 9; tries++) {
      const x = roll() * W;
      const y = from + roll() * (to - from);
      if (!open(x, y)) continue;
      n++;
      f(x, y);
    }
  };
  if (land !== 'sea') {
    const woods = { forest: 74, hills: 15, river: 13, plain: 6, coast: 10, island: 7 }[land];
    spread(woods, FAR + 10, H + 12, (x, y) => {
      const kind = some(land === 'hills' || land === 'coast' ? 'pine' : land === 'forest' ? (roll() < 0.5 ? 'pine' : 'oak') : roll() < 0.4 ? 'birch' : 'oak');
      put(`tree${kind}.${season}`, grown(kind), x, y, 0.92 + roll() * 0.3);
    });
    if (land === 'plain') {
      spread(7, FAR + 16, H + 6, (x, y) => {
        const kind = Math.floor(roll() * 5);
        put(`plots${kind}.${season}`, () => plots(kind, season), x, y, 0.95);
      });
    }
    spread(land === 'hills' ? 13 : 3, FAR + 14, H + 4, (x, y) => {
      const kind = Math.floor(roll() * 3);
      put(`rock${kind}`, () => rock(kind), x, y, land === 'hills' ? 1.1 + roll() * 0.9 : 0.8);
    });
    spread(5, FAR + 30, H + 6, (x, y) => {
      const kind = Math.floor(roll() * 2);
      put(`bush${kind}.${season}`, () => bush(kind, season), x, y, 0.95);
    });
    if (!winter) {
      spread(season === 0 ? 9 : 5, FAR + 40, H, (x, y) => {
        const kind = Math.floor(roll() * 6);
        put(`flowers${kind}`, () => flowers(kind), x, y, 0.9, 0);
      });
    }
  }

  // And in the middle, what the card is about.
  if (of) {
    things.push({
      y: foot,
      draw: () => {
        const fine = unit * FINE;
        const stamp = (c: Cut): void => ctx.drawImage(c.canvas, W / 2 - c.x / FINE, foot - c.y / FINE, c.canvas.width / FINE, c.canvas.height / FINE);
        if ('place' in of) {
          const { x, z } = roomOf(of.place);
          ctx.save();
          ctx.translate(W / 2, foot);
          ctx.scale(1, (z * Math.sin(PITCH)) / x);
          trodden(ctx, x * unit, of.place >= 5, winter);
          ctx.restore();
          stamp(cut(place(of.place, of.speciality, of.twin), fine, winter ? 0.72 : 0, 0.28));
        } else if ('walkers' in of) {
          // A path goes by under their feet.
          ctx.beginPath();
          ctx.moveTo(-4, foot + 10);
          ctx.bezierCurveTo(W * 0.3, foot - 6, W * 0.62, foot + 12, W + 4, foot - 14);
          ctx.strokeStyle = winter ? '#d6cbb8' : '#d9ba82';
          ctx.lineWidth = 15;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255, 241, 208, 0.45)';
          ctx.lineWidth = 5;
          ctx.stroke();
          stamp(cut(walkers(of.who, of.walkers, 1), fine, 0, 0.3));
        } else {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
          ctx.lineWidth = 2;
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(W / 2 - unit * 0.4, foot + side * 3);
            ctx.quadraticCurveTo(W / 2 - unit, foot + side * 6, W / 2 - unit * 1.7, foot + side * 14);
            ctx.stroke();
          }
          stamp(cut(vessel(of.sail, of.crew, of.who, null), fine, 0, 0.2));
        }
      },
    });
  }
  things.sort((a, b) => a.y - b.y);
  for (const t of things) t.draw();
  return canvas;
}

/** The cards already painted, by what they show, the last looked at at the end. */
const cards = new Map<string, string>();
const KEPT = 60;

/** The card as an address an `<img>` can point to; '' when this device cannot take photographs. */
export function postcard(view: View): string {
  const key = JSON.stringify(view);
  let url = cards.get(key);
  if (url === undefined) {
    try {
      url = Studio.address(paint(view));
    } catch {
      url = '';
    }
    for (const [old, address] of cards) {
      if (cards.size < KEPT) break;
      cards.delete(old);
      if (address) URL.revokeObjectURL(address);
    }
  }
  cards.delete(key);
  cards.set(key, url);
  return url;
}

/** The card if it is already painted: painting takes a moment, a list of villages asks for one at a time. */
export const painted = (view: View): string | undefined => cards.get(JSON.stringify(view));
