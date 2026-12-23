import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODELS } from '../src/render/assets';
import { Camera, ZOOM_MAX, ZOOM_MIN } from '../src/render/camera';
import { approach, framing, inFrame } from '../src/render/engine/math';
import { sketch } from '../src/render/engine/mesh';
import { MARGIN, paintWays, shapeLand } from '../src/render/land';
import { guessTier, loadQuality, Pace, saveQuality } from '../src/render/quality';
import { darkness, lightAt } from '../src/render/sky';
import { METROPOLIS, planTown, townKey } from '../src/render/town';
import { CITY, RANK_IDS, TOWN } from '../src/sim/ranks';
import { createGame } from '../src/sim/sim';
import type { GameState, Tile } from '../src/sim/types';

const SEEDS = [1, 2, 3, 4];
const camera = (): Camera => {
  const c = new Camera();
  c.resize(1600, 900);
  c.step(0, () => 0, true);
  return c;
};

describe('camera', () => {
  it('finds back the point of the ground it shows', () => {
    const c = camera();
    c.turn(0.7, 0.1);
    c.step(0, () => 0, true);
    for (const [x, y] of [[20, 20], [14.5, 23], [25, 12.25]]) {
      const p = c.screen(x, c.view.target[1], y);
      const g = c.ground(p.x, p.y);
      expect(g.x).toBeCloseTo(x, 2);
      expect(g.y).toBeCloseTo(y, 2);
    }
  });

  it('keeps under the pointer what is under the pointer when it comes closer', () => {
    const c = camera();
    const before = c.ground(1100, 600);
    c.zoomAt(1100, 600, 1.5);
    c.step(0, () => 0, true);
    const after = c.ground(1100, 600);
    // It also leans down on the way, hence a little slack.
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(0.6);
  });

  it('follows the hand that drags the ground, whichever way it looks', () => {
    for (const yaw of [0, 1.2, 3]) {
      const c = camera();
      c.turn(yaw);
      c.step(0, () => 0, true);
      const held = c.ground(800, 450);
      c.pan(60, 40);
      c.step(0, () => 0, true);
      const p = c.screen(held.x, c.view.target[1], held.y);
      expect(Math.abs(p.x - 860)).toBeLessThan(4);
      expect(Math.abs(p.y - 490)).toBeLessThan(6);
    }
  });

  it('stays over the island and within its zoom', () => {
    const c = camera();
    c.pan(-90000, 90000);
    expect(c.goal.x).toBeGreaterThanOrEqual(c.limits.x0);
    expect(c.goal.x).toBeLessThanOrEqual(c.limits.x1);
    c.zoomAt(800, 450, 1000);
    expect(c.goal.zoom).toBe(ZOOM_MAX);
    c.zoomAt(800, 450, 0.00001);
    expect(c.goal.zoom).toBe(ZOOM_MIN);
  });

  it('leaves out only what does not show', () => {
    const c = camera();
    for (const zoom of [0.6, 1.4, 3]) {
      c.goal.zoom = zoom;
      c.turn(0.5);
      c.step(0, () => 0, true);
      const f = framing(c.view.matrix, [0.6, 0.45, 0.66]);
      let kept = 0;
      for (let x = 0; x < 40; x++) {
        for (let y = 0; y < 40; y++) {
          const shown = [0, 2.8].some((up) => {
            const p = c.screen(x, up, y);
            return p.x > -10 && p.x < 1610 && p.y > -10 && p.y < 910;
          });
          const drawn = inFrame(f, x, 0, y);
          if (shown) expect(drawn).toBe(true);
          if (drawn) kept++;
        }
      }
      if (zoom === 3) expect(kept).toBeLessThan(700);
    }
  });

  it('straightens by the shorter way round', () => {
    const c = camera();
    const usual = c.yaw;
    c.turn(Math.PI * 2 + 0.4);
    c.straighten();
    expect(c.goal.yaw).toBeCloseTo(usual + Math.PI * 2, 5);
  });
});

