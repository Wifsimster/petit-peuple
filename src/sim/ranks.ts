import { SKILLS, type SkillId } from './catalog';
import { FALLBACK_WORKS, MONUMENTS, chronicle, nameTaken } from './history';
import { troubled } from './life';
import { seasonOf } from './seasons';
import { averageMood, housing, inventionCount, knows, pushChat, pushLog, say, stockCap } from './sim';
import type { GameEvent, GameState, MonumentShape, Prayer, SeasonId, Settler } from './types';

/**
 * From a camp to a megalopolis: the ladder a settlement climbs, and the real
 * population of the home settlement.
 *
 * The settlers on screen are a sample that stands for everyone. While the
 * place is small they are everyone; once there are too many faces to know, a crowd nobody
 * sees (`state.crowd`) grows beside them, as fast as the visible village
 * does well, and stops at the threshold of the next rank until what that rank
 * asks for exists. Nothing here ever takes anyone away: the crowd only grows,
 * and the visible settlers are never touched.
 *
 * The game is a miniature (two people found a civilisation), so the early
 * thresholds are miniatures too; each rank's card gives the real figures, with
 * their uncertainty and a source that was checked online.
 */

export const RANK_IDS = ['camp', 'tribe', 'hamlet', 'village', 'borough', 'town', 'city', 'metropolis', 'megalopolis'] as const;
export type RankId = (typeof RANK_IDS)[number];

/** What a rank asks for besides a headcount: always something that already exists in the game. */
export type Need =
  | { skill: SkillId }
  | { shape: MonumentShape }
  /** So many daughter settlements, `ofRank` of them at least of rank `rank`. */
  | { daughters: number; ofRank?: number; rank?: number };

export interface RankDef {
  id: RankId;
  /** « bourg » */
  name: string;
  /** « un bourg » */
  a: string;
  emoji: string;
  /** People needed to become one. */
  pop: number;
  needs: readonly Need[];
  /** How fast the unseen crowd grows while the settlement holds this rank: share of the population per hour, at its best. */
  rate: number;
  /** Where and when the record shows such a place. */
  when: string;
  /** What is known, with its uncertainty. */
  fact: string;
  /** Where the fact can be checked. */
  sources: ReadonlyArray<{ label: string; url: string }>;
}

