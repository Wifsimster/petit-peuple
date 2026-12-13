import { SKILLS, TOOLS } from './catalog';
import type { GameState } from './types';

export type KnowledgeKind = 'skill' | 'tool' | 'invention' | 'custom' | 'monument' | 'step';

export interface KnowledgeNode {
  name: string;
  kind: KnowledgeKind;
  desc: string;
  emoji: string;
  parents: string[];
  depth: number;
  status: 'acquired' | 'researching';
  progress?: number;
}

/** How much of the tree is theirs already, and how much is still being sought. */
export function knowledgeCount(nodes: readonly KnowledgeNode[]): { done: number; going: number } {
  const done = nodes.filter((n) => n.status === 'acquired').length;
  return { done, going: nodes.length - done };
}

const EMOJI: Record<KnowledgeKind, string> = { skill: '🌱', tool: '🛠️', invention: '💡', custom: '🌿', monument: '🏛️', step: '🧭' };

/** Only realised foundations form edges; old saves never invent a lineage. */
export function knowledgeTree(state: GameState): KnowledgeNode[] {
  const nodes: KnowledgeNode[] = [];
  const add = (name: string, desc: string, emoji: string, kind: KnowledgeKind, requires: readonly string[], status: KnowledgeNode['status'] = 'acquired', progress?: number): void => {
    if (nodes.some((n) => n.name === name)) return;
    const parents = [...new Set(requires)].filter((r) => nodes.some((n) => n.name === r && n.status === 'acquired'));
    const depth = parents.reduce((d, r) => Math.max(d, (nodes.find((n) => n.name === r)?.depth ?? 0) + 1), 0);
    nodes.push({ name, kind, desc, emoji, parents, depth, status, progress });
  };
  const skills = new Set(state.known);
  const visit = (id: typeof state.known[number]): void => {
    if (nodes.some((n) => n.name === SKILLS[id].name)) return;
    for (const r of SKILLS[id].requires) if (skills.has(r)) visit(r);
    const s = SKILLS[id];
    add(s.name, s.desc, s.emoji, 'skill', s.requires.map((r) => SKILLS[r].name));
  };
  for (const id of state.known) visit(id);
  // A step of their civilisation is drawn as what it was: an invention, a custom, a building.
  const built = state.buildings.flatMap((b) => (b.monument && b.progress >= 1 ? [b.monument] : []));
  const kinds = new Map<string, KnowledgeKind>([
    ...state.inventions.map((i) => [i.name, 'invention'] as const),
    ...state.customs.map((c) => [c.name, 'custom'] as const),
    ...built.map((m) => [m.name, 'monument'] as const),
  ]);
  const own = (i: { name: string; desc: string; requires?: unknown }, fallback: KnowledgeKind): void => {
    const kind = kinds.get(i.name) ?? fallback;
    add(i.name, i.desc, EMOJI[kind], kind, Array.isArray(i.requires) ? i.requires : []);
  };
  for (const step of state.civ.steps) if (!step.skill) own(step, 'step');
  for (const i of state.inventions) own(i, 'invention');
  for (const c of state.customs) own(c, 'custom');
  for (const m of built) own(m, 'monument');
  for (const id of state.tools) {
    const t = TOOLS[id];
    add(t.name, t.desc, t.emoji, 'tool', t.requires.map((r) => SKILLS[r].name));
  }
  if (state.research.id) {
    const s = SKILLS[state.research.id];
    add(s.name, state.research.why || s.desc, s.emoji, 'skill', s.requires.map((r) => SKILLS[r].name), 'researching', state.research.progress / s.ideaCost);
  }
  if (state.quest) {
    const q = state.quest;
    const kind = q.kind === 'building' ? 'monument' : q.kind === 'custom' ? 'custom' : q.kind === 'colony' ? 'step' : 'invention';
    add(q.name, q.desc, EMOJI[kind], kind, q.requires ?? [], 'researching', q.progress / q.cost);
  }
  return nodes;
}
