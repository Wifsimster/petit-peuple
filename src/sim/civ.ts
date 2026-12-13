import { AXES, AXIS_DEFS, AXIS_STAGES, type AxisId, type AxisStage } from './axes';
import type { SkillId } from './catalog';
import { DAY_LENGTH } from './seasons';
import { knows, pushChat, pushLog, spend, type ActionResult } from './sim';
import type { Direction, GameState, Invention, MonumentShape } from './types';

/**
 * A whole civilisation, axis by axis: religion, politics, demography,
 * techniques, science, economy, arts, society.
 *
 * Up to writing, an axis follows the record: a stage is reached when the
 * catalogue skills that mark it are known (`AXIS_STAGES[...].marks`).
 * Afterwards the people lead: each thing they undertake by themselves (an
 * invention, a custom, a building) belongs to an axis and takes it one step
 * further, under the name they gave it. The historical stage of the same rank
 * is kept beside it as an echo ("in our own history, at this point: …"), and
 * is what a game without an LLM undertakes.
 */

export interface CivStep {
  axis: AxisId;
  /** Rank of the step on its axis, from 0. */
  index: number;
  name: string;
  desc: string;
  by: Invention['by'];
  time: number;
}

export interface Civ {
  /** Stages reached on each axis. */
  levels: Record<AxisId, number>;
  /** The steps they took by themselves, once history had begun. */
  steps: CivStep[];
  /** The axis the creator encouraged: their next undertaking goes there. */
  wish: AxisId | null;
  /** Day of the last worry voiced about a neglected axis. */
  nagDay: number;
}

/** What encouraging an axis costs the creator. */
export const ENCOURAGE_COST = 20;
/** How far behind the leading axis another one must be for the people to worry about it. */
export const TENSION_GAP = 4;
const NAG_EVERY_DAYS = 6;

export const isAxis = (v: unknown): v is AxisId => typeof v === 'string' && (AXES as readonly string[]).includes(v);

export function emptyCiv(): Civ {
  return { levels: Object.fromEntries(AXES.map((a) => [a, 0])) as Record<AxisId, number>, steps: [], wish: null, nagDay: 0 };
}

/** Makes a loaded save's civilisation whole, whatever it held. */
export function backfillCiv(state: GameState): void {
  const raw = (state as { civ?: Partial<Civ> }).civ;
  const civ = emptyCiv();
  if (raw && typeof raw === 'object') {
    for (const axis of AXES) {
      const level = raw.levels?.[axis];
      if (typeof level === 'number' && Number.isFinite(level) && level > 0) civ.levels[axis] = Math.floor(level);
    }
    if (Array.isArray(raw.steps)) {
      civ.steps = raw.steps.filter((s) => s && isAxis(s.axis) && typeof s.name === 'string' && typeof s.index === 'number');
    }
    civ.wish = isAxis(raw.wish) ? raw.wish : null;
    civ.nagDay = typeof raw.nagDay === 'number' ? raw.nagDay : 0;
  }
  state.civ = civ;
  syncAxes(state, true);
}

/** How many of an axis' first stages the known skills account for. */
export function markedLevel(axis: AxisId, known: (id: SkillId) => boolean): number {
  let level = 0;
  for (const stage of AXIS_STAGES[axis]) {
    if (!stage.marks.length || !stage.marks.every(known)) break;
    level += 1;
  }
  return level;
}

/** Brings every axis up to what the people know. Called as time passes; says a word about each stage reached. */
export function syncAxes(state: GameState, quiet = false): void {
  for (const axis of AXES) {
    const level = markedLevel(axis, (id) => knows(state, id));
    while (state.civ.levels[axis] < level) {
      const stage = AXIS_STAGES[axis][state.civ.levels[axis]] as AxisStage;
      state.civ.levels[axis] += 1;
      if (!quiet) pushLog(state, 'story', `${AXIS_DEFS[axis].emoji} ${AXIS_DEFS[axis].name} : ils en sont à « ${stage.name} ». ${stage.desc}`);
    }
  }
}

/** The historical stage that an axis would reach next, if the record has one left. */
export function nextStage(state: GameState, axis: AxisId): AxisStage | null {
  return AXIS_STAGES[axis][state.civ.levels[axis]] ?? null;
}

/** The stage of the record matching a step of their own. */
export function echoOf(step: CivStep): AxisStage | null {
  return AXIS_STAGES[step.axis][step.index] ?? null;
}

/** The step they took at this rank of an axis, when it was their own doing. */
export function stepAt(state: GameState, axis: AxisId, index: number): CivStep | null {
  return state.civ.steps.find((s) => s.axis === axis && s.index === index) ?? null;
}

/** The axis left furthest behind; the seed decides between equals, so that two worlds do not grow alike. */
export function laggingAxis(state: GameState): AxisId {
  const shift = Math.abs(state.seed) % AXES.length;
  const order = [...AXES.slice(shift), ...AXES.slice(0, shift)];
  return order.reduce((worst, axis) => (state.civ.levels[axis] < state.civ.levels[worst] ? axis : worst), order[0] as AxisId);
}

