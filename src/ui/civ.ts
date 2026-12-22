import { AXES, AXIS_DEFS, type AxisId } from '../sim/axes';
import { ERAS, SKILLS } from '../sim/catalog';
import { ENCOURAGE_COST, leadingLevel, leanings, type CivStep } from '../sim/civ';
import { SOURCES } from '../sim/sources';
import type { GameState } from '../sim/types';
import './civ.css';

/**
 * The « Civilisation » panel: the face of the people, axis by axis. Every
 * skill learnt and every work of their own is a step on one of them. It is a
 * portrait, not a list of things to do: the bars compare the axes with each
 * other, and the creator can only draw their eye to one.
 */

export interface CivHooks {
  state: () => GameState;
  encourage: (axis: AxisId) => void;
}

const BY: Record<string, string> = { llm: 'imaginé par eux', game: 'trouvé par eux', creator: 'soufflé par toi' };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

/** One step of the road already travelled. */
function reached(step: CivStep): HTMLElement {
  if (step.skill) {
    const skill = SKILLS[step.skill];
    const src = SOURCES[step.skill];
    const fact = el('p', { className: 'echo' }, `${ERAS[skill.era]} · ${skill.date}. ${skill.fact} `);
    if (src && /^https?:/i.test(src.url)) fact.append(el('small', {}, 'Source : ', el('a', { href: src.url, target: '_blank', rel: 'noopener noreferrer', textContent: src.label })));
    return el('li', {}, el('strong', {}, `${skill.emoji} ${skill.name}`), el('em', {}, ' · savoir'), el('p', {}, skill.desc), fact);
  }
  return el('li', { className: 'own' }, el('strong', {}, step.name), el('em', {}, ` · ${BY[step.by] ?? ''}`), el('p', {}, step.desc));
}

function signature(state: GameState): string {
  return `${AXES.map((a) => state.civ.levels[a]).join('.')}|${state.civ.wish}|${state.civ.steps.length}|${Math.floor(state.inspiration) >= ENCOURAGE_COST}`;
}

export function initCivPanel(hooks: CivHooks): void {
  const list = el('div', { className: 'civ-list' });
  const intro = el('p', { className: 'note' });
  const dialog = el(
    'dialog',
    { id: 'civ' },
    el('h2', {}, '🌍 Civilisation'),
    intro,
    list,
    el('div', { className: 'dialog-actions' }, el('span', { className: 'spacer' }), el('button', { type: 'button' as const, textContent: 'Fermer', onclick: () => dialog.close() })),
  );
  dialog.setAttribute('aria-label', 'Civilisation');
  dialog.dataset.key = 'c';
  document.body.append(dialog);
  const open = new Set<AxisId>();
  let shown = '';

  const render = (): void => {
    const state = hooks.state();
    const sig = signature(state);
    if (sig === shown) return;
    shown = sig;
    const lean = leanings(state).map((a) => AXIS_DEFS[a].name.toLowerCase());
    intro.textContent = `Voici le visage de ton peuple. Chaque savoir appris et chaque œuvre de son cru compte pour un pas dans son domaine. Rien ne l’oblige à avancer partout : c’est lui qui choisit ce qu’il devient.${
      lean.length ? ` Pour l’instant, il penche vers ${lean.join(' et ')}.` : ''
    }`;
    list.replaceChildren();
    const top = Math.max(1, leadingLevel(state));
    for (const axis of AXES) {
      const def = AXIS_DEFS[axis];
      const steps = state.civ.steps.filter((s) => s.axis === axis);
      const level = state.civ.levels[axis];
      const bar = el('span', { className: 'civ-bar' }, el('span', {}));
      (bar.firstElementChild as HTMLElement).style.width = `${Math.min(100, (level / top) * 100)}%`;
      const summary = el(
        'summary',
        {},
        el('span', { className: 'civ-emoji' }, def.emoji),
        el('span', { className: 'civ-name' }, def.name, el('small', {}, steps.length ? (steps[steps.length - 1] as CivStep).name : 'rien encore')),
        bar,
        el('span', { className: 'civ-level' }, `${level} pas`),
      );
      const details = el('details', { open: open.has(axis) }, summary, el('p', { className: 'note' }, def.desc));
      details.ontoggle = () => (details.open ? open.add(axis) : open.delete(axis));
      const wished = state.civ.wish === axis;
      const button = el('button', {
        type: 'button',
        className: wished ? 'primary' : '',
        textContent: wished ? 'Regard attiré ✓ (annuler)' : `Attirer leur regard · ${ENCOURAGE_COST} ✨`,
        title: 'Ils sauront que ce domaine te tient à cœur. Ils restent libres.',
        onclick: () => {
          hooks.encourage(axis);
          render();
        },
      });
      button.disabled = !wished && state.inspiration < ENCOURAGE_COST;
      details.append(el('p', { className: 'civ-next' }, 'La suite, c’est eux qui l’inventent. ', button));
      if (steps.length) {
        const road = el('ol', { className: 'civ-road' });
        for (const step of [...steps].reverse()) road.append(reached(step));
        details.append(road);
      }
      list.append(details);
    }
  };

  const chip = el('button', { id: 'to-civ', className: 'dock-button', type: 'button' });
  chip.setAttribute('aria-keyshortcuts', 'C');
  Object.assign(chip.dataset, { tipName: 'Civilisation', tip: 'Le visage de ton peuple : religion, politique, démographie, techniques, sciences, économie, arts, société.', key: 'C' });
  chip.append('🌍', el('span', { className: 'dock-name', textContent: 'Civilisation' }));
  chip.onclick = () => {
    shown = '';
    render();
    dialog.showModal();
  };
  document.getElementById('to-shrine')?.before(chip);
  setInterval(() => dialog.open && render(), 1000);
}
