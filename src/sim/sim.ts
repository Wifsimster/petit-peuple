import { mayLove, readyCouples, tie } from './bonds';
import { advanceAxis, emptyCiv, resolveAxis, tickCiv } from './civ';
import { EFFECTS, EFFECT_LABELS, IDEA_STEPS, LESSON_STEPS, FALLBACK_BELIEFS, FALLBACK_NAMES, MANNA, SKILLS, SKILL_IDS, TOOLS, type EffectKind, type SkillId, type ToolId } from './catalog';
import { emptyRun, mindLed } from './run';
import { MAX_OPEN_TRAILS, TRAILS_PER_CROSSROADS, foundTrail, skillLook, skillName, trailFor } from './trails';
import type {
  Belief,
  Building,
  BuildingKind,
  ChatLine,
  Direction,
  GameEvent,
  GameState,
  GatherSource,
  Invention,
  LogEntry,
  Prayer,
  ResourceKind,
  Settler,
  Tile,
  Trail,
  TraitId,
  WorkKind,
  WorkshopKind,
} from './types';
import { celebrate, comeOfAge, finder, live, mealtime, pastime, spendTime, tend, tickDaily, turnIn } from './daily';
import {
  CRAFTS,
  DREAMS,
  DREAM_IDS,
  SOURCE_WORK,
  TRAITS,
  TRAIT_IDS,
  childrenOf,
  countWork,
  dreamCameTrue,
  dreamOf,
  emptyWork,
  fulfil,
  keeper,
  milestone,
  of,
  remember,
  traitFactor,
  workFactor,
} from './people';
import { MONUMENT_WEIGHT, achieve, announce, chronicle, fallbackIdeas, historyWeight, inaugurate, monumentCost, monumentSite, nameTaken, planDirection, provision, shoreSite, tickHistory } from './history';
import { RANK_PEOPLE_NAMES, VILLAGE, extraBeds, popCap, population, rankPrayer, tickRanks } from './ranks';
import { HAMLET_RADIUS, localDaughter, makeRealm, pioneerPrayers } from './realm';
import { hamletWants, newcomer, tickTown, visibleMost } from './towns';
import { doomPrayers, emptyDoom, tickDoom, waryChoice, type Toll } from './doom';
import { CUDDLE_CURE, ELDER_EARSHOT, ELDER_TEACHING, ELDER_WISDOM, MANNA_CURE, eldersHelp, firstHappening, happeningPrayer, tickLife } from './life';
import { founding, lasting } from './gazette';
import { appoint, openPlace } from './keepers';
import { WORKSHOPS, WORKSHOP_KINDS, gains, isWorkshop, nextPlace, type Gain } from './workshops';
import { ADULT_AGE, DAY_LENGTH, NIGHT_START, SEASONS, SEASON_LENGTH, climate, seasonProgress, type Climate } from './seasons';
import { WORLD_H, WORLD_W, findPath, generateWorld, idx, isShore, pathTo, pick, rand, randInt, tileAt, walkable } from './world';

export { ADULT_AGE, DAY_LENGTH, NIGHT_START };
export const MAX_POP = 40;
export const MAX_INSPIRATION = 200;

/** Two good meals a day. */
const HUNGER_RATE = 81 / DAY_LENGTH;
const WALK_SPEED = 2;
const BASE_CAP = 40;

const NAMES = [
  'Ada', 'Léo', 'Mia', 'Tom', 'Zoé', 'Noé', 'Lou', 'Sam', 'Nina', 'Malo', 'Lila', 'Paco', 'Jade', 'Hugo',
  'Rose', 'Milo', 'Anna', 'Théo', 'Inès', 'Gus', 'Elsa', 'Marin', 'Capucine', 'Basile', 'Olive', 'Côme',
  'Suzie', 'Albin', 'Perle', 'Émile', 'Fleur', 'Oscar', 'Luce', 'Achille', 'Maya', 'Félix', 'Romy', 'Jules',
  'Cléo', 'Aimé', 'Alma', 'Anouk', 'Ariel', 'Augustin', 'Axelle', 'Barnabé', 'Blanche', 'Camille', 'Céleste', 'Charlie', 'Clément',
  'Colombe', 'Coralie', 'Cyprien', 'Dahlia', 'Désiré', 'Églantine', 'Éli', 'Éloi', 'Emma', 'Estelle', 'Eugénie', 'Fanny', 'Firmin', 'Flora',
  'Gaspard', 'Gaston', 'Hector', 'Honoré', 'Iris', 'Isidore', 'Ivy', 'Jeanne', 'Joseph', 'Jonas', 'Judith', 'Léon', 'Léonie', 'Lilas', 'Louison',
  'Lucien', 'Madeleine', 'Maël', 'Margot', 'Marius', 'Mathilde', 'Maxence', 'Mélodie', 'Merlin', 'Myrtille', 'Nestor', 'Noémie', 'Octave', 'Odette',
  'Ondine', 'Pablo', 'Paulin', 'Pimprenelle', 'Prosper', 'Prune', 'Raphaël', 'Rémi', 'Robin', 'Sacha', 'Salomé', 'Séraphin', 'Simone', 'Solal',
  'Solène', 'Tilio', 'Timothée', 'Ulysse', 'Valentin', 'Victoire', 'Violette', 'Yaël', 'Zélie', 'Zéphyr',
];

export const BUILDINGS: Record<
  BuildingKind,
  { name: string; wood: number; stone: number; time: number; housing: number }
> = {
  campfire: { name: 'feu de camp', wood: 5, stone: 0, time: 12, housing: 0 },
  hut: { name: 'hutte', wood: 12, stone: 0, time: 90, housing: 2 },
  house: { name: 'maison', wood: 10, stone: 14, time: 140, housing: 4 },
  farm: { name: 'champ', wood: 6, stone: 0, time: 60, housing: 0 },
  granary: { name: 'grenier', wood: 18, stone: 8, time: 120, housing: 0 },
  shrine: { name: 'sanctuaire', wood: 8, stone: 10, time: 150, housing: 0 },
  // A building of their own. Its price in wood and stone depends on its shape (see `monumentCost`); this is only its build time.
  monument: { name: 'monument', wood: 20, stone: 20, time: 280, housing: 0 },
  ...(Object.fromEntries(WORKSHOP_KINDS.map((k) => [k, { name: WORKSHOPS[k].name, wood: WORKSHOPS[k].wood, stone: WORKSHOPS[k].stone, time: WORKSHOPS[k].time, housing: 0 }])) as Record<WorkshopKind, { name: string; wood: number; stone: number; time: number; housing: number }>),
};

// ---------------------------------------------------------------- queries

export const knows = (state: GameState, id: SkillId): boolean => state.known.includes(id);
export const hasTool = (state: GameState, id: ToolId): boolean => state.tools.includes(id);
export const dayPhase = (state: GameState): number => (state.time % DAY_LENGTH) / DAY_LENGTH;
export const isNight = (state: GameState): boolean => dayPhase(state) >= NIGHT_START;
export const dayNumber = ({ time }: { time: number }): number => Math.floor(time / DAY_LENGTH) + 1;

export function missingFor(state: GameState, requires: readonly SkillId[]): SkillId[] {
  return requires.filter((r) => !knows(state, r));
}

export type SkillStatus = 'known' | 'available' | 'locked';
export function skillStatus(state: GameState, id: SkillId): SkillStatus {
  if (knows(state, id)) return 'known';
  return missingFor(state, SKILLS[id].requires).length === 0 ? 'available' : 'locked';
}

export function stockCap(state: GameState): number {
  let granaries = 0;
  for (const b of state.buildings) if (b.kind === 'granary' && b.progress >= 1) granaries++;
  let cap = BASE_CAP + 80 * granaries + 30 * inventionCount(state, 'storage');
  if (knows(state, 'tally')) cap += 20;
  if (knows(state, 'pottery')) cap += 30;
  if (knows(state, 'tokens')) cap += 40;
  if (knows(state, 'temple')) cap += 40;
  return cap + (gains(state).store ?? 0);
}

export function housing(state: GameState, includePlanned = false): number {
  let total = 0;
  for (const b of state.buildings) {
    if (b.progress >= 1 || includePlanned) total += BUILDINGS[b.kind].housing;
  }
  return total;
}

export function litFire(state: GameState): Building | null {
  return state.buildings.find((b) => b.kind === 'campfire' && b.progress >= 1 && b.fuel > 0) ?? null;
}

export function averageMood(state: GameState): number {
  let sum = 0;
  for (const s of state.settlers) sum += s.mood;
  return state.settlers.length ? sum / state.settlers.length : 0;
}

export function inspirationRate(state: GameState): number {
  let faith = knows(state, 'art') ? 1.2 : 1;
  if (knows(state, 'megaliths')) faith *= 1.15;
  if (knows(state, 'temple')) faith *= 1.15;
  // Someone who tends the sanctuary keeps the creator a little closer.
  if (keeper(state)) faith *= 1.05;
  // Those who believe feel their ancestors watching over them: a lasting memory, kept small.
  if (state.belief) faith *= 1 + 0.02 * Math.min(5, state.ancestors.length);
  faith *= 1 + (gains(state).faith ?? 0);
  return (0.03 + 0.0018 * state.settlers.length) * (0.5 + averageMood(state) / 100) * faith;
}

export function ideaMultiplier(state: GameState): number {
  let m = 1 + 0.1 * inventionCount(state, 'ideas');
  if (knows(state, 'demonstration')) m *= 1.15;
  if (knows(state, 'apprenticeship')) m *= 1.2;
  if (knows(state, 'protolanguage')) m *= 1.2;
  if (knows(state, 'speech')) m *= 1.3;
  if (knows(state, 'storytelling')) m *= 1.5;
  if (knows(state, 'writing')) m *= 2;
  if (knows(state, 'phonetic')) m *= 1.25;
  if (knows(state, 'school')) m *= 1.5;
  if (knows(state, 'alphabet')) m *= 1.5;
  return m * (1 + (gains(state).ideas ?? 0));
}

export const MIND_STAGES = ['Paléolithique ancien', 'Paléolithique', 'Néolithique', 'Âge des villages'] as const;
export type MindStage = 0 | 1 | 2 | 3;

/**
 * How far the civilisation has come. Their mind grows with it: the game gives
 * them a heavier model and more time to think at each stage.
 */
export function mindStage(state: GameState): MindStage {
  if (state.rank >= VILLAGE) return 3;
  if (knows(state, 'farming')) return 2;
  if (knows(state, 'fire')) return 1;
  return 0;
}

/**
 * How they talk. 0: cries and gestures only. 1: protolanguage, single words.
 * 2: articulate speech. Everything a settler says goes through this.
 */
export type VoiceLevel = 0 | 1 | 2;
export function voiceLevel(state: GameState): VoiceLevel {
  return knows(state, 'speech') ? 2 : knows(state, 'protolanguage') ? 1 : 0;
}

/** One line among those fit for the way they currently talk: [cries, single words, sentences]. */
export function voiced(state: GameState, lines: readonly [readonly string[], readonly string[], readonly string[]]): string {
  return pick(state, lines[voiceLevel(state)]);
}

/** How many inventions bear on an effect; a custom born from the creator's whisper counts half. */
export function inventionCount(state: GameState, effect: EffectKind): number {
  let n = 0;
  for (const i of state.inventions) if (i.effect === effect) n++;
  for (const c of state.customs) if (c.effect === effect) n += 0.5;
  // A building of their own works once it stands (and stops while a storm has it under repair).
  for (const b of state.buildings) if (b.monument && b.progress >= 1 && b.monument.effect === effect) n += MONUMENT_WEIGHT;
  return n;
}

// ------------------------------------------------- belief, name, whispers

const tidy = (text: string, max: number): string => text.trim().replace(/\s+/g, ' ').slice(0, max);

/** The sacred place, once it stands: where the people and their creator talk. */
export function sanctuary(state: GameState): Building | null {
  return state.buildings.find((b) => b.kind === 'shrine' && b.progress >= 1) ?? null;
}

export function pushChat(state: GameState, kind: ChatLine['kind'], text: string): void {
  state.chat.push({ id: state.nextId++, time: state.time, kind, text });
  if (state.chat.length > 80) state.chat.splice(0, state.chat.length - 80);
}

/** True while the sanctuary stands and nobody has said yet what they believe in. */
export function needsBelief(state: GameState): boolean {
  return !state.town && !state.belief && !!sanctuary(state);
}

