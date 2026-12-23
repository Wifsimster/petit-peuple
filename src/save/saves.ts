import { KEY as SAVE_KEY, serialize } from '../sim/save';
import { DAY_LENGTH } from '../sim/seasons';
import type { GameState } from '../sim/types';
import { headOf, leaveBeside, sure } from '../ui/dialog';
import './saves.css';

/**
 * Saved games on the player's disk, through the little server (server/saves.ts).
 *
 *  - `current`: where the game was left, rewritten every few seconds and when
 *    the page is hidden or closed. This is what "resume" loads.
 *  - `auto`: three rolling snapshots per world, a few minutes apart, to go back
 *    after something went wrong.
 *  - `manual`: the ones the player asks for, kept until deleted.
 *
 * The browser's own storage stays the instant safety net: it is written
 * synchronously when the page closes, which no request can promise. At launch
 * the more recent of the two wins.
 */

export interface SaveMeta {
  people: string | null;
  pop: number;
  day: number;
  skills: number;
}

export interface SaveHead {
  id: string;
  world: string;
  name: string;
  kind: 'current' | 'auto' | 'manual';
  savedAt: number;
  meta: SaveMeta;
}

interface SaveFile extends SaveHead {
  state: string;
}

interface Listing {
  dir: string;
  canQuit: boolean;
  saves: SaveHead[];
}

export interface SaveHooks {
  state: () => GameState;
  started: () => boolean;
}

const WORLD_KEY = 'petit-peuple-world';
const LOAD_KEY = 'petit-peuple-load';
/** What is mirrored to disk besides the game itself: choices, usage book, sound, and what the game remembers from one world to the next. */
const SETTINGS = ['petit-peuple-mind', 'petit-peuple-usage', 'petit-peuple-voice', 'petit-peuple-sound', 'petit-peuple-lore', 'petit-peuple-graphics', 'petit-peuple-size', 'petit-peuple-panel', 'petit-peuple-talk', WORLD_KEY];
const CURRENT_EVERY = 5_000;
const AUTO_EVERY = 5 * 60_000;
export const AUTO_SLOTS = 3;

// ---- pure parts ------------------------------------------------------------

export function metaOf(state: GameState): SaveMeta {
  return {
    people: state.people?.name ?? null,
    pop: state.settlers.length,
    day: Math.floor(state.time / DAY_LENGTH) + 1,
    skills: state.known.length,
  };
}

export function defaultName(meta: SaveMeta): string {
  return `${meta.people ?? 'Petit peuple'} · jour ${meta.day}`;
}

/** The disk save to resume from, when it is more recent than what the browser holds. */
export function pickResume(localSavedAt: number, saves: readonly SaveHead[]): SaveHead | null {
  const newest = saves.filter((s) => s.kind === 'current').sort((a, b) => b.savedAt - a.savedAt)[0];
  return newest && newest.savedAt > localSavedAt + 1000 ? newest : null;
}

/** The rolling slot to write next: a free one, else the oldest. */
export function nextAutoSlot(world: string, saves: readonly SaveHead[]): string {
  const ids = Array.from({ length: AUTO_SLOTS }, (_, i) => `${world}-auto-${i}`);
  const taken = new Map(saves.filter((s) => s.kind === 'auto').map((s) => [s.id, s.savedAt]));
  const free = ids.find((id) => !taken.has(id));
  return free ?? ids.sort((a, b) => taken.get(a)! - taken.get(b)!)[0]!;
}

