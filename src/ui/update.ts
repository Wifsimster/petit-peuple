import { headOf, leaveBeside, sure } from './dialog';
import './update.css';

/**
 * The update, in the game. The server (server/update.ts) asks GitHub, downloads
 * and checks the new version in the background; this shows where it stands
 * (under the menu, and as a chip in the game once something is ready), says
 * what is new, and installs when the player says so: the game is saved first,
 * closes, and comes back by itself.
 */

export type UpdateState = 'off' | 'idle' | 'checking' | 'downloading' | 'ready' | 'installing' | 'manual' | 'error';

export interface UpdateStatus {
  state: UpdateState;
  current: string | null;
  latest: string | null;
  progress: number;
  notes: string;
  page: string;
  message: string;
  checkedAt: number | null;
}

export interface UpdateHooks {
  /** Puts the game on disk; false when it could not be saved. */
  save: () => Promise<boolean>;
}

const OFF: UpdateStatus = { state: 'off', current: null, latest: null, progress: 0, notes: '', page: 'https://github.com/Wifsimster/petit-peuple/releases/latest', message: '', checkedAt: null };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

/** What a server answered, kept only when it has the shape of a status. */
export function readStatus(raw: unknown): UpdateStatus | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const states: readonly string[] = ['off', 'idle', 'checking', 'downloading', 'ready', 'installing', 'manual', 'error'];
  if (typeof o.state !== 'string' || !states.includes(o.state)) return null;
  const text = (v: unknown): string => (typeof v === 'string' ? v : '');
  return {
    state: o.state as UpdateState,
    current: text(o.current) || null,
    latest: text(o.latest) || null,
    progress: typeof o.progress === 'number' && Number.isFinite(o.progress) ? Math.min(1, Math.max(0, o.progress)) : 0,
    notes: text(o.notes),
    page: /^https:\/\/github\.com\//.test(text(o.page)) ? text(o.page) : OFF.page,
    message: text(o.message),
    checkedAt: typeof o.checkedAt === 'number' ? o.checkedAt : null,
  };
}

/** The one line under the menu, and on the chip. */
export function summary(s: UpdateStatus): string {
  switch (s.state) {
    case 'checking':
      return 'recherche d’une mise à jour…';
    case 'downloading':
      return `v${s.latest} : téléchargement ${Math.round(s.progress * 100)} %`;
    case 'ready':
      return `v${s.latest} prête à installer`;
    case 'installing':
      return `installation de la v${s.latest}…`;
    case 'manual':
      return `v${s.latest} disponible`;
    case 'error':
      return s.latest ? `v${s.latest} : téléchargement interrompu` : 'mise à jour : pas de réponse';
    case 'idle':
      return s.checkedAt ? 'à jour' : '';
    default:
      return '';
  }
}

export interface Note {
  title: string;
  items: string[];
}

const TITLES: Record<string, string> = { features: 'Nouveautés', 'bug fixes': 'Corrections', 'performance improvements': 'Performances' };

/** The release notes semantic-release writes (Markdown), as plain sections: no links, no commit ids. */
export function readNotes(markdown: string): Note[] {
  const out: Note[] = [];
  for (const raw of markdown.split('\n')) {
    const line = raw.trim();
    const head = /^#{2,4}\s+(.*)$/.exec(line);
    if (head) {
      const title = (head[1] as string).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim();
      // The first heading only repeats the version and its date.
      if (/^v?\d+\.\d+\.\d+/.test(title)) continue;
      out.push({ title: TITLES[title.toLowerCase()] ?? title, items: [] });
      continue;
    }
    const item = /^[*-]\s+(.*)$/.exec(line);
    if (!item) continue;
    const text = (item[1] as string)
      .replace(/\(\[[0-9a-f]{7,40}\]\([^)]*\)\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\*\*/g, '')
      .trim();
    if (!text) continue;
    if (!out.length) out.push({ title: 'Nouveautés', items: [] });
    (out[out.length - 1] as Note).items.push(text);
  }
  return out.filter((n) => n.items.length);
}