/** Whatever they believe in is theirs to say; the game only keeps the words. */
export function foundBelief(state: GameState, belief: Belief): boolean {
  const name = tidy(belief.name, 40);
  if (state.belief || name.length < 2) return false;
  state.belief = { name, desc: tidy(belief.desc, 160), by: belief.by };
  state.beliefWait = 0;
  pushLog(state, 'story', `Une croyance naît au sanctuaire : ${name}. ${state.belief.desc}`, { what: 'belief' });
  for (const s of state.settlers) s.mood = Math.min(100, s.mood + 5);
  return true;
}

export function beliefFallback(state: GameState): void {
  foundBelief(state, { ...pick(state, FALLBACK_BELIEFS), by: 'game' });
}

/** How far they have come, as far as naming themselves goes: 0 means no words yet, so no name. */
export function nameRank(state: GameState): number {
  const words = ['protolanguage', 'speech', 'farming'].filter((id) => knows(state, id as SkillId)).length;
  // Once they farm, each rank their settlement reaches, from the village on, is a reason to find a greater name.
  return words < 3 ? words : 3 + Math.max(0, state.rank - VILLAGE + 1);
}

/** True when they have outgrown their name, or never had one. */
export function needsName(state: GameState): boolean {
  // A daughter village keeps the name its founders gave it.
  if (state.town) return false;
  const rank = nameRank(state);
  return rank > 0 && (state.people?.rank ?? 0) < rank;
}

/** They name themselves, and rename themselves as they grow. */
export function namePeople(state: GameState, name: string, by: 'llm' | 'game'): boolean {
  const clean = tidy(name, 32).replace(/[.!…]+$/, '');
  if (!needsName(state) || clean.length < 2) return false;
  const former = state.people?.name;
  if (former && former.toLowerCase() === clean.toLowerCase()) return false;
  if (former) state.formerNames.push(former);
  state.people = { name: clean, rank: nameRank(state), by };
  state.nameWait = 0;
  pushLog(state, 'story', former ? `Ils ont grandi : « ${former} » se nomme désormais « ${clean} ».` : `Ils se donnent un nom : « ${clean} ».`, { what: 'name' });
  if (former) chronicle(state, 'name', `Le peuple a grandi et change de nom : « ${former} » se nomme désormais « ${clean} ».`);
  return true;
}

export function nameFallback(state: GameState): void {
  const names = (state.rank > VILLAGE && nameRank(state) > 4 ? RANK_PEOPLE_NAMES[state.rank] : undefined) ?? FALLBACK_NAMES[Math.min(nameRank(state), FALLBACK_NAMES.length) - 1] ?? [];
  const free = names.filter((n) => n !== state.people?.name && !state.formerNames.includes(n));
  namePeople(state, pick(state, free.length ? free : ['Le Petit Peuple']), 'game');
}

/** What a whispered idea costs: each custom they already hold makes the next one dearer. */
export function whisperCost(state: GameState): number {
  // Only the creator's own whispers make the next one dearer: the customs the people came to by themselves are theirs.
  return Math.round(30 * 1.4 ** state.customs.filter((c) => c.by === 'creator').length);
}

export type WhisperResult =
  | { ok: true }
  | { ok: false; reason: 'closed' | 'busy' | 'known' | 'empty' }
  | { ok: false; reason: 'inspiration'; lacking: number };

/**
 * The creator whispers an idea to one settler at the sanctuary. It then
 * travels from mouth to mouth, and becomes a custom once the village holds it.
 * The words are free; what it does is one of the known effects.
 */
export function whisper(state: GameState, idea: Invention, listenerId: number, events: GameEvent[]): WhisperResult {
  if (!sanctuary(state)) return { ok: false, reason: 'closed' };
  if (state.notion) return { ok: false, reason: 'busy' };
  const name = tidy(idea.name, 40).replace(/[.!…]+$/, '');
  if (name.length < 2) return { ok: false, reason: 'empty' };
  const lower = name.toLowerCase();
  const taken =
    [...state.customs, ...state.inventions].some((i) => i.name.toLowerCase() === lower) ||
    SKILL_IDS.some((id) => SKILLS[id].name.toLowerCase() === lower) ||
    trailNamed(state, lower);
  if (taken) return { ok: false, reason: 'known' };
  const paid = spend(state, whisperCost(state));
  if (!paid.ok) return paid.reason === 'inspiration' ? paid : { ok: false, reason: 'empty' };
  const listener = state.settlers.find((s) => s.id === listenerId) ?? (state.settlers[0] as Settler);
  state.notion = { name, desc: tidy(idea.desc, 160), effect: idea.effect, by: 'creator', holders: [listener.id] };
  state.run.help.ideas++;
  events.push({ type: 'sparkle', x: listener.x, y: listener.y });
  return { ok: true };
}

/** Once a second: the idea passes to those who stand near someone who holds it, faster around the fire. */
function spreadNotion(state: GameState, events: GameEvent[]): void {
  const notion = state.notion;
  if (!notion) return;
  const alive = new Set(state.settlers.map((s) => s.id));
  notion.holders = notion.holders.filter((id) => alive.has(id));
  if (!notion.holders.length) notion.holders.push((state.settlers[0] as Settler).id);
  const holders = state.settlers.filter((s) => notion.holders.includes(s.id));
  let pace = knows(state, 'storytelling') ? 1.5 : 1;
  if (knows(state, 'writing')) pace *= 2;
  if (isNight(state) && litFire(state)) pace *= 2;
  for (const s of state.settlers) {
    if (notion.holders.includes(s.id)) continue;
    let near = 0;
    for (const h of holders) if (Math.hypot(h.x - s.x, h.y - s.y) < 2.5) near += traitFactor(h, 'spread');
    if (rand(state) >= (0.01 + 0.06 * near) * pace) continue;
    notion.holders.push(s.id);
    events.push({ type: 'sparkle', x: s.x, y: s.y });
    if (!s.say) say(s, voiced(state, [['Oh !', 'Hin ?'], [`${notion.name} !`], [`« ${notion.name} »… ça me plaît !`, `${notion.name} ? Il faut le dire aux autres !`]]), 3);
  }
  if (notion.holders.length < Math.ceil(state.settlers.length * 0.9)) return;
  state.customs.push({ name: notion.name, desc: notion.desc, effect: notion.effect, by: 'creator' });
  state.notion = null;
  // The first to hear it is the one who carried it to the others.
  const first = state.settlers.find((s) => s.id === notion.holders[0]);
  if (first) milestone(state, first, `Son idée « ${notion.name} » est devenue une coutume du village`);
  const text = `Tout le village a fait sienne ton idée : ${notion.name} (${EFFECT_LABELS[notion.effect]}).`;
  pushLog(state, 'story', text, { what: 'custom', who: first ? [first.id] : [] });
  pushChat(state, 'system', text);
  chronicle(state, 'custom', `Une idée soufflée par le créateur est devenue la coutume de tous : ${notion.name}. ${notion.desc}`);
  events.push({ type: 'invent', name: notion.name });
  for (const s of state.settlers) s.mood = Math.min(100, s.mood + 5);
}

/** True when nothing is being pursued: with a mind of their own, they may undertake anything at all, from the first day. */
export function atCrossroads(state: GameState): boolean {
  return !state.quest && !state.research.id;
}

/** True once nothing is left for them in the catalogue of the first ages: the game then finds them something if their mind stays silent. */
export function needsDirection(state: GameState): boolean {
  return !state.town && !state.quest && !state.research.id && researchable(state).length === 0;
}

/** How many pieces of knowledge carry one undertaking of their own without making the next one dearer. */
export const KNOWLEDGE_PER_UNDERTAKING = 3;
/** How many times dearer an undertaking is for a people that has learnt everything. */
export const MASTERY_PRICE = 20;
/** How much dearer each undertaking beyond that is than the one before. */
export const UNDERTAKING_STEP = 1.1;

/**
 * What an undertaking of their own costs in ideas, from the first day to the
 * last: about what the knowledge within their reach costs (a thing of their
 * own is neither a shortcut nor a luxury), then more and more as nothing is
 * left to learn, so that a people who knows everything still takes the time to
 * live with each of its inventions; and a little more for each one they undertook
 * beyond what their knowledge carries.
 */
export function undertakingPrice(state: GameState): number {
  const base = Math.min(350, Math.max(15, researchCost(state) * 1.2));
  const learned = (state.known.length / SKILL_IDS.length) ** 2;
  return base * (1 + (MASTERY_PRICE - 1) * learned) * UNDERTAKING_STEP ** Math.max(0, historyWeight(state) - state.known.length / KNOWLEDGE_PER_UNDERTAKING);
}

/**
 * Sets the direction the people pursue next. The text is theirs (or their
 * LLM's); what it does in the game is one of the known effects, and its price
 * grows with each invention. Returns false when it cannot be accepted.
 */
export function proposeQuest(state: GameState, idea: Direction): boolean {
  const name = idea.name.trim().replace(/\s+/g, ' ').slice(0, 40);
  const desc = idea.desc.trim().replace(/\s+/g, ' ').slice(0, 160);
  if (state.quest || state.research.id || name.length < 2) return false;
  const lower = name.toLowerCase();
  if (nameTaken(state, lower)) return false;
  if (SKILL_IDS.some((id) => SKILLS[id].name.toLowerCase() === lower) || trailNamed(state, lower)) return false;
  // What kind of thing it is (an invention, a building, a custom, a second village) is checked like its effect: from closed lists.
  const plan = planDirection(state, idea);
  if (!plan) return false;
  const foundations = knownNames(state);
  const requires = Array.isArray(idea.requires) ? [...new Set(idea.requires)] : [];
  if (requires.some((r) => typeof r !== 'string' || !foundations.has(r) || r === name)) return false;
  const cost = Math.round(undertakingPrice(state) * plan.share);
  state.minds = {};
  state.quest = { name, desc, effect: plan.effect, by: idea.by, progress: Math.min(state.ideas, cost * 0.5), cost };
  state.quest.requires = requires;
  if (plan.kind !== 'invention') state.quest.kind = plan.kind;
  if (plan.shape) state.quest.shape = plan.shape;
  if (plan.speciality) state.quest.speciality = plan.speciality;
  // Whatever they undertake belongs to an axis of their civilisation; pioneers leaving do not.
  if (plan.kind !== 'colony') state.quest.axis = resolveAxis(state, idea.axis, plan.shape);
  state.ideas = 0;
  state.questWait = 0;
  pushLog(state, 'story', announce(plan, name, desc, state.realm.settlements.length > 0));
  return true;
}

/** The direction taken when no LLM leads: the next one from the game's own list. */
export function proposeFallback(state: GameState): void {
  // Inventions, buildings, customs and a second village, in turn: see `fallbackIdeas`.
  for (const idea of fallbackIdeas(state)) if (proposeQuest(state, idea)) return;
}

/** What their next discovery costs in ideas: the same whichever it is (see IDEA_STEPS). */
export function researchCost(state: GameState): number {
  return IDEA_STEPS[Math.min(state.known.length, IDEA_STEPS.length - 1)] as number;
}

/** The ideas the current research needs: its price when they set out after it. */
export function researchGoal(state: GameState): number {
  return state.research.cost ?? researchCost(state);
}

/** What teaching them their next discovery costs in inspiration: the same whichever it is. */
export function lessonCost(state: GameState): number {
  return LESSON_STEPS[Math.min(state.known.length, LESSON_STEPS.length - 1)] as number;
}

/** How long (simulated seconds) the people's own mind is waited for before the game picks a subject itself. */
export const RESEARCH_PATIENCE = 60;

/** True when they have nothing to think about although something could be found. */
export function needsResearch(state: GameState): boolean {
  return !state.town && !state.research.id && !state.quest && researchable(state).length > 0;
}

/**
 * Sets what they work out next. The subject must be one they could find now:
 * whoever chooses (their LLM or the game), prerequisites stay the rule.
 */
export function chooseResearch(state: GameState, id: SkillId, by: 'llm' | 'game', why?: string): boolean {
  if (state.research.id || !researchable(state).includes(id)) return false;
  const reason = why?.trim().replace(/\s+/g, ' ').slice(0, 140);
  state.minds = {};
  state.research = { id, progress: state.ideas, cost: researchCost(state), ...(by === 'llm' ? { by, ...(reason ? { why: reason } : {}) } : {}) };
  state.ideas = 0;
  state.researchWait = 0;
  const look = skillLook(state, id);
  if (by === 'llm') pushLog(state, 'story', `Ils décident seuls de chercher : ${look.emoji} ${look.name}.${reason ? ` ${reason}` : ''}`);
  return true;
}

/**
 * The order the game takes when no mind leads: what their own mind glimpsed
 * first, so that its names live on, then the path our own history took.
 */
