import { AXES, AXIS_DEFS, AXIS_STAGES, type AxisId } from './axes';
import { SKILLS, type SkillId } from './catalog';
import { nameTaken } from './history';
import { pushLog, spend, type ActionResult } from './sim';
import type { Direction, GameState, Invention, MonumentShape } from './types';

/**
 * A whole civilisation, axis by axis: religion, politics, demography,
 * techniques, science, economy, arts, society.
 *
 * The axes are a portrait, not a road to follow. Whatever the people come to
 * know or undertake (a skill, an invention, a custom, a building) belongs to
 * an axis and counts for one step there, under its own name. Nothing asks
 * them to move on all of them, nor in any order: a people of singers and a
 * people of masons are both whole civilisations. The record of our own
 * history (`AXIS_STAGES`) only feeds a game played without an LLM.
 */

export interface CivStep {
  requires?: string[];
  axis: AxisId;
  /** Rank of the step on its axis, from 0. */
  index: number;
  name: string;
  desc: string;
  by: Invention['by'];
  time: number;
  /** Set when the step is a skill of the catalogue. */
  skill?: SkillId;
}

export interface Civ {
  /** Steps taken on each axis. */
  levels: Record<AxisId, number>;
  /** Every step, in the order they were taken. */
  steps: CivStep[];
  /** The axis the creator encouraged: their next undertaking goes there. */
  wish: AxisId | null;
  /** How much they had undertaken by themselves the day they learnt to write. */
  dawn?: number;
}

/** What encouraging an axis costs the creator. */
export const ENCOURAGE_COST = 20;

/** The axis each skill of the catalogue belongs to. */
export const SKILL_AXIS: Record<SkillId, AxisId> = {
  forage: 'economy',
  gather_wood: 'technology',
  gather_stone: 'technology',
  stone_tools: 'technology',
  demonstration: 'society',
  protolanguage: 'culture',
  fire: 'technology',
  cooking: 'society',
  shelter: 'demography',
  speech: 'culture',
  fishing: 'economy',
  symbols: 'science',
  storytelling: 'culture',
  ritual: 'religion',
  art: 'culture',
  sewing: 'technology',
  tally: 'science',
  pottery: 'technology',
  apprenticeship: 'society',
  megaliths: 'religion',
  storage: 'demography',
  farming: 'economy',
  chop: 'technology',
  husbandry: 'economy',
  masonry: 'technology',
  tokens: 'politics',
  temple: 'religion',
  wheel: 'technology',
  writing: 'politics',
  phonetic: 'culture',
  school: 'society',
  alphabet: 'culture',
};

export const isAxis = (v: unknown): v is AxisId => typeof v === 'string' && (AXES as readonly string[]).includes(v);

export function emptyCiv(): Civ {
  return { levels: Object.fromEntries(AXES.map((a) => [a, 0])) as Record<AxisId, number>, steps: [], wish: null };
}

/** Makes a loaded save's civilisation whole, whatever it held: the steps are kept, their ranks counted again. */
export function backfillCiv(state: GameState): void {
  const raw = (state as { civ?: Partial<Civ> }).civ;
  const civ = emptyCiv();
  if (raw && typeof raw === 'object') {
    const seen = new Set<string>();
    for (const s of Array.isArray(raw.steps) ? raw.steps : []) {
      if (!s || !isAxis(s.axis) || typeof s.name !== 'string') continue;
      const skill = typeof s.skill === 'string' && s.skill in SKILLS ? s.skill : undefined;
      if (skill && (seen.has(skill) || !state.known.includes(skill))) continue;
      if (skill) seen.add(skill);
      const { skill: _, ...rest } = s;
      civ.steps.push({ ...rest, desc: typeof s.desc === 'string' ? s.desc : '', time: typeof s.time === 'number' ? s.time : 0, index: civ.levels[s.axis]++, ...(skill ? { skill } : {}) });
    }
    civ.wish = isAxis(raw.wish) ? raw.wish : null;
    if (typeof raw.dawn === 'number' && Number.isFinite(raw.dawn)) civ.dawn = raw.dawn;
  }
  state.civ = civ;
  syncAxes(state);
}

/** Every skill they know counts for a step on its axis. Called as time passes. */
export function syncAxes(state: GameState): void {
  const counted = new Set(state.civ.steps.map((s) => s.skill));
  for (const id of state.known) {
    if (counted.has(id) || !(id in SKILLS)) continue;
    const axis = SKILL_AXIS[id];
    state.civ.steps.push({ axis, index: state.civ.levels[axis]++, name: SKILLS[id].name, desc: SKILLS[id].desc, by: 'game', time: state.time, skill: id });
  }
}

