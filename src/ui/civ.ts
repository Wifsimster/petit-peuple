import { AXES, AXIS_DEFS, AXIS_STAGES, type AxisId, type AxisStage } from '../sim/axes';
import { SKILLS } from '../sim/catalog';
import { ENCOURAGE_COST, stepAt, tension, WORRIES } from '../sim/civ';
import { knows } from '../sim/sim';
import type { GameState } from '../sim/types';
import './civ.css';

/**
 * The « Civilisation » panel: where the people stand on each of the eight
 * axes, the road behind them with the evidence for each stage, and, once
 * history has begun, a way for the creator to lean on an axis.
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

function source(stage: AxisStage): HTMLElement {
  return el('small', {}, 'Source : ', el('a', { href: stage.source.url, target: '_blank', rel: 'noopener noreferrer', textContent: stage.source.label }));
}

/** One stage of the road already travelled. */
function reached(state: GameState, axis: AxisId, index: number): HTMLElement {
  const stage = AXIS_STAGES[axis][index];
  const own = stepAt(state, axis, index);
  if (own) {
    const item = el('li', { className: 'own' }, el('strong', {}, own.name), el('em', {}, ` · ${BY[own.by] ?? ''}`), el('p', {}, own.desc));
    if (stage) {
      const same = stage.name.toLowerCase() === own.name.toLowerCase();
      item.append(el('p', { className: 'echo' }, same ? `${stage.date}. ${stage.fact} ` : `Dans notre histoire, à ce point : ${stage.name} (${stage.date}). ${stage.fact} `, source(stage)));
    }
    return item;
  }
  if (!stage) return el('li', {}, 'Un pas de plus.');
  return el('li', {}, el('strong', {}, stage.name), el('em', {}, ` · ${stage.date}`), el('p', {}, `${stage.fact} `, source(stage)));
}

function signature(state: GameState): string {
  return `${AXES.map((a) => state.civ.levels[a]).join('.')}|${state.civ.wish}|${state.civ.steps.length}|${knows(state, 'writing')}|${Math.floor(state.inspiration) >= ENCOURAGE_COST}`;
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
  document.body.append(dialog);
  const open = new Set<AxisId>();
  let shown = '';

  const render = (): void => {
    const state = hooks.state();
    const sig = signature(state);
    if (sig === shown) return;
    shown = sig;
    const history = knows(state, 'writing');
    const worry = tension(state);
    intro.textContent = history
      ? 'Depuis l’écriture, ton peuple choisit seul sa route : chacune de ses œuvres fait avancer l’un de ces axes. Tu peux attirer son regard vers l’un d’eux.'
      : 'Jusqu’à l’écriture, chaque axe suit ce que l’archéologie sait des premiers âges : il avance avec les savoirs que ton peuple acquiert.';
    list.replaceChildren();
    for (const axis of AXES) {
      const def = AXIS_DEFS[axis];
      const stages = AXIS_STAGES[axis];
      const level = state.civ.levels[axis];
      const last = level > 0 ? (stepAt(state, axis, level - 1)?.name ?? stages[level - 1]?.name ?? '…') : 'rien encore';
      const bar = el('span', { className: 'civ-bar' }, el('span', {}));
      (bar.firstElementChild as HTMLElement).style.width = `${Math.min(100, (level / stages.length) * 100)}%`;
      const summary = el(
        'summary',
        {},
        el('span', { className: 'civ-emoji' }, def.emoji),
        el('span', { className: 'civ-name' }, def.name, el('small', {}, last)),
        bar,
        el('span', { className: 'civ-level' }, `${level}${level > stages.length ? '' : ` / ${stages.length}`}`),
      );
      const details = el('details', { open: open.has(axis) }, summary, el('p', { className: 'note' }, def.desc));
      details.ontoggle = () => (details.open ? open.add(axis) : open.delete(axis));
      if (worry === axis) details.append(el('p', { className: 'civ-worry' }, `« ${WORRIES[axis]} »`));
      const road = el('ol', { className: 'civ-road' });
      for (let i = level - 1; i >= 0; i--) road.append(reached(state, axis, i));
      const next = stages[level];
      if (next?.marks.length) {
        const missing = next.marks.filter((id) => !knows(state, id)).map((id) => SKILLS[id].name);
        details.append(el('p', { className: 'civ-next' }, `Prochaine étape : ${next.name}. Il leur manque : ${missing.join(', ')}.`));
      } else if (history) {
        const wished = state.civ.wish === axis;
        const button = el('button', {
          type: 'button',
          className: wished ? 'primary' : '',
          textContent: wished ? 'Encouragé ✓ (annuler)' : `Encourager · ${ENCOURAGE_COST} ✨`,
          title: 'Leur prochaine entreprise ira vers cet axe',
          onclick: () => {
            hooks.encourage(axis);
            render();
          },
        });
        button.disabled = !wished && state.inspiration < ENCOURAGE_COST;
        details.append(el('p', { className: 'civ-next' }, level >= stages.length ? 'Ils sont allés plus loin que notre propre histoire. ' : 'La suite, c’est eux qui l’inventent. ', button));
      } else {
        details.append(el('p', { className: 'civ-next' }, 'La suite viendra avec l’écriture : c’est eux qui l’inventeront.'));
      }
      if (level > 0) details.append(road);
      list.append(details);
    }
  };

  const chip = el('button', { id: 'to-civ', className: 'chip button', type: 'button', title: 'Civilisation : religion, politique, démographie, techniques, sciences, économie, arts, société' });
  chip.append('🌍', el('span', { className: 'wide', textContent: ' Civilisation' }));
  chip.onclick = () => {
    shown = '';
    render();
    dialog.showModal();
  };
  (document.getElementById('to-saves') ?? document.getElementById('to-home'))?.before(chip);
  setInterval(() => dialog.open && render(), 1000);
}