describe('land', () => {
  it.each(SEEDS)('island %i keeps the middle of every tile what it is', (seed) => {
    const s = createGame(seed);
    const land = shapeLand(s.tiles, s.w, s.h, seed, s.camp);
    expect(land.shape.every(Number.isFinite)).toBe(true);
    let wrong = 0;
    s.tiles.forEach((tile, i) => {
      const x = i % s.w;
      const y = (i - x) / s.w;
      if (land.coast(x, y) > 0 !== (tile.terrain !== 'water')) wrong++;
      // Nobody walks under the sea.
      if (tile.terrain !== 'water') expect(land.height(x, y)).toBeGreaterThan(-0.12);
    });
    expect(wrong / s.tiles.length).toBeLessThan(0.005);
    // The open sea all around, up to the edge of what is modelled.
    expect(land.coast(-MARGIN, -MARGIN)).toBeLessThan(-1);
  });
});

/** An island whose people have climbed to a rank, with houses two tiles apart around the fire. */
function settled(rank: number, seed = 1): GameState {
  const s = createGame(seed);
  s.rank = rank;
  let id = 9000;
  for (let dy = -6; dy <= 6; dy += 2) {
    for (let dx = -6; dx <= 6; dx += 2) {
      const x = s.camp.x + dx;
      const y = s.camp.y + dy;
      const tile = s.tiles[y * s.w + x] as Tile;
      if (tile.terrain !== 'grass' || tile.building !== null || (dx === 0 && dy === 0)) continue;
      tile.node = null;
      tile.building = ++id;
      s.buildings.push({ ...(s.buildings[0] ?? { progress: 1, done: true }), id, kind: 'house', x, y } as GameState['buildings'][number]);
    }
  }
  return s;
}

describe('town', () => {
  it('is only a camp at first', () => {
    const town = planTown(settled(0), undefined);
    expect(town.streets).toBeNull();
    expect(town.wall).toEqual([]);
    expect(town.yards).toEqual([]);
  });

  it('grows walls, then stone ones, then quarters by the sea', () => {
    expect(planTown(settled(TOWN - 1), undefined).wall).toEqual([]);
    const town = planTown(settled(TOWN), undefined);
    expect(town.wallKind).toBe('palisade');
    expect(town.wall.some((p) => p.gate)).toBe(true);
    expect(planTown(settled(CITY), undefined).wallKind).toBe('stone');
    expect(planTown(settled(CITY), undefined).outskirts).toEqual([]);
    expect(planTown(settled(METROPOLIS), undefined).outskirts.length).toBeGreaterThan(5);
  });

  it.each(SEEDS)('island %i: nothing is ever laid on water, on a building or in the middle of a street', (seed) => {
    for (let rank = 0; rank < RANK_IDS.length; rank++) {
      const s = settled(rank, seed);
      const town = planTown(s, undefined);
      const tile = (x: number, y: number): Tile => s.tiles[Math.round(y) * s.w + Math.round(x)] as Tile;
      for (const p of [...town.yards, ...town.stalls, ...town.outskirts]) {
        expect(tile(p.x, p.y).terrain).not.toBe('water');
        expect(tile(p.x, p.y).building).toBeNull();
        expect(town.streets?.tiles.has(p.y * s.w + p.x)).toBe(false);
      }
      for (const [, , x, y] of town.streets?.trails ?? []) expect(tile(x, y).terrain).not.toBe('water');
      const spots = [...town.yards, ...town.stalls].map((p) => p.y * s.w + p.x);
      expect(new Set(spots).size).toBe(spots.length);
    }
  });

  it('is planned again only when something changed', () => {
    const s = settled(CITY);
    const key = townKey(s, undefined);
    s.time += 1000;
    expect(townKey(s, undefined)).toBe(key);
    s.buildings.pop();
    expect(townKey(s, undefined)).not.toBe(key);
    expect(planTown(s, undefined)).toEqual(planTown(s, undefined));
  });

  it('paints its streets where people walk', () => {
    const s = settled(TOWN);
    const land = shapeLand(s.tiles, s.w, s.h, 1, s.camp);
    const town = planTown(s, undefined);
    const ways = paintWays(land, town.streets && { ...town.streets, width: town.width, square: town.square }, []);
    const red = (x: number, y: number): number => ways.data[(Math.floor((y - land.origin) * 16) * ways.size + Math.floor((x - land.origin) * 16)) * 4];
    expect(red(s.camp.x, s.camp.y)).toBeGreaterThan(128);
    expect(red(0, 0)).toBe(0);
  });
});