/** The axis with the fewest steps; the seed decides between equals, so that two worlds do not grow alike. */
export function laggingAxis(state: GameState): AxisId {
  const shift = Math.abs(state.seed) % AXES.length;
  const order = [...AXES.slice(shift), ...AXES.slice(0, shift)];
  return order.reduce((worst, axis) => (state.civ.levels[axis] < state.civ.levels[worst] ? axis : worst), order[0] as AxisId);
}

export function leadingLevel(state: GameState): number {
  return Math.max(...AXES.map((a) => state.civ.levels[a]));
}

/** The axes they went furthest on, when some stand out: what kind of people they are becoming. */
export function leanings(state: GameState): AxisId[] {
  const top = leadingLevel(state);
  if (top < 2) return [];
  const sorted = [...AXES].sort((a, b) => state.civ.levels[b] - state.civ.levels[a]);
  const out = sorted.filter((a) => state.civ.levels[a] >= top - 1).slice(0, 2);
  return out.length === AXES.length ? [] : out;
}

/** The axis a building belongs to when nobody said: a market is economy, a library is letters. */
export const SHAPE_AXIS: Record<MonumentShape, AxisId> = {
  tower: 'science',
  market: 'economy',
  forge: 'technology',
  hall: 'politics',
  library: 'culture',
  well: 'society',
  pier: 'economy',
  statue: 'culture',
  garden: 'society',
};

/** The axis a new undertaking goes to: the creator's wish first, then what was asked, then what its shape says, then the one least trodden. */
export function resolveAxis(state: GameState, asked: unknown, shape?: MonumentShape): AxisId {
  return state.civ.wish ?? (isAxis(asked) ? asked : shape ? SHAPE_AXIS[shape] : laggingAxis(state));
}

/** Something of their own is achieved: its axis takes one step, under the name they gave it. */
export function advanceAxis(state: GameState, item: Pick<Direction, 'name' | 'desc' | 'by' | 'axis' | 'requires'>): void {
  const axis = item.axis;
  if (!isAxis(axis)) return;
  state.civ.steps.push({ axis, index: state.civ.levels[axis]++, name: item.name, desc: item.desc, by: item.by, time: state.time, ...(item.requires ? { requires: [...item.requires] } : {}) });
  if (state.civ.wish === axis) state.civ.wish = null;
  pushLog(state, 'story', `${AXIS_DEFS[axis].emoji} ${AXIS_DEFS[axis].name} : un pas de plus avec « ${item.name} ».`);
}

/** What a game without an LLM undertakes on its own: something our own history did, on the axis wished for or least trodden. */
export function backboneIdea(state: GameState): Direction | null {
  const axis = resolveAxis(state, null);
  const candidates = [axis, ...AXES.filter((a) => a !== axis).sort((a, b) => state.civ.levels[a] - state.civ.levels[b])];
  const taken = (name: string): boolean => state.civ.steps.some((s) => s.name === name) || nameTaken(state, name.toLowerCase());
  for (const a of candidates) {
    const stage = AXIS_STAGES[a].find((s) => !s.marks.length && !taken(s.name));
    if (stage) return { name: stage.name, desc: stage.desc, effect: stage.effect, by: 'game', axis: a };
  }
  return null;
}

/** The creator leans on an axis: whatever they undertake next will go that way. */
export function encourage(state: GameState, axis: AxisId): ActionResult {
  if (state.civ.wish === axis) {
    state.civ.wish = null;
    return { ok: true };
  }
  const paid = spend(state, ENCOURAGE_COST);
  if (!paid.ok) return paid;
  state.civ.wish = axis;
  pushLog(state, 'story', `Tu attires leur regard vers ${AXIS_DEFS[axis].name.toLowerCase()} ${AXIS_DEFS[axis].emoji} : leur prochaine entreprise ira de ce côté.`);
  return { ok: true };
}

/** Called with the passing of time: counts what they came to know. */
export function tickCiv(state: GameState): void {
  syncAxes(state);
}

/** Their civilisation in a few lines, for the mind that chooses their way: a portrait, with no duty attached. */
export function civLines(state: GameState): string {
  const parts = AXES.map((axis) => {
    const steps = state.civ.steps.filter((s) => s.axis === axis);
    return `${axis} (${AXIS_DEFS[axis].name}) : ${steps.length} pas${steps.length ? ` (${steps.map((s) => s.name).join(', ')})` : ''}`;
  });
  const lines = [
    `Le visage de leur civilisation, domaine par domaine (ce qu'ils savent et ce qu'ils ont fait) :\n- ${parts.join('\n- ')}`,
    'Rien ne les oblige à avancer partout ni à ressembler à notre histoire : ils peuvent se passionner pour un domaine et en délaisser d’autres. C’est ce qui fera leur caractère.',
  ];
  if (state.civ.wish) lines.push(`Leur créateur attire leur regard vers l'axe "${state.civ.wish}" : ils peuvent l'écouter.`);
  return lines.join('\n');
}
