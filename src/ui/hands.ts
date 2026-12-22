import type { Renderer } from '../render/renderer';

/**
 * The hands of the player on the island: a drag slides it, the other button
 * (or two fingers) turns it, the wheel or a pinch comes closer, the keyboard
 * does all three. What a click means is left to `tap`, what hovering shows
 * to `hover`.
 */

export interface Gestures {
  tap(x: number, y: number): void;
  /** Nothing is held down: the mouse passes over (x, y); null when it leaves or starts to drag. */
  hover(at: { x: number; y: number; touch: boolean } | null): void;
}

/** Pixels a hand may tremble before a click becomes a drag. */
const TREMBLE = 5;
/** Radians per pixel of a turning drag. */
const TURN = 0.0065;
const TILT = 0.0035;

/** Keys by where they lie, so that they fall under the same fingers on every keyboard. */
const KEYS: Record<string, [side: number, away: number, turn: number, zoom: number]> = {
  ArrowLeft: [1, 0, 0, 0],
  ArrowRight: [-1, 0, 0, 0],
  ArrowUp: [0, 1, 0, 0],
  ArrowDown: [0, -1, 0, 0],
  KeyQ: [0, 0, 1, 0],
  KeyE: [0, 0, -1, 0],
  NumpadAdd: [0, 0, 0, 1],
  NumpadSubtract: [0, 0, 0, -1],
};

export class Hands {
  private readonly down = new Map<number, { x: number; y: number }>();
  private readonly held = new Set<string>();
  private from: { x: number; y: number } | null = null;
  private moved = false;
  private turning = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly renderer: Renderer,
    private readonly gestures: Gestures,
  ) {
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => this.press(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.release(e));
    canvas.addEventListener('pointercancel', (e) => this.release(e));
    canvas.addEventListener('pointerleave', () => gestures.hover(null));
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        renderer.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    addEventListener('keydown', (e) => {
      // Arrows belong to the control that has the focus, if any; Ctrl and Alt to the browser.
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target !== document.body && e.target !== canvas)) return;
      if (e.code === 'Home') renderer.straighten();
      else if (e.code in KEYS) this.held.add(e.code);
      else return;
      e.preventDefault();
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.held.clear());
  }

  /** Moves on with whatever key is held down. */
  tick(dt: number): void {
    for (const code of this.held) {
      const [side, away, turn, zoom] = KEYS[code];
      if (side || away) this.renderer.pan(side * dt * 620, away * dt * 620);
      if (turn) this.renderer.turn(turn * dt * 1.5);
      if (zoom) this.renderer.zoomAt(innerWidth / 2, innerHeight / 2, Math.exp(zoom * dt * 1.4));
    }
  }

  private press(e: PointerEvent): void {
    this.canvas.setPointerCapture(e.pointerId);
    this.down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.down.size === 1) {
      this.from = { x: e.clientX, y: e.clientY };
      this.moved = false;
      this.turning = e.button === 1 || e.button === 2 || e.shiftKey;
    } else this.moved = true;
    if (e.button === 1) e.preventDefault();
  }

  private move(e: PointerEvent): void {
    const was = this.down.get(e.pointerId);
    if (!was) {
      this.gestures.hover({ x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse' });
      return;
    }
    this.gestures.hover(null);
    const at = { x: e.clientX, y: e.clientY };
    if (!this.moved && this.from && Math.hypot(at.x - this.from.x, at.y - this.from.y) < TREMBLE) return;
    this.moved = true;
    this.canvas.classList.add('dragging');
    this.down.set(e.pointerId, at);
    if (this.down.size >= 2) {
      const other = [...this.down].find(([id]) => id !== e.pointerId)?.[1];
      if (other) this.pinch(other, was, at);
    } else if (this.turning) this.renderer.turn(-(at.x - was.x) * TURN, (at.y - was.y) * TILT);
    else this.renderer.pan(at.x - was.x, at.y - was.y);
  }

  /** Two fingers: apart they come closer, around each other they turn, together they slide. */
  private pinch(still: { x: number; y: number }, was: { x: number; y: number }, at: { x: number; y: number }): void {
    const ax = was.x - still.x;
    const ay = was.y - still.y;
    const bx = at.x - still.x;
    const by = at.y - still.y;
    const a = Math.hypot(ax, ay);
    const b = Math.hypot(bx, by);
    if (a < 8 || b < 8) return;
    this.renderer.zoomAt((still.x + at.x) / 2, (still.y + at.y) / 2, b / a);
    this.renderer.turn(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
    this.renderer.pan((at.x - was.x) / 2, (at.y - was.y) / 2);
  }

  private release(e: PointerEvent): void {
    const tapped = this.down.size === 1 && !this.moved && !this.turning && e.type === 'pointerup';
    this.down.delete(e.pointerId);
    if (this.down.size > 0) return;
    this.canvas.classList.remove('dragging');
    this.from = null;
    if (tapped) this.gestures.tap(e.clientX, e.clientY);
  }
}
