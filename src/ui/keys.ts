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

/** The key as one would name it: letters by what is written on them, digits by where they lie (a French keyboard wants Shift for them). */
export const named = (e: Pick<KeyboardEvent, 'code' | 'key'>): string => /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] ?? e.key.toLowerCase();

/** One key, one gesture, from anywhere in the village. A dialog that says so in `data-key` closes with the key that opened it. */
export function initShortcuts(run: Readonly<Record<string, () => void>>): void {
  addEventListener('keydown', (e) => {
    if (e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || writing(e.target as Element | null)) return;
    const key = named(e);
    const up = document.querySelector<HTMLDialogElement>('dialog[open]');
    if (up) {
      if (up.dataset.key === key) up.close();
      return;
    }
    // Among ruins there is no one left to act upon.
    if (!Object.hasOwn(run, key) || document.getElementById('tour') || document.body.classList.contains('ruins')) return;
    e.preventDefault();
    run[key]!();
  });
}

let walked = false;
/** True while the page is being walked with Tab rather than with a pointer. */
export const walking = (): boolean => walked;
if (typeof addEventListener === 'function') {
  addEventListener('keydown', (e) => e.key === 'Tab' && (walked = true), true);
  addEventListener('pointerdown', () => (walked = false), true);
}
