import type { GameState, HappeningKind, SeasonId } from './types';

/**
 * The year and its weather, as data and pure queries. This file imports
 * nothing from the simulation so that everything else can lean on it.
 *
 * The world is meant to resist gently: a season or an event slows things down,
 * saddens a little and gives a reason to call the creator. None of it can take
 * anyone away, and every number here is bounded.
 */

/** Seconds of the village's own time, long enough for a morning's work, a shared meal, an afternoon of one's own and an evening by the fire. */
export const DAY_LENGTH = 360;
/** Six days (an hour and a half at ×1) of childhood, a little less with good teachers: long enough to be known as a child. */
export const ADULT_AGE = 6 * DAY_LENGTH;
/**
 * Seconds of the village that go by in one real second, at ×1. People half a
 * tile tall who cover two tiles in a second run rather than walk, and thirty of
 * them say more than anyone can read: at this pace they stroll, a line has the
 * time to be read, and a day lasts a quarter of an hour.
 */
export const PACE = 0.4;
/** The hours of a day, as shares of it: when they eat together at noon, when the day's work is done, when supper is ready… */
export const MIDDAY = [0.35, 0.43] as const;
export const DUSK = 0.6;
export const SUPPER = 0.65;
export const NIGHT_START = 0.72;
/** … and when the evening by the fire is over. */
export const BEDTIME = 0.86;
/** Three days a season: a year lasts three hours, long enough to prepare for winter, short enough to see it come back. */
export const SEASON_DAYS = 3;
export const SEASON_LENGTH = SEASON_DAYS * DAY_LENGTH;
export const YEAR_LENGTH = 4 * SEASON_LENGTH;

export const SEASON_IDS: readonly SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

export interface SeasonDef {
  name: string;
  emoji: string;
  /** How fast berries grow back, against the pace of a plain day. */
  bush: number;
  /** How fast fields grow. */
  farm: number;
  /** What a catch brings back. */
  fish: number;
  /** What a ripe field yields. */
  harvest: number;
  /** Sources of warmth (fire, roof, sewn clothes) one needs to sleep without shivering. */
  warmth: number;
  /** Added to everyone's mood target. */
  mood: number;
  /** How much more food than usual they try to keep in store. */
  hoard: number;
  /** How fast they get hungry: the cold whets the appetite. */
  appetite: number;
  /** The journal line when it comes. */
  arrival: string;
}

export const SEASONS: Record<SeasonId, SeasonDef> = {
  spring: {
    name: 'Printemps',
    emoji: '🌸',
    bush: 1.2,
    farm: 1.1,
    fish: 1,
    harvest: 1,
    warmth: 1,
    mood: 3,
    hoard: 1,
    appetite: 1,
    arrival: 'Le printemps revient : les arbres sont en fleurs, les buissons bourgeonnent et tout le monde a le cœur léger.',
  },
  summer: {
    name: 'Été',
    emoji: '🌻',
    bush: 1,
    farm: 1.3,
    fish: 1.2,
    harvest: 1,
    warmth: 1,
    mood: 2,
    hoard: 1,
    appetite: 1,
    arrival: 'Voici l’été : les champs poussent vite et l’eau est pleine de poissons.',
  },
  autumn: {
    name: 'Automne',
    emoji: '🍂',
    bush: 0.8,
    farm: 1,
    fish: 1,
    harvest: 1.25,
    warmth: 1,
    mood: 0,
    hoard: 1.5,
    appetite: 1,
    arrival: 'L’automne dore les arbres : c’est le moment de remplir les réserves avant l’hiver.',
  },
  winter: {
    name: 'Hiver',
    emoji: '❄️',
    // Winter is lived on what was put aside: bare bushes, sleeping fields, a frozen shore. Hands are never
    // what a village lacks (one fisher feeds dozens), so any trickle would make winter vanish: what counts
    // is how much they could keep, and that is what granaries, pots and tallies are for.
    bush: 0,
    farm: 0,
    fish: 0,
    harvest: 1,
    warmth: 2,
    mood: -4,
    hoard: 1.25,
    appetite: 1.3,
    arrival: 'L’hiver est là : la neige couvre tout, les buissons dorment, le rivage gèle et les nuits sont glaciales. On vivra sur les réserves.',
  },
};

export const seasonIndex = (state: { time: number }): number => Math.floor(state.time / SEASON_LENGTH) % 4;
export const seasonOf = (state: { time: number }): SeasonId => SEASON_IDS[seasonIndex(state)] as SeasonId;
/** 0 on the first morning of the season, close to 1 on its last night. */
export const seasonProgress = (state: { time: number }): number => (state.time % SEASON_LENGTH) / SEASON_LENGTH;
export const yearNumber = (state: { time: number }): number => Math.floor(state.time / YEAR_LENGTH) + 1;

// --------------------------------------------------------------- happenings

export interface HappeningDef {
  name: string;
  emoji: string;
  /** A hardship slows and saddens; the others are gifts. Neither can take anyone away. */
  hardship: boolean;
  /** Longest it can last, in days. Some end sooner (a repaired roof, a cured cold). */
  days: number;
  /** How likely it is in each season, against the others. */
  weights: Record<SeasonId, number>;
  /** Multipliers and offsets while it lasts; everything left out is neutral. */
  effect: Partial<Pick<Climate, 'bush' | 'farm' | 'fish' | 'harvest' | 'warmth' | 'mood'>>;
  /** The journal line when it is over. */
  ending: string;
  /** What the people ask (or say) while it lasts, and what the creator can do about it. */
  prayer: string;
  hint: string;
}

