import { AXES, AXIS_DEFS, AXIS_STAGES, type AxisStage } from '../sim/axes';
import { EFFECT_LABELS, ERAS, MANNA, SKILLS, SKILL_IDS, TOOLS, TOOL_IDS, leverOf, type SkillId } from '../sim/catalog';
import { MONUMENTS } from '../sim/history';
import { knowledgeTree } from '../sim/knowledge';
import { pictureFor } from '../sim/pictures';
import { knows } from '../sim/sim';
import { PLACE_SOURCES, SOURCES, TOOL_SOURCES } from '../sim/sources';
import { trailParents } from '../sim/trails';
import type { GameState, Invention } from '../sim/types';
import { WORKSHOPS, WORKSHOP_KINDS, gainText, inside, placeOf } from '../sim/workshops';
import { leaveBeside, wayOut } from './dialog';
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

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What our own history did under the same name, when it did: a game without an LLM borrows from it. */
function record(name: string): AxisStage | undefined {
  return AXES.flatMap((a) => AXIS_STAGES[a]).find((s) => s.name.toLowerCase() === name.toLowerCase());
}

function own(item: Invention, emoji: string, kind: string, extra: string[] = []): Topic {
  const topic: Topic = { emoji, title: item.name, kind, lines: [item.desc, `Ce que cela change : ${EFFECT_LABELS[item.effect]}.`, ...extra, BY[item.by]] };
  const e = record(item.name);
  if (item.axis) topic.lines.push(`Axe de leur civilisation : ${AXIS_DEFS[item.axis].emoji} ${AXIS_DEFS[item.axis].name}.`);
  if (e) topic.fact = { when: `Dans notre histoire : ${e.date}`, text: e.fact, source: e.source };
  return topic;
}

