import { AXES, type AxisId } from './axes';
import { EFFECTS, SKILLS, SKILL_IDS, type EffectKind, type SkillDef, type SkillId } from './catalog';
import type { GameState, Trail } from './types';

/**
 * Their own tree of knowledge. The 32 skills of the catalogue stay what makes
 * the game run (fire warms, a roof lets them build, speech gives them
 * sentences), but when a mind thinks for them, the player never meets them by
 * their catalogue names: at each crossroads the mind glimpses a few
 * discoveries of its own (a name, a sentence, foundations, and the hidden
 * capacity each one would give), and the people pursue one of them. Two games
 * never grow the same tree. Without a mind, the catalogue stands in, names and
 * all.
 */

/** How many discoveries may wait at once: enough to choose from, few enough to read. */
export const MAX_OPEN_TRAILS = 6;
/** How many new ones a single crossroads may bring. */
export const TRAILS_PER_CROSSROADS = 4;

/** What a skill looks like to the player: the name their own discovery gave it, or the catalogue's. */
export type SkillLook = Pick<SkillDef, 'name' | 'emoji' | 'desc'>;

/** The discovery that gives `id`: the one through which they made it theirs, or the one they glimpsed. */
export function trailFor(state: GameState, id: SkillId): Trail | undefined {
  return state.trails.found[id] ?? state.trails.open.find((t) => t.skill === id);
}

export function skillLook(state: GameState, id: SkillId): SkillLook {
  return trailFor(state, id) ?? SKILLS[id];
}

export const skillName = (state: GameState, id: SkillId): string => skillLook(state, id).name;

/** True once their mind has begun its own tree: the catalogue then keeps its names to itself. */
export function ownTree(state: GameState): boolean {
  return state.trails.open.length > 0 || Object.keys(state.trails.found).length > 0;
}

/**
 * What a discovery stands on: the foundations its mind chose, then what the
 * game needs underneath (no cooking without fire), under the names they know.
 */
export function trailParents(state: GameState, trail: Trail): string[] {
  const below = trail.skill ? SKILLS[trail.skill].requires.map((r) => skillName(state, r)) : [];
  return [...new Set([...trail.requires, ...below])].filter((n) => n !== trail.name);
}

/** The discovery for `id` is made: it leaves the glimpsed ones and names the capacity for good. */
export function foundTrail(state: GameState, id: SkillId): Trail | undefined {
  const trail = state.trails.open.find((t) => t.skill === id);
  if (!trail) return state.trails.found[id];
  state.trails.open = state.trails.open.filter((t) => t !== trail);
  state.trails.found[id] = trail;
  return trail;
}

const isSkill = (id: unknown): id is SkillId => typeof id === 'string' && (SKILL_IDS as readonly string[]).includes(id);

function cleanTrail(raw: unknown): Trail | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Partial<Trail>;
  if (typeof t.name !== 'string' || t.name.length < 2) return null;
  if (t.skill !== undefined && !isSkill(t.skill)) return null;
  return {
    name: t.name,
    desc: typeof t.desc === 'string' ? t.desc : '',
    emoji: typeof t.emoji === 'string' && t.emoji ? t.emoji : t.skill ? '🌱' : '💡',
    requires: Array.isArray(t.requires) ? t.requires.filter((r): r is string => typeof r === 'string') : [],
    ...(t.skill ? { skill: t.skill } : {}),
    ...((EFFECTS as readonly unknown[]).includes(t.effect) ? { effect: t.effect as EffectKind } : {}),
    ...((AXES as readonly unknown[]).includes(t.axis) ? { axis: t.axis as AxisId } : {}),
  };
}

/** Saves from before their own tree, or from a build with other content, come back clean. */
export function backfillTrails(state: GameState): void {
  const raw = (state as { trails?: unknown }).trails as Partial<GameState['trails']> | undefined;
  const open = Array.isArray(raw?.open) ? raw.open.map(cleanTrail).filter((t): t is Trail => !!t) : [];
  const found: GameState['trails']['found'] = {};
  if (raw?.found && typeof raw.found === 'object') {
    for (const [id, t] of Object.entries(raw.found)) {
      const trail = cleanTrail(t);
      if (isSkill(id) && trail && state.known.includes(id)) found[id] = { ...trail, skill: id };
    }
  }
  // A capacity already theirs is no longer glimpsed; one capacity has one discovery.
  const seen = new Set<SkillId>();
  state.trails = {
    open: open.filter((t) => !t.skill || (!state.known.includes(t.skill) && !seen.has(t.skill) && !!seen.add(t.skill))),
    found,
  };
}