export function newWorldId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `w${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

// ---- talking to the server -------------------------------------------------

async function call<T>(path: string, init?: RequestInit & { timeout?: number }): Promise<T | null> {
  try {
    const res = await fetch(`/save${path}`, { ...init, signal: AbortSignal.timeout(init?.timeout ?? 8000) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Browsers only let a closing page send small requests "keepalive"; a bigger one is sent the plain way. */
const KEEPALIVE_MAX = 60_000;
function json(body: unknown, leaving = false): RequestInit {
  const text = JSON.stringify(body);
  return { method: 'PUT', headers: { 'content-type': 'application/json' }, body: text, keepalive: leaving && text.length < KEEPALIVE_MAX };
}

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function set(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage full or disabled: the disk copy is then the only one.
  }
}

function savedAtOf(text: string | null): number {
  if (!text) return 0;
  try {
    const at = (JSON.parse(text) as { savedAt?: unknown }).savedAt;
    return typeof at === 'number' ? at : 0;
  } catch {
    return 0;
  }
}

let disk = false;
let listing: Listing = { dir: '', canQuit: false, saves: [] };

function worldId(): string {
  let id = get(WORLD_KEY);
  if (!id) {
    id = newWorldId();
    set(WORLD_KEY, id);
  }
  return id;
}

/** Puts a disk save where the game looks for its state at launch. */
function adopt(save: SaveFile, asNow: boolean): void {
  let text = save.state;
  if (asNow) {
    // A save picked from the list is a point in the past, not an absence to catch up on.
    try {
      text = JSON.stringify({ ...(JSON.parse(text) as object), savedAt: Date.now() });
    } catch {
      return;
    }
  }
  set(SAVE_KEY, text);
  set(WORLD_KEY, save.world);
}

/**
 * To be awaited before the game reads its state: brings back from disk the
 * settings this browser does not have, and the game itself when the disk holds
 * a more recent one (or the one the player just picked).
 */
export async function bootSaves(): Promise<void> {
  const found = await call<Listing>('/', { timeout: 2500 });
  if (!found) return;
  disk = true;
  listing = found;
  const settings = await call<Record<string, string>>('/_settings', { timeout: 2500 });
  for (const key of SETTINGS) {
    const value = settings?.[key];
    if (typeof value === 'string' && get(key) === null) set(key, value);
  }
  let picked: string | null = null;
  try {
    picked = sessionStorage.getItem(LOAD_KEY);
    sessionStorage.removeItem(LOAD_KEY);
  } catch {
    // No session storage: nothing was picked.
  }
  const head = picked ? { id: picked } : pickResume(savedAtOf(get(SAVE_KEY)), listing.saves);
  if (!head) return;
  const save = await call<SaveFile>(`/${head.id}`);
  if (save) adopt(save, picked !== null);
}

// ---- saving while playing --------------------------------------------------

let hooks: SaveHooks | null = null;
let busy = false;
let lastOk = 0;
let lastAuto = Date.now();
let lastSettings = '';
let failures = 0;
/** From the moment the player leaves: the village holds still, and nothing more is asked of a server that is closing. */
let gone = false;

export const hasLeft = (): boolean => gone;

function envelope(id: string, kind: SaveHead['kind'], name?: string): SaveFile {
  const state = hooks!.state();
  state.savedAt = Date.now();
  const meta = metaOf(state);
  return { id, world: worldId(), name: name?.trim() || defaultName(meta), kind, savedAt: state.savedAt, meta, state: serialize(state) };
}

async function write(save: SaveFile, keepalive = false): Promise<boolean> {
  const ok = (await call<{ ok: boolean }>(`/${save.id}`, json(save, keepalive)))?.ok === true;
  if (ok) {
    lastOk = Date.now();
    failures = 0;
    listing.saves = [save, ...listing.saves.filter((s) => s.id !== save.id)];
  } else {
    failures += 1;
  }
  paintBadge();
  return ok;
}

/** Writes where the game stands. `last` is for a page about to go away. */
async function saveCurrent(last = false): Promise<boolean> {
  if (!disk || !hooks?.started() || (busy && !last)) return false;
  busy = true;
  try {
    return await write(envelope(`${worldId()}-current`, 'current'), last);
  } finally {
    busy = false;
  }
}

async function mirrorSettings(keepalive = false): Promise<void> {
  if (!disk) return;
  const values: Record<string, string> = {};
  for (const key of SETTINGS) {
    const value = get(key);
    if (value !== null) values[key] = value;
  }
  const text = JSON.stringify(values);
  if (text === lastSettings) return;
  lastSettings = text;
  await call('/_settings', json(values, keepalive));
}

/** A new world is a new game: its saves do not replace those of the previous one. */
export function newWorld(): void {
  set(WORLD_KEY, newWorldId());
  lastAuto = Date.now();
}

export function startSaves(h: SaveHooks): void {
  hooks = h;
  buildUi();
  // The application's window, closed by its cross (src-tauri/src/main.rs).
  addEventListener('petit-peuple:quit', () => void quitGame(true));
  if (!disk) return;
  setInterval(() => {
    if (gone) return;
    void saveCurrent();
    void mirrorSettings();
    if (h.started() && Date.now() - lastAuto >= AUTO_EVERY) {
      lastAuto = Date.now();
      void write(envelope(nextAutoSlot(worldId(), listing.saves), 'auto'));
    }
  }, CURRENT_EVERY);
  const leaving = (): void => {
    if (gone) return;
    void saveCurrent(true);
    void mirrorSettings(true);
  };
  addEventListener('pagehide', leaving);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) leaving();
  });
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void saveManual();
    }
  });
}

/** A game that has begun can be saved, from the menu as well as while playing. */
const playable = (): boolean => !!hooks && (hooks.started() || hooks.state().time > 0);

async function saveManual(name?: string): Promise<void> {
  if (!disk || !playable()) return;
  const ok = await write(envelope(`${worldId()}-m-${Date.now().toString(36)}`, 'manual', name));
  toast(ok ? 'Partie enregistrée ✓' : 'Enregistrement impossible : le serveur du jeu ne répond pas.');
  renderList();
}

async function load(id: string): Promise<void> {
  // Where the game stands now is kept first, so that loading never loses anything.
  await saveCurrent(true);
  try {
    sessionStorage.setItem(LOAD_KEY, id);
  } catch {
    return toast('Chargement impossible dans ce navigateur.');
  }
  location.reload();
}

/** Puts everything on disk now, before the game closes for another reason than the player leaving. False when the game could not be written. */
export async function flushSaves(): Promise<boolean> {
  const ok = !hooks?.started() || !disk || (await saveCurrent(true));
  void mirrorSettings();
  return ok;
}

/** A tab outlives the game, the application's window does not: past this, it is a tab, and it says so. */
const STILL_HERE = 1500;

/** What the player leaves on: their village, still there under a veil, for as long as it takes to write it. */
function farewell(): { note: HTMLElement; lift: () => void } {
  const note = el('p', {}, 'La partie s’enregistre…');
  const veil = el('dialog', { className: 'saves-bye' }, el('h1', {}, 'À bientôt 👋'), note);
  veil.addEventListener('cancel', (e) => e.preventDefault());
  document.body.append(veil);
  veil.showModal();
  return { note, lift: () => veil.remove() };
}

/** The veil is on the screen before the game is written: writing a long one holds the page for a moment. */
const painted = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)));

/** `unseen` when the application's window has been closed: it is hidden already, and only the writing is left. */
async function quitGame(unseen = false): Promise<void> {
  if (gone) return;
  gone = true;
  const bye = unseen ? null : farewell();
  if (bye) await painted();
  // One quits from the menu, where the game no longer runs: its last seconds are written all the same.
  const ok = !playable() || (disk && (await write(envelope(`${worldId()}-current`, 'current'), true)));
  await mirrorSettings();
  if (!ok && bye) {
    gone = false;
    bye.lift();
    return toast('La partie n’a pas pu être enregistrée : le jeu reste ouvert.');
  }
  if (bye) bye.note.textContent = 'La partie est enregistrée.';
  await call('/_quit', { method: 'POST' });
  if (!bye) return;
  // Never sooner: in the application, a page that closes itself leaves a blank window behind until the program ends.
  setTimeout(() => {
    window.close();
    bye.note.textContent = 'La partie est enregistrée. Tu peux fermer cet onglet.';
  }, STILL_HERE);
}

// ---- the « Parties » panel -------------------------------------------------

let dialog: HTMLDialogElement | null = null;
let badge: HTMLButtonElement | null = null;
let toastTimer = 0;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

function toast(text: string): void {
  let box = document.getElementById('saves-toast');
  if (!box) {
    box = el('div', { id: 'saves-toast' });
    box.setAttribute('role', 'status');
    (dialog?.open ? dialog : document.body).append(box);
  }
  (dialog?.open ? dialog : document.body).append(box);
  box.textContent = text;
  box.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => box.classList.remove('on'), 2600);
}

function paintBadge(): void {
  if (!badge) return;
  const bad = !disk || failures >= 2;
  badge.textContent = bad ? '💾⚠️' : '💾';
  badge.title = !disk
    ? 'Parties : le disque n’est pas joignable, la partie n’est gardée que dans ce navigateur'
    : bad
      ? 'Le serveur du jeu ne répond plus : la partie n’est gardée que dans ce navigateur'
      : `Parties enregistrées (Ctrl+S pour enregistrer)${lastOk ? ` · dernier enregistrement à ${new Date(lastOk).toLocaleTimeString('fr-FR')}` : ''}`;
}

const KIND_LABEL: Record<SaveHead['kind'], string> = { current: 'Reprise', auto: 'Auto', manual: 'Manuelle' };

function renderList(): void {
  const list = dialog?.querySelector<HTMLElement>('.saves-list');
  if (!list) return;
  list.replaceChildren();
  if (!disk) {
    list.append(el('p', { className: 'note' }, 'Le dossier de sauvegarde n’est pas joignable. La partie reste gardée dans ce navigateur.'));
    return;
  }
  if (listing.saves.length === 0) list.append(el('p', { className: 'note' }, 'Aucune partie enregistrée pour le moment.'));
  const mine = get(WORLD_KEY);
  const sorted = [...listing.saves].sort((a, b) => b.savedAt - a.savedAt);
  const worlds = [...new Set(sorted.map((s) => s.world))];
  for (const world of worlds) {
    const group = sorted.filter((s) => s.world === world);
    const title = group.find((s) => s.meta.people)?.meta.people ?? 'Petit peuple sans nom';
    list.append(el('h3', {}, world === mine ? `${title} (partie en cours)` : title));
    for (const save of group) {
      const row = el('div', { className: 'saves-row' });
      const when = new Date(save.savedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
      row.append(
        el('span', { className: `saves-kind ${save.kind}` }, KIND_LABEL[save.kind]),
        el('span', { className: 'saves-name' }, save.name, el('small', {}, `👥 ${save.meta.pop} · jour ${save.meta.day} · ${save.meta.skills} savoirs · ${when}`)),
        el('button', { type: 'button', textContent: 'Charger', onclick: () => void load(save.id) }),
        el('button', { type: 'button', textContent: '⬇', title: 'Exporter dans un fichier', onclick: () => void exportSave(save) }),
        el('button', {
          type: 'button',
          textContent: '🗑',
          title: 'Supprimer',
          className: 'danger',
          onclick: async () => {
            const text = `Jour ${save.meta.day}, ${save.meta.pop} habitant${save.meta.pop > 1 ? 's' : ''}. Cette sauvegarde ne pourra pas être retrouvée.`;
            if (!(await sure({ emoji: '🗑', title: `Supprimer « ${save.name} » ?`, text, yes: 'Supprimer', no: 'Garder', grave: true }))) return;
            await call(`/${save.id}`, { method: 'DELETE' });
            await refresh();
          },
        }),
      );
      list.append(row);
    }
  }
}

async function refresh(): Promise<void> {
  const found = await call<Listing>('/');
  if (found) {
    disk = true;
    listing = found;
  }
  const dir = dialog?.querySelector<HTMLElement>('.saves-dir');
  if (dir) dir.textContent = listing.dir ? `Dossier : ${listing.dir}` : '';
  const quit = dialog?.querySelector<HTMLElement>('.saves-quit');
  if (quit) quit.hidden = !listing.canQuit;
  renderList();
  paintBadge();
}

async function exportSave(head: SaveHead): Promise<void> {
  const save = await call<SaveFile>(`/${head.id}`);
  if (!save) return toast('Export impossible.');
  const link = el('a', {
    href: URL.createObjectURL(new Blob([JSON.stringify(save)], { type: 'application/json' })),
    download: `${head.name.replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim() || 'partie'}.petitpeuple.json`,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

async function importSave(file: File): Promise<void> {
  try {
    const data = JSON.parse(await file.text()) as Partial<SaveFile>;
    if (typeof data.state !== 'string' || typeof data.world !== 'string') throw new Error('format');
    const id = `${data.world}-m-${Date.now().toString(36)}`;
    const ok = await call<{ ok: boolean }>(`/${id}`, json({ ...data, id, kind: 'manual', name: data.name ?? file.name }));
    if (!ok) throw new Error('refused');
    toast('Partie importée ✓');
    await refresh();
  } catch {
    toast('Ce fichier n’est pas une partie de Petit Peuple.');
  }
}

function buildUi(): void {
  const name = el('input', { type: 'text', maxLength: 80, placeholder: 'Nom de la sauvegarde (facultatif)' });
  name.setAttribute('aria-label', 'Nom de la sauvegarde');
  const picker = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  picker.onchange = () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (file) void importSave(file);
  };
  const saveNow = el('button', { type: 'submit', className: 'primary', textContent: '💾 Enregistrer' });
  const form = el('form', { className: 'saves-new' }, name, saveNow);
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!playable()) return toast('Commence une partie pour pouvoir l’enregistrer.');
    void saveManual(name.value).then(() => (name.value = ''));
  };
  dialog = el(
    'dialog',
    { id: 'saves' },
    form,
    el('div', { className: 'saves-list' }),
    el('p', { className: 'note saves-dir' }),
    el(
      'div',
      { className: 'dialog-actions' },
      el('button', { type: 'button', textContent: 'Importer…', onclick: () => picker.click() }),
      picker,
      el('span', { className: 'spacer' }),
      el('button', { type: 'button', className: 'saves-quit', hidden: true, textContent: 'Enregistrer et quitter', onclick: () => void quitGame() }),
    ),
  );
  dialog.prepend(
    headOf(dialog, {
      title: '💾 Sauvegarder et charger',
      note: 'La partie en cours est enregistrée sur cet ordinateur toutes les quelques secondes et quand tu quittes. Trois sauvegardes automatiques tournent en plus, et tu peux en poser autant que tu veux.',
    }),
  );
  leaveBeside(dialog);
  document.body.append(dialog);
  const open = (): void => {
    dialog?.showModal();
    void refresh();
  };
  document.getElementById('home-saves')?.addEventListener('click', open);
  const quit = document.getElementById('home-quit');
  if (quit) {
    quit.hidden = !listing.canQuit;
    quit.addEventListener('click', () => void quitGame());
  }
  paintBadge();
}
