/** A bubble to be placed: the middle of its foot on the picture, and its size, in pixels. */
export interface Bubble {
  x: number;
  foot: number;
  w: number;
  h: number;
  /** Whoever speaks is off the picture, behind a panel, or so close to either that their words would be cut: nothing is shown, and no room taken. */
  away?: boolean;
}

/** A part of the picture that a panel covers, in pixels. */
export interface Sheet {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Pixels a bubble may rise above whoever speaks: beyond, one no longer knows who it was. */
export const LIFT = 74;
const GAP = 4;

/** Punctuation the French way: it never starts a line, and neither does a closing quote. */
const bound = (text: string): string => text.replace(/ (?=[?!:;»])/g, '\u00a0').replace(/« /g, '«\u00a0');

function fill(words: readonly string[], most: number, measure: (line: string) => number): string[] {
  const lines: string[] = [];
  for (const word of words) {
    const next = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && measure(next) <= most) lines[lines.length - 1] = next;
    else lines.push(word);
  }
  return lines;
}

/** Cuts a text in lines no wider than `most`, as few as possible, and of much the same length: no word left alone on the last one. */
export function wrap(text: string, most: number, measure: (line: string) => number): string[] {
  const words = bound(text).split(' ').filter(Boolean);
  let lines = fill(words, most, measure);
  if (lines.length < 2) return lines;
  let least = most / 2;
  let wide = most;
  while (wide - least > 4) {
    const middle = (wide + least) / 2;
    const tried = fill(words, middle, measure);
    if (tried.length > lines.length) least = middle;
    else {
      wide = middle;
      lines = tried;
    }
  }
  return lines;
}

/** What is left to be read, across, between `y0` and `y1`, around someone at `x`: up to the edges of the picture, or to the panels on either side of them. */
export function room(x: number, y0: number, y1: number, wide: number, sheets: readonly Sheet[]): [number, number] {
  let left = 0;
  let right = wide;
  for (const s of sheets) {
    if (s.y0 >= y1 || s.y1 <= y0) continue;
    if (x < (s.x0 + s.x1) / 2) right = Math.min(right, s.x0);
    else left = Math.max(left, s.x1);
  }
  return [left, right];
}

/**
 * The middle of a bubble `w` wide over someone at `x`, on a picture that goes
 * from `left` to `right`: over them, but pushed back inside where the edge
 * would cut it, as far as its tail can still come from under it.
 */
export function inside(x: number, w: number, right: number, left = 0): number {
  const least = left + w / 2 + 8;
  const most = right - w / 2 - 8;
  const wish = most < least ? (left + right) / 2 : Math.min(most, Math.max(least, x));
  const reach = Math.max(0, w / 2 - 20);
  return Math.min(x + reach, Math.max(x - reach, wish));
}

/**
 * Finds a place for every bubble, the first ones first: how far each one rises
 * so as to stand over the others rather than on top of them, or null where
 * there are too many to be read, or no room left under `top`.
 */
export function arrange(bubbles: readonly Bubble[], top = -Infinity): Array<number | null> {
  const taken: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
  return bubbles.map(({ x, foot, w, h, away }) => {
    if (away || foot - h < top) return null;
    const x0 = x - w / 2 - GAP / 2;
    const x1 = x + w / 2 + GAP / 2;
    let lift = 0;
    const blocking = (): { y0: number } | undefined => taken.find((o) => o.x0 < x1 && o.x1 > x0 && o.y0 < foot - lift && o.y1 > foot - lift - h);
    for (let o = blocking(); o; o = blocking()) {
      lift = foot - o.y0 + GAP;
      if (lift > LIFT || foot - lift - h < top) return null;
    }
    taken.push({ x0, x1, y0: foot - lift - h, y1: foot - lift });
    return lift;
  });
}