export function gameOrder(state: GameState, options: readonly SkillId[]): SkillId[] {
  const rank = (id: SkillId): number => (trailFor(state, id) ? 0 : SKILLS[id].history.every((h) => knows(state, h)) ? 1 : 2);
  return [...options].sort((a, b) => rank(a) - rank(b));
}

/** Skills the settlers could work out without help, in the order history found them: nothing is kept from them. */
export function researchable(state: GameState): SkillId[] {
  return SKILL_IDS.filter((id) => skillStatus(state, id) === 'available');
}

/** The names of everything they acquired: what a new discovery may stand on. */
export function knownNames(state: GameState): Set<string> {
  return new Set([...state.known.map((id) => skillName(state, id)), ...state.civ.steps.map((s) => s.name)]);
}

/** True when one of their discoveries, glimpsed or made, already goes by this name (lower case). */
function trailNamed(state: GameState, lower: string): boolean {
  return [...state.trails.open, ...Object.values(state.trails.found)].some((t) => t.name.toLowerCase() === lower);
}

/** A discovery as their mind describes it, before the game checks it. */
export interface TrailIdea {
  name: string;
  desc: string;
  emoji?: string;
  /** The hidden capacity it would give: one within their reach, or nothing for an invention of their own. */
  skill?: string | null;
  effect?: string;
  axis?: string;
  requires?: readonly string[];
}

/**
 * Their mind glimpses new discoveries: each is kept when its words are new,
 * its capacity is one they could reach now and no other discovery already
 * leads to it. Foundations they do not have are dropped rather than invented.
 * Returns what was kept.
 */
export function addTrails(state: GameState, ideas: readonly TrailIdea[]): Trail[] {
  const kept: Trail[] = [];
  const reach = researchable(state);
  const foundations = knownNames(state);
  for (const idea of ideas.slice(0, TRAILS_PER_CROSSROADS)) {
    if (state.trails.open.length >= MAX_OPEN_TRAILS) break;
    const name = tidy(idea.name, 40).replace(/[.!…]+$/, '');
    const desc = tidy(idea.desc, 160);
    const lower = name.toLowerCase();
    if (name.length < 2 || desc.length < 2 || nameTaken(state, lower) || trailNamed(state, lower) || foundations.has(name)) continue;
    const skill = idea.skill ? (reach.find((id) => id === idea.skill) ?? null) : null;
    // A capacity out of reach, or already promised by another discovery, is not theirs to imagine now.
    if (idea.skill && (!skill || trailFor(state, skill))) continue;
    // Without a capacity it is an invention of their own, which must not take a catalogue name.
    if (!skill && SKILL_IDS.some((id) => SKILLS[id].name.toLowerCase() === lower)) continue;
    const emoji = [...(idea.emoji ?? '').matchAll(/\p{Extended_Pictographic}/gu)][0]?.[0] ?? (skill ? '🌱' : '💡');
    const requires = [...new Set(idea.requires ?? [])].filter((r) => foundations.has(r));
    const trail: Trail = { name, desc, emoji, requires };
    if (skill) trail.skill = skill;
    else {
      trail.effect = (EFFECTS as readonly string[]).includes(idea.effect ?? '') ? (idea.effect as EffectKind) : 'ideas';
      trail.axis = resolveAxis(state, idea.axis);
    }
    state.trails.open.push(trail);
    kept.push(trail);
  }
  return kept;
}

/**
 * They set out after one of the discoveries they glimpsed: a capacity becomes
 * their research (prerequisites and price stay the game's), an invention of
 * their own becomes their undertaking. False when it cannot be pursued now.
 */
export function followTrail(state: GameState, name: string, by: 'llm' | 'game', why?: string): boolean {
  if (!atCrossroads(state)) return false;
  const wanted = name.trim().toLowerCase();
  const trail = state.trails.open.find((t) => t.name.toLowerCase() === wanted);
  if (!trail) return false;
  if (trail.skill) return chooseResearch(state, trail.skill, by, why);
  state.trails.open = state.trails.open.filter((t) => t !== trail);
  const idea: Direction = { name: trail.name, desc: trail.desc, effect: trail.effect ?? 'ideas', by, requires: trail.requires, ...(trail.axis ? { axis: trail.axis } : {}) };
  if (proposeQuest(state, idea)) return true;
  state.trails.open.push(trail);
  return false;
}

/** What their mind decided at a crossroads, as read from its answer. */
export type MindChoice =
  | { learn: { id: SkillId; why: string } }
  | { discover: { trails: TrailIdea[]; choose: string; why: string } }
  | { idea: Direction };

/**
 * Applies what their mind decided at a crossroads, or notes that it gave
 * nothing usable. Nobody fixes a choice in its place: a refused one is counted
 * on their record, and its reason is told to the mind before its next choice.
 * Null stands for an answer that could not be read. Returns true when applied.
 */
export function applyChoice(state: GameState, choice: MindChoice | null): boolean {
  let ok = false;
  let why = '';
  if (!choice) why = 'ta dernière réponse était illisible : réponds UNIQUEMENT par l’objet JSON demandé.';
  else if ('learn' in choice) {
    ok = chooseResearch(state, choice.learn.id, 'llm', choice.learn.why);
    if (!ok) why = `« ${choice.learn.id} » n’était pas à leur portée.`;
  } else if ('discover' in choice) {
    const d = choice.discover;
    const kept = addTrails(state, d.trails);
    ok = followTrail(state, d.choose, 'llm', d.why) || kept.some((t) => followTrail(state, t.name, 'llm', d.why));
    if (!ok) {
      const refused = d.trails.filter((t) => !kept.some((k) => k.name.toLowerCase() === t.name.trim().toLowerCase())).map((t) => `« ${t.name} »`);
      why = refused.length
        ? `découvertes refusées : ${refused.join(', ')} (une capacité doit venir de la liste et ne pas être déjà entrevue, un nom doit être neuf).`
        : `« ${d.choose} » ne peut pas être cherchée maintenant.`;
    }
  } else {
    ok = proposeQuest(state, choice.idea);
    if (!ok) why = `« ${choice.idea.name} » a été refusé (nom déjà pris, fondation inconnue, ou genre impossible pour l’instant).`;
  }
  if (ok) {
    state.run.choices++;
    delete state.run.refusal;
  } else {
    if (choice) state.run.refusals++;
    else state.run.silences++;
    state.run.refusal = why.slice(0, 300);
  }
  return ok;
}

// -------------------------------------------------------------- fog of war

/** What they know of their island when they open their eyes: the clearing around them. */
export const START_SIGHT = 7;
/** How far a settler sees around them; someone who dreams of horizons looks further. */
export const SIGHT = 3;
export const EXPLORER_SIGHT = 4;

/** Lifts the fog around a point. Returns how many tiles were seen for the first time. */
export function reveal(state: GameState, cx: number, cy: number, radius: number): number {
  let found = 0;
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (x < 0 || y < 0 || x >= state.w || y >= state.h || (x - cx) ** 2 + (y - cy) ** 2 > radius * radius + 1) continue;
      const i = y * state.w + x;
      if (state.seen[i]) continue;
      state.seen[i] = 1;
      found += 1;
      if ((state.tiles[i] as Tile).terrain !== 'water') state.fog -= 1;
    }
  }
  return found;
}

/** True when this settler would rather see what lies beyond than stay around the fire. */
export const wanderlust = (s: Settler): boolean => s.dream === 'explorer' || s.trait === 'curious';

/** Once a second: everyone sees what is around them; the day nothing is left to find, the whole island is theirs. */
function tickFog(state: GameState, events: GameEvent[]): void {
  // Around a daughter village the clouds stay where the eye was given its bounds.
  if (state.mapped || state.town) return;
  for (const s of state.settlers) {
    const found = reveal(state, Math.round(s.x), Math.round(s.y), s.dream === 'explorer' ? EXPLORER_SIGHT : SIGHT);
    if (found) s.scouted = (s.scouted ?? 0) + found;
  }
  if (state.fog > 0) return;
  state.mapped = true;
  state.seen.fill(1);
  const best = [...state.settlers].sort((a, b) => (b.scouted ?? 0) - (a.scouted ?? 0))[0];
  const text = `🧭 Ils ont fait le tour de leur île : plus un vallon, plus une crique qu’ils ne connaissent.${best?.scouted ? ` ${best.name} en a découvert plus que quiconque.` : ''} Au-delà, il n’y a que la mer… pour l’instant.`;
  pushLog(state, 'story', text);
  pushChat(state, 'system', text);
  if (best) {
    milestone(state, best, 'A vu avant tout le monde le tour complet de l’île');
    events.push({ type: 'sparkle', x: best.x, y: best.y });
  }
}

/** Sets off towards the nearest place nobody has seen. False when the whole island is known, or out of reach. */
function startExplore(state: GameState, s: Settler): boolean {
  if (state.mapped || state.town) return false;
  const path = findPath(state, s.x, s.y, (x, y) => !state.seen[y * state.w + x]);
  if (!path || !path.length) return false;
  s.path = path;
  s.task = { kind: 'wander' };
  if (!s.say && rand(state) < 0.3) say(s, voiced(state, [['Oh ?', 'Là-bas…'], ['Voir là-bas !', 'Plus loin ?'], ['Qu’y a-t-il derrière ?', 'Je vais voir plus loin !', 'Personne n’est jamais allé par là…']]), 3);
  return true;
}

// ------------------------------------------------------------------ setup

/** `lore` is what the peoples before this one died of: a new people is born wary of it. */
export function createGame(seed: number, lore: Toll = {}): GameState {
  const rng = { rng: seed | 0 };
  const tiles = generateWorld(rng, WORLD_W, WORLD_H);
  const camp = { x: Math.floor(WORLD_W / 2), y: Math.floor(WORLD_H / 2) };
  const state: GameState = {
    version: 1,
    seed,
    rng: rng.rng,
    time: 0,
    w: WORLD_W,
    h: WORLD_H,
    tiles,
    camp,
    buildings: [],
    settlers: [],
    nextId: 1,
    stock: { food: 0, wood: 0, stone: 0 },
    known: [],
    tools: [],
    research: { id: null, progress: 0 },
    trails: { open: [], found: {} },
    run: emptyRun(),
    ideas: 0,
    inspiration: 5,
    growth: 0,
    bonds: [],
    minds: {},
    firsts: {},
    makers: {},
    script: [],
    vigil: null,
    feast: null,
    lastTeller: 0,
    nextQuarrel: DAY_LENGTH,
    plan: { wood: 0, stone: 0 },
    inventions: [],
    quest: null,
    questWait: 0,
    customs: [],
    notion: null,
    belief: null,
    beliefWait: 0,
    people: null,
    formerNames: [],
    nameWait: 0,
    chat: [],
    prayers: [],
    log: [],
    happening: null,
    nextHappening: firstHappening(),
    lastHardship: null,
    dayMark: 1,
    ancestors: [],
    mourning: 0,
    lastPassing: 0,
    away: false,
    works: [],
    civ: emptyCiv(),
    chronicle: [],
    expedition: null,
    crowd: 0,
    rank: 0,
    realm: makeRealm(seed),
    era: -1,
    hardWinter: false,
    doom: emptyDoom(lore),
    seen: tiles.map(() => 0),
    fog: tiles.filter((t) => t.terrain !== 'water').length,
    mapped: false,
    seasonMark: 0,
    passingMark: 0,
    slow: 0,
    savedAt: 0,
  };
  reveal(state, camp.x, camp.y, START_SIGHT);
  spawnSettler(state, camp.x - 1, camp.y, ADULT_AGE);
  spawnSettler(state, camp.x, camp.y + 1, ADULT_AGE);
  const [a, b] = state.settlers as [Settler, Settler];
  // They woke up side by side: that already makes them something to each other.
  tie(state, a, b).warmth = 28;
  pushLog(state, 'story', `${a.name} et ${b.name} ouvrent les yeux sur un monde tout neuf. Ils ne savent encore rien.`, { what: 'arrival', who: [a.id, b.id] });
  state.prayers = computePrayers(state);
  return state;
}

/**
 * A child takes after one of their parents most of the time. The first couple
 * are given two different characters: with only two people, they should not be twins.
 */
function drawTrait(state: GameState, parents: readonly Settler[]): TraitId {
  if (parents.length && rand(state) < 0.7) return pick(state, parents).trait;
  // Whoever takes after nobody brings a character the village has least of: a people of thirty
  // should not end up with three temperaments because the first births happened to look alike.
  const count = (t: TraitId): number => state.settlers.reduce((n, s) => n + (s.trait === t ? 1 : 0), 0);
  const rarest = Math.min(...TRAIT_IDS.map(count));
  return pick(state, TRAIT_IDS.filter((t) => count(t) === rarest));
}

