import { walking } from './keys';
import './tips.css';

/**
 * A word about what the pointer rests on, in the game's own hand rather than
 * the browser's: anything with a `data-tip` gets one, with an optional
 * `data-tip-name` above it and the key that does the same in `data-key`.
 */

/** How long the pointer rests before a first word; the next ones come at once. */
const PATIENCE = 320;

/** Where a box of `w` × `h` goes: under what it is about, or above when the room is there, and always whole in the window. */
export function beside(at: { left: number; top: number; right: number; bottom: number }, w: number, h: number, width: number, height: number): { x: number; y: number } {
  const x = Math.max(8, Math.min(width - w - 8, (at.left + at.right) / 2 - w / 2));
  const under = at.bottom + 9;
  const y = under + h > height - 8 && at.top - h - 9 >= 8 ? at.top - h - 9 : Math.min(under, height - h - 8);
  return { x: Math.round(x), y: Math.round(Math.max(8, y)) };
}

export function startTips(): void {
  const box = document.createElement('div');
  box.id = 'word';
  box.setAttribute('role', 'tooltip');
  // Above any dialog, where the browser knows how.
  const floats = typeof box.showPopover === 'function';
  if (floats) box.popover = 'manual';
  else box.hidden = true;
  document.body.append(box);
  const [name, text, key] = [document.createElement('strong'), document.createElement('p'), document.createElement('kbd')];
  box.append(name, key, text);
  let on: HTMLElement | null = null;
  let wait = 0;
  let last = -Infinity;
  let following = 0;
  let said = '';

  const paint = (): void => {
    if (!on) return;
    // Rewritten or gone while it was being read.
    if (!on.isConnected || !on.getClientRects().length) return hide();
    const { tip = '', tipName = '', key: shortcut = '' } = on.dataset;
    // Compared with what was written, not with what is there: the emoji have become pictures since.
    if (said !== tipName + tip) {
      said = tipName + tip;
      name.textContent = tipName;
      text.textContent = tip;
    }
    key.textContent = shortcut;
    key.hidden = !shortcut;
    const { x, y } = beside(on.getBoundingClientRect(), box.offsetWidth, box.offsetHeight, innerWidth, innerHeight);
    box.style.left = `${x}px`;
    box.style.top = `${y}px`;
  };
  const show = (what: HTMLElement): void => {
    on = what;
    on.setAttribute('aria-describedby', box.id);
    if (floats) box.showPopover();
    else box.hidden = false;
    paint();
    // The figures go on changing under the pointer.
    clearInterval(following);
    following = window.setInterval(paint, 400);
  };
  function hide(): void {
    clearTimeout(wait);
    clearInterval(following);
    if (!on) return;
    on.removeAttribute('aria-describedby');
    on = null;
    last = performance.now();
    if (floats) box.hidePopover();
    else box.hidden = true;
  }
  const tipped = (e: Event): HTMLElement | null => (e.target as Element | null)?.closest?.<HTMLElement>('[data-tip]') ?? null;

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const what = tipped(e);
    if (what === on && what) return;
    hide();
    if (what) wait = window.setTimeout(() => show(what), performance.now() - last < 300 ? 0 : PATIENCE);
  });
  // A finger that lifts leaves the page too: what it asked for stays to be read.
  document.documentElement.addEventListener('pointerleave', (e) => e.pointerType !== 'touch' && hide());
  document.addEventListener('focusin', (e) => {
    const what = tipped(e);
    if (!walking()) return;
    hide();
    if (what) show(what);
  });
  document.addEventListener('focusout', hide);
  // Pressing is doing: the word gives way. Under a finger, a tap on what does nothing else asks for it.
  document.addEventListener('pointerdown', (e) => {
    const what = tipped(e);
    const again = what === on;
    hide();
    if (e.pointerType === 'touch' && what && !again && !what.closest('button, a')) show(what);
  });
  document.addEventListener('keydown', (e) => e.key !== 'Tab' && hide());
}
