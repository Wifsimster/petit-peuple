import { AXES, AXIS_DEFS, AXIS_STAGES, type AxisId, type AxisStage } from '../sim/axes';
import { EFFECT_LABELS, ERAS, MANNA, SKILLS, SKILL_IDS, TOOLS, TOOL_IDS } from '../sim/catalog';
import { MONUMENTS } from '../sim/history';
import { knows } from '../sim/sim';
import { SOURCES } from '../sim/sources';
import type { GameState, Invention } from '../sim/types';
import './explain.css';

/**
 * A line of the journal that names something (a skill, a tool, an invention
 * of their own, a custom, a building, a stage of an axis) can be clicked: a
 * card then says what it is, what it changes, and what the record knows.
 */

export interface Topic {
  emoji: string;
  title: string;
  /** « Savoir », « Outil », « Invention »… */
  kind: string;
  /** Plain paragraphs: what it is and what it changes. */
  lines: string[];
  /** What the record says, when there is something to say. */
  fact?: { when: string; text: string; source?: { label: string; url: string } };
}

const BY: Record<Invention['by'], string> = { llm: 'Imaginé par ton peuple.', game: 'Trouvé par ton peuple.', creator: 'Né d’une idée que tu leur as soufflée.' };

function echo(axis: AxisId | undefined, state: GameState, name: string): { stage: AxisStage; own: boolean } | null {
  if (!axis) return null;
  const step = state.civ.steps.find((s) => s.axis === axis && s.name === name);
  const stage = step ? AXIS_STAGES[axis][step.index] : undefined;
  return stage ? { stage, own: stage.name.toLowerCase() !== name.toLowerCase() } : null;
}

function own(state: GameState, item: Invention, emoji: string, kind: string, extra: string[] = []): Topic {
  const topic: Topic = { emoji, title: item.name, kind, lines: [item.desc, `Ce que cela change : ${EFFECT_LABELS[item.effect]}.`, ...extra, BY[item.by]] };
  const e = echo(item.axis, state, item.name);
  if (item.axis) topic.lines.push(`Axe de leur civilisation : ${AXIS_DEFS[item.axis].emoji} ${AXIS_DEFS[item.axis].name}.`);
  if (e) topic.fact = { when: e.own ? `Dans notre histoire, à ce point : ${e.stage.name} (${e.stage.date})` : e.stage.date, text: e.stage.fact, source: e.stage.source };
  return topic;
}

/** Everything that has a name worth explaining right now, longest names first so that the most precise one wins. */
function candidates(state: GameState): Array<[string, () => Topic]> {
  const out: Array<[string, () => Topic]> = [];
  for (const id of SKILL_IDS) {
    const s = SKILLS[id];
    out.push([
      s.name,
      () => ({
        emoji: s.emoji,
        title: s.name,
        kind: 'Savoir',
        lines: [
          s.desc,
          knows(state, id) ? 'Ton peuple le maîtrise.' : s.revelation ? 'C’est une révélation : ils ne peuvent pas la trouver seuls, c’est à toi de la leur enseigner.' : 'Ils ne le savent pas encore.',
          ...(s.requires.length ? [`Il fallait d’abord : ${s.requires.map((r) => SKILLS[r].name).join(', ')}.`] : []),
        ],
        fact: { when: `${ERAS[s.era]} · ${s.date}`, text: s.fact, source: SOURCES[id] },
      }),
    ]);
  }
  for (const id of TOOL_IDS) {
    const t = TOOLS[id];
    out.push([t.name, () => ({ emoji: t.emoji, title: t.name, kind: 'Outil offert', lines: [t.desc, 'Un cadeau du créateur : ils ne le fabriquent pas eux-mêmes, tu le leur donnes contre de l’inspiration.'] })]);
  }
  out.push(['manne', () => ({ emoji: '🍞', title: 'Manne', kind: 'Miracle', lines: [`${MANNA.food} rations tombent du ciel, pour les jours où les paniers sont vides.`, `Elle te coûte ${MANNA.inspirationCost} ✨ d’inspiration.`] })]);
  for (const i of state.inventions) out.push([i.name, () => own(state, i, '💡', 'Invention de ton peuple')]);
  for (const c of state.customs) out.push([c.name, () => own(state, c, '🌿', 'Coutume', ['Une coutume agit à demi-force, mais elle s’adopte vite et tout le monde la suit.'])]);
  for (const w of [...state.works, ...state.buildings.flatMap((b) => (b.monument ? [b.monument] : []))]) {
    out.push([w.name, () => own(state, w, MONUMENTS[w.shape].emoji, `Édifice (${MONUMENTS[w.shape].label.toLowerCase()})`)]);
  }
  for (const axis of AXES) {
    for (const stage of AXIS_STAGES[axis]) {
      out.push([
        `« ${stage.name} »`,
        () => ({ emoji: AXIS_DEFS[axis].emoji, title: stage.name, kind: `${AXIS_DEFS[axis].name} · étape de civilisation`, lines: [stage.desc, AXIS_DEFS[axis].desc], fact: { when: stage.date, text: stage.fact, source: stage.source } }),
      ]);
    }
  }
  return out.sort((a, b) => b[0].length - a[0].length);
}

/** What a journal line is about, or null when it names nothing that can be explained. */
export function topicOf(state: GameState, text: string): Topic | null {
  const lower = text.toLowerCase();
  const hit = candidates(state).find(([name]) => lower.includes(name.toLowerCase()));
  return hit ? hit[1]() : null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

export function showTopic(topic: Topic): void {
  document.getElementById('explain')?.remove();
  const dialog = el('dialog', { id: 'explain' });
  dialog.append(el('p', { className: 'explain-kind' }, topic.kind), el('h2', {}, `${topic.emoji} ${topic.title}`), ...topic.lines.filter(Boolean).map((line) => el('p', {}, line)));
  if (topic.fact) {
    const fact = el('div', { className: 'explain-fact' }, el('strong', {}, topic.fact.when), el('p', {}, topic.fact.text));
    const src = topic.fact.source;
    if (src && /^https?:\/\//i.test(src.url)) fact.append(el('a', { href: src.url, target: '_blank', rel: 'noopener noreferrer', textContent: `Source : ${src.label}` }));
    dialog.append(fact);
  }
  dialog.append(el('div', { className: 'dialog-actions' }, el('span', { className: 'spacer' }), el('button', { type: 'button' as const, className: 'primary', textContent: 'Compris', onclick: () => dialog.close() })));
  // A click outside the card closes it, like Escape.
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/** Makes the journal's lines open their explanation. The journal is redrawn often, so the listener sits on its container. */
export function initExplain(journal: HTMLElement, state: () => GameState): void {
  const open = (e: Event): void => {
    const entry = (e.target as HTMLElement).closest<HTMLElement>('.entry.more');
    if (!entry) return;
    const topic = topicOf(state(), entry.textContent ?? '');
    if (topic) showTopic(topic);
  };
  journal.addEventListener('click', open);
  journal.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    open(e);
  });
}