export function spawnSettler(state: GameState, x: number, y: number, age: number, parents: [Settler, Settler] | null = null): Settler {
  const used = new Set(state.settlers.map((s) => s.name));
  const free = NAMES.filter((n) => !used.has(n));
  const id = state.nextId++;
  const settler: Settler = {
    id,
    name: free.length ? pick(state, free) : `Petit ${id + 1}`,
    x,
    y,
    path: [],
    task: { kind: 'idle', until: state.time + 1 + rand(state) },
    hunger: 55,
    mood: 60,
    health: 100,
    carrying: null,
    age,
    petCooldown: 0,
    say: null,
    look: { skin: randInt(state, 4), hair: randInt(state, 6), tunic: randInt(state, 8) },
    facing: 1,
    cold: false,
    trait: drawTrait(state, parents ?? []),
    dream: dreamOf(state.seed, id),
    craft: null,
    work: emptyWork(),
    parents: parents ? [parents[0].id, parents[1].id] : null,
    partner: null,
    memory: [],
    diary: [],
    things: [],
    sick: 0,
    elder: false,
  };
  // Nobody longs for what everyone already has: their dream is still ahead of them.
  for (let i = 1; i < DREAM_IDS.length && dreamCameTrue(state, settler); i++) settler.dream = DREAM_IDS[(DREAM_IDS.indexOf(dreamOf(state.seed, id)) + i) % DREAM_IDS.length] as Settler['dream'];
  state.settlers.push(settler);
  return settler;
}

/** Writes a line in the journal. `about` says what it tells and of whom, when someone who looked away would want to know. */
export function pushLog(state: GameState, kind: LogEntry['kind'], text: string, about: Pick<LogEntry, 'what' | 'who'> = {}): void {
  state.log.push({ id: state.nextId++, time: state.time, kind, text, ...about });
  // Beyond the last few days, ordinary lines fade first: a birth is remembered longer than a gift.
  while (state.log.length > LOG_SIZE) {
    const old = state.log.slice(0, LOG_SIZE - LOG_RECENT);
    const small = old.findIndex((e) => !lasting(e));
    const kept = small < 0 ? founding(state.log) : null;
    state.log.splice(small >= 0 ? small : Math.max(0, old.findIndex((e) => !kept?.has(e))), 1);
  }
}

/** Same, for what happens again and again: said once, then not for a few days. */
function logOnce(state: GameState, kind: LogEntry['kind'], text: string): void {
  if (!state.log.some((e) => e.text === text && state.time - e.time < 3 * DAY_LENGTH)) pushLog(state, kind, text);
}

/** Lines the journal keeps: their days fill more of them than great events do. */
export const LOG_SIZE = 240;
/** The last lines are all kept, whatever they tell. */
export const LOG_RECENT = 110;

/**
 * Adds goods to the stock, up to what can be kept. A stock already above the
 * cap (a granary under repair after a storm) is left alone, never thrown away.
 */
export function store(state: GameState, res: ResourceKind, n: number): void {
  state.stock[res] = Math.max(state.stock[res], Math.min(stockCap(state), state.stock[res] + n));
}

export function say(settler: Settler, text: string, ttl = 4.5): void {
  settler.say = { text, ttl };
}

// ---------------------------------------------------- the creator's actions

export type ActionResult =
  | { ok: true }
  | { ok: false; reason: 'known' }
  | { ok: false; reason: 'locked'; missing: SkillId[] }
  | { ok: false; reason: 'inspiration'; lacking: number };

export function spend(state: GameState, cost: number): ActionResult {
  if (state.inspiration + 1e-9 < cost) return { ok: false, reason: 'inspiration', lacking: Math.ceil(cost - state.inspiration) };
  state.inspiration -= cost;
  return { ok: true };
}

/** The settler who reacts aloud: the one the creator was talking with, or anyone. */
function voiceOf(state: GameState, speakerId?: number): Settler {
  return state.settlers.find((s) => s.id === speakerId) ?? pick(state, state.settlers);
}

/**
 * `voice` replaces the settlers' stock reaction, e.g. with what the LLM made them say;
 * `speakerId` is the settler who says it (the LLM answered as that very person).
 */
export function teach(state: GameState, id: SkillId, events: GameEvent[], voice?: string, speakerId?: number): ActionResult {
  if (knows(state, id)) return { ok: false, reason: 'known' };
  const missing = missingFor(state, SKILLS[id].requires);
  if (missing.length) return { ok: false, reason: 'locked', missing };
  const paid = spend(state, lessonCost(state));
  if (!paid.ok) return paid;
  state.run.help.lessons++;
  learn(state, id, events, true, voice, speakerId);
  return { ok: true };
}

export function giveTool(state: GameState, id: ToolId, events: GameEvent[], voice?: string, speakerId?: number): ActionResult {
  if (hasTool(state, id)) return { ok: false, reason: 'known' };
  const missing = missingFor(state, TOOLS[id].requires);
  if (missing.length) return { ok: false, reason: 'locked', missing };
  const paid = spend(state, TOOLS[id].inspirationCost);
  if (!paid.ok) return paid;
  state.tools.push(id);
  state.run.help.gifts++;
  pushLog(state, 'creator', `Tu leur offres : ${TOOLS[id].emoji} ${TOOLS[id].name}.`);
  const speaker = voiceOf(state, speakerId);
  remember(state, speaker, `Cadeau du créateur : ${TOOLS[id].name}`);
  say(speaker, voice || voiced(state, [[`Oh ! ${TOOLS[id].emoji}`], [`${TOOLS[id].emoji} Bon ! Merci !`], [TOOLS[id].thanks]]), 6);
  events.push({ type: 'sparkle', x: speaker.x, y: speaker.y });
  return { ok: true };
}

export function manna(state: GameState, events: GameEvent[]): ActionResult {
  const paid = spend(state, MANNA.inspirationCost);
  if (!paid.ok) return paid;
  store(state, 'food', MANNA.food);
  state.run.help.manna++;
  pushLog(state, 'creator', 'Une manne tombe du ciel : de quoi manger pour tout le monde.');
  events.push({ type: 'sparkle', x: state.camp.x, y: state.camp.y });
  for (const s of state.settlers) {
    s.mood = Math.min(100, s.mood + 5);
    // Food from the sky does a cold good, too.
    if (s.sick > 0) s.sick = Math.max(0, s.sick - MANNA_CURE);
  }
  return { ok: true };
}

/** A caress from the creator. Returns false while the settler is still blushing. */
export function pet(state: GameState, settlerId: number, events: GameEvent[]): boolean {
  const s = state.settlers.find((x) => x.id === settlerId);
  if (!s || s.petCooldown > 0) return false;
  s.petCooldown = 8;
  s.mood = Math.min(100, s.mood + 15 * traitFactor(s, 'cuddle'));
  // Hearts are free, inspiration is not: otherwise relentless clicking outruns teaching.
  if (s.petDay !== dayNumber(state)) {
    s.petDay = dayNumber(state);
    // Those of the home village alone lift the creator's spirits: a hundred villages to caress would teach everything in a day.
    if (!state.town) state.inspiration = Math.min(MAX_INSPIRATION, state.inspiration + 1);
  }
  remember(state, s, 'Un câlin du créateur');
  // Nothing cures a cold like being held.
  if (s.sick > 0) s.sick = Math.max(0, s.sick - CUDDLE_CURE);
  // Now and then they answer in a way that is all their own.
  if (rand(state) < 0.4) say(s, voiced(state, TRAITS[s.trait].quips), 2.5);
  else say(s, voiced(state, [['Hihi !', 'Mmmh ♥', 'Hou hou !', 'Oh !'], ['Hihi !', 'Encore !', 'Toi ! ♥', 'Doux !'], ['Hihi !', 'Ça chatouille !', 'Merci ♥', 'Je t’aime bien, toi.', 'Oh ! Bonjour !', 'Encore !']]), 2.5);
  events.push({ type: 'heart', x: s.x, y: s.y });
  return true;
}

/** Being spoken to makes everyone a little happier. */
export function cheer(state: GameState, amount = 3): void {
  for (const s of state.settlers) s.mood = Math.min(100, s.mood + amount);
}

function learn(state: GameState, id: SkillId, events: GameEvent[], byCreator: boolean, voice?: string, speakerId?: number): void {
  if (knows(state, id)) return;
  state.known.push(id);
  // Learnt on the spot: no need to wait for the news.
  if (state.town?.heard === state.known.length - 1) state.town.heard++;
  if (state.research.id === id) {
    // What they had already worked out is not lost.
    state.ideas = Math.min(40, state.ideas + state.research.progress * 0.5);
    state.research = { id: null, progress: 0 };
  }
  const author = finder(state);
  state.minds = {};
  // Made through one of their own discoveries, it keeps the name they gave it.
  const own = foundTrail(state, id);
  const def = { ...SKILLS[id], ...(own ? { name: own.name, emoji: own.emoji, desc: own.desc } : {}) };
  pushLog(
    state,
    'learn',
    byCreator
      ? `Tu leur apprends : ${def.emoji} ${def.name}.`
      : author
        ? `${author.name} a trouvé, à force d’y penser : ${def.emoji} ${def.name} !`
        : `Ils ont découvert seuls : ${def.emoji} ${def.name} !`,
    { what: 'find', who: author && !byCreator ? [author.id] : [] },
  );
  const speaker = byCreator ? voiceOf(state, speakerId) : (author ?? voiceOf(state));
  remember(state, speaker, byCreator ? `Leçon du créateur : ${def.name}` : `A trouvé avant tout le monde : ${def.name}`);
  say(speaker, voice || voiced(state, [[`Oh ! Oh ! ${def.emoji}`], [`${def.emoji} ${def.name} !`], [own ? `${def.name} ! C’est nous qui l’avons trouvé !` : def.eureka]]), 6);
  events.push({ type: 'learn', skill: id });
  events.push({ type: 'sparkle', x: speaker.x, y: speaker.y });
  for (const s of state.settlers) {
    s.mood = Math.min(100, s.mood + 6);
    // Fresh knowledge is tried at once.
    if (s.task.kind === 'idle' || s.task.kind === 'wander') {
      s.path = [];
      s.task = { kind: 'idle', until: state.time + rand(state) * 0.8 };
    }
  }
  state.prayers = computePrayers(state);
}

// ------------------------------------------------------------------- tick

/** Harvests a field gives on a plain day. */
const FARM_HARVESTS = 3;
/** Ideas that come to anyone, just by living: most of them come from those who sit down and think (see `daily.ts`). */
const IDLE_IDEAS = 0.012;
/** However many pleasant places a village has, they lift its mood no further than this. */
const PLEASANT = 10;
/** Furs, dry wood, well-sewn clothes: two such things keep as warm as a fire does. */
const SNUG = 2;

export function step(state: GameState, dt: number, events: GameEvent[]): void {
  // Nobody is left: time itself has stopped.
  if (state.doom.fallen) return;
  state.time += dt;
  const env = climate(state);
  // What is the same for everyone during this step is worked out once: with forty settlers and thirty steps
  // a second (or two hours to catch up at once), asking the same questions for each of them adds up.
  let comfort = 0;
  if (knows(state, 'symbols')) comfort += 5;
  if (knows(state, 'art')) comfort += 5;
  comfort += Math.min(20, 2 * inventionCount(state, 'mood'));
  const fire = litFire(state);
  if (fire) comfort += 5;
  if (knows(state, 'storytelling')) comfort += 5;
  if (state.belief) comfort += 5;
  const gain = gains(state);
  comfort += Math.min(PLEASANT, gain.mood ?? 0);
  const frame: Frame = {
    env,
    gain,
    elders: state.settlers.filter((s) => s.elder),
    night: isNight(state),
    fire: !!fire,
    beds: housing(state),
    comfort,
    sewing: knows(state, 'sewing'),
    teaching: knows(state, 'apprenticeship') ? 1.35 : 1,
    stories: knows(state, 'storytelling'),
  };
  for (let i = 0; i < state.settlers.length; i++) updateSettler(state, state.settlers[i] as Settler, i, dt, events, frame);
  for (const b of state.buildings) {
    if (b.kind === 'farm' && b.progress >= 1 && b.growth < 1) {
      b.growth = Math.min(1, b.growth + ((FARM_HARVESTS * dt) / DAY_LENGTH) * (hasTool(state, 'hoe') ? 1.5 : 1) * (1 + (gain.growth ?? 0)) * env.farm);
      if (b.growth >= 1) b.sheaves = SHEAVES;
    }
  }
  // Inspiration belongs to the whole people: the home village earns it for everyone.
  if (!state.town) state.inspiration = Math.min(MAX_INSPIRATION, state.inspiration + inspirationRate(state) * dt);
  let minds = 0;
  // An elder no longer carries much, but has seen a lot: their thoughts are worth several.
  for (const s of state.settlers) minds += traitFactor(s, 'ideasIdle') * (s.elder ? ELDER_WISDOM : 1);
  addIdeas(state, IDLE_IDEAS * minds * dt, events);
  state.slow += dt;
  while (state.slow >= 1 && !state.doom.fallen) {
    state.slow -= 1;
    slowTick(state, events);
  }
}

