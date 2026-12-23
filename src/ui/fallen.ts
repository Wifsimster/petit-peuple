import { CAUSES } from '../sim/doom';
import { rankDef, souls } from '../sim/ranks';
import { blows, faces, regret, saga, traces, type Blow, type Moment } from '../sim/saga';
import { DAY_LENGTH } from '../sim/seasons';
import type { Ancestor, GameState } from '../sim/types';
import type { Lore } from '../save/lore';
import { likenessOf, portraitOf } from './icons';
import { placeAmong } from './lore';
import './fallen.css';

/**
 * The last page of a people, once nobody is left: their village as it stands,
 * their last words, their life in a few dates, their faces, what took them and
 * what stays. It closes on their ruins, where a plaque leads back to it. What
 * the game keeps of them from one world to the next is in lore.ts.
 */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n > 1 ? more : one}`;
const dayOf = (time: number): number => Math.floor(time / DAY_LENGTH) + 1;

/** Faces shown at once: beyond that, one asks for the others. */
const SHOWN = 30;
/** Under this many dates, the story is shorter than the faces beside it. */
const BRIEF_LIFE = 6;
/** Portraits drawn in one go: each one is a small photograph to take, and the page must not wait for sixty of them. */
const HANDFUL = 3;

function story(moments: Moment[]): HTMLElement {
  return el(
    'section',
    { className: 'fin-story' },
    el('h2', {}, 'Leur histoire'),
    el('ol', {}, ...moments.map((m) => el('li', {}, el('span', { className: 'fin-mark', ariaHidden: 'true' }, m.emoji), el('b', {}, `Jour ${dayOf(m.time)}`), el('p', {}, m.text)))),
  );
}

function faceOf(a: Ancestor): HTMLElement {
  const face = el('span', { className: 'fin-face' });
  const item = el('li', {}, face, el('span', {}, a.name));
  item.dataset.tipName = a.name;
  item.dataset.tip = `${a.cause ? `${a.name} ${CAUSES[a.cause].died}` : 'S’en est allé·e en paix, après une longue vie'}, au jour ${dayOf(a.time)}.`;
  return item;
}

function wall(state: GameState, dialog: HTMLDialogElement): HTMLElement {
  const { shown, more } = faces(state);
  const items = shown.map(faceOf);
  const list = el('ul', {}, ...items);
  const box = el('section', { className: 'fin-faces' }, el('h2', {}, 'Leurs visages'), list);
  if (items.length > SHOWN + 3) {
    list.classList.add('some');
    items.slice(SHOWN).forEach((i) => i.classList.add('late'));
    const all = el('button', { type: 'button' }, `Les ${items.length - SHOWN} autres`);
    all.addEventListener('click', () => {
      list.classList.remove('some');
      all.remove();
    });
    box.append(all);
  }
  if (more) box.append(el('p', { className: 'note' }, `Et ${many(more, 'autre')} avant eux, dont le temps a effacé les traits.`));
  // One after the other, a few in each picture.
  let k = 0;
  const draw = (): void => {
    if (!dialog.isConnected) return;
    for (const end = k + HANDFUL; k < Math.min(end, shown.length); k++) {
      const look = likenessOf(shown[k]!);
      const src = look && portraitOf(look);
      if (src) items[k]!.firstElementChild!.append(el('img', { src, alt: '' }));
    }
    if (k < shown.length) requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return box;
}

function taken(state: GameState): HTMLElement | null {
  const all = blows(state);
  if (!all.length) return null;
  const worst = Math.max(...all.map((b) => b.dead));
  // One sentence for the deadliest, and for each of the others only when it says something new.
  const said = (b: Blow, i: number): boolean => i === 0 || b.wanting.length > 0;
  return el(
    'section',
    { className: 'fin-blows' },
    el('h2', {}, 'Ce qui les a emportés'),
    el(
      'ul',
      {},
      ...all.map((b, i) => {
        const fill = el('i');
        fill.style.width = `${Math.max(4, (b.dead / worst) * 100)}%`;
        const name = CAUSES[b.cause].name;
        return el(
          'li',
          {},
          el('span', { className: 'fin-mark', ariaHidden: 'true' }, CAUSES[b.cause].emoji),
          el('strong', {}, name.charAt(0).toUpperCase() + name.slice(1)),
          el('b', {}, many(b.dead, 'mort')),
          el('span', { className: 'bar' }, fill),
          ...(said(b, i) ? [el('p', {}, regret(state, b))] : []),
        );
      }),
    ),
  );
}

function left(state: GameState): HTMLElement | null {
  const all = traces(state);
  if (!all.length) return null;
  return el('section', { className: 'fin-traces' }, el('h2', {}, 'Ce qu’ils laissent'), el('ul', {}, ...all.map((t) => el('li', {}, el('span', { ariaHidden: 'true' }, t.emoji), el('b', {}, String(t.n)), t.what))));
}

export interface LastPage {
  /** Their last words and their lesson, once their own mind has written them. */
  reflect: (epitaph: string, lesson: string) => void;
}

export interface Ending {
  lore: Lore;
  /** Their village as it stands, drawn as soon as it can be. */
  picture: Promise<HTMLCanvasElement | null>;
  onNew: () => void;
  /** Closed any other way: one stays among the ruins. */
  onLeave: () => void;
}

/** Nobody is left: who they were, for whoever watched over them. */
export function showFallen(state: GameState, { lore, picture, onNew, onLeave }: Ending): LastPage {
  document.getElementById('fallen')?.remove();
  const fallen = state.doom.fallen;
  const name = fallen?.name ?? 'Ton peuple';
  const own = [...lore.falls].reverse().find((f) => f.people === fallen?.name && f.days === fallen.days);
  const lesson = lore.lessons.find((l) => l.by === 'llm' && l.people === fallen?.name && l.day === fallen.days);
  const words = el('blockquote', { className: 'fin-words', hidden: true });
  const heard = el('p', { className: 'fin-lesson' });
  const next = el('section', { className: 'fin-next', hidden: true }, el('h2', {}, 'Leur conseil au prochain peuple'), heard);
  const view = el('div', { className: 'fin-view', ariaHidden: 'true' });
  const title = el('h1', { id: 'fallen-title', tabIndex: -1, autofocus: true }, name);
  const dialog = el('dialog', { id: 'fallen' });
  dialog.setAttribute('aria-labelledby', title.id);
  let again = false;
  const rank = rankDef(Math.max(state.rank, state.run.bestRank));
  const moments = saga(state);
  // A life told in a few dates leaves room beneath it: what took them goes there.
  const columns = moments.length < BRIEF_LIFE ? [[story(moments), taken(state)], [wall(state, dialog), left(state)]] : [[story(moments)], [wall(state, dialog), taken(state), left(state)]];
  dialog.append(
    el(
      'div',
      { className: 'fin-page' },
      el(
        'header',
        {},
        view,
        el('span', { className: 'fin-candle', ariaHidden: 'true' }, '🕯️'),
        el('p', { className: 'fin-over' }, 'Ici vécurent'),
        title,
        el('p', { className: 'fin-lead' }, `${many(fallen?.days ?? 0, 'jour')} · ${rank.a} · jusqu’à ${souls(fallen?.peak ?? 0)}`),
      ),
      words,
      el('div', { className: 'fin-body' }, ...columns.map((c) => el('div', { className: 'fin-side' }, ...c.filter((x) => x !== null)))),
      next,
      el('p', { className: 'fin-place' }, placeAmong(lore, fallen?.days ?? 0), ' Le prochain peuple naîtra en se méfiant de ce qui a tué celui-ci.'),
    ),
    el(
      'footer',
      {},
      el('button', { type: 'button', onclick: () => dialog.close() }, 'Voir les ruines'),
      el(
        'button',
        {
          type: 'button',
          className: 'primary',
          onclick: () => {
            again = true;
            dialog.close();
          },
        },
        'Un nouveau peuple',
      ),
    ),
  );
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (again) onNew();
    else onLeave();
  });
  document.body.append(dialog);
  dialog.showModal();
  void picture.then((it) => {
    if (it) view.replaceChildren(it);
    view.classList.toggle('there', it !== null);
  });
  const reflect = (epitaph: string, counsel: string): void => {
    if (epitaph) {
      words.textContent = `« ${epitaph} »`;
      words.hidden = false;
    }
    if (counsel) {
      heard.textContent = counsel;
      next.hidden = false;
    }
  };
  // Read again: what they said is already known.
  reflect(own?.epitaph ?? '', lesson?.text ?? '');
  return { reflect };
}

export interface Plaque {
  name: string;
  day: number;
  onRead: () => void;
  onNew: () => void;
  onMenu: () => void;
}

/** Among the ruins: whose they are, and the ways out. Null takes the plaque down. */
export function showPlaque(plaque: Plaque | null): void {
  document.getElementById('plaque')?.remove();
  if (!plaque) return;
  const { name, day, onRead, onNew, onMenu } = plaque;
  document.body.append(
    el(
      'aside',
      { id: 'plaque', ariaLabel: 'Les ruines' },
      el('span', { className: 'plaque-candle', ariaHidden: 'true' }, '🕯️'),
      el('div', {}, el('strong', {}, name), el('span', {}, `Leur dernier feu s’est éteint au jour ${day}.`)),
      el('button', { type: 'button', onclick: onMenu, title: 'Menu (Échap)', ariaLabel: 'Menu' }, '☰'),
      el('button', { type: 'button', onclick: onRead }, 'Relire leur histoire'),
      el('button', { type: 'button', className: 'primary', onclick: onNew }, 'Un nouveau peuple'),
    ),
  );
}
