import { SKILLS, TOOLS } from './catalog';
import type { GameState } from './types';

export interface KnowledgeNode {
  name: string;
  desc: string;
  emoji: string;
  parents: string[];
  depth: number;
  status: 'acquired' | 'researching';
  progress?: number;
}

/** Only realised foundations form edges; old saves never invent a lineage. */
export function knowledgeTree(state: GameState): KnowledgeNode[] {
  const nodes: KnowledgeNode[] = [];
  const add = (name: string, desc: string, emoji: string, requires: readonly string[], status: KnowledgeNode['status'] = 'acquired', progress?: number): void => {
    if (nodes.some((n) => n.name === name)) return;
    const parents = [...new Set(requires)].filter((r) => nodes.some((n) => n.name === r && n.status === 'acquired'));
    const depth = parents.reduce((d, r) => Math.max(d, (nodes.find((n) => n.name === r)?.depth ?? 0) + 1), 0);
    nodes.push({ name, desc, emoji, parents, depth, status, progress });
  };
  const skills = new Set(state.known);
  const visit = (id: typeof state.known[number]): void => {
    if (nodes.some((n) => n.name === SKILLS[id].name)) return;
    for (const r of SKILLS[id].requires) if (skills.has(r)) visit(r);
    const s = SKILLS[id];
    add(s.name, s.desc, s.emoji, s.requires.map((r) => SKILLS[r].name));
  };
  for (const id of state.known) visit(id);
  for (const step of state.civ.steps) if (!step.skill) add(step.name, step.desc, '🧭', Array.isArray(step.requires) ? step.requires : []);
  for (const i of [...state.inventions, ...state.customs]) add(i.name, i.desc, '🌿', Array.isArray(i.requires) ? i.requires : []);
  for (const b of state.buildings) if (b.monument && b.progress >= 1) add(b.monument.name, b.monument.desc, '🏛️', b.monument.requires ?? []);
  for (const id of state.tools) {
    const t = TOOLS[id];
    add(t.name, t.desc, t.emoji, t.requires.map((r) => SKILLS[r].name));
  }
  if (state.research.id) {
    const s = SKILLS[state.research.id];
    add(s.name, state.research.why || s.desc, s.emoji, s.requires.map((r) => SKILLS[r].name), 'researching', state.research.progress / s.ideaCost);
  }
  if (state.quest) {
    const q = state.quest;
    add(q.name, q.desc, '💡', q.requires ?? [], 'researching', q.progress / q.cost);
  }
  return nodes;
}