/** Once a simulated second: everything that does not need to be smooth. */
function slowTick(state: GameState, events: GameEvent[]): void {
  const night = isNight(state);
  const env = climate(state);
  for (const tile of state.tiles) {
    const node = tile.node;
    if (!node || node.kind === 'rock') continue;
    const max = node.kind === 'bush' ? 4 : 6;
    if (node.amount >= max) continue;
    // Berries follow the seasons; trees grow back all year round, so the fire never lacks wood because of the calendar.
    node.regrow += node.kind === 'bush' ? env.bush : 1;
    if (node.regrow >= (node.kind === 'bush' ? 44 : 60)) {
      node.regrow = 0;
      node.amount++;
    }
  }
  for (const b of state.buildings) {
    if (b.kind !== 'campfire' || b.progress < 1) continue;
    if (night) b.fuel = Math.max(0, b.fuel - 1);
    if (b.fuel < 15 && state.stock.wood >= 1) {
      state.stock.wood -= 1;
      b.fuel += 50;
    }
  }
  const fire = litFire(state);
  const beds = housing(state);
  const sewn = (knows(state, 'sewing') ? 1 : 0) + ((gains(state).warm ?? 0) >= SNUG ? 1 : 0);
  state.settlers.forEach((s, i) => {
    // Fire, a roof and sewn clothes each keep warm. One is enough for a mild night, winter asks for two, a hard frost for one more.
    s.cold = night && (fire ? 1 : 0) + (i < beds ? 1 : 0) + sewn < env.warmth;
    if (s.cold && !s.say && rand(state) < 0.04) say(s, voiced(state, [['Brrr…', 'Hou…'], ['Brrr… froid !', 'Noir…'], ['Brrr…', 'J’ai froid…', 'Il fait tout noir…']]), 3);
    if (s.hunger < 12 && !s.say && rand(state) < 0.05) say(s, voiced(state, [['Mmmh…', 'Gnnn…'], ['Faim…', 'Manger ?'], ['J’ai faim…', 'Mon ventre gargouille…']]), 3);
  });
  if (needsResearch(state)) {
    const options = gameOrder(state, researchable(state));
    // With a mind of their own they are given a moment to choose, between these subjects and something nobody listed; ideas pile up meanwhile.
    const theirs = state.led && !state.away;
    state.researchWait = (state.researchWait ?? 0) + 1;
    // Once a mind has led them, nobody chooses in its place: left without an answer, they wait.
    if (!mindLed(state) && (!theirs || state.researchWait > RESEARCH_PATIENCE)) chooseResearch(state, waryChoice(state, options) as SkillId, 'game');
  }
  if (needsDirection(state)) {
    // Whoever drives the game normally answers at once; left alone (offline), they manage.
    state.questWait += 1;
    if (state.questWait > 90 && !mindLed(state)) proposeFallback(state);
  }
  if (needsBelief(state) && ++state.beliefWait > 90) beliefFallback(state);
  if (needsName(state) && ++state.nameWait > 90) nameFallback(state);
  spreadNotion(state, events);
  planBuildings(state);
  provision(state);
  growPopulation(state, events);
  // What a daughter village is worth is reckoned in the realm; ranks, history and calamities are the home village's.
  if (state.town) {
    tickTown(state, events);
    tickDreams(state, events);
    tickDaily(state, events);
    tickLife(state, events);
    tickDoom(state, events);
    state.prayers = computePrayers(state);
    return;
  }
  tickRanks(state, events);
  if (state.rank > state.run.bestRank) state.run.bestRank = state.rank;
  tickFog(state, events);
  tickDreams(state, events);
  tickDaily(state, events);
  tickLife(state, events);
  tickHistory(state, events);
  tickCiv(state);
  tickDoom(state, events);
  state.prayers = computePrayers(state);
}

/** Once a second: whoever life has just given what they longed for knows it, and so does the village. */
function tickDreams(state: GameState, events: GameEvent[]): void {
  for (const s of state.settlers) {
    // A child has all the time in the world: dreams come true for those who have waited for them.
    if (s.fulfilled || s.age < ADULT_AGE || !dreamCameTrue(state, s) || !fulfil(state, s)) continue;
    pushLog(state, 'settler', `✨ ${s.name} voit son rêve se réaliser (${DREAMS[s.dream].label.toLowerCase()}) : ${DREAMS[s.dream].goal.toLowerCase()}`, { what: 'dream', who: [s.id] });
    events.push({ type: 'sparkle', x: s.x, y: s.y });
  }
}

export function addIdeas(state: GameState, amount: number, events: GameEvent[]): void {
  // The people think as one, at the pace of the home village: visiting its daughters does not make it think faster.
  if (state.town) return;
  const gained = amount * ideaMultiplier(state);
  const id = state.research.id;
  if (!id) {
    const quest = state.quest;
    if (!quest) {
      state.ideas = Math.min(40, state.ideas + gained);
      return;
    }
    quest.progress += gained;
    if (quest.progress >= quest.cost) {
      state.quest = null;
      // Anything but an invention is not finished by thinking alone: a building is still to be built, a village to be founded.
      if (quest.kind && quest.kind !== 'invention') return achieve(state, quest, events);
      state.inventions.push({ name: quest.name, desc: quest.desc, effect: quest.effect, by: quest.by, requires: quest.requires, ...(quest.axis ? { axis: quest.axis } : {}) });
      advanceAxis(state, quest);
      const speaker = finder(state) ?? pick(state, state.settlers);
      pushLog(state, 'learn', `Ils ont inventé : ${quest.name} !`, { what: 'find', who: [speaker.id] });
      chronicle(state, 'invention', `Le peuple a inventé seul : ${quest.name}. ${quest.desc}`);
      state.minds = {};
      remember(state, speaker, `A trouvé avant tout le monde : ${quest.name}`);
      say(speaker, `${quest.name} ! C’est nous qui l’avons trouvé !`, 6);
      events.push({ type: 'invent', name: quest.name });
      events.push({ type: 'sparkle', x: speaker.x, y: speaker.y });
      for (const s of state.settlers) s.mood = Math.min(100, s.mood + 6);
    }
    return;
  }
  state.research.progress += gained;
  if (state.research.progress >= researchGoal(state)) {
    state.research = { id: null, progress: 0 };
    learn(state, id, events, false);
  }
}

// ---------------------------------------------------------------- village

function isFree(state: GameState, x: number, y: number): boolean {
  const tile = tileAt(state, x, y);
  if (!tile || tile.terrain !== 'grass' || tile.node || tile.building !== null) return false;
  // The daughter village keeps its own ground: its roofs and fields stand there.
  const hamlet = localDaughter(state)?.local;
  if (hamlet && Math.abs(x - hamlet.x) <= HAMLET_RADIUS && Math.abs(y - hamlet.y) <= HAMLET_RADIUS) return false;
  return !(x === state.camp.x && y === state.camp.y);
}

/** Nearest free tile around the camp; `grid` leaves paths between buildings. */
function findSite(state: GameState, minDist: number, grid: boolean): { x: number; y: number } | null {
  for (let r = minDist; r <= 15; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (grid && (dx % 2 !== 0 || dy % 2 !== 0)) continue;
        const x = state.camp.x + dx;
        const y = state.camp.y + dy;
        if (isFree(state, x, y)) return { x, y };
      }
    }
  }
  return null;
}

/** Ring distance from the camp, the measure `findSite` walks outwards by. */
function campRing(state: GameState, at: { x: number; y: number }): number {
  return Math.max(Math.abs(at.x - state.camp.x), Math.abs(at.y - state.camp.y));
}

/**
 * How far from the camp the built-up heart of the village reaches: the smallest ring whose plots hold
 * every roof, granary and shrine, with a few to spare. It widens as the people grow, and the fields
 * are kept beyond it.
 */
export function villageRadius(state: GameState): number {
  const built = state.buildings.length - countBuildings(state, 'farm');
  let r = 2;
  // A ring of radius r, one plot in two, holds (r + 1)² - 1 buildings around the camp.
  while (r < 12 && (r + 1) * (r + 1) - 1 < built + 4) r += 2;
  return r;
}

/** A field the village has grown around, nearest the camp first: the next roof goes up on it. */
function swallowedField(state: GameState, within: number): Building | null {
  let best: Building | null = null;
  for (const b of state.buildings) {
    if (b.kind !== 'farm' || b.progress < 1 || campRing(state, b) > within) continue;
    if (!best || campRing(state, b) < campRing(state, best)) best = b;
  }
  return best;
}

function countBuildings(state: GameState, kind: BuildingKind): number {
  let n = 0;
  for (const b of state.buildings) if (b.kind === kind) n++;
  return n;
}

/** What a hut taken down gives back is not paid twice: the brick is new, most of the timber is not. */
export const REBUILD_COST = { wood: 4, stone: BUILDINGS.house.stone };
/** How much of a hut still stands when its rebuilding starts. */
const REBUILD_LEAVES = 0.25;

/** The old hut the masons take down next, nearest the camp first; one at a time, so nobody sleeps outside for long. */
function hutToRebuild(state: GameState): Building | null {
  if (!knows(state, 'masonry') || state.buildings.some((b) => b.renewal === 'rebuild' && b.progress < 1)) return null;
  let best: Building | null = null;
  for (const b of state.buildings) {
    if (b.kind !== 'hut' || b.progress < 1) continue;
    if (!best || campRing(state, b) < campRing(state, best)) best = b;
  }
  return best;
}

/** A field left inside the village, to be sown again beyond the houses when the builders have nothing more pressing. */
function fieldToMove(state: GameState): Building | null {
  if (state.buildings.some((b) => b.renewal === 'move' && b.progress < 1)) return null;
  return swallowedField(state, villageRadius(state));
}

/** Whether the last thing they raised for something else than shelter and food was a place of every day. */
function lastWasPlace(state: GameState): boolean {
  for (let i = state.buildings.length - 1; i >= 0; i--) {
    const { kind } = state.buildings[i] as Building;
    if (kind === 'monument') return false;
    if (isWorkshop(kind)) return true;
  }
  return false;
}

/** What the village wants to build next, most urgent first; `rebuild` and `move` redo what already stands. */
function nextWanted(state: GameState): BuildingKind | 'rebuild' | 'move' | null {
  if (state.town?.plan) return hamletWants(state)?.kind ?? null;
  const pop = state.settlers.length;
  if (knows(state, 'fire') && countBuildings(state, 'campfire') === 0) return 'campfire';
  const planned = housing(state, true);
  const dwelling: BuildingKind = knows(state, 'masonry') ? 'house' : 'hut';
  if (knows(state, 'shelter') && planned < pop) return dwelling;
  if (knows(state, 'ritual') && countBuildings(state, 'shrine') === 0) return 'shrine';
  if (knows(state, 'farming') && countBuildings(state, 'farm') < Math.ceil(pop / 2) + 1) return 'farm';
  if (knows(state, 'storage') && countBuildings(state, 'granary') < 1 + Math.floor(pop / 10)) return 'granary';
  // The old huts are redone in brick once nobody lacks a roof, a field or a granary.
  if (hutToRebuild(state)) return 'rebuild';
  // A bed to spare first: without one nobody can join them. Then the places of every day and what they decided to build for themselves take turns.
  const cramped = knows(state, 'shelter') && planned < Math.min(MAX_POP, pop + 1);
  const place = cramped ? null : nextPlace(state, (kind) => !WORKSHOPS[kind].shore || !!shoreSite(state));
  if (state.works.length && (!place || lastWasPlace(state))) return 'monument';
  if (place) return place;
  // A settlement of higher rank keeps building roofs: each one then stands for many more people than it shows.
  const extra = extraBeds(state.rank);
  if (knows(state, 'shelter') && planned < Math.min(MAX_POP, pop + 2) + extra) return dwelling;
  if (fieldToMove(state)) return 'move';
  return null;
}

