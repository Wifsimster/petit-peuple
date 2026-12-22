/** A bubble to be placed: the middle of its foot on the picture, and its size, in pixels. */
export interface Bubble {
  x: number;
  foot: number;
  w: number;
  h: number;
}

/** Pixels a bubble may rise above whoever speaks: beyond, one no longer knows who it was. */
export const LIFT = 74;
const GAP = 4;

/**
 * Finds a place for every bubble, the first ones first: how far each one rises
 * so as to stand over the others rather than on top of them, or null where
 * there are too many to be read.
 */
export function arrange(bubbles: readonly Bubble[]): Array<number | null> {
  const taken: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
  return bubbles.map(({ x, foot, w, h }) => {
    const x0 = x - w / 2 - GAP / 2;
    const x1 = x + w / 2 + GAP / 2;
    let lift = 0;
    const blocking = (): { y0: number } | undefined => taken.find((o) => o.x0 < x1 && o.x1 > x0 && o.y0 < foot - lift && o.y1 > foot - lift - h);
    for (let o = blocking(); o; o = blocking()) {
      lift = foot - o.y0 + GAP;
      if (lift > LIFT) return null;
    }
    taken.push({ x0, x1, y0: foot - lift - h, y1: foot - lift });
    return lift;
  });
}
