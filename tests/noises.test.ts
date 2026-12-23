import { describe, expect, it } from 'vitest';
import { DANCE_BEAT } from '../src/audio/scape';
import { syllables, voiceOf } from '../src/audio/voices';
import { Camera } from '../src/render/camera';
import { AT_PLACE, BLOW, LANDS, WITH_TOOL, blowAt } from '../src/render/doings';
import { earshot, pulse } from '../src/render/noises';

/** When each stroke is heard over some time, one entry a stroke. */
function strokes(id: number, how: Parameters<typeof pulse>[1], seconds: number): number[] {
  const out: number[] = [];
  let was: number | null = null;
  for (let t = 100; t < 100 + seconds; t += 1 / 120) {
    const p = pulse(id, how, t);
    if (!p) return [];
    if (was !== null && p.turn !== was) out.push(t);
    was = p.turn;
  }
  return out;
}

describe('what a gesture sounds like', () => {
  it('is heard when the tool lands, once a blow', () => {
    for (const id of [1, 2, 7, 40]) {
      const heard = strokes(id, { pose: 'swing', tool: 'axe' }, 20);
      expect(heard.length).toBeGreaterThanOrEqual(Math.floor(20 / BLOW) - 1);
      expect(heard.length).toBeLessThanOrEqual(Math.ceil(20 / BLOW));
      for (const t of heard) expect(Math.abs(blowAt(t, id) - LANDS)).toBeLessThan(0.02);
    }
  });

  it('goes with what is in the hands', () => {
    const din = (how: Parameters<typeof pulse>[1]) => pulse(3, how, 5)?.din;
    expect(din({ pose: 'swing', tool: 'axe' })).toBe('chop');
    expect(din({ pose: 'swing', tool: 'pick' })).toBe('pick');
    expect(din({ pose: 'swing', tool: 'hammer' })).toBe('knock');
    expect(din(WITH_TOOL.sickle)).toBe('reap');
    expect(din(WITH_TOOL.drum)).toBe('drum');
    expect(din(AT_PLACE.well)).toBe('creak');
    expect(din(AT_PLACE.washhouse)).toBe('splash');
    expect(din(AT_PLACE.foundry)).toBe('bellows');
    expect(din({ pose: 'stand' })).toBeUndefined();
    expect(din({ pose: 'lie' })).toBeUndefined();
  });

  it('never comes in a hail, nor so seldom that nobody would hear it', () => {
    for (const how of [...Object.values(AT_PLACE), ...Object.values(WITH_TOOL)]) {
      const n = strokes(11, how, 60).length;
      expect(n, JSON.stringify(how)).toBeLessThan(60 * 3.5);
      if (n) expect(n, JSON.stringify(how)).toBeGreaterThan(6);
    }
  });

  it('has everybody land on the same beat around the fire', () => {
    const [a, b] = [strokes(4, { pose: 'stand', gesture: 'dance' }, 10), strokes(9, { pose: 'stand', gesture: 'dance' }, 10)];
    expect(a).toEqual(b);
    expect((a[a.length - 1]! - a[0]!) / (a.length - 1)).toBeCloseTo(DANCE_BEAT, 2);
  });
});

describe('from where one listens', () => {
  const camera = (zoom: number): Camera => {
    const c = new Camera();
    c.limits = { x0: 0, y0: 0, x1: 40, y1: 40 };
    c.resize(1600, 900);
    c.jump(20, 20);
    c.goal.zoom = zoom;
    c.arrive();
    c.step(0, () => 0, true);
    return c;
  };
  it('is louder up close, and in the middle of the picture', () => {
    const near = (zoom: number, x: number, z: number) => earshot(camera(zoom), x, 0, z).near;
    expect(near(4, 20, 20)).toBeGreaterThan(near(1.4, 20, 20));
    expect(near(1.4, 20, 20)).toBeGreaterThan(near(0.6, 20, 20));
    expect(near(2, 20, 20)).toBeGreaterThan(near(2, 24, 24));
    expect(near(4, 2, 2)).toBeLessThan(0.02);
  });
  it('has a left and a right', () => {
    const c = camera(2);
    const right = c.view.right;
    expect(earshot(c, 20 + right[0] * 3, 0, 20 + right[2] * 3).pan).toBeGreaterThan(0.1);
    expect(earshot(c, 20 - right[0] * 3, 0, 20 - right[2] * 3).pan).toBeLessThan(-0.1);
  });
});

describe('a voice', () => {
  it('says as many syllables as are written', () => {
    expect(syllables('Bonjour').length).toBe(2);
    expect(syllables('Il fait beau aujourd’hui.').length).toBe(6);
    // The e nobody says, and the one that is all there is.
    expect(syllables('une belle pomme').length).toBe(3);
    expect(syllables('je').length).toBe(1);
    expect(syllables('').length).toBe(1);
    expect(syllables('?!').length).toBe(1);
    expect(syllables('a'.repeat(3) + ' la la la'.repeat(40)).length).toBe(14);
  });
  it('is nobody else’s, and higher in a child', () => {
    const grown = Array.from({ length: 12 }, (_, id) => voiceOf(id, false).pitch);
    expect(new Set(grown.map(Math.round)).size).toBe(12);
    expect(voiceOf(5, false)).toEqual(voiceOf(5, false));
    for (let id = 0; id < 12; id++) expect(voiceOf(id, true).pitch).toBeGreaterThan(grown[id]!);
  });
});
