/** Where letters go in: a key pressed there writes, and is no shortcut. */
const WRITES = 'input, textarea, select, [contenteditable]';
/** What the space bar presses, for whoever walks the page with the keyboard. */
const PRESSED = 'button, a, summary, [role="button"]';

/** An element, as far as these rules look at it. */
type Target = { matches?(selector: string): boolean } | null;

/** True when a key pressed there belongs to what is being written. */
export const writing = (on: Target): boolean => !!on?.matches?.(WRITES);

/**
 * True when the space bar is free to stop or restart the clock: not a space in
 * a sentence, nor the press of a button reached with Tab (`walking`). A button
 * clicked with the mouse keeps the focus too, but nobody means to press it again.
 */
export function wantsPause(e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>, on: Target, walking: boolean): boolean {
  return e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey && !writing(on) && !(walking && on?.matches?.(PRESSED));
}

let walked = false;
/** True while the page is being walked with Tab rather than with a pointer. */
export const walking = (): boolean => walked;
if (typeof addEventListener === 'function') {
  addEventListener('keydown', (e) => e.key === 'Tab' && (walked = true), true);
  addEventListener('pointerdown', () => (walked = false), true);
}