async function ask(path: string, method: 'GET' | 'POST' = 'GET'): Promise<UpdateStatus | null> {
  try {
    const res = await fetch(`/update${path}`, { method, signal: AbortSignal.timeout(method === 'GET' ? 4000 : 15000) });
    return readStatus(await res.json());
  } catch {
    return null;
  }
}

export function initUpdate(hooks: UpdateHooks): void {
  let status: UpdateStatus = OFF;
  let dialog: HTMLDialogElement | null = null;
  let leaving = false;
  const version = document.getElementById('menu-version');
  const chip = el('button', { id: 'to-update', className: 'chip button', type: 'button', hidden: true });
  Object.assign(chip.dataset, { tipName: 'Nouvelle version', tip: 'Voir ce qu’elle apporte, et l’installer quand tu veux.' });
  document.getElementById('to-home')?.before(chip);

  const paint = (): void => {
    const line = summary(status);
    const current = status.current ?? __APP_VERSION__;
    if (version) {
      version.textContent = `v${current}${line ? ` · ${line}` : ''}`;
      version.classList.toggle('update-news', status.state === 'ready' || status.state === 'manual');
      version.title = 'Version du jeu et mises à jour';
    }
    const news = status.state === 'ready' || status.state === 'manual' || status.state === 'downloading';
    chip.hidden = !news;
    chip.textContent = status.state === 'downloading' ? `⬇️ ${Math.round(status.progress * 100)} %` : `⬆️ v${status.latest}`;
    chip.classList.toggle('update-news', status.state === 'ready');
    if (dialog?.open && !leaving) fill(dialog);
  };

  const refresh = async (): Promise<void> => {
    const next = await ask('');
    if (next) status = next;
    paint();
  };

  /** The game closes and comes back: wait for the new one, then show it. */
  const waitForReturn = (from: string | null): void => {
    const started = Date.now();
    const tick = async (): Promise<void> => {
      const back = await ask('');
      if (back && back.state !== 'installing' && back.current !== from) return location.reload();
      // The same version came back: the installation was refused or failed.
      if (back && back.state !== 'installing' && Date.now() - started > 20_000) return location.reload();
      if (Date.now() - started > 4 * 60_000) {
        document.querySelector('.update-leaving p')?.replaceChildren('Le jeu met plus de temps que prévu à revenir. Relance-le depuis son raccourci : ta partie est enregistrée.');
        return;
      }
      setTimeout(() => void tick(), 1500);
    };
    setTimeout(() => void tick(), 3000);
  };

  const install = async (): Promise<void> => {
    if (leaving) return;
    leaving = true;
    const from = status.current;
    const saved = await hooks.save();
    if (!saved && !(await sure({ emoji: '⚠️', title: 'La partie n’est pas enregistrée', text: 'Elle n’a pas pu être écrite sur le disque. Si le jeu s’installe maintenant, les dernières minutes peuvent être perdues.', yes: 'Installer quand même', no: 'Attendre', grave: true }))) {
      leaving = false;
      return;
    }
    const answer = await ask('/install', 'POST');
    if (!answer || answer.state !== 'installing') {
      leaving = false;
      if (answer) status = answer;
      paint();
      return;
    }
    status = answer;
    dialog?.close();
    document.body.append(
      el('div', { className: 'update-leaving' }, el('div', {}, el('h1', {}, '⬆️ Mise à jour'), el('p', {}, `La partie est enregistrée. Le jeu s’installe en version ${answer.latest} et revient tout seul dans un instant…`))),
    );
    waitForReturn(from);
  };

  function fill(d: HTMLDialogElement): void {
    const s = status;
    const current = s.current ?? __APP_VERSION__;
    const body: Array<Node | string> = [headOf(d, { title: '⬆️ Mises à jour', note: el('span', { className: 'update-now' }, 'Version installée : ', el('strong', {}, `v${current}`)) })];
    const actions = el('div', { className: 'dialog-actions' });
    const check = el('button', { type: 'button' as const, textContent: 'Vérifier maintenant', onclick: () => void (async () => {
      status = { ...status, state: 'checking' };
      paint();
      const next = await ask('/check', 'POST');
      if (next) status = next;
      else await refresh();
      paint();
    })() });
    switch (s.state) {
      case 'off':
        body.push(el('p', {}, 'Cette copie du jeu ne se met pas à jour toute seule (elle n’a pas été installée depuis un paquet Windows). La dernière version se télécharge ici :'));
        break;
      case 'idle':
        body.push(el('p', {}, s.checkedAt ? `Le jeu est à jour. Dernière vérification : ${new Date(s.checkedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.` : 'Aucune vérification n’a encore abouti.'));
        break;
      case 'checking':
        body.push(el('p', {}, 'Recherche d’une nouvelle version…'));
        break;
      case 'downloading': {
        const bar = el('div', { className: 'bar' }, el('i', {}));
        (bar.firstElementChild as HTMLElement).style.width = `${Math.round(s.progress * 100)}%`;
        body.push(el('p', {}, `La version ${s.latest} se télécharge pendant que tu joues : ${Math.round(s.progress * 100)} %.`), bar);
        break;
      }
      case 'ready':
        body.push(el('p', {}, el('strong', {}, `La version ${s.latest} est prête.`), ' Le jeu enregistre ta partie, se ferme, s’installe et revient tout seul : moins d’une minute.'));
        break;
      case 'installing':
        body.push(el('p', {}, `Installation de la version ${s.latest}…`));
        break;
      case 'manual':
        body.push(el('p', {}, el('strong', {}, `La version ${s.latest} est disponible`), ', mais cette copie ne peut pas se remplacer elle-même (dossier protégé, ou paquet absent de cette version). Télécharge-la ici :'));
        break;
      case 'error':
        body.push(el('p', {}, s.latest ? `La version ${s.latest} existe, mais son téléchargement a échoué` : 'La vérification a échoué', s.message ? ` (${s.message}).` : '.', ' Tu peux réessayer, ou jouer tel quel.'));
        break;
    }
    if (s.state === 'off' || s.state === 'manual' || s.state === 'error') {
      body.push(el('p', {}, el('a', { href: s.page, target: '_blank', rel: 'noopener noreferrer', textContent: 'Ouvrir la page de téléchargement' })));
    }
    const notes = s.latest && s.latest !== current ? readNotes(s.notes) : [];
    if (notes.length) {
      const box = el('div', { className: 'update-notes' }, el('h3', {}, `Ce qui change dans la version ${s.latest}`));
      for (const n of notes) box.append(el('h4', {}, n.title), el('ul', {}, ...n.items.map((i) => el('li', {}, i))));
      body.push(box);
    }
    if (s.state !== 'off' && s.state !== 'checking' && s.state !== 'downloading' && s.state !== 'installing') actions.append(check);
    if (s.state === 'ready') {
      actions.append(
        el('span', { className: 'spacer' }),
        el('button', { type: 'button' as const, textContent: 'Plus tard', onclick: () => d.close() }),
        el('button', { type: 'button' as const, className: 'primary', textContent: 'Installer et relancer', onclick: () => void install() }),
      );
    }
    if (actions.childElementCount) body.push(actions);
    // Rebuilding under the pointer would swallow clicks: only when something visible changed.
    const key = JSON.stringify([s.state, s.latest, Math.round(s.progress * 100), s.message, s.checkedAt, current]);
    if (d.dataset.key === key) return;
    d.dataset.key = key;
    d.replaceChildren(...body);
  }

  const open = (): void => {
    document.getElementById('update')?.remove();
    const d = el('dialog', { id: 'update' });
    leaveBeside(d);
    d.addEventListener('close', () => {
      d.remove();
      if (dialog === d) dialog = null;
    });
    document.body.append(d);
    dialog = d;
    fill(d);
    d.showModal();
    void refresh();
  };
  chip.onclick = open;
  if (version) {
    version.setAttribute('role', 'button');
    version.tabIndex = 0;
    version.addEventListener('click', open);
    version.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && open());
  }

  const loop = async (): Promise<void> => {
    if (!leaving) await refresh();
    const busy = status.state === 'checking' || status.state === 'downloading';
    setTimeout(() => void loop(), busy ? 1500 : status.state === 'off' ? 10 * 60_000 : 60_000);
  };
  paint();
  void loop();
}
