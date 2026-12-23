import { TOOLS, TOOL_IDS, type SkillId } from './catalog';
import { climate, seasonOf } from './seasons';
import { knows, litFire } from './sim';
import type { Place } from './talk';
import type { BasicChoreId, Building, ChoreId, GameState, Settler, WorkKind } from './types';
import { WORKSHOPS, WORKSHOP_KINDS, isWorkshop, placeOf } from './workshops';

/**
 * The small work of every day, once there is enough of everything: water to
 * draw, embers to feed, a roof to mend. It feeds nobody, but a village where
 * nobody does it does not look lived in; and by dint of seeing the same person
 * at the same task, one ends up knowing them.
 *
 * Every place of the village brings a task of its own, and so does every tool:
 * the more there is around them, the less two days look alike.
 */

export interface ChoreDef {
  emoji: string;
  /** « puise de l’eau » */
  doing: string;
  /** « va puiser de l’eau » */
  going: string;
  place: Place;
  requires: readonly SkillId[];
  time: number;
  /** The craft that sees to it more willingly than others. */
  craft?: WorkKind;
  /** When there is something to do at all. */
  when?: (state: GameState) => boolean;
}

const mild = (state: GameState): boolean => seasonOf(state) !== 'winter';
const sown = (b: Building): boolean => b.kind === 'farm' && b.progress >= 1 && b.growth < 1;

const BASICS: Record<BasicChoreId, ChoreDef> = {
  water: { emoji: '💧', doing: 'puise de l’eau', going: 'va puiser de l’eau', place: 'shore', requires: [], time: 14, craft: 'fish' },
  sweep: { emoji: '🌿', doing: 'balaie la place avec une branche', going: 'va chercher une branche pour balayer', place: 'camp', requires: ['gather_wood'], time: 18 },
  herbs: { emoji: '🌿', doing: 'cueille des herbes et les renifle une à une', going: 'part cueillir des herbes', place: 'bush', requires: ['forage'], time: 20, craft: 'forage', when: mild },
  embers: { emoji: '🔥', doing: 'ravive les braises', going: 'va s’occuper du feu', place: 'fire', requires: ['fire'], time: 14, craft: 'wood', when: (state) => !!litFire(state) },
  bark: { emoji: '🌲', doing: 'détache de longues bandes d’écorce', going: 'part chercher de l’écorce', place: 'tree', requires: ['stone_tools'], time: 22, craft: 'wood' },
  flakes: { emoji: '🪨', doing: 'trie les éclats de pierre et garde les plus fins', going: 'va trier des éclats de pierre', place: 'rock', requires: ['stone_tools'], time: 22, craft: 'stone' },
  roof: { emoji: '🛖', doing: 'rebouche un toit avec de la mousse', going: 'va voir ce toit qui fuit', place: 'home', requires: ['shelter'], time: 24, craft: 'build' },
  drying: { emoji: '🐟', doing: 'fait sécher du poisson au-dessus des braises', going: 'va mettre du poisson à sécher', place: 'fire', requires: ['fishing', 'fire'], time: 24, craft: 'fish', when: mild },
  lines: { emoji: '🐟', doing: 'démêle les lignes en marmonnant', going: 'va démêler les lignes', place: 'shore', requires: ['fishing'], time: 24, craft: 'fish', when: (state) => climate(state).fish > 0 },
  hides: { emoji: '🪡', doing: 'gratte une peau bien tendue', going: 'va tendre une peau', place: 'home', requires: ['sewing'], time: 28 },
  clay: { emoji: '🏺', doing: 'foule l’argile aux pieds', going: 'va chercher de l’argile', place: 'shore', requires: ['pottery'], time: 24, craft: 'stone', when: mild },
  sorting: { emoji: '🧺', doing: 'trie les réserves, panier par panier', going: 'va ranger les réserves', place: 'store', requires: ['storage'], time: 24, craft: 'forage' },
  counting: { emoji: '🦴', doing: 'compte les paniers, une encoche pour chacun', going: 'va compter les paniers', place: 'store', requires: ['tally', 'storage'], time: 20 },
  weeding: { emoji: '🌱', doing: 'désherbe le champ, à quatre pattes', going: 'va désherber le champ', place: 'field', requires: ['farming'], time: 24, craft: 'farm', when: (state) => mild(state) && state.buildings.some(sown) },
  grain: { emoji: '🌾', doing: 'écrase le grain entre deux pierres', going: 'va moudre le grain', place: 'home', requires: ['farming'], time: 26, craft: 'farm' },
  beasts: { emoji: '🐐', doing: 'brosse une bête qui se laisse faire', going: 'va s’occuper des bêtes', place: 'field', requires: ['husbandry'], time: 24, craft: 'farm' },
  flowers: { emoji: '🌸', doing: 'change les fleurs du sanctuaire', going: 'va fleurir le sanctuaire', place: 'shrine', requires: ['ritual'], time: 18, craft: 'shrine', when: mild },
  paving: { emoji: '🪨', doing: 'cale les pierres du chemin', going: 'va réparer le chemin', place: 'camp', requires: ['masonry'], time: 28, craft: 'build' },
  accounts: { emoji: '📜', doing: 'tient les comptes sur une tablette', going: 'va mettre les comptes à jour', place: 'store', requires: ['writing'], time: 28 },
  lesson: { emoji: '🎓', doing: 'fait la leçon aux petits', going: 'appelle les petits pour la leçon', place: 'camp', requires: ['school'], time: 30 },
};