/** Where a skill stands among the levers of their life. */
function leverLine(id: SkillId): string {
  const { lever, step } = leverOf(id);
  return `Levier ${lever.emoji} ${lever.name}, palier ${step + 1} sur ${lever.steps.length}${step ? ` : il faut d’abord ${SKILLS[lever.steps[step - 1]!].name.toLowerCase()}` : ''}.`;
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
          knows(state, id) ? 'Ton peuple le maîtrise.' : 'Ils ne le savent pas encore.',
          leverLine(id),
          ...(s.history.length ? [`Dans notre histoire, il avait fallu d’abord : ${s.history.map((r) => SKILLS[r].name).join(', ')}.`] : []),
        ],
        fact: { when: `${ERAS[s.era]} · ${s.date}`, text: s.fact, source: SOURCES[id] },
      }),
    ]);
  }
  // Their own discoveries: what their mind imagined, and, once made, what our own history called it.
  for (const trail of [...Object.values(state.trails.found), ...state.trails.open]) {
    const found = !!trail.skill && knows(state, trail.skill);
    const parents = trailParents(state, trail);
    out.push([
      trail.name,
      () => {
        const topic: Topic = {
          emoji: trail.emoji,
          title: trail.name,
          kind: trail.skill ? 'Leur découverte' : 'Invention entrevue',
          lines: [
            trail.desc,
            found ? 'Ton peuple le maîtrise.' : 'Ils l’ont entrevue, sans l’avoir encore trouvée.',
            ...(trail.skill ? [leverLine(trail.skill)] : []),
            ...(parents.length ? [`Elle repose sur : ${parents.join(', ')}.`] : []),
            ...(trail.effect ? [`Ce que cela changera : ${EFFECT_LABELS[trail.effect]}.`] : []),
            'Leur esprit l’a imaginée : un autre peuple l’aurait trouvée autrement.',
          ],
        };
        if (found && trail.skill) {
          const s = SKILLS[trail.skill];
          topic.fact = { when: `Dans notre histoire : ${s.name.toLowerCase()}, ${ERAS[s.era]} · ${s.date}`, text: s.fact, source: SOURCES[trail.skill] };
        }
        return topic;
      },
    ]);
  }
  for (const id of TOOL_IDS) {
    const t = TOOLS[id];
    out.push([
      t.name,
      () => {
        const maker = state.makers[id];
        const gain = gainText(t.gain);
        return {
          emoji: t.emoji,
          title: t.name,
          kind: 'Outil',
          lines: [t.desc, gain && `Ce que cela change : ${gain}.`, maker ? `Le premier est né des mains de ${maker.by}.` : state.tools.includes(id) ? 'Un cadeau du créateur. Depuis, ils en font d’autres.' : `Il se fabrique ${inside(WORKSHOPS[t.at].the)}, ou s’offre contre de l’inspiration.`],
          fact: { when: 'Dans notre histoire', text: t.fact, source: TOOL_SOURCES[id] },
        };
      },
    ]);
  }
  for (const kind of WORKSHOP_KINDS) {
    const p = WORKSHOPS[kind];
    out.push([
      p.the,
      () => {
        const b = placeOf(state, kind);
        return {
          emoji: p.emoji,
          title: capital(p.name),
          kind: 'Endroit du village',
          lines: [p.desc, `Ce que cela change : ${gainText(p.gain)}.`, b?.keeperName ? `${b.keeperName} s’en occupe. ${p.keeps}.` : ''],
          fact: { when: 'Dans notre histoire', text: p.fact, source: PLACE_SOURCES[kind] },
        };
      },
    ]);
  }
  out.push(['manne', () => ({ emoji: '🍞', title: 'Manne', kind: 'Miracle', lines: [`${MANNA.food} rations tombent du ciel, pour les jours où les paniers sont vides.`, `Elle te coûte ${MANNA.inspirationCost} ✨ d’inspiration.`] })]);
  for (const i of state.inventions) out.push([i.name, () => own(i, pictureFor(i), 'Invention de ton peuple')]);
  for (const c of state.customs) out.push([c.name, () => own(c, pictureFor(c, '🌿'), 'Coutume', ['Une coutume agit à demi-force, mais elle s’adopte vite et tout le monde la suit.'])]);
  for (const w of [...state.works, ...state.buildings.flatMap((b) => (b.monument ? [b.monument] : []))]) {
    out.push([w.name, () => own(w, MONUMENTS[w.shape].emoji, `Édifice (${MONUMENTS[w.shape].label.toLowerCase()})`)]);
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

/** Tells what a line is about, or null when it names nothing that can be explained: made once, asked of as many lines as one likes. */
export function topics(state: GameState): (text: string) => Topic | null {
  const known = candidates(state).map(([name, topic]) => [name.toLowerCase(), topic] as const);
  return (text) => {
    const lower = text.toLowerCase();
    const hit = known.find(([name]) => lower.includes(name));
    return hit ? hit[1]() : null;
  };
}

/** What a journal line is about, or null when it names nothing that can be explained. */
export const topicOf = (state: GameState, text: string): Topic | null => topics(state)(text);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

/** Opens the card of whatever these words name, if anything. Read outside the tree, it also leads to its place there. */
export function explain(state: GameState, text: string): void {
  const topic = topicOf(state, text);
  if (topic) showTopic(topic, knowledgeTree(state).some((n) => n.name === topic.title));
}

export function showTopic(topic: Topic, inTree = false): void {
  document.getElementById('explain')?.remove();
  const dialog = el('dialog', { id: 'explain' });
  dialog.setAttribute('aria-labelledby', 'explain-title');
  dialog.append(wayOut(dialog), el('div', { className: 'explain-art' }, topic.emoji), el('p', { className: 'explain-kind' }, topic.kind), el('h2', { id: 'explain-title' }, topic.title), ...topic.lines.filter(Boolean).map((line) => el('p', {}, line)));
  if (topic.fact) {
    const fact = el('div', { className: 'explain-fact' }, el('strong', {}, topic.fact.when), el('p', {}, topic.fact.text));
    const src = topic.fact.source;
    if (src && /^https?:\/\//i.test(src.url)) fact.append(el('a', { href: src.url, target: '_blank', rel: 'noopener noreferrer', textContent: `Source : ${src.label}` }));
    dialog.append(fact);
  }
  if (inTree) {
    const place = el('button', { type: 'button' as const, textContent: '🌳 Sa place dans l’arbre', onclick: () => dialog.close() });
    place.dataset.knowOpen = topic.title;
    dialog.append(el('div', { className: 'dialog-actions' }, place));
  }
  leaveBeside(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/** Makes the journal's lines open their explanation, or lead to whoever they are about. The journal is redrawn often, so the listener sits on its container. */
export function initExplain(journal: HTMLElement, state: () => GameState, meet: (id: number) => void): void {
  const open = (e: Event): void => {
    const entry = (e.target as HTMLElement).closest<HTMLElement>('.entry.more');
    if (!entry) return;
    if (entry.dataset.person) return meet(Number(entry.dataset.person));
    explain(state(), entry.dataset.text ?? entry.textContent ?? '');
  };
  journal.addEventListener('click', open);
  journal.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    open(e);
  });
}