export function planBuildings(state: GameState): void {
  state.plan = { wood: 0, stone: 0 };
  if (state.buildings.filter((b) => b.progress < 1).length >= 2) return;
  const wanted = nextWanted(state);
  if (!wanted) return;
  if (wanted === 'rebuild') {
    if (state.stock.wood < REBUILD_COST.wood || state.stock.stone < REBUILD_COST.stone) {
      state.plan = { ...REBUILD_COST };
      return;
    }
    const hut = hutToRebuild(state) as Building;
    state.stock.wood -= REBUILD_COST.wood;
    state.stock.stone -= REBUILD_COST.stone;
    hut.kind = 'house';
    hut.progress = REBUILD_LEAVES;
    hut.renewal = 'rebuild';
    return;
  }
  const kind: BuildingKind = wanted === 'move' ? 'farm' : wanted;
  const work = kind === 'monument' ? state.works[0] : undefined;
  const cost = work ? monumentCost(state, work.shape) : BUILDINGS[kind];
  if (state.stock.wood < cost.wood || state.stock.stone < cost.stone) {
    state.plan = { wood: cost.wood, stone: cost.stone };
    return;
  }
  // Fields are laid out beyond the houses, so they move further out as the village grows.
  const radius = villageRadius(state);
  const shore = isWorkshop(kind) && !!WORKSHOPS[kind].shore;
  const site =
    hamletWants(state)?.at ??
    (shore
      ? shoreSite(state)
      : kind === 'campfire'
      ? findSite(state, 1, false)
      : kind === 'farm'
        ? findSite(state, radius + 2, true)
        : ((work && monumentSite(state, work.shape)) ?? findSite(state, work ? 3 : 2, true)));
  // A village that has grown around an old field builds on it; the field is sown again further out.
  const field = kind === 'campfire' || kind === 'farm' || work || shore || state.town?.plan ? null : swallowedField(state, Math.min(radius, site ? campRing(state, site) - 1 : radius));
  if (kind === state.wish && (field || site)) delete state.wish;
  if (field) {
    state.stock.wood -= cost.wood;
    state.stock.stone -= cost.stone;
    field.kind = kind;
    field.progress = 0;
    field.growth = 0;
    field.renewal = 'rebuild';
    return;
  }
  if (!site) return;
  state.stock.wood -= cost.wood;
  state.stock.stone -= cost.stone;
  const building: Building = { id: state.nextId++, kind, x: site.x, y: site.y, progress: 0, fuel: 0, growth: 0 };
  if (work) {
    building.monument = work;
    state.works.shift();
  }
  if (wanted === 'move') {
    building.renewal = 'move';
    building.replaces = (fieldToMove(state) as Building).id;
  }
  state.buildings.push(building);
  (state.tiles[idx(state, site.x, site.y)] as Tile).building = building.id;
}

/**
 * Seconds between two newcomers when nothing is lacking: nine minutes for a handful of people, a
 * quarter of an hour for a village of twenty. Slow enough for each one to be known before the next.
 */
const newcomerTime = (pop: number): number => 480 + 24 * pop;
/** Children a couple has at a time: families stay small enough to be told apart. */
const FAMILY_SIZE = 3;
/** A child is no longer a baby before the next one comes. */
const BABY_SPACING = 1.5 * DAY_LENGTH;
/** How often a stranger comes rather than a child, when both could. */
const STRANGERS = 0.25;

/**
 * The people grow one face at a time: a child born to two who share their
 * life, or a stranger who saw the smoke and asks to stay. Without the latter a
 * people born of one couple would be a single family of brothers and sisters.
 */
function growPopulation(state: GameState, events: GameEvent[]): void {
  const pop = state.settlers.length;
  if (pop >= visibleMost(state) || pop >= housing(state) || state.stock.food < pop * 5 || averageMood(state) < 50) return;
  if (growthBlock(state)) return;
  state.growth = Math.min(1, state.growth + 1 / newcomerTime(pop));
  if (state.growth < 1) return;
  const couples = readyCouples(state, FAMILY_SIZE, BABY_SPACING);
  // Strangers come by daylight, once a fire can be seen from afar and there is more than one hearth to welcome them.
  const welcome = !!litFire(state) && !isNight(state) && (couples.length === 0 ? pop >= 3 || bondedOut(state) : pop >= 4);
  const came = couples.length && !(welcome && rand(state) < STRANGERS) ? birth(state, pick(state, couples), events) : welcome && (state.town ? newcomer(state, events) : arrival(state, events));
  if (!came) return;
  state.growth = 0;
  // A settlement that is full for its rank does not grow by a birth on screen: the newborn is one of the crowd who now has a face.
  if (!state.town && state.crowd >= 1 && population(state) > popCap(state)) state.crowd -= 1;
}

/** Those who are there will never found a family among themselves: someone has to come from elsewhere. */
function bondedOut(state: GameState): boolean {
  return !state.settlers.some((a) => a.partner !== null || state.settlers.some((b) => mayLove(state, a, b)));
}

export function birth(state: GameState, parents: [Settler, Settler], events: GameEvent[]): boolean {
  const [a, b] = parents;
  const homes = state.buildings.filter((x) => BUILDINGS[x.kind].housing > 0 && x.progress >= 1);
  const home = homes.length ? pick(state, homes) : state.camp;
  const baby = spawnSettler(state, home.x, home.y, 0, parents);
  baby.hunger = 80;
  baby.mood = 85;
  for (const p of parents) milestone(state, p, `La naissance ${of(baby.name)}, son enfant`);
  for (const o of childrenOf(state, a)) if (o !== baby) remember(state, o, `La naissance ${of(baby.name)}, de sa fratrie`);
  baby.diary.push({ time: state.time, text: `Ouvre les yeux, dans les bras ${of(a.name)} et ${of(b.name)}`, big: true });
  pushLog(state, 'birth', `${baby.name} est né·e, enfant ${of(a.name)} et ${of(b.name)} ! La famille compte ${state.settlers.length} membres.`, { what: 'birth', who: [baby.id, a.id, b.id] });
  say(baby, 'Areuh ?', 4);
  events.push({ type: 'birth', name: baby.name });
  events.push({ type: 'heart', x: baby.x, y: baby.y });
  for (const s of state.settlers) s.mood = Math.min(100, s.mood + 8);
  celebrate(state, `la naissance ${of(baby.name)}`);
  return true;
}

/** Someone comes up from the shore, alone, and is made welcome. False when no shore can be reached. */
function arrival(state: GameState, events: GameEvent[]): boolean {
  const shores: number[] = [];
  const way = findPath(state, state.camp.x, state.camp.y, (x, y, tile) => {
    if (tile.building === null && !tile.node && isShore(state, x, y) && Math.hypot(x - state.camp.x, y - state.camp.y) > 6) shores.push(idx(state, x, y));
    return shores.length >= 8;
  });
  if (!way && !shores.length) return false;
  const from = pick(state, shores);
  const x = from % state.w;
  const s = spawnSettler(state, x, (from - x) / state.w, ADULT_AGE + rand(state) * 8 * DAY_LENGTH);
  s.hunger = 45;
  s.path = pathTo(state, s.x, s.y, state.camp.x, state.camp.y) ?? [];
  s.task = { kind: 'wander' };
  const trait = TRAITS[s.trait];
  milestone(state, s, 'Est arrivé·e par la mer, en suivant une fumée');
  pushLog(state, 'birth', `👣 Quelqu’un remonte de la plage : ${s.name}, ${trait.label.toLowerCase()}. On lui fait une place près du feu : ${state.settlers.length} membres.`, { what: 'arrival', who: [s.id] });
  say(s, voiced(state, [['Hou… hou ?', '*tend ses mains vides*'], ['Ami. Fatigue. Feu ?'], ['J’ai vu votre fumée, de très loin. Je peux rester un peu ?', 'Est-ce que… il y aurait de la place pour quelqu’un ?']]), 6);
  events.push({ type: 'arrival', name: s.name });
  for (const o of state.settlers) if (o !== s) o.mood = Math.min(100, o.mood + 4);
  celebrate(state, `l’arrivée ${of(s.name)}`);
  return true;
}

/** Roughly what the village eats in a winter, when next to nothing can be gathered. */
export function winterNeed(state: GameState): number {
  const perMeal = knows(state, 'cooking') ? 55 : 35;
  return Math.ceil((state.settlers.length * HUNGER_RATE * SEASONS.winter.appetite * SEASON_LENGTH) / perMeal);
}

/** How many days their store would feed them, with the appetite of the season. */
export function foodDays(state: GameState): number {
  const perMeal = knows(state, 'cooking') ? 55 : 35;
  const perDay = (state.settlers.length * HUNGER_RATE * climate(state).appetite * DAY_LENGTH) / perMeal;
  return perDay > 0 ? state.stock.food / perDay : Infinity;
}

/**
 * Each stage of growth needs a knowledge they do not have yet: this is
 * where a thriving village stops, and prays for what the creator can teach sooner.
 */
export function growthBlock(state: GameState): Prayer | null {
  const pop = state.settlers.length;
  const hint = (id: SkillId, ready: string): string => {
    const missing = missingFor(state, SKILLS[id].requires);
    return missing.length ? `Il leur manque d’abord : ${missing.map((m) => skillName(state, m)).join(', ')}.` : ready;
  };
  if (pop >= 4 && !knows(state, 'fire')) {
    return {
      id: 'grow_fire',
      text: 'Nous n’osons pas agrandir la famille : les nuits sont trop froides pour des petits.',
      hint: hint('fire', 'Apprends-leur le feu.'),
    };
  }
  if (pop >= 10 && !knows(state, 'farming')) {
    return {
      id: 'grow_farming',
      text: 'Les buissons ne suffiront jamais à nourrir plus de monde…',
      hint: hint('farming', 'Apprends-leur l’agriculture.'),
    };
  }
  return null;
}

export function computePrayers(state: GameState): Prayer[] {
  const prayers: Prayer[] = [];
  const env = climate(state);
  const names = (ids: SkillId[]): string => ids.map((id) => skillName(state, id)).join(', ');
  if (!knows(state, 'forage')) {
    prayers.push({ id: 'hungry', text: 'Nous avons faim… comment se nourrir ?', hint: 'Apprends-leur la cueillette.' });
  } else if (state.stock.food < 1 && state.settlers.some((s) => s.hunger < 25)) {
    prayers.push({
      id: 'starving',
      text: 'Il n’y a plus rien à manger…',
      hint: 'Offre-leur une manne, ou une nouvelle façon de se nourrir.',
    });
  }
  const livedANight = state.time > DAY_LENGTH * NIGHT_START;
  if (!knows(state, 'fire') && livedANight) {
    prayers.push({
      id: 'cold',
      text: 'Il fait si froid et si noir, la nuit…',
      hint: missingFor(state, SKILLS.fire.requires).length
        ? `Avant le feu, il leur manque : ${names(missingFor(state, SKILLS.fire.requires))}.`
        : 'Apprends-leur le feu.',
    });
  } else if (knows(state, 'fire') && isNight(state) && state.settlers.some((s) => s.cold)) {
    if (!litFire(state)) {
      prayers.push({ id: 'fire_out', text: 'Le feu s’est éteint…', hint: 'Ils manquent de bois pour l’entretenir.' });
    } else {
      // The fire burns and they still shiver: winter asks for more than a fire.
      let hint = 'Le plus dur passera : un câlin réchauffe en attendant.';
      if (!knows(state, 'shelter')) {
        hint = missingFor(state, SKILLS.shelter.requires).length ? `Avant les abris, il leur manque : ${names(missingFor(state, SKILLS.shelter.requires))}.` : 'Apprends-leur à bâtir des abris.';
      } else if (housing(state) < state.settlers.length) {
        hint = 'Il manque des toits : ils en bâtissent dès qu’ils ont le bois et la pierre.';
      } else if (!knows(state, 'sewing')) {
        hint = missingFor(state, SKILLS.sewing.requires).length ? `Des habits cousus les garderaient au chaud. Il leur manque d’abord : ${names(missingFor(state, SKILLS.sewing.requires))}.` : 'Des habits cousus les garderaient au chaud : apprends-leur la couture.';
      }
      prayers.push({ id: 'winter_cold', text: 'Même près du feu, la nuit nous glace…', hint });
    }
  }
  const event = happeningPrayer(state);
  if (event) prayers.push(event);
  prayers.unshift(...doomPrayers(state));
  // Autumn is when a thin store starts to worry them: the creator still has time to help.
  const need = winterNeed(state);
  if (env.season === 'autumn' && seasonProgress(state) > 0.3 && knows(state, 'forage') && state.stock.food < need * 0.9) {
    const keep = (['pottery', 'storage', 'tally', 'tokens'] as const).find((id) => skillStatus(state, id) === 'available');
    let hint = 'Une manne avant les neiges les rassurerait.';
    if (stockCap(state) < need) {
      hint = keep
        ? `Ils n’ont pas la place de garder de quoi passer l’hiver. Ils sont prêts à recevoir : ${skillName(state, keep)}.`
        : 'Ils n’ont pas la place de garder de quoi passer l’hiver : une manne, au cœur du froid, les aidera.';
    }
    prayers.push({ id: 'winter_soon', text: 'L’hiver approche et nos réserves sont bien maigres…', hint });
  }
  const block = growthBlock(state);
  if (block && state.settlers.length < housing(state)) prayers.push(block);
  // Where to go next and what to become is asked by the home village.
  if (state.town) return prayers;
  const rank = rankPrayer(state);
  if (rank) prayers.push(rank);
  for (const p of pioneerPrayers(state)) prayers.push(p);
  return prayers;
}