export const CHORES = {
  ...BASICS,
  ...Object.fromEntries(
    WORKSHOP_KINDS.map((kind): [ChoreId, ChoreDef] => {
      const { emoji, doing, going, span, craft } = WORKSHOPS[kind];
      return [kind, { emoji, doing, going, place: kind, requires: [], time: span, ...(craft ? { craft } : {}), when: (state) => !!placeOf(state, kind) }];
    }),
  ),
  ...Object.fromEntries(
    TOOL_IDS.map((id): [ChoreId, ChoreDef] => {
      const { emoji, use } = TOOLS[id];
      const { doing, going, place, span, craft, summery } = use;
      const there = isWorkshop(place) ? place : null;
      return [`use:${id}`, { emoji, doing, going, place, requires: [], time: span, ...(craft ? { craft } : {}), when: (state) => state.tools.includes(id) && (!summery || mild(state)) && (!there || !!placeOf(state, there)) }];
    }),
  ),
} as Record<ChoreId, ChoreDef>;

export const CHORE_IDS = Object.keys(CHORES) as ChoreId[];

/** How much likelier the keeper of a place is to be found there than anywhere else, and anyone else to drop by. */
const KEEPING = 9;
const DROPPING_BY = 0.3;

/** What there is to see to today, and how much each one feels like doing it. */
export function choresFor(state: GameState, s: Settler): Array<[ChoreId, number]> {
  const taken = new Set(state.settlers.map((o) => (o !== s && o.task.kind === 'life' ? o.task.chore : undefined)));
  return CHORE_IDS.filter((id) => {
    const def = CHORES[id];
    return !taken.has(id) && def.requires.every((r) => knows(state, r)) && (!def.when || def.when(state));
  }).map((id) => {
    const liking = CHORES[id].craft && CHORES[id].craft === s.craft ? 4 : 1;
    if (isWorkshop(id)) return [id, placeOf(state, id)?.keeper === s.id ? KEEPING : DROPPING_BY * liking];
    return [id, id.startsWith('use:') ? liking / 2 : liking];
  });
}

/** What it was good for: little, but not nothing. */
export function choreDone(state: GameState, id: ChoreId, at: { x: number; y: number }): void {
  if (id === 'embers') {
    const fire = litFire(state);
    if (fire) fire.fuel += 6;
  } else if (id === 'weeding') {
    const field = state.buildings.filter(sown).sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0];
    if (field) field.growth = Math.min(1, field.growth + 0.08);
  }
}
