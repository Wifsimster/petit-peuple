import type { SkillId } from './catalog';
import { seasonOf } from './seasons';
import { knows } from './sim';
import type { Place } from './talk';
import type { GameState, Settler, Thing, ThingId } from './types';

/**
 * What they make with their own hands when the work is done: small things of
 * no use to the village and of great use to a heart. A thing remembers who
 * made it and who gave it; it changes no number of the game but moods and bonds.
 */

export interface ThingDef {
  emoji: string;
  /** « une flûte de roseau » */
  name: string;
  /** What someone is doing while making it: « taille une flûte de roseau ». */
  doing: string;
  /** Said of the very first one the village sees: « {who} … ». */
  first: string;
  /** What they must know before they can think of it. */
  requires: readonly SkillId[];
  /** Made for a child rather than for a grown-up. */
  toy?: boolean;
  /** Seconds of patient work. */
  time: number;
  /** Where the hands find what they need. */
  place: Place;
  /** Not in winter: the flowers are asleep, the shore is frozen. */
  summery?: boolean;
}

export const THINGS: Record<ThingId, ThingDef> = {
  shells: { emoji: '🐚', name: 'un collier de coquillages', doing: 'enfile des coquillages en collier', first: 'enfile des coquillages un à un, sans bien savoir pourquoi : c’est beau, voilà tout.', requires: [], place: 'shore', time: 26, summery: true },
  crown: { emoji: '🌷', name: 'une couronne de fleurs', doing: 'tresse une couronne de fleurs', first: 'tresse des fleurs et se les pose sur la tête. Tout le monde en veut une.', requires: ['forage'], place: 'bush', time: 20, summery: true },
  doll: { emoji: '🧸', name: 'une poupée de brindilles', doing: 'noue des brindilles pour en faire une poupée', first: 'noue trois brindilles : deux bras, une tête. Quelqu’un vient de naître dans ses mains.', requires: ['gather_wood'], place: 'tree', toy: true, time: 24 },
  whistle: { emoji: '🦴', name: 'un sifflet en os', doing: 'perce un os pour en faire un sifflet', first: 'perce un os creux et souffle dedans : les oiseaux répondent.', requires: ['stone_tools'], place: 'camp', toy: true, time: 28 },
  flute: { emoji: '🎶', name: 'une flûte de roseau', doing: 'taille une flûte de roseau', first: 'taille un roseau, y ouvre trois trous, et la première mélodie du village s’élève.', requires: ['stone_tools', 'protolanguage'], place: 'shore', time: 34 },
  blade: { emoji: '🗡', name: 'une lame bien affûtée', doing: 'affûte une lame de pierre', first: 'frotte sa lame de pierre jusqu’à s’y voir presque dedans.', requires: ['stone_tools'], place: 'rock', time: 30 },
  basket: { emoji: '🧺', name: 'un panier tressé', doing: 'tresse un panier', first: 'croise des joncs, encore et encore : le panier tient, et il est joli.', requires: ['gather_wood', 'demonstration'], place: 'camp', time: 32 },
  soup: { emoji: '🍲', name: 'une soupe aux herbes', doing: 'remue une soupe aux herbes', first: 'jette des herbes dans la marmite. Le village entier lève le nez.', requires: ['cooking'], place: 'fire', time: 22 },
  coat: { emoji: '👕', name: 'une tunique brodée', doing: 'coud une tunique', first: 'brode un petit soleil au bas d’une tunique, pour le plaisir.', requires: ['sewing'], place: 'home', time: 40 },
  boots: { emoji: '🥾', name: 'des chaussures de peau', doing: 'coud des chaussures de peau', first: 'coud deux peaux autour de ses pieds, et n’a plus jamais mal aux cailloux.', requires: ['sewing'], place: 'home', time: 36 },
  painted: { emoji: '🎨', name: 'un galet peint', doing: 'peint un galet', first: 'peint une bête sur un galet : on jurerait qu’elle va bondir.', requires: ['symbols'], place: 'rock', time: 28 },
  notches: { emoji: '🔘', name: 'un os à encoches', doing: 'grave des encoches sur un os', first: 'grave une encoche par lune, et sait désormais depuis quand on s’aime.', requires: ['tally'], place: 'camp', time: 26 },
  jar: { emoji: '🏺', name: 'une jarre peinte', doing: 'façonne une jarre', first: 'monte une jarre en colombins, y laisse l’empreinte de son pouce : c’est sa signature.', requires: ['pottery'], place: 'shore', time: 38 },
  honey: { emoji: '🍯', name: 'un pot de miel', doing: 'remplit un pot de miel', first: 'rapporte du miel dans un pot, le nez piqué et le sourire aux lèvres.', requires: ['pottery'], place: 'tree', time: 24, summery: true },
  bread: { emoji: '🍞', name: 'une galette dorée', doing: 'pétrit une galette', first: 'écrase des grains, ajoute de l’eau, oublie le tout près du feu : c’est la première galette.', requires: ['farming', 'cooking'], place: 'fire', time: 26 },
  cart: { emoji: '🛞', name: 'un petit chariot à roues', doing: 'assemble un petit chariot à roues', first: 'fixe quatre rondelles sous une planchette. Les petits font la queue pour le tirer.', requires: ['wheel'], place: 'home', toy: true, time: 34 },
  letter: { emoji: '📜', name: 'une tablette avec un mot dessus', doing: 'grave quelques mots sur une tablette', first: 'grave un mot pour quelqu’un, au lieu de le lui dire. Le cœur bat plus fort, écrit.', requires: ['writing'], place: 'home', time: 36 },
};

export const THING_IDS = Object.keys(THINGS) as ThingId[];
/** What fits in someone's pockets: the oldest things are worn out, or lost, or given away. */
const POCKETS = 6;

/** What someone could make today, for a child or for anyone else. */
export function makeable(state: GameState, toy: boolean): ThingId[] {
  const winter = seasonOf(state) === 'winter';
  return THING_IDS.filter((id) => {
    const def = THINGS[id];
    return !!def.toy === toy && !(winter && def.summery) && def.requires.every((r) => knows(state, r));
  });
}

/** Puts a thing in someone's hands: made by them, or given. */
export function keep(state: GameState, s: Settler, id: ThingId, by: string, from?: string): Thing {
  const thing: Thing = { id, by, time: state.time, ...(from ? { from } : {}) };
  s.things.push(thing);
  if (s.things.length > POCKETS) s.things.splice(0, s.things.length - POCKETS);
  return thing;
}

export function parseThings(raw: unknown): Thing[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is Thing => !!t && typeof t === 'object' && t.id in THINGS && typeof t.by === 'string' && Number.isFinite(t.time))
    .slice(-POCKETS);
}