// ---------------------------------------------------------------- settlers

/** What a step knows before looking at anyone in particular. */
interface Frame {
  env: Climate;
  /** What their places and tools make easier. */
  gain: Gain;
  elders: readonly Settler[];
  night: boolean;
  fire: boolean;
  /** Beds under a finished roof. */
  beds: number;
  /** The part of the mood target that the whole village shares. */
  comfort: number;
  sewing: boolean;
  /** How much faster children grow up when masters take apprentices. */
  teaching: number;
  stories: boolean;
}

/** The last beam is up: the building is what it was meant to be, and what it replaces goes. */
export function completeBuilding(state: GameState, b: Building): void {
  b.progress = 1;
  if (b.kind === 'hut' && knows(state, 'masonry')) b.kind = 'house';
  if (b.kind === 'campfire') b.fuel = 60;
  delete b.renewal;
  if (isWorkshop(b.kind)) {
    b.since ??= state.time;
    appoint(state);
  }
  if (b.replaces === undefined) return;
  // The new field is ready: the old one, in the middle of the houses, is given back to the grass.
  const old = state.buildings.find((x) => x.id === b.replaces);
  if (old && old.kind === 'farm') {
    state.buildings.splice(state.buildings.indexOf(old), 1);
    const tile = tileAt(state, old.x, old.y);
    if (tile && tile.building === old.id) tile.building = null;
  }
  delete b.replaces;
}

function updateSettler(state: GameState, s: Settler, index: number, dt: number, events: GameEvent[], frame: Frame): void {
  const { env, night } = frame;
  // Taught by the best, children grow into their work sooner; an elder's stories help too.
  let growing = 1;
  if (s.age < ADULT_AGE) {
    growing = frame.teaching;
    if (frame.elders.some((e) => Math.hypot(e.x - s.x, e.y - s.y) < ELDER_EARSHOT)) growing *= ELDER_TEACHING;
  }
  const wasChild = s.age < ADULT_AGE;
  s.age += dt * growing;
  if (wasChild && s.age >= ADULT_AGE) comeOfAge(state, s);
  if (s.petCooldown > 0) s.petCooldown = Math.max(0, s.petCooldown - dt);
  if (s.say && (s.say.ttl -= dt) <= 0) s.say = null;
  s.hunger = Math.max(0, s.hunger - HUNGER_RATE * env.appetite * dt);

  let target = 65;
  const hardship = traitFactor(s, 'hardship');
  if (s.hunger < 25) target -= 25 * hardship;
  if (s.hunger <= 0) target -= 15 * hardship;
  if (s.cold) target -= (frame.sewing ? 5 : 20) * hardship;
  target += frame.comfort;
  if (index < frame.beds) target += 10;
  target = Math.max(0, Math.min(100, target));
  // The weather of the heart comes on top of their comfort, so that even a thriving village feels a winter or a farewell.
  target += env.mood;
  if (s.sick > 0) target -= 10 * hardship;
  if (state.mourning > 0) target -= MOURNING_MOOD;
  target = Math.max(0, Math.min(100, target));
  s.mood += (target - s.mood) * Math.min(1, 0.05 * dt);

  const task = s.task;
  switch (task.kind) {
    case 'idle':
      if (state.time >= task.until) chooseTask(state, s);
      break;

    case 'life':
      live(state, s, dt, events);
      break;

    case 'wander':
      if (night) return retire(state, s);
      if (walk(state, s, dt)) {
        const friend = state.settlers.find((o) => o !== s && Math.hypot(o.x - s.x, o.y - s.y) < 1.6);
        if (friend && rand(state) < 0.35) {
          s.mood = Math.min(100, s.mood + 3 * traitFactor(friend, 'cheer'));
          friend.mood = Math.min(100, friend.mood + 3 * traitFactor(s, 'cheer'));
          events.push({ type: 'heart', x: (s.x + friend.x) / 2, y: (s.y + friend.y) / 2 });
        }
        s.task = { kind: 'idle', until: state.time + 1 + rand(state) * 2.5 };
      }
      break;

    case 'gather':
      if (task.phase === 'go') {
        if (night) return retire(state, s);
        if (!walk(state, s, dt)) break;
        if (!sourceReady(state, task.source, task.tx, task.ty)) {
          s.task = { kind: 'idle', until: state.time + 0.3 };
          break;
        }
        task.phase = 'work';
        task.timer = workTime(state, task.source) / (workFactor(s, SOURCE_WORK[task.source]) * (s.elder ? ELDER_PACE : 1));
      } else if (task.phase === 'work') {
        task.timer -= dt;
        if (task.timer > 0) break;
        const n = harvest(state, task.source, task.tx, task.ty);
        if (n <= 0) {
          s.task = { kind: 'idle', until: state.time + 0.3 };
          break;
        }
        s.carrying = { res: task.res, n };
        s.path = pathTo(state, s.x, s.y, state.camp.x, state.camp.y) ?? [];
        task.phase = 'return';
      } else if (walk(state, s, dt * (1 + (frame.gain.walk ?? 0)))) {
        if (s.carrying) {
          const res = s.carrying.res;
          store(state, res, s.carrying.n);
          s.carrying = null;
          addIdeas(state, TRIP_IDEAS * traitFactor(s, 'ideasWork'), events);
          practise(state, s, SOURCE_WORK[task.source]);
        }
        s.task = { kind: 'idle', until: state.time + 0.2 + rand(state) * 0.4 };
      }
      break;

    case 'build': {
      const b = state.buildings.find((x) => x.id === task.buildingId);
      if (!b || b.progress >= 1) {
        s.task = { kind: 'idle', until: state.time + 0.2 };
        break;
      }
      if (task.phase === 'go') {
        if (night) return retire(state, s);
        if (walk(state, s, dt)) task.phase = 'work';
        break;
      }
      b.progress += (dt / BUILDINGS[b.kind].time) * workSpeed(state, frame.gain) * (1 + (frame.gain.build ?? 0)) * workFactor(s, 'build') * (s.elder ? ELDER_PACE : 1);
      // A building is long: every few seconds on the site count as one piece of work, like a trip to the bushes.
      practise(state, s, 'build', dt / BUILD_SHIFT);
      if (b.progress >= 1) {
        const renewal = b.renewal;
        completeBuilding(state, b);
        if (b.damaged) {
          delete b.damaged;
          pushLog(state, 'build', `Réparation terminée (${BUILDINGS[b.kind].name}) : c’est de nouveau debout, plus solide qu’avant.`);
        } else if (renewal === 'move') {
          logOnce(state, 'build', 'Le champ a été déplacé : on le cultive maintenant au-delà des maisons.');
        } else if (renewal === 'rebuild') {
          pushLog(state, 'build', `Reconstruction terminée : à la place de l’ancien, un nouveau bâtiment (${BUILDINGS[b.kind].name}).`, { what: 'build', who: [s.id] });
        } else if (b.monument) {
          inaugurate(state, b, s);
        } else if (isWorkshop(b.kind)) {
          openPlace(state, b, s);
        } else {
          pushLog(state, 'build', `Un nouveau bâtiment : ${BUILDINGS[b.kind].name}.`, { what: 'build', who: [s.id] });
        }
        say(s, voiced(state, [['Oh !', 'Ha !'], ['Fini !', 'Beau !'], ['Et voilà !', 'C’est joli, non ?', 'Fini !']]), 3);
        events.push({ type: 'built', kind: b.kind });
        events.push({ type: 'sparkle', x: b.x, y: b.y });
        addIdeas(state, 3 * traitFactor(s, 'ideasWork'), events);
        s.task = { kind: 'idle', until: state.time + 0.5 };
      }
      break;
    }

    case 'eat':
      if (task.phase === 'go') {
        if (!walk(state, s, dt)) break;
        task.phase = 'eat';
        task.timer = 0;
      }
      task.timer -= dt;
      if (task.timer > 0) break;
      if (peckish(state, s) && state.stock.food >= 1) {
        state.stock.food -= 1;
        s.hunger = Math.min(100, s.hunger + mealSize(state));
        task.timer = 3.5;
      } else {
        s.task = { kind: 'idle', until: state.time + 0.2 };
      }
      break;

    case 'sleep':
      if (task.phase === 'go') {
        if (walk(state, s, dt)) task.phase = 'sleep';
        break;
      }
      if (!night) {
        s.task = { kind: 'idle', until: state.time + rand(state) * 2 };
      } else if (frame.stories && frame.fire) {
        addIdeas(state, 0.05 * dt, events);
      }
      break;
  }
}

/** What a trip teaches whoever makes it. */
const TRIP_IDEAS = 0.5;
const mealSize = (state: GameState): number => (knows(state, 'cooking') && litFire(state) ? 55 : 35) * (1 + (gains(state).meal ?? 0));
/** Room for another serving, without wasting most of it. */
const peckish = (state: GameState, s: Settler): boolean => s.hunger <= 100 - mealSize(state) * 0.75;

const BUILD_SHIFT = 18;
/** How much a village in mourning is weighed down, for as long as it mourns. */
const MOURNING_MOOD = 10;
/** Elders work and walk more slowly, and a cold takes the spring out of anyone's step. */
const ELDER_PACE = 0.8;
const ELDER_WALK = 0.75;
const SICK_WALK = 0.7;

/** Counts a piece of finished work; the day it makes someone's craft, the village hears about it. */
function practise(state: GameState, s: Settler, kind: Exclude<WorkKind, 'shrine'>, amount = 1): void {
  if (!countWork(s, kind, amount, state.settlers)) return;
  const craft = CRAFTS[kind];
  pushLog(state, 'story', `${s.name} a trouvé sa place : ${craft.emoji} ${craft.title}. ${craft.desc}`, { what: 'trade', who: [s.id] });
}

export function walk(state: GameState, s: Settler, dt: number): boolean {
  let budget = WALK_SPEED * dt * (s.hunger <= 0 ? 0.55 : 1) * (s.age < ADULT_AGE ? 0.8 : 1) * (s.elder ? ELDER_WALK : 1) * (s.sick > 0 ? SICK_WALK : 1);
  while (s.path.length && budget > 0) {
    const next = s.path[0] as number;
    const tx = next % state.w;
    const ty = (next - tx) / state.w;
    const dx = tx - s.x;
    const dy = ty - s.y;
    const d = Math.hypot(dx, dy);
    // On screen, +x goes right and +y goes left.
    if (dx - dy > 0.01) s.facing = 1;
    else if (dx - dy < -0.01) s.facing = -1;
    if (d <= budget) {
      s.x = tx;
      s.y = ty;
      s.path.shift();
      budget -= d;
    } else {
      s.x += (dx / d) * budget;
      s.y += (dy / d) * budget;
      budget = 0;
    }
  }
  return s.path.length === 0;
}

/** Trips it takes to bring in a field. */
export const SHEAVES = 3;

const workSpeed = (state: GameState, gain: Gain): number =>
  (knows(state, 'stone_tools') ? 1.5 : 1) * (1 + 0.1 * inventionCount(state, 'work')) * (1 + (gain.work ?? 0));

function workTime(state: GameState, source: GatherSource): number {
  const base: Record<GatherSource, number> = { bush: 15, tree: 15, rock: 18, farm: 16, fish: 28 };
  const t = source === 'tree' && knows(state, 'chop') ? 24 : base[source];
  return t / workSpeed(state, gains(state));
}

function sourceReady(state: GameState, source: GatherSource, x: number, y: number): boolean {
  const tile = tileAt(state, x, y);
  if (!tile) return false;
  switch (source) {
    case 'bush':
      return tile.node?.kind === 'bush' && tile.node.amount > 0;
    case 'tree':
      return tile.node?.kind === 'tree' && tile.node.amount >= 3;
    case 'rock':
      return tile.node?.kind === 'rock';
    case 'fish':
      return isShore(state, x, y);
    case 'farm': {
      const b = state.buildings.find((f) => f.id === tile.building);
      return !!b && b.kind === 'farm' && b.progress >= 1 && b.growth >= 1;
    }
  }
}

