import { TOOLS, TOOL_IDS, type ToolId } from './catalog';
import { shoreSite } from './history';
import { milestone, remember } from './people';
import { ADULT_AGE, DAY_LENGTH } from './seasons';
import { addIdeas, knows, pushLog, say, spend, voiced } from './sim';
import type { Building, GameEvent, GameState, Settler, WorkshopKind } from './types';
import { WORKSHOPS, isWorkshop, keptBy, placeOf, possible, wished } from './workshops';

/**
 * Who answers for each place of the village, and what gets made there. The
 * oven is not « an oven »: it is Zoé's, until the day somebody takes it over.
 */

/** How well a place would suit someone: their craft first, a life long enough for the places where one mostly remembers. */
function suits(kind: WorkshopKind, s: Settler): number {
  const { craft } = WORKSHOPS[kind];
  return (craft && craft === s.craft ? 2 : 0) + (s.elder === (kind === 'ancestors' || kind === 'archive') ? 0.5 : 0);
}

/** Finds somebody for every place nobody answers for: whoever has the fewest already, then whoever it suits. */
export function appoint(state: GameState): void {
  for (const b of state.buildings) {
    if (!isWorkshop(b.kind) || b.progress < 1 || state.settlers.some((s) => s.id === b.keeper)) continue;
    const kind = b.kind;
    let best: Settler | null = null;
    let most = -Infinity;
    for (const s of state.settlers) {
      if (s.age < ADULT_AGE) continue;
      const score = suits(kind, s) - 3 * keptBy(state, s).length;
      if (score > most) [best, most] = [s, score];
    }
    if (!best) return;
    const before = b.keeperName;
    b.keeper = best.id;
    b.keeperName = best.name;
    const { emoji, the } = WORKSHOPS[kind];
    if (before) {
      pushLog(state, 'settler', `${emoji} ${best.name} s’occupe désormais de tout ici : ${the}. Avant, c’était ${before}.`, { what: 'trade', who: [best.id] });
      remember(state, best, `S’occupe d’un nouvel endroit : ${the}, après ${before}`);
    } else remember(state, best, `S’occupe d’un nouvel endroit : ${the}`);
  }
}

/** The day a place is finished: the village looks at it, and at whoever it now belongs to. */
export function openPlace(state: GameState, b: Building, builder: Settler): void {
  const def = WORKSHOPS[b.kind as WorkshopKind];
  const s = state.settlers.find((o) => o.id === b.keeper);
  pushLog(state, 'build', `${def.emoji} Un nouvel endroit au village : ${def.the}. ${def.first}${s ? ` C’est ${s.name} qui s’en occupera.` : ''}`, { what: 'build', who: [...new Set([builder.id, ...(s ? [s.id] : [])])] });
  for (const o of state.settlers) o.mood = Math.min(100, o.mood + 3);
}

// ------------------------------------------------------------------ tools

/** Days between two new tools: each one has the time to be noticed. */
const NOVELTY = 0.9;
/** A place is lived in for a while before anything new comes out of it. */
const SETTLED = 0.3;

/** A tool they understand, and have the place for, but nobody has made yet. */
export const makeableTools = (state: GameState): ToolId[] =>
  TOOL_IDS.filter((id) => !state.tools.includes(id) && TOOLS[id].requires.every((r) => knows(state, r)) && !!placeOf(state, TOOLS[id].at));

/** What this person could bring to the village today: they keep the place, or know the trade. */
export function toolFor(state: GameState, s: Settler): ToolId | null {
  // What is new comes from the first village: looking at its daughters does not make the people any cleverer.
  if (state.town || s.age < ADULT_AGE || state.time < (state.nextTool ?? 0)) return null;
  if (state.settlers.some((o) => o.task.kind === 'life' && o.task.act === 'make')) return null;
  return (
    makeableTools(state).find((id) => {
      const place = placeOf(state, TOOLS[id].at) as Building;
      return state.time - (place.since ?? 0) > SETTLED * DAY_LENGTH && (place.keeper === s.id || TOOLS[id].use.craft === s.craft || state.settlers.length < 6);
    }) ?? null
  );
}