export const HAPPENINGS: Record<HappeningKind, HappeningDef> = {
  dry: {
    name: 'Sécheresse',
    emoji: '🏜️',
    hardship: true,
    days: 1.5,
    weights: { spring: 0.5, summer: 3, autumn: 0.5, winter: 0 },
    effect: { bush: 0.35, farm: 0.35, mood: -3 },
    ending: 'La pluie est revenue : la terre boit à grandes gorgées et tout repousse.',
    prayer: 'La terre a soif, plus rien ne pousse…',
    hint: 'Ça passera. En attendant : une manne, la pêche, ou les réserves d’un grenier.',
  },
  frost: {
    name: 'Grand gel',
    emoji: '🥶',
    hardship: true,
    days: 1,
    weights: { spring: 0.4, summer: 0, autumn: 0.7, winter: 3 },
    effect: { bush: 0, farm: 0, fish: 0.5, warmth: 1, mood: -3 },
    ending: 'Le gel desserre son étreinte : on respire de nouveau.',
    prayer: 'Il gèle à pierre fendre…',
    hint: 'Un feu, un toit et des habits cousus les gardent au chaud. Un câlin réchauffe le cœur.',
  },
  storm: {
    name: 'Orage',
    emoji: '⛈️',
    hardship: true,
    days: 2,
    weights: { spring: 2, summer: 2.5, autumn: 2.5, winter: 1 },
    effect: { mood: -3 },
    ending: 'L’orage n’est plus qu’un souvenir.',
    prayer: 'Le vent a abîmé notre village…',
    hint: 'Ils réparent eux-mêmes, de jour. Un mot ou un câlin leur redonne du cœur à l’ouvrage.',
  },
  cold: {
    name: 'Rhume',
    emoji: '🤧',
    hardship: true,
    days: 1.5,
    weights: { spring: 1, summer: 0.3, autumn: 2, winter: 3 },
    effect: {},
    ending: 'Le rhume est passé : tout le monde est sur pied.',
    prayer: 'Atchoum ! Nous avons le nez qui coule…',
    hint: 'Un feu, un repas chaud et un toit les remettent vite sur pied. Un câlin ou une manne aussi.',
  },
  shoal: {
    name: 'Banc de poissons',
    emoji: '🐟',
    hardship: false,
    days: 1,
    // Not under the ice.
    weights: { spring: 1.5, summer: 2, autumn: 1.5, winter: 0 },
    effect: { fish: 2, mood: 3 },
    ending: 'Le banc de poissons est reparti au large.',
    prayer: 'Regarde tous ces poissons ! Est-ce un cadeau de toi ?',
    hint: 'Rien à réparer : c’est le moment de pêcher, et de se réjouir avec eux.',
  },
  bumper: {
    name: 'Abondance',
    emoji: '🍇',
    hardship: false,
    days: 1.5,
    weights: { spring: 1.5, summer: 2, autumn: 2.5, winter: 0 },
    effect: { bush: 2, harvest: 1.5, mood: 3 },
    ending: 'L’abondance s’achève, les paniers sont pleins.',
    prayer: 'Tant de bonnes choses d’un coup ! Merci !',
    hint: 'Rien à réparer : avec un grenier ou des poteries, ils en garderont pour l’hiver.',
  },
  rainbow: {
    name: 'Arc-en-ciel',
    emoji: '🌈',
    hardship: false,
    // Over before nightfall: nobody has ever seen a rainbow in the dark.
    days: 0.6,
    weights: { spring: 3, summer: 2, autumn: 1.5, winter: 1 },
    effect: { mood: 10 },
    ending: 'L’arc-en-ciel s’efface doucement.',
    prayer: 'Un arc-en-ciel ! C’est toi qui l’as peint ?',
    hint: 'Rien à réparer : un mot doux, et ils s’en souviendront longtemps.',
  },
};

export const HAPPENING_KINDS = Object.keys(HAPPENINGS) as HappeningKind[];

// ------------------------------------------------------------------ climate

/** What the season and the event under way make of the world right now. */
export interface Climate {
  season: SeasonId;
  bush: number;
  farm: number;
  fish: number;
  harvest: number;
  warmth: number;
  mood: number;
  hoard: number;
  appetite: number;
}

/** How fast berries grow back in winter while nobody watches over the village. */
export const AWAY_WINTER_BUSH = 0.08;

export function climate(state: Pick<GameState, 'time' | 'happening' | 'away'>): Climate {
  const season = seasonOf(state);
  const def = SEASONS[season];
  const c: Climate = { season, bush: def.bush, farm: def.farm, fish: def.fish, harvest: def.harvest, warmth: def.warmth, mood: def.mood, hoard: def.hoard, appetite: def.appetite };
  const effect = state.happening ? HAPPENINGS[state.happening.kind].effect : null;
  // The world only resists when the creator is there to answer: left alone, they always find a few winter berries.
  if (state.away && season === 'winter') c.bush = AWAY_WINTER_BUSH;
  if (effect) {
    c.bush *= effect.bush ?? 1;
    c.farm *= effect.farm ?? 1;
    c.fish *= effect.fish ?? 1;
    c.harvest *= effect.harvest ?? 1;
    c.warmth += effect.warmth ?? 0;
    c.mood += effect.mood ?? 0;
  }
  return c;
}