export const RANKS: readonly RankDef[] = [
  {
    id: 'camp',
    name: 'campement',
    a: 'un campement',
    emoji: '⛺',
    pop: 0,
    needs: [],
    rate: 0.35,
    when: 'Chasseurs-cueilleurs, hier comme aujourd’hui',
    fact: 'Les chasseurs-cueilleurs vivent en petites bandes. Sur 32 sociétés étudiées (plus de 5 000 personnes), une bande réunit en moyenne 28 adultes, souvent sans lien de parenté proche.',
    sources: [{ label: 'Hill et al., Science 2011 (fiche CARTA, UC San Diego)', url: 'https://carta.anthropogeny.org/node/311043' }],
  },
  {
    id: 'tribe',
    name: 'tribu',
    a: 'une tribu',
    emoji: '🔥',
    pop: 6,
    needs: [{ skill: 'fire' }],
    rate: 0.35,
    when: 'Paléolithique',
    fact: 'On dit souvent qu’un humain ne peut entretenir qu’environ 150 relations stables : le « nombre de Dunbar ». L’idée est débattue : une réanalyse de 2021 trouve des moyennes de 16 à 109 selon la méthode, avec des marges d’erreur immenses.',
    sources: [{ label: 'Lindenfors, Wartel & Lind, Biology Letters 2021', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8103230/' }],
  },
  {
    id: 'hamlet',
    name: 'hameau',
    a: 'un hameau',
    emoji: '🛖',
    pop: 10,
    needs: [{ skill: 'shelter' }],
    rate: 0.35,
    when: 'Natoufien, Levant, il y a 14 000 à 12 000 ans',
    fact: 'Avant même l’agriculture, des Natoufiens se fixent dans des hameaux de maisons rondes, comme à Eynan (Aïn Mallaha) : peut-être 50 à 80 personnes, sédentaires au moins une partie de l’année.',
    sources: [{ label: 'Bar-Yosef, Current Anthropology 1986 (Harvard DASH)', url: 'http://nrs.harvard.edu/urn-3:HUL.InstRepos:12211567' }],
  },
  {
    id: 'village',
    name: 'village',
    a: 'un village',
    emoji: '🏡',
    pop: 16,
    needs: [{ skill: 'farming' }, { skill: 'storage' }, { skill: 'masonry' }],
    rate: 0.35,
    when: 'Néolithique, Anatolie, vers 7000 av. J.-C.',
    fact: 'Çatalhöyük, grand village néolithique d’Anatolie, a longtemps été estimé à plusieurs milliers d’habitants (2 800 à 10 000) ; une étude de 2024 n’en compte que 600 à 800 à son apogée. Le débat reste ouvert.',
    sources: [{ label: 'Archaeology Magazine (Archaeological Institute of America), 2024', url: 'https://archaeology.org/news/2024/05/21/240522-turkey-catalhoeyuek-population/' }],
  },
  {
    id: 'borough',
    name: 'bourg',
    a: 'un bourg',
    emoji: '🧺',
    pop: 150,
    needs: [{ shape: 'market' }],
    rate: 0.25,
    when: 'Tell Brak, Syrie, fin du Ve millénaire av. J.-C.',
    fact: 'À Tell Brak, l’agglomération couvre au moins 50 hectares dès la fin du Ve millénaire av. J.-C., avec ateliers, grands bâtiments et sceaux pour gérer les échanges : on y estime 5 500 à 8 250 habitants.',
    sources: [
      { label: 'Oates et al., Antiquity 2007 (Harvard DASH)', url: 'http://nrs.harvard.edu/urn-3:HUL.InstRepos:4269009' },
      { label: 'McMahon, Journal of Archaeological Research 2020', url: 'https://link.springer.com/article/10.1007/s10814-019-09136-7' },
    ],
  },
  {
    id: 'town',
    name: 'ville',
    a: 'une ville',
    emoji: '🏘️',
    pop: 2500,
    needs: [{ shape: 'well' }, { daughters: 2 }],
    rate: 0.12,
    when: 'Jéricho, vers 8000 av. J.-C.',
    fact: 'Vers 8000 av. J.-C., Jéricho s’entoure d’un mur de 3,6 m de haut et dresse une tour de pierre de 8,2 m, avec un escalier de 22 marches. Rempart contre des ennemis ou digue contre les crues ? Les archéologues en débattent encore.',
    sources: [{ label: 'Bar-Yosef, Current Anthropology 1986 (Harvard DASH)', url: 'http://nrs.harvard.edu/urn-3:HUL.InstRepos:12211567' }],
  },
  {
    id: 'city',
    name: 'cité',
    a: 'une cité',
    emoji: '🏛️',
    pop: 40_000,
    needs: [{ shape: 'hall' }, { daughters: 4, ofRank: 1, rank: 4 }],
    rate: 0.07,
    when: 'Uruk, Mésopotamie, fin du IVe millénaire av. J.-C.',
    fact: 'À la fin du IVe millénaire av. J.-C., Uruk couvre environ 250 hectares, quand la plus grande de ses voisines n’en fait qu’une quinzaine. On lui prête quelque 50 000 habitants : c’est souvent « la première ville » de l’histoire.',
    sources: [
      { label: 'McMahon, Journal of Archaeological Research 2020', url: 'https://link.springer.com/article/10.1007/s10814-019-09136-7' },
      { label: 'LWL-Museum für Archäologie, exposition Uruk', url: 'https://www.lwl.org/uruk/start_html/html/3xx/uruk-ausstellung/die-ausstellung/stadt-und-buerokratie-lang=en.html' },
    ],
  },
  {
    id: 'metropolis',
    name: 'métropole',
    a: 'une métropole',
    emoji: '🌆',
    pop: 1_000_000,
    needs: [{ shape: 'library' }, { daughters: 7, ofRank: 2, rank: 5 }],
    rate: 0.04,
    when: 'Rome, Ier–IIe siècle ; Chang’an, VIIIe siècle',
    fact: '« Métropole » vient du grec : la « cité-mère », celle dont partent les colons. Rome impériale est souvent créditée d’un million d’habitants, mais un calcul par densité en trouve 450 000 ; Chang’an, sous les Tang, en comptait environ un million.',
    sources: [
      { label: 'Storey, Antiquity 1997', url: 'https://doi.org/10.1017/S0003598X00085859' },
      { label: 'University of Washington, Silk Road Seattle : Chang’an', url: 'https://depts.washington.edu/silkroad/exhibit/tang/essay2.html' },
      { label: 'American Heritage Dictionary : metropolis', url: 'https://www.ahdictionary.com/word/search.html?q=metropolis' },
    ],
  },
  {
    id: 'megalopolis',
    name: 'mégalopole',
    a: 'une mégalopole',
    emoji: '🌃',
    pop: 20_000_000,
    needs: [{ daughters: 10, ofRank: 3, rank: 6 }],
    rate: 0.015,
    when: 'Côte nord-est des États-Unis, 1961',
    fact: 'En 1961, le géographe Jean Gottmann nomme « Megalopolis » le ruban de villes soudées du New Hampshire à la Virginie : 37 millions d’habitants en 1960. Le mot reprend le nom d’une cité grecque d’Arcadie fondée vers 371–368 av. J.-C.',
    sources: [
      { label: 'EBSCO Research Starters : Megalopolis', url: 'https://www.ebsco.com/research-starters/social-sciences-and-humanities/megalopolis' },
      { label: 'ONU, World Urbanization Prospects 2025', url: 'https://desapublications.un.org/un-desa-voice/feature/december-2025/latest-urbanization-data-reveal-worlds-most-populous-cities' },
    ],
  },
];

/** A card for the pioneers themselves, shown on the world map. */
export const PIONEER_FACT = {
  when: 'Néolithique, Europe, de 7000 à 4000 av. J.-C. environ',
  fact: 'Les premiers paysans n’ont pas conquis l’Europe d’un coup : de village-fille en village-fille, l’agriculture a avancé de 0,6 à 1,3 km par an en moyenne, d’après les datations de 735 sites.',
  sources: [{ label: 'Pinhasi, Fort & Ammerman, PLoS Biology 2005', url: 'https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0030410' }],
} as const;

export const VILLAGE = 3;
export const BOROUGH = 4;
export const TOWN = 5;
export const CITY = 6;
export const LAST_RANK = RANKS.length - 1;
/** Nothing ever counts more people than this: far below what a number can hold exactly, far above any megalopolis. */
export const POP_MAX = 90_000_000;

export const rankDef = (rank: number): RankDef => RANKS[Math.max(0, Math.min(LAST_RANK, Math.floor(rank) || 0))] as RankDef;

/** The real population of the home settlement: those on screen and those they stand for. */
export function population(state: GameState): number {
  return state.settlers.length + Math.floor(state.crowd);
}

/** « 1 240 », « 12,4 k », « 1,2 M » : a headcount that stays readable whatever its size. */
export function formatPop(value: number): string {
  const n = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  const comma = (x: number, digits: number): string => x.toFixed(digits).replace('.', ',');
  if (n < 10_000) return String(n).replace(/\B(?=(\d{3})+$)/, ' ');
  // Rounded down, so that a threshold is never shown as reached before it is.
  if (n < 100_000) return `${comma(Math.floor(n / 100) / 10, 1)} k`;
  if (n < 1_000_000) return `${Math.floor(n / 1000)} k`;
  if (n < 100_000_000) return `${comma(Math.floor(n / 100_000) / 10, 1)} M`;
  return `${Math.floor(n / 1_000_000)} M`;
}

/** « 19 âmes », « 12,4 k âmes », « 17,1 M d’âmes ». */
export const souls = (value: number): string => `${formatPop(value)} ${value >= 1_000_000 ? 'd’âmes' : value > 1 ? 'âmes' : 'âme'}`;

const built = (state: GameState, shape: MonumentShape): boolean => state.buildings.some((b) => b.monument?.shape === shape && b.progress >= 1);

export function needMet(state: GameState, need: Need): boolean {
  if ('skill' in need) return knows(state, need.skill);
  if ('shape' in need) return built(state, need.shape);
  const all = state.realm.settlements;
  // A hamlet the village grew into was founded all the same: it still counts among the daughters.
  if (all.length + state.realm.quarters.length < need.daughters) return false;
  if (!need.ofRank) return true;
  return all.filter((d) => d.rank >= (need.rank ?? 0)).length >= need.ofRank;
}

/** What a need is called, for the player and for the LLM. */
export function needLabel(need: Need): string {
  if ('skill' in need) return SKILLS[need.skill].name.toLowerCase();
  if ('shape' in need) return `un édifice : ${MONUMENTS[need.shape].label.toLowerCase()}`;
  const base = `${need.daughters} villages-filles`;
  if (!need.ofRank) return base;
  const r = rankDef(need.rank ?? 0);
  return `${base}, dont ${need.ofRank === 1 ? `${r.a}` : `${need.ofRank} au rang de ${r.name}`}`;
}

/** What the next rank still asks for, besides people; empty at the top of the ladder. */
export function missingNeeds(state: GameState, rank = state.rank + 1): Need[] {
  if (rank > LAST_RANK) return [];
  return rankDef(rank).needs.filter((need) => !needMet(state, need));
}

/** The buildings the next two ranks will ask for and that are neither standing nor planned: what a council would think of first. */
export function wantedShapes(state: GameState): MonumentShape[] {
  const out: MonumentShape[] = [];
  for (let r = state.rank + 1; r <= Math.min(LAST_RANK, state.rank + 2); r++) {
    for (const need of rankDef(r).needs) {
      if (!('shape' in need) || out.includes(need.shape)) continue;
      const planned =
        state.buildings.some((b) => b.monument?.shape === need.shape) ||
        state.works.some((w) => w.shape === need.shape) ||
        (state.quest?.kind === 'building' && state.quest.shape === need.shape);
      if (!planned) out.push(need.shape);
    }
  }
  return out;
}

/** How many people the home settlement can hold for now: the next rank's threshold while that rank's needs are unmet. */
export function popCap(state: GameState): number {
  if (state.rank >= LAST_RANK) return POP_MAX;
  return rankDef(state.rank + 1).pop;
}

/** Beds the village wants beyond one each for those on screen: a place of higher rank keeps building, and each roof stands for more people. */
export function extraBeds(rank: number): number {
  return 8 * Math.max(0, Math.min(LAST_RANK, rank) - VILLAGE);
}

/** How many people one bed on screen stands for. */
export function perBed(state: GameState): number {
  return Math.max(1, population(state) / Math.max(1, housing(state)));
}

const SEASON_GROWTH: Record<SeasonId, number> = { spring: 1.15, summer: 1, autumn: 0.9, winter: 0.4 };

/**
 * How well the place is doing, as a share of its best growth: what the visible
 * village achieves is what everyone lives on. Full stores, room to keep them,
 * good spirits, roofs, health and a kind season all count, and so does what
 * they invented to eat, keep and work better. Never zero: hardship slows a
 * people down, it does not shrink it.
 */
export function growthQuality(state: GameState): number {
  const n = Math.max(1, state.settlers.length);
  const food = Math.min(1, state.stock.food / (n * 5));
  const room = Math.min(1, stockCap(state) / 400);
  const mood = Math.min(1.1, averageMood(state) / 65);
  const beds = Math.min(1, housing(state) / (n + extraBeds(state.rank)));
  let sick = 0;
  for (const s of state.settlers) if (s.sick > 0) sick++;
  let q = (0.25 + 0.75 * food) * (0.7 + 0.3 * room) * mood * (0.6 + 0.4 * beds) * (1 - 0.5 * (sick / n));
  q *= SEASON_GROWTH[seasonOf(state)];
  if (troubled(state)) q *= 0.4;
  const craft = inventionCount(state, 'food') + inventionCount(state, 'storage') + inventionCount(state, 'work');
  q *= 1 + Math.min(0.6, 0.04 * craft);
  return Math.max(0.05, Math.min(1.8, q));
}

/** As long as they are fewer than this, everyone who lives here has a face and a name: nobody is part of a crowd. */
export const KNOWN_FACES = 34;

/** People the unseen crowd gains in one second, right now. Never negative. */
export function crowdGrowth(state: GameState): number {
  if (state.rank < VILLAGE || (state.crowd <= 0 && state.settlers.length < KNOWN_FACES)) return 0;
  const pop = population(state);
  const room = popCap(state) - pop;
  if (room <= 0) return 0;
  return Math.min(room, ((pop * rankDef(state.rank).rate) / 3600) * growthQuality(state));
}

/** The highest rank this state already deserves: where an older save starts, without fanfare. */
export function deservedRank(state: GameState): number {
  let rank = 0;
  const pop = population(state);
  while (rank < LAST_RANK && pop >= rankDef(rank + 1).pop && missingNeeds(state, rank + 1).length === 0) rank++;
  return rank;
}

/** How long a rank waits (seconds) for a building nobody proposed before the council simply decides to build it. */
export const COUNCIL_WAIT = 480;

function promote(state: GameState, events: GameEvent[]): void {
  const former = rankDef(state.rank);
  state.rank++;
  state.realm.rankWait = 0;
  const def = rankDef(state.rank);
  const who = state.people?.name ?? 'Le peuple';
  const pop = formatPop(population(state));
  const text = `${def.emoji} ${who} n’est plus ${former.a} : avec ses ${pop} habitants, c’est désormais ${def.a} !`;
  pushLog(state, 'story', `${text} ${def.fact}`, { what: 'rank' });
  if (state.rank >= BOROUGH) pushChat(state, 'system', text);
  if (state.rank >= BOROUGH) chronicle(state, 'rank', `${who} est devenu ${def.a} de ${pop} habitants.`);
  events.push({ type: 'rank', rank: state.rank, name: def.name });
  events.push({ type: 'sparkle', x: state.camp.x, y: state.camp.y });
  for (const s of state.settlers) events.push({ type: 'heart', x: s.x, y: s.y });
  // Below a borough, a new rank is only told: nothing in the village's own life changes, so the first ages keep their pace.
  if (state.rank < BOROUGH) return;
  for (const s of state.settlers) s.mood = Math.min(100, s.mood + 8);
  const speaker = state.settlers[Math.floor(state.settlers.length / 2)] as Settler;
  say(speaker, `Nous sommes ${def.a}, maintenant !`, 6);
}

/** Once a simulated second: the crowd grows, and the settlement climbs a rank when it has both the people and what the rank asks for. */
export function tickRanks(state: GameState, events: GameEvent[]): void {
  state.crowd = Math.min(POP_MAX, Math.max(0, state.crowd) + crowdGrowth(state));
  if (state.rank >= LAST_RANK) return;
  const next = rankDef(state.rank + 1);
  if (population(state) < next.pop) {
    state.realm.rankWait = 0;
    return;
  }
  const missing = missingNeeds(state);
  if (!missing.length) return promote(state, events);
  // Full, and held back by a building nobody is even planning: after a while the council decides it, LLM or not.
  const shape = wantedShapes(state).find((s) => missing.some((need) => 'shape' in need && need.shape === s));
  if (!shape) return;
  if (++state.realm.rankWait < COUNCIL_WAIT) return;
  state.realm.rankWait = 0;
  const model = FALLBACK_WORKS.find((w) => w.shape === shape);
  if (!model) return;
  let name = model.name;
  for (let n = 2; nameTaken(state, name.toLowerCase()); n++) name = `${model.name} (${n})`;
  state.works.unshift({ name, desc: model.desc, effect: model.effect, by: 'game', shape });
  pushLog(state, 'story', `Le conseil s’est réuni : pour devenir ${next.a}, il faut ${MONUMENTS[shape].label.toLowerCase()}. On bâtira ${name}.`);
}

/** The prayer of a settlement that is full and cannot climb: it says what is missing. */
export function rankPrayer(state: GameState): Prayer | null {
  if (state.rank < VILLAGE || state.rank >= LAST_RANK) return null;
  const next = rankDef(state.rank + 1);
  if (population(state) < next.pop * 0.9) return null;
  const missing = missingNeeds(state);
  if (!missing.length) return null;
  return {
    id: 'rank_blocked',
    text: `Nous sommes à l’étroit… Que nous manque-t-il pour devenir ${next.a} ?`,
    hint: `Pour devenir ${next.a}, il leur manque : ${missing.map(needLabel).join(' ; ')}. ${
      missing.some((need) => 'daughters' in need) ? 'Leurs pionniers partiront dès qu’ils le pourront : guide-les et bénis-les. ' : ''
    }${missing.some((need) => 'shape' in need) ? 'Leur conseil finira par décider de bâtir ce qui manque.' : ''}`.trim(),
  };
}

/** The names the people give themselves when no LLM finds one, for the ranks beyond a village (by rank index). */
export const RANK_PEOPLE_NAMES: Readonly<Record<number, readonly string[]>> = {
  4: ['Le Bourg des Tablettes', 'Les Gens du Marché', 'Le Bourg de l’Île'],
  5: ['La Ville aux Remparts', 'Les Citadins de l’Île', 'La Ville des Fontaines'],
  6: ['La Cité-Mère', 'La Grande Cité des Signes', 'La Cité des Mille Toits'],
  7: ['La Métropole de l’Île', 'La Mère des Cités', 'Le Peuple des Cent Villages'],
  8: ['La Mégalopole des Rives', 'La Ville sans Fin', 'Le Grand Peuple Uni'],
};