/** It works, and nothing will be quite the same: everyone comes and tries it. */
export function toolMade(state: GameState, s: Settler, id: ToolId, events: GameEvent[]): void {
  state.nextTool = state.time + NOVELTY * DAY_LENGTH;
  s.mood = Math.min(100, s.mood + 6);
  events.push({ type: 'sparkle', x: s.x, y: s.y });
  // The creator may have been quicker: the hands remember all the same.
  if (state.tools.includes(id)) return remember(state, s, `A fabriqué ${TOOLS[id].one}, sur le modèle du créateur`);
  const def = TOOLS[id];
  state.tools.push(id);
  state.makers[id] = { by: s.name, time: state.time };
  pushLog(state, 'craft', `${def.emoji} Un nouvel outil au village : ${s.name} a fait ${def.one}. ${def.desc}`, { what: 'first', who: [s.id] });
  milestone(state, s, `A fabriqué ${def.one} : le village n’en avait jamais vu`);
  addIdeas(state, 4, events);
  say(s, voiced(state, [[`Oh ! ${def.emoji}`, `Ha ! ${def.emoji}`], [`${def.emoji} Moi ! Fait !`], [`${def.emoji} Regardez ! ${def.name} !`, `C’est moi qui l’ai fait ! ${def.emoji}`]]), 6);
  events.push({ type: 'made', tool: id, by: s.name });
}

// ------------------------------------------------------- the creator's breath

/** What it costs to whisper the idea of a place. */
export const WISH_COST = 12;

export type WishResult = { ok: true } | { ok: false; reason: 'busy' } | { ok: false; reason: 'room' } | { ok: false; reason: 'known' } | { ok: false; reason: 'locked' } | { ok: false; reason: 'inspiration'; lacking: number };

/**
 * « What if you built an oven? » The builders put it before anything else that
 * can wait, even if they are not quite enough to have thought of it by themselves.
 * `reply` is what a mind of their own found to answer.
 */
export function wishFor(state: GameState, kind: WorkshopKind, reply = '', speakerId?: number): WishResult {
  if (state.buildings.some((b) => b.kind === kind)) return { ok: false, reason: 'known' };
  if (wished(state)) return { ok: false, reason: 'busy' };
  if (!possible({ ...state, wish: kind }, kind) || state.town?.plan) return { ok: false, reason: 'locked' };
  if (WORKSHOPS[kind].shore && !shoreSite(state)) return { ok: false, reason: 'room' };
  const paid = spend(state, WISH_COST);
  if (!paid.ok) return { ok: false, reason: 'inspiration', lacking: paid.reason === 'inspiration' ? paid.lacking : 0 };
  state.wish = kind;
  state.run.help.ideas++;
  const { emoji, the } = WORKSHOPS[kind];
  pushLog(state, 'creator', `Tu leur souffles une idée : ${emoji} ${the}.`);
  const up = state.settlers.filter((o) => o.task.kind !== 'sleep');
  const s = up.find((o) => o.id === speakerId) ?? up.find((o) => o.craft === 'build') ?? up.find((o) => o.age >= ADULT_AGE);
  if (s) say(s, reply || voiced(state, [[`Oh ! ${emoji} ?`], [`${emoji} ? Oui ! Oui !`], [`Et si on faisait… ${emoji} ? Mais oui !`, `J’ai rêvé d’un endroit ! ${emoji} Venez !`]]), 6);
  return { ok: true };
}

/** Whatever a file says of the places and the tools, made whole. */
export function backfillKeepers(state: GameState): void {
  const makers = (state as { makers?: unknown }).makers;
  state.makers = Object.fromEntries(
    Object.entries(makers && typeof makers === 'object' && !Array.isArray(makers) ? (makers as Record<string, { by?: unknown; time?: unknown } | null>) : {}).filter(([id, m]) => id in TOOLS && typeof m?.by === 'string' && Number.isFinite(m.time)),
  ) as GameState['makers'];
  if (!Number.isFinite(state.nextTool)) delete state.nextTool;
  if (state.wish !== undefined && !(typeof state.wish === 'string' && isWorkshop(state.wish) && !state.buildings.some((b) => b.kind === state.wish))) delete state.wish;
  for (const b of state.buildings) {
    if (b.keeper !== undefined && !Number.isFinite(b.keeper)) delete b.keeper;
    if (b.keeperName !== undefined && typeof b.keeperName !== 'string') delete b.keeperName;
    if (b.since !== undefined && !Number.isFinite(b.since)) delete b.since;
  }
}
