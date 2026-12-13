import { CAUSES, type DeathCause } from '../sim/doom';
import type { Lore } from '../save/lore';
import type { GameState } from '../sim/types';
import './fallen.css';

/**
 * Two cards about endings: the one shown when nobody is left in the world,
 * and « Mémoire des mondes », where the game keeps what every fallen people
 * taught it.
 */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

const tollLine = (toll: Partial<Record<DeathCause, number>>): string =>
  (Object.keys(toll) as DeathCause[])
    .sort((a, b) => (toll[b] ?? 0) - (toll[a] ?? 0))
    .map((c) => `${CAUSES[c].emoji} ${toll[c]} ${CAUSES[c].of}`)
    .join(' · ');

export interface FallenCard {
  /** Their last words and their lesson, once their own mind has written them. */
  reflect: (epitaph: string, lesson: string) => void;
}

/** Nobody is left: what they were, what killed them, what the next people will know. */
export function showFallen(state: GameState, lessons: readonly string[], onNew: () => void): FallenCard {
  document.getElementById('fallen')?.remove();
  const fallen = state.doom.fallen;
  const words = el('blockquote', { className: 'fallen-words', hidden: true });
  const list = el('ul', { className: 'fallen-lessons' }, ...lessons.slice(-4).map((l) => el('li', {}, l)));
  const dialog = el(
    'dialog',
    { id: 'fallen' },
    el('p', { className: 'fallen-candle' }, '🕯️'),
    el('h2', {}, `${fallen?.name ?? 'Ton peuple'} s’est éteint`),
    el('p', { className: 'lead' }, `Il a vécu ${fallen?.days ?? 0} jours et compté jusqu’à ${fallen?.peak ?? 0} âmes. Il n’y a plus personne.`),
    el('p', { className: 'note' }, tollLine(state.doom.toll) || 'Personne n’est mort avant le dernier jour.'),
    words,
    el('h3', {}, 'Ce que le prochain peuple saura'),
    list,
    el('p', { className: 'note' }, 'Rien de ceci n’est perdu : le jeu s’en souvient, et le peuple suivant naîtra en se méfiant de ce qui a tué celui-ci.'),
    el(
      'div',
      { className: 'dialog-actions' },
      el('button', { type: 'button' as const, textContent: 'Regarder les ruines', onclick: () => dialog.close() }),
      el('span', { className: 'spacer' }),
      el('button', {
        type: 'button' as const,
        className: 'primary',
        textContent: 'Un nouveau peuple',
        onclick: () => {
          dialog.close();
          onNew();
        },
      }),
    ),
  );
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return {
    reflect: (epitaph, lesson) => {
      if (epitaph) {
        words.textContent = `« ${epitaph} »`;
        words.hidden = false;
      }
      if (lesson) list.prepend(el('li', { className: 'own' }, lesson));
    },
  };
}

/** Everything the game has learnt from the worlds that ended. */
export function showLore(lore: Lore, forget: () => void): void {
  document.getElementById('lore')?.remove();
  const dialog = el('dialog', { id: 'lore' }, el('h2', {}, '📚 Mémoire des mondes'));
  dialog.append(
    el(
      'p',
      { className: 'note' },
      'Le jeu se souvient de chaque peuple disparu. Un nouveau peuple naît en se méfiant de ce qui a tué les précédents, et son esprit relit ces leçons avant chacun de ses choix.',
    ),
  );
  if (!lore.lessons.length && !lore.falls.length) {
    dialog.append(el('p', {}, 'Rien encore : aucun peuple n’a connu la mort. Cela viendra.'));
  } else {
    dialog.append(
      el('p', {}, `${lore.worlds} monde${lore.worlds > 1 ? 's' : ''} commencé${lore.worlds > 1 ? 's' : ''} · ${lore.falls.length} peuple${lore.falls.length > 1 ? 's' : ''} éteint${lore.falls.length > 1 ? 's' : ''}${lore.best.days ? ` · le plus long : ${lore.best.days} jours` : ''}`),
      el('p', { className: 'note' }, tollLine(lore.toll)),
    );
    if (lore.falls.length) {
      dialog.append(el('h3', {}, 'Les peuples disparus'));
      const falls = el('ul', { className: 'fallen-lessons' });
      for (const f of [...lore.falls].reverse()) {
        falls.append(el('li', {}, el('strong', {}, f.people), ` · ${f.days} jours, ${f.peak} âmes, ${CAUSES[f.cause].emoji} ${CAUSES[f.cause].of}`, ...(f.epitaph ? [el('br'), el('em', {}, `« ${f.epitaph} »`)] : [])));
      }
      dialog.append(falls);
    }
    if (lore.lessons.length) {
      dialog.append(el('h3', {}, 'Les leçons'));
      const lessons = el('ul', { className: 'fallen-lessons' });
      for (const l of [...lore.lessons].reverse()) {
        lessons.append(el('li', { className: l.by === 'llm' ? 'own' : '' }, el('strong', {}, `${CAUSES[l.cause].emoji} ${l.people}`), l.by === 'llm' ? ' · leur propre conclusion' : '', el('br'), l.text));
      }
      dialog.append(lessons);
    }
  }
  dialog.append(
    el(
      'div',
      { className: 'dialog-actions' },
      el('button', {
        type: 'button' as const,
        textContent: 'Tout oublier',
        disabled: !lore.lessons.length && !lore.falls.length,
        onclick: () => {
          if (!confirm('Effacer toute la mémoire des mondes ? Le prochain peuple ne saura plus rien des précédents.')) return;
          forget();
          dialog.close();
        },
      }),
      el('span', { className: 'spacer' }),
      el('button', { type: 'button' as const, className: 'primary', textContent: 'Fermer', onclick: () => dialog.close() }),
    ),
  );
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
