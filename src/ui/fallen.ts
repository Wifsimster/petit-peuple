import { CAUSES, type DeathCause } from '../sim/doom';
import type { GameState } from '../sim/types';
import './fallen.css';

/** The card shown when nobody is left in the world. What the game keeps of it is in lore.ts. */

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
