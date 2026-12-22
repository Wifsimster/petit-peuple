/**
 * How large the interface is drawn. A window can be a small laptop's or a
 * television's across the room: the interface grows with it by itself, and
 * whoever wants it larger or smaller than that says so in the settings.
 * Everything follows the size of the root (see scripts/rem.ts), but what is
 * drawn on a canvas, which is told the scale.
 */

const STORE_KEY = 'petit-peuple-size';

export type Size = 'small' | 'normal' | 'large' | 'huge';
export const SIZES: Record<Size, string> = { small: 'Petite', normal: 'Normale', large: 'Grande', huge: 'Très grande' };
const TIMES: Record<Size, number> = { small: 0.9, normal: 1, large: 1.2, huge: 1.45 };

/** The window it was drawn for: a larger one enlarges it as much, up to the last figure. */
const HOME = { width: 1500, height: 820, most: 2.5 };
/** Widths from which the style sheets lay things out more broadly. Enlarged, each layout still needs that much. */
const LAYOUTS = [1181, 961, 761, 340];
/** The lowest window in which everything still fits. */
const LOW = 540;

/** How much larger than usual such a window is: the village itself is seen that much closer, or a wide screen would only show more woods around it. */
export const ampleness = (width: number, height: number): number => Math.max(1, Math.min(width / HOME.width, height / HOME.height, HOME.most));
/** How large the interface would like to be drawn there, whether or not everything then fits. */
const wished = (size: Size, width: number, height: number): number => ampleness(width, height) * TIMES[size];

export function scaleFor(size: Size, width: number, height: number): number {
  const wish = wished(size, width, height);
  if (wish <= 1) return wish;
  const least = LAYOUTS.find((w) => w <= width) ?? width;
  // In steps of a twentieth: dragging the edge of the window does not make every letter tremble.
  return Math.max(1, Math.floor(Math.min(wish, width / least, height / LOW) * 20 + 1e-6) / 20);
}

function stored(): Size {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw && raw in SIZES ? (raw as Size) : 'normal';
  } catch {
    return 'normal';
  }
}

let size: Size = 'normal';
let scale = 1;
let told: (scale: number, ample: number) => void = () => {};

export const interfaceSize = (): Size => size;
export const interfaceScale = (): number => scale;
/** What was asked for does not fit in this window. */
export const cramped = (): boolean => scale < wished(size, innerWidth, innerHeight) - 0.05;

function fit(): void {
  scale = scaleFor(size, innerWidth, innerHeight);
  document.documentElement.style.setProperty('--ui', String(scale));
  told(scale, ampleness(innerWidth, innerHeight));
}

export function chooseSize(next: Size): void {
  size = next;
  try {
    localStorage.setItem(STORE_KEY, next);
  } catch {
    // Full or forbidden storage: the choice lasts for this session only.
  }
  fit();
}

/** Sizes the interface for this window, and again whenever the window changes; `tell` for what is not a style sheet. */
export function startSize(tell: (scale: number, ample: number) => void): void {
  told = tell;
  size = stored();
  fit();
  addEventListener('resize', fit);
}
