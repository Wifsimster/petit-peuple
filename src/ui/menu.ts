import { openIntro, wishTour } from './guide';
import './menu.css';

/**
 * The main menu the game opens on: continue, new game, load, settings, quit.
 * The settings are a second page of the same dialog; the buttons themselves
 * are wired where their meaning lives (hud.ts for play and new game, saves.ts
 * for loading and quitting).
 */
export function initMenu(): void {
  const main = document.getElementById('menu-main');
  const settings = document.getElementById('menu-settings');
  const dialog = document.getElementById('home') as HTMLDialogElement | null;
  if (!main || !settings || !dialog) return;
  const show = (page: 'main' | 'settings'): void => {
    main.hidden = page !== 'main';
    settings.hidden = page !== 'settings';
    dialog.scrollTop = 0;
    (page === 'main' ? document.getElementById('home-play') : document.getElementById('home-back'))?.focus();
  };
  document.getElementById('home-settings')?.addEventListener('click', () => show('settings'));
  document.getElementById('home-back')?.addEventListener('click', () => show('main'));
  document.getElementById('home-help')?.addEventListener('click', () => openIntro((tour) => {
      if (!tour) return;
      // The tour points at the game's own screen: leave the menu first.
      wishTour();
      document.getElementById('home-play')?.click();
    }, true));
  // In the game, Escape opens the menu, unless it has something of its own to close first.
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (document.querySelector('dialog[open]') || document.getElementById('tour')) return;
    const card = document.getElementById('person');
    if ((card && !card.hidden) || document.querySelector('#pop.open')) return;
    document.getElementById('to-home')?.click();
  });
  // Escape leaves the settings, never the menu itself.
  dialog.addEventListener('cancel', () => show('main'));
  dialog.addEventListener('close', () => show('main'));
  // The mind in use, in one line under the buttons: the detail is in the settings.
  const line = document.getElementById('menu-mind');
  const paint = (): void => {
    if (!line || !dialog.open) return;
    const picked = document.querySelector<HTMLInputElement>('#home-providers input:checked');
    const name = picked?.closest('label')?.querySelector('strong, b, .name')?.textContent ?? picked?.closest('label')?.textContent ?? '';
    const clean = name.replace(/\p{Extended_Pictographic}/gu, '').trim().replace(/\s+/g, ' ').slice(0, 60);
    line.textContent = clean ? `🧠 Esprit de ton peuple : ${clean}` : '';
  };
  paint();
  setInterval(paint, 1000);
}