/** What makes each kind of trip bring back a little more. */
const YIELD = { bush: 'forage', tree: 'wood', rock: 'stone', fish: 'fish', farm: 'harvest' } as const satisfies Record<GatherSource, keyof Gain>;

/** Takes the goods out of the world and returns how many units the settler carries. */
function harvest(state: GameState, source: GatherSource, x: number, y: number): number {
  if (!sourceReady(state, source, x, y)) return 0;
  const tile = tileAt(state, x, y) as Tile;
  let n = 0;
  switch (source) {
    case 'bush': {
      const node = tile.node!;
      const taken = Math.min(node.amount, 2);
      node.amount -= taken;
      n = taken * (hasTool(state, 'basket') ? 2 : 1);
      break;
    }
    case 'tree':
      if (knows(state, 'chop')) {
        tile.node!.amount -= 3;
        n = hasTool(state, 'axe') ? 5 : 3;
      } else {
        n = 1;
      }
      break;
    case 'rock':
      n = 2;
      break;
    case 'fish':
      n = 3 * climate(state).fish;
      break;
    case 'farm': {
      const b = state.buildings.find((f) => f.id === tile.building)!;
      // A ripe field is brought in armful by armful, and lies bare once the last one is gone.
      b.sheaves = (b.sheaves ?? 1) - 1;
      if (b.sheaves <= 0) {
        b.growth = 0;
        delete b.sheaves;
      }
      n = ((hasTool(state, 'hoe') ? 9 : 6) / SHEAVES) * (knows(state, 'husbandry') ? 1.5 : 1) * climate(state).harvest;
      break;
    }
  }
  const food = source === 'bush' || source === 'farm' || source === 'fish';
  n *= 1 + 0.1 * inventionCount(state, food ? 'food' : 'carry');
  if (knows(state, 'wheel')) n *= 2;
  const more = gains(state)[YIELD[source]];
  if (more) {
    // A little more on average: most trips bring back what they always did, some of them one more.
    n *= 1 + more;
    if (n >= 1) return Math.floor(n + rand(state));
  }
  // Less than one unit: some trips bring one back, the others nothing. On average, nothing is lost.
  if (n < 1) return rand(state) < n ? 1 : 0;
  return Math.round(n);
}

function chooseTask(state: GameState, s: Settler): void {
  if (isNight(state) && s.hunger >= 15) return retire(state, s);
  // When the stores allow it, they eat together, at noon and before the evening; in hard times, only when hunger bites.
  if (state.stock.food >= 1 && (s.hunger < 40 || (mealtime(state) && peckish(state, s) && state.stock.food >= state.settlers.length * 2))) {
    s.path = pathTo(state, s.x, s.y, state.camp.x, state.camp.y) ?? [];
    s.task = { kind: 'eat', phase: 'go', timer: 0 };
    return;
  }
  if (isNight(state)) return retire(state, s);
  if (s.sick > 0) return rest(state, s);
  if (s.age < ADULT_AGE) {
    if (rand(state) >= 0.85 || !pastime(state, s)) startWander(state, s);
    return;
  }
  // Elders leave sites, logs and stones to younger arms, unless there are too few of those.
  const retired = s.elder && !eldersHelp(state);
  if (spendTime(state, s, retired ? 0 : urgency(state))) return;

  for (const b of state.buildings) {
    if (b.progress >= 1 || retired) continue;
    const builders = state.settlers.filter((o) => o.task.kind === 'build' && o.task.buildingId === b.id).length;
    // Two are enough on a site, but whoever lives for building is never turned away.
    if (builders >= (s.craft === 'build' ? 3 : 2)) continue;
    const path = pathTo(state, s.x, s.y, b.x, b.y);
    if (!path) continue;
    s.path = path;
    s.task = { kind: 'build', buildingId: b.id, phase: 'go' };
    return;
  }

  const cap = stockCap(state);
  const pop = state.settlers.length;
  const want = (res: ResourceKind, goal: number, weight: number): number => {
    const g = Math.min(cap, goal);
    return g <= 0 ? 0 : Math.max(0, (g - state.stock[res]) / g) * weight;
  };
  const usesStone = knows(state, 'storage') || knows(state, 'masonry');
  const options: Array<{ res: ResourceKind; desire: number }> = [
    // Before and during winter they try to keep more in store, as far as they have room for it.
    { res: 'food', desire: want('food', (pop * 8 + 6) * SEASONS[climate(state).season].hoard, 1.2) + (s.hunger < 40 ? 1 : 0) },
    { res: 'wood', desire: want('wood', 8 + state.plan.wood, 1) },
    { res: 'stone', desire: want('stone', (usesStone ? 6 : 4) + state.plan.stone, 0.8) },
  ];
  if (retired) {
    // A basket of berries now and then is no heavy work; the rest of the day is for strolling and stories.
    if ((options[0] as { desire: number }).desire >= 0.05 && rand(state) < 0.4 && startGather(state, s, 'food')) return;
    return startWander(state, s);
  }
  // A craft is a leaning, not an order: it tips the balance when several things are needed.
  const leaning = s.craft ? CRAFTS[s.craft].res : null;
  for (const o of options) o.desire *= (0.85 + rand(state) * 0.3) * (o.res === leaning ? CRAFT_LEANING : 1);
  options.sort((a, b) => b.desire - a.desire);
  // Whoever dreams of horizons goes and looks now and then, work or no work.
  if (!state.mapped && s.dream === 'explorer' && rand(state) < 0.3 && startExplore(state, s)) return;
  let lacking = false;
  for (const o of options) {
    if (o.desire < 0.05) break;
    if (startGather(state, s, o.res)) return;
    lacking = true;
  }
  // Something is needed and nowhere to be found in what they know: someone goes and looks. The curious need no reason.
  if (!state.mapped && (lacking || (wanderlust(s) && rand(state) < 0.5)) && startExplore(state, s)) return;
  // Nothing presses: there is always some small thing to see to, or an hour to oneself.
  if (rand(state) < 0.55 ? tend(state, s) : pastime(state, s)) return;
  startWander(state, s);
}

/** How badly the village lacks hands, from 0 (nothing presses) to 1: what decides whether one may sit down for a while. */
function urgency(state: GameState): number {
  const pop = state.settlers.length;
  const { food, wood } = state.stock;
  let need = 1 - food / (pop * 5);
  if (climate(state).season === 'autumn' && food < Math.min(stockCap(state), winterNeed(state)) * 0.9) need = Math.max(need, 0.6);
  if (knows(state, 'gather_wood')) need = Math.max(need, 0.8 * (1 - wood / 6));
  if (state.plan.wood > wood || state.plan.stone > state.stock.stone || state.buildings.some((b) => b.progress < 1)) need = Math.max(need, 0.4);
  return knows(state, 'forage') ? need : 0;
}

/** Night has fallen: a while by the fire if there is one, then to bed. */
function retire(state: GameState, s: Settler): void {
  if (!turnIn(state, s)) startSleep(state, s);
}

const CRAFT_LEANING = 1.6;
/** How far someone walks to the kind of place their craft prefers before settling for whatever is nearest. */
const CRAFT_REACH = 14;
const LIKINGS: readonly GatherSource[] = ['farm', 'bush', 'fish'];

function startGather(state: GameState, s: Settler, res: ResourceKind): boolean {
  const env = climate(state);
  // In winter the bushes are bare and no line is cast through the ice. Knowing it beforehand also spares
  // a search of the whole island each time someone wonders what to eat.
  const canForage = knows(state, 'forage') && !(env.season === 'winter' && env.bush <= 0);
  const canFarm = knows(state, 'farming') && state.buildings.some((b) => b.kind === 'farm' && b.progress >= 1 && b.growth >= 1);
  const canFish = knows(state, 'fishing') && env.fish > 0;
  const chopping = knows(state, 'chop');
  if (res === 'food' && !canForage && !canFarm && !canFish) return false;
  if (res === 'wood' && !knows(state, 'gather_wood')) return false;
  if (res === 'stone' && !knows(state, 'gather_stone')) return false;

  // Two settlers should not walk to the same last berries.
  const taken = new Set<number>();
  for (const o of state.settlers) {
    if (o !== s && o.task.kind === 'gather' && o.task.phase !== 'return') taken.add(idx(state, o.task.tx, o.task.ty));
  }
  let source: GatherSource = 'bush';
  // `only` narrows food to one kind of place: where this settler's craft is practised.
  const search = (only: GatherSource | null): number[] | null =>
    findPath(state, s.x, s.y, (x, y, tile) => {
      // What nobody has seen cannot be gone to.
      if (!state.seen[y * state.w + x]) return false;
      const exclusive = taken.has(idx(state, x, y));
      if (res === 'food') {
        const open = (kind: GatherSource): boolean => !exclusive && (only === null || only === kind);
        if (canForage && open('bush') && tile.node?.kind === 'bush' && tile.node.amount > 0) return (source = 'bush'), true;
        if (canFarm && open('farm') && tile.building !== null && sourceReady(state, 'farm', x, y)) return (source = 'farm'), true;
        if (canFish && open('fish') && !tile.node && tile.building === null && isShore(state, x, y)) return (source = 'fish'), true;
        return false;
      }
      if (res === 'wood') {
        if (tile.node?.kind !== 'tree' || tile.node.amount < 3 || (chopping && exclusive)) return false;
        return (source = 'tree'), true;
      }
      return tile.node?.kind === 'rock' ? ((source = 'rock'), true) : false;
    });
  const craft = s.craft ? CRAFTS[s.craft] : null;
  let path: number[] | null = null;
  // Before they have a craft, everyone has a liking of their own: the bushes, the shore or the fields.
  const liking = craft ? (craft.res === 'food' ? craft.source : null) : LIKINGS[s.id % LIKINGS.length]!;
  if (res === 'food' && liking) {
    path = search(liking);
    if (path && path.length > CRAFT_REACH) path = null;
  }
  path ??= search(null);
  if (!path) return false;
  const last = path.length ? (path[path.length - 1] as number) : idx(state, Math.round(s.x), Math.round(s.y));
  const tx = last % state.w;
  s.path = path;
  s.task = { kind: 'gather', res, source, tx, ty: (last - tx) / state.w, phase: 'go', timer: 0 };
  return true;
}

function startWander(state: GameState, s: Settler): void {
  const x = state.camp.x + randInt(state, 9) - 4;
  const y = state.camp.y + randInt(state, 9) - 4;
  const tile = tileAt(state, x, y);
  const path = tile && walkable(tile) ? pathTo(state, s.x, s.y, x, y) : null;
  if (path && path.length) {
    s.path = path;
    s.task = { kind: 'wander' };
  } else {
    s.task = { kind: 'idle', until: state.time + 1 + rand(state) };
  }
}

/** Someone with a cold does not work: they stay near the fire (or the camp) until it has passed. */
function rest(state: GameState, s: Settler): void {
  const spot = litFire(state) ?? state.camp;
  if (Math.hypot(s.x - spot.x, s.y - spot.y) > 2.5) {
    const path = pathTo(state, s.x, s.y, spot.x, spot.y);
    if (path && path.length > 1) {
      // Next to the fire, not in it.
      path.pop();
      s.path = path;
      s.task = { kind: 'wander' };
      return;
    }
  }
  s.task = { kind: 'idle', until: state.time + 3 + rand(state) * 3 };
}

/** Where this settler spends the night: a bed if there is one, else by the fire. */
function startSleep(state: GameState, s: Settler): void {
  const i = state.settlers.indexOf(s);
  let slot = i;
  let dest: { x: number; y: number } | null = null;
  for (const b of state.buildings) {
    const beds = b.progress >= 1 ? BUILDINGS[b.kind].housing : 0;
    if (slot < beds) {
      dest = b;
      break;
    }
    slot -= beds;
  }
  if (!dest) {
    const centre = state.buildings.find((b) => b.kind === 'campfire' && b.progress >= 1) ?? state.camp;
    const ring = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1], [2, 0], [0, 2], [-2, 0], [0, -2]] as const;
    for (let k = 0; k < ring.length && !dest; k++) {
      const [dx, dy] = ring[(i + k) % ring.length] as readonly [number, number];
      const tile = tileAt(state, centre.x + dx, centre.y + dy);
      if (tile && walkable(tile)) dest = { x: centre.x + dx, y: centre.y + dy };
    }
  }
  s.path = (dest && pathTo(state, s.x, s.y, dest.x, dest.y)) ?? [];
  s.task = { kind: 'sleep', phase: 'go' };
}
