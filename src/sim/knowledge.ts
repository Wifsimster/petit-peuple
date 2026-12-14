import { SKILLS, TOOLS } from './catalog';
import { researchGoal } from './sim';
import { skillLook, skillName, trailFor, trailParents } from './trails';
import type { GameState } from './types';

export type KnowledgeKind = 'skill' | 'tool' | 'invention' | 'custom' | 'monument' | 'step';

export interface KnowledgeNode {
  name: string;
  kind: KnowledgeKind;
  desc: string;
  emoji: string;
  parents: string[];
  depth: number;
  /** Acquired, being sought, or only glimpsed by their mind (one of their own discoveries, not pursued yet). */
  status: 'acquired' | 'researching' | 'open';
  progress?: number;
}

/** How much of the tree is theirs already, how much is being sought, and what their mind only glimpsed. */
export function knowledgeCount(nodes: readonly KnowledgeNode[]): { done: number; going: number; open: number } {
  const count = (status: KnowledgeNode['status']): number => nodes.filter((n) => n.status === status).length;
  return { done: count('acquired'), going: count('researching'), open: count('open') };
}

const EMOJI: Record<KnowledgeKind, string> = { skill: '🌱', tool: '🛠️', invention: '💡', custom: '🌿', monument: '🏛️', step: '🧭' };

type Entry = Omit<KnowledgeNode, 'parents' | 'depth'> & { requires: readonly string[] };

/**
 * Everything they know, seek or glimpsed, each with the foundations it stands
 * on. Only acquired foundations form edges: old saves never invent a lineage,
 * and a foundation may be listed after what stands on it.
 */
export function knowledgeTree(state: GameState): KnowledgeNode[] {
  const entries: Entry[] = [];
  const add = (name: string, desc: string, emoji: string, kind: KnowledgeKind, requires: readonly string[], status: KnowledgeNode['status'] = 'acquired', progress?: number): void => {
    if (entries.some((n) => n.name === name)) return;
    entries.push({ name, kind, desc, emoji, requires, status, ...(progress === undefined ? {} : { progress }) });
  };
  // What they know, under the names their own discoveries gave it, in the order it came to them.
  for (const id of state.known) {
    const trail = state.trails.found[id];
    if (trail) add(trail.name, trail.desc, trail.emoji, 'skill', trailParents(state, trail));
    else add(SKILLS[id].name, SKILLS[id].desc, SKILLS[id].emoji, 'skill', SKILLS[id].requires.map((r) => skillName(state, r)));
  }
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
    add(t.name, t.desc, t.emoji, 'tool', t.requires.map((r) => skillName(state, r)));
  }
  if (state.research.id) {
    const id = state.research.id;
    const trail = trailFor(state, id);
    const look = skillLook(state, id);
    add(look.name, state.research.why || look.desc, look.emoji, 'skill', trail ? trailParents(state, trail) : SKILLS[id].requires.map((r) => skillName(state, r)), 'researching', state.research.progress / researchGoal(state));
  }
  if (state.quest) {
    const q = state.quest;
    const kind = q.kind === 'building' ? 'monument' : q.kind === 'custom' ? 'custom' : q.kind === 'colony' ? 'step' : 'invention';
    add(q.name, q.desc, EMOJI[kind], kind, q.requires ?? [], 'researching', q.progress / q.cost);
  }
  // What their mind glimpsed and they have not set out after: the next branches of their own tree.
  for (const t of state.trails.open) add(t.name, t.desc, t.emoji, t.skill ? 'skill' : 'invention', trailParents(state, t), 'open');

  const acquired = new Set(entries.filter((e) => e.status === 'acquired').map((e) => e.name));
  const byName = new Map(entries.map((e) => [e.name, e]));
  const depths = new Map<string, number>();
  const parentsOf = (e: Entry): string[] => [...new Set(e.requires)].filter((r) => r !== e.name && acquired.has(r));
  const depthOf = (name: string, path: Set<string>): number => {
    const known = depths.get(name);
    if (known !== undefined) return known;
    const e = byName.get(name);
    if (!e || path.has(name)) return 0;
    path.add(name);
    const d = parentsOf(e).reduce((most, p) => Math.max(most, depthOf(p, path) + 1), 0);
    path.delete(name);
    depths.set(name, d);
    return d;
  };
  for (const e of entries) depthOf(e.name, new Set());
  // Foundations always stand to the left, and come first: whoever draws the tree can follow it in order.
  return entries
    .map(({ requires, ...e }) => {
      const depth = depths.get(e.name) ?? 0;
      return { ...e, depth, parents: parentsOf({ ...e, requires }).filter((p) => (depths.get(p) ?? 0) < depth) };
    })
    .sort((a, b) => a.depth - b.depth);
}
