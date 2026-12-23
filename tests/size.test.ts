import { describe, expect, it } from 'vitest';
import { rem } from '../scripts/rem';
import { inside, room, wrap } from '../src/render/bubbles';
import { Camera } from '../src/render/camera';
import { SIZES, ampleness, scaleFor, type Size } from '../src/ui/size';

describe('a style sheet that follows the size of the root', () => {
  it('turns lengths into rem, but hairlines', () => {
    expect(rem('16px')).toBe('1rem');
    expect(rem('-20px -22px 0')).toBe('-1.25rem -1.375rem 0');
    expect(rem('min(470px, calc(100vw - 436px))')).toBe('min(29.375rem, calc(100vw - 27.25rem))');
    expect(rem('1.5px solid var(--line)')).toBe('1.5px solid var(--line)');
    expect(rem('inset 0 2px 6px #aabbcc')).toBe('inset 0 2px 0.375rem #aabbcc');
  });
  it('leaves names, colours and pictures alone', () => {
    for (const value of ['var(--gap-12px)', '#12ab34', 'url("data:image/svg+xml,%3Csvg style=\'width:24px\'%3E")', '0.86rem', '40%']) expect(rem(value)).toBe(value);
    expect(rem('url("data:x 9px") center / 32px no-repeat')).toBe('url("data:x 9px") center / 2rem no-repeat');
  });
  it('says the same when read twice', () => {
    expect(rem(rem('4px 48px'))).toBe(rem('4px 48px'));
  });
});

describe('the size of the interface', () => {
  const windows: Array<[number, number]> = [[390, 844], [820, 1180], [1024, 700], [1280, 640], [1366, 640], [1440, 810], [1920, 970], [2560, 1300], [3840, 2000]];
  it('is the usual one up to an ordinary window, and grows with a larger one', () => {
    for (const [w, h] of windows.slice(0, 6)) expect(scaleFor('normal', w, h)).toBe(1);
    expect(scaleFor('normal', 1920, 970)).toBeCloseTo(1.15);
    expect(scaleFor('normal', 2560, 1300)).toBeCloseTo(1.55);
    expect(scaleFor('normal', 3840, 2000)).toBeCloseTo(2.4);
    // A very wide but low window has no more room in height.
    expect(scaleFor('normal', 3440, 820)).toBe(1);
  });
  it('gives what was asked for, in order, as far as the window allows', () => {
    const sizes = Object.keys(SIZES) as Size[];
    for (const [w, h] of windows) {
      const scales = sizes.map((s) => scaleFor(s, w, h));
      expect([...scales].sort((a, b) => a - b)).toEqual(scales);
      expect(scales[0]).toBeLessThan(scales[1]!);
    }
    expect(scaleFor('large', 1920, 1080)).toBeGreaterThan(scaleFor('normal', 1920, 1080));
  });
  it('never leaves a layout less room than it was drawn for', () => {
    for (const [w, h] of windows) {
      const scale = scaleFor('huge', w, h);
      const least = [1181, 961, 761, 340].find((b) => b <= w)!;
      expect(w / scale).toBeGreaterThanOrEqual(least - 1);
      expect(h / scale).toBeGreaterThanOrEqual(540 - 1);
    }
  });
  it('shows on a wide screen the same village as on a small one, only larger', () => {
    const seen = (w: number, h: number): { x: number; y: number } => {
      const c = new Camera();
      c.resize(w, h);
      c.ample = ampleness(w, h);
      c.step(0, () => 0, true);
      const p = c.screen(24, 0, 18);
      return { x: p.x / w, y: p.y / h };
    };
    const small = seen(1500, 820);
    const large = seen(3000, 1640);
    expect(large.x).toBeCloseTo(small.x, 5);
    expect(large.y).toBeCloseTo(small.y, 5);
  });
});

describe('the words of a bubble', () => {
  const measure = (line: string): number => line.length * 7;
  it('never starts a line with French punctuation', () => {
    for (const text of ['Tu te vois vieillir au bord de la mer ?', 'Il dit « bonjour » à tout le monde : quelle drôle d’idée !']) {
      for (const most of [90, 120, 150, 210]) for (const line of wrap(text, most, measure)) expect(line).not.toMatch(/^[?!:;»]|«$/);
    }
  });
  it('fits, in lines of much the same length, without losing a word', () => {
    const text = 'Je me souviens du tout premier feu, et de la nuit qui a suivi';
    for (const [most, count] of [[170, 3], [240, 2]] as const) {
      const lines = wrap(text, most, measure);
      expect(lines.join(' ')).toBe(text);
      expect(lines).toHaveLength(count);
      const lengths = lines.map(measure);
      expect(Math.max(...lengths)).toBeLessThanOrEqual(most);
      expect(Math.min(...lengths)).toBeGreaterThan(Math.max(...lengths) * 0.6);
    }
  });
  it('keeps a word longer than the bubble whole', () => {
    expect(wrap('Anticonstitutionnellement', 60, measure)).toEqual(['Anticonstitutionnellement']);
  });
  it('is pushed back inside the picture, the tail still under it', () => {
    expect(inside(500, 200, 1000)).toBe(500);
    expect(inside(60, 200, 1000)).toBe(108);
    expect(inside(960, 200, 1000)).toBe(892);
    // Too far out: it goes no further than its tail can reach.
    expect(inside(0, 200, 1000)).toBe(80);
  });
  it('is read between the panels, not behind them', () => {
    const list = { x0: 12, y0: 80, x1: 340, y1: 640 };
    const panel = { x0: 1100, y0: 70, x1: 1428, y1: 430 };
    const both = [list, panel];
    expect(room(600, 300, 340, 1440, both)).toEqual([340, 1100]);
    // Under the panel on the right there is nothing in the way.
    expect(room(600, 500, 540, 1440, both)).toEqual([340, 1440]);
    // Next to the list, the bubble steps aside; behind it, there is no room at all.
    expect(inside(380, 200, 1100, 340)).toBe(448);
    const [left, right] = room(100, 300, 340, 1440, both);
    expect([left, right]).toEqual([0, 12]);
    expect(inside(100, 200, right, left) + 100).toBeGreaterThan(right);
    // Something in the middle, like great news, is passed on either side.
    const news = { x0: 560, y0: 60, x1: 880, y1: 140 };
    expect(room(500, 90, 120, 1440, [news])).toEqual([0, 560]);
    expect(room(900, 90, 120, 1440, [news])).toEqual([880, 1440]);
  });
});
