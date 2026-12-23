import type { Quality, TierId } from '../render/quality';
import { openIntro, wishTour } from './guide';
import { SIZES, chooseSize, cramped, interfaceSize, type Size } from './size';
import './menu.css';

/** What the settings need to know of the picture, and to change in it. */
export interface Picture {
  now(): { choice: Quality; tier: TierId };
  choose(q: Quality): void;
}

const QUALITIES: Record<Quality, string> = { auto: 'Automatique', low: 'Légère', medium: 'Moyenne', high: 'Haute', ultra: 'Ultra' };
const WHAT: Record<TierId, string> = {
  low: 'L’essentiel, pour les machines modestes ou pour économiser la batterie.',
  medium: 'De l’herbe, des ombres plus douces et des halos de lumière.',
  high: 'Herbe fournie, ombres de contact et profondeur de champ.',
  ultra: 'Tout au maximum, pour une bonne carte graphique.',
};

function initImage(image: Picture): void {
  const select = document.getElementById('home-quality') as HTMLSelectElement | null;
  const note = document.getElementById('home-quality-note');
  if (!select || !note) return;
  for (const [id, name] of Object.entries(QUALITIES)) select.append(new Option(name, id));
  const show = (): void => {
    const { choice, tier } = image.now();
    select.value = choice;
    note.textContent = choice === 'auto' ? `Le jeu s’adapte à ton ordinateur ; pour l’instant : ${QUALITIES[tier].toLowerCase()}.` : WHAT[tier];
  };
  select.addEventListener('change', () => {
    image.choose(select.value as Quality);
    show();
  });
  document.getElementById('settings-tab-image')?.addEventListener('click', show);
  show();
}

/** How large the interface is written: what was chosen, and what the window allows of it. */
function initSize(): void {
  const select = document.getElementById('home-size') as HTMLSelectElement | null;
  const note = document.getElementById('home-size-note');
  if (!select || !note) return;
  for (const [id, name] of Object.entries(SIZES)) select.append(new Option(name, id));
  const show = (): void => {
    select.value = interfaceSize();
    note.textContent = cramped() ? 'Aussi grande que la fenêtre du jeu le permet : agrandis-la pour aller plus loin.' : 'Textes, panneaux et bulles. D’elle-même, elle grandit avec l’écran.';
  };
  select.addEventListener('change', () => {
    chooseSize(select.value as Size);
    show();
  });
  addEventListener('resize', show);
  show();
}

/**
 * The main menu the game opens on: continue, new game, load, settings, quit.
 * The settings are a second page of the same dialog, cut into tabs; the
 * buttons themselves are wired where their meaning lives (hud.ts for play and
 * new game, saves.ts for loading and quitting).
 */
export function initMenu(image: Picture): void {
  initImage(image);
  initSize();
  const main = document.getElementById('menu-main');
  const settings = document.getElementById('menu-settings');
  const dialog = document.getElementById('home') as HTMLDialogElement | null;
  if (!main || !settings || !dialog) return;
  const version = document.getElementById('menu-version');
  if (version) version.textContent = `v${__APP_VERSION__}`;
  const tabs = [...settings.querySelectorAll<HTMLButtonElement>('#settings-tabs [data-pane]')];
  const pick = (pane: string, focus = false): void => {
    for (const tab of tabs) {
      const on = tab.dataset.pane === pane;
      tab.classList.toggle('on', on);
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(`settings-${tab.dataset.pane}`);
      if (panel) panel.hidden = !on;
      if (on && focus) tab.focus();
    }
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => pick(tab.dataset.pane ?? 'mind'));
    // Arrow keys walk the tabs, as a tab list should.
    tab.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      pick(tabs[(i + step + tabs.length) % tabs.length]?.dataset.pane ?? 'mind', true);
    });
  });
  const show = (page: 'main' | 'settings', pane = 'mind'): void => {
    main.hidden = page !== 'main';
    settings.hidden = page !== 'settings';
    if (page === 'settings') pick(pane);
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
    if (document.querySelector('#pop.open')) return;
    document.getElementById('to-home')?.click();
  });
  // Escape leaves the settings, never the menu itself.
  dialog.addEventListener('cancel', () => show('main'));
  dialog.addEventListener('close', () => show('main'));
  // The mind in use, as a chip under the buttons: a click opens its settings.
  const chip = document.getElementById('menu-mind');
  chip?.addEventListener('click', () => show('settings', 'mind'));
  document.getElementById('home-need')?.addEventListener('click', (e) => (e.target as Element).closest('[data-mind]') && show('settings', 'mind'));
  const paint = (): void => {
    if (!chip || !dialog.open) return;
    const picked = document.querySelector<HTMLInputElement>('#home-providers input:checked');
    const label = picked?.closest('label');
    const name = (label?.querySelector('strong')?.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const state = !name ? '' : label?.classList.contains('down') ? 'down' : 'ok';
    if (chip.dataset.name === name && chip.dataset.state === state) return;
    chip.dataset.name = name;
    chip.dataset.state = state;
    chip.hidden = !name;
    chip.replaceChildren();
    if (!name) return;
    const text = document.createElement('span');
    text.textContent = name;
    const more = document.createElement('small');
    more.textContent = 'Changer';
    chip.append(text, more);
  };
  paint();
  setInterval(paint, 1000);
}