export function leadingLevel(state: GameState): number {
  return Math.max(...AXES.map((a) => state.civ.levels[a]));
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

/** The axis a new undertaking goes to: the creator's wish first, then what was asked, then what its shape says, then the one left behind. */
export function resolveAxis(state: GameState, asked: unknown, shape?: MonumentShape): AxisId {
  return state.civ.wish ?? (isAxis(asked) ? asked : shape ? SHAPE_AXIS[shape] : laggingAxis(state));
}

/** Something of their own is achieved: its axis takes one step, under the name they gave it. */
export function advanceAxis(state: GameState, item: Pick<Direction, 'name' | 'desc' | 'by' | 'axis'>): void {
  const axis = item.axis;
  if (!isAxis(axis)) return;
  const index = state.civ.levels[axis];
  state.civ.levels[axis] = index + 1;
  state.civ.steps.push({ axis, index, name: item.name, desc: item.desc, by: item.by, time: state.time });
  if (state.civ.wish === axis) state.civ.wish = null;
  const echo = AXIS_STAGES[axis][index];
  const same = echo && echo.name.toLowerCase() === item.name.toLowerCase();
  pushLog(
    state,
    'story',
    `${AXIS_DEFS[axis].emoji} ${AXIS_DEFS[axis].name} : un pas de plus avec « ${item.name} ».${echo && !same ? ` Dans notre histoire, à ce point : ${echo.name} (${echo.date}).` : ''}`,
  );
}

/** What a game without an LLM undertakes on its own: the record's next stage on the axis wished for, or left behind. */
export function backboneIdea(state: GameState): Direction | null {
  const axis = resolveAxis(state, null);
  const candidates = [axis, ...AXES.filter((a) => a !== axis).sort((a, b) => state.civ.levels[a] - state.civ.levels[b])];
  for (const a of candidates) {
    const stage = nextStage(state, a);
    if (stage && !stage.marks.length) return { name: stage.name, desc: stage.desc, effect: stage.effect, by: 'game', axis: a };
  }
  return null;
}

/** The creator leans on an axis: whatever they undertake next will go that way. */
export function encourage(state: GameState, axis: AxisId): ActionResult {
  if (!knows(state, 'writing')) return { ok: false, reason: 'locked', missing: ['writing'] };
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

/** What they say when an axis is left far behind the others. */
export const WORRIES: Record<AxisId, string> = {
  religion: 'Nous bâtissons, nous comptons… mais qui garde encore nos rites ?',
  politics: 'Nous sommes nombreux, et nul ne sait trancher nos querelles.',
  demography: 'Nous ne savons même plus combien nous sommes, ni où vivent les nôtres.',
  technology: 'Nos outils sont ceux de nos grands-parents. Ne peut-on faire mieux ?',
  science: 'Nous faisons beaucoup de choses sans comprendre pourquoi elles marchent.',
  economy: 'Nos greniers sont pleins d’un côté, vides de l’autre : il faudrait échanger mieux.',
  culture: 'Qui chantera ce que nous avons vécu ? Nos histoires se perdent.',
  society: 'Nos enfants apprennent au hasard, et nos malades attendent seuls.',
};

/** The axis the people worry about, when one trails far behind; null in a balanced civilisation. */
export function tension(state: GameState): AxisId | null {
  if (!knows(state, 'writing')) return null;
  const worst = laggingAxis(state);
  return leadingLevel(state) - state.civ.levels[worst] >= TENSION_GAP ? worst : null;
}

/** Called with the passing of time: keeps the axes in step with what is known, and lets a neglected one be heard. */
export function tickCiv(state: GameState): void {
  syncAxes(state);
  const day = Math.floor(state.time / DAY_LENGTH);
  if (day - state.civ.nagDay < NAG_EVERY_DAYS) return;
  const worry = tension(state);
  if (!worry) return;
  state.civ.nagDay = day;
  pushLog(state, 'settler', `${AXIS_DEFS[worry].emoji} « ${WORRIES[worry]} »`);
  pushChat(state, 'settler', WORRIES[worry]);
}

/** The state of the eight axes in a few lines, for the mind that chooses their way. */
export function civLines(state: GameState): string {
  const parts = AXES.map((axis) => {
    const level = state.civ.levels[axis];
    const last = level > 0 ? (stepAt(state, axis, level - 1)?.name ?? AXIS_STAGES[axis][level - 1]?.name) : null;
    return `${axis} (${AXIS_DEFS[axis].name}) : ${level} pas${last ? `, dernier « ${last} »` : ''}`;
  });
  const worry = tension(state);
  const lines = [`Les huit axes de leur civilisation, avec le nombre de pas faits sur chacun :\n- ${parts.join('\n- ')}`];
  if (state.civ.wish) lines.push(`Leur créateur les encourage vers l'axe "${state.civ.wish}" : choisis celui-là.`);
  else if (worry) lines.push(`L'axe "${worry}" est très en retard et les inquiète : il mérite leur attention.`);
  return lines.join('\n');
}