describe('sketches', () => {
  it.each(Object.keys(MODELS))('%s keeps its shape from afar, for no more triangles', (name) => {
    const full = MODELS[name]();
    const far = sketch(MODELS[name]);
    expect(far.idx.length).toBeGreaterThan(0);
    expect(far.idx.length).toBeLessThanOrEqual(full.idx.length);
    // Its fewer leaves are larger: a crown may differ by a leaf, never by a branch.
    expect(Math.abs(far.top - full.top)).toBeLessThan(0.16);
    expect(Math.abs(far.radius - full.radius)).toBeLessThan(0.16);
    // The switch is off again: the next model is built in full.
    expect(MODELS[name]().idx.length).toBe(full.idx.length);
  });
});

describe('light', () => {
  const clear = { rain: 0, dry: 0, frost: 0 };
  const seasons = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]] as const;
  it('never breaks, at any hour of any season and weather', () => {
    for (const season of seasons) {
      for (const w of [clear, { rain: 1, dry: 0, frost: 0 }, { rain: 0, dry: 1, frost: 0 }, { rain: 0, dry: 0, frost: 1 }]) {
        for (let phase = 0; phase <= 1; phase += 0.01) {
          const l = lightAt(phase, { ...w, season });
          const all = [...l.sun, ...l.sunColor, ...l.sky, ...l.ground, ...l.haze, l.density, l.exposure, ...l.grass.flat(), ...l.deep];
          expect(all.every((v) => Number.isFinite(v) && v >= -1 && v < 6)).toBe(true);
          expect(Math.hypot(...l.sun)).toBeCloseTo(1, 5);
          expect(l.sun[1]).toBeGreaterThan(0.2);
        }
      }
    }
  });
  it('moves without a jump, from one day to the next as well', () => {
    let before = lightAt(0.999, { ...clear, season: seasons[1] });
    for (let phase = 0; phase < 1; phase += 0.001) {
      const now = lightAt(phase, { ...clear, season: seasons[1] });
      expect(Math.abs(now.exposure - before.exposure)).toBeLessThan(0.03);
      expect(Math.abs(now.sunColor[0] - before.sunColor[0])).toBeLessThan(0.2);
      before = now;
    }
    expect(darkness(0.3)).toBe(0);
    expect(darkness(0.85)).toBe(1);
  });
});

describe('quality', () => {
  afterEach(() => vi.unstubAllGlobals());
  const store = (): Map<string, string> => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
    return kept;
  };

  it('remembers the choice and forgets what it does not know', () => {
    const kept = store();
    expect(loadQuality()).toBe('auto');
    saveQuality('ultra');
    expect(loadQuality()).toBe('ultra');
    kept.set('petit-peuple-graphics', 'cinema');
    expect(loadQuality()).toBe('auto');
  });

  it('guesses from the card', () => {
    expect(guessTier('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)')).toBe('high');
    expect(guessTier('ANGLE (Intel, Intel(R) UHD Graphics 620)')).toBe('medium');
    expect(guessTier('Google SwiftShader')).toBe('low');
  });

  it('steps down only when the machine keeps being slow, and finds it back at the next start', () => {
    store();
    const pace = new Pace('GeForce RTX');
    for (let i = 0; i < 600; i++) expect(pace.tick(1 / 60)).toBe(false);
    // Coming back from a hidden tab is no reason to give anything up.
    expect(pace.tick(3)).toBe(false);
    let changes = 0;
    for (let i = 0; i < 80 && !changes; i++) if (pace.tick(1 / 20)) changes++;
    expect(pace.tier).toBe('medium');
    expect(new Pace('GeForce RTX').tier).toBe('medium');
    for (let i = 0; i < 40; i++) pace.tick(1 / 10);
    expect(pace.tier).toBe('low');
    // Then the picture itself gets coarser, but never past what can be read.
    for (let i = 0; i < 3000; i++) pace.tick(1 / 10);
    expect(pace.squeeze).toBeLessThan(0.7);
    expect(pace.squeeze).toBeGreaterThanOrEqual(0.5);
  });
});

describe('a value on its way somewhere', () => {
  it('stops there: past its goal it would come back at the next picture, and what it moves would shake for ever', () => {
    let at = 0;
    for (let i = 0; i < 200; i++) at = approach(at, 1, 0.024);
    expect(at).toBe(1);
    expect(approach(at, 1, 0.024)).toBe(1);
    expect(approach(1, 0, 0.3)).toBeCloseTo(0.7);
    expect(approach(0.1, 0, 0.3)).toBe(0);
  });
});
