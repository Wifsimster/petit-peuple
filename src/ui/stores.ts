import { DAY_LENGTH, PACE } from '../sim/seasons';
import { MAX_INSPIRATION, averageMood, foodDays, inspirationRate, stockCap } from '../sim/sim';
import type { GameState, ResourceKind } from '../sim/types';

/**
 * What the village has and what the creator can spend: the tray of the top
 * bar, and the purse above what it buys. The nodes are made once and only
 * their figures change, so that a hand resting on one keeps its place.
 */

export type Sample = Record<ResourceKind, number> & { time: number };
export type Heading = 'up' | 'down' | 'flat';

/** Eighteen samples over a day of theirs: nights and mornings weigh the same. */
const EVERY = DAY_LENGTH / 18;
/** Nothing is said of a trend before a quarter of a day has been watched. */
const ENOUGH = DAY_LENGTH / 4;

/** Keeps the last day of samples. Another world, or a jump in time, starts the watch again. */
export function watch(samples: Sample[], state: Pick<GameState, 'time' | 'stock'>): Sample[] {
  const last = samples[samples.length - 1];
  const since = last ? state.time - last.time : Infinity;
  if (since >= 0 && since < EVERY) return samples;
  const { food, wood, stone } = state.stock;
  const now: Sample = { time: state.time, food, wood, stone };
  if (since < 0 || since > ENOUGH) return [now];
  return [...samples.filter((s) => s.time >= state.time - DAY_LENGTH), now];
}

/** How much more of it there is each day, or less; null while too little has been watched. */
export function perDay(samples: readonly Sample[], what: ResourceKind): number | null {
  const [first, last] = [samples[0], samples[samples.length - 1]];
  if (!first || !last || last.time - first.time < ENOUGH) return null;
  return ((last[what] - first[what]) / (last.time - first.time)) * DAY_LENGTH;
}

/** Which way that goes, once it is worth a sign: small swings are the life of any store. */
export function heading(rate: number | null, cap: number): Heading {
  if (rate === null || Math.abs(rate) < Math.max(3, cap * 0.03)) return 'flat';
  return rate > 0 ? 'up' : 'down';
}

const GOODS: ReadonlyArray<{ id: ResourceKind; emoji: string; name: string; use: string }> = [
  { id: 'food', emoji: '🍓', name: 'Nourriture', use: 'Ils mangent, et gardent le reste pour l’hiver.' },
  { id: 'wood', emoji: '🪵', name: 'Bois', use: 'Pour le feu et les charpentes.' },
  { id: 'stone', emoji: '🪨', name: 'Pierre', use: 'Pour les murs, les outils et les monuments.' },
];
const FACES: ReadonlyArray<[above: number, emoji: string, said: string]> = [
  [59, '😊', 'Il fait bon vivre ici.'],
  [40, '😐', 'Ça va, sans plus.'],
  [-1, '😢', 'Le cœur n’y est plus : regarde ce qu’ils demandent.'],
];

/** « De quoi tenir… » : days of food, said the way one would. */
export function lasting(days: number): string {
  if (!Number.isFinite(days)) return '';
  if (days < 0.5) return 'Il ne reste presque rien.';
  const n = Math.round(days);
  return `De quoi tenir ${n < 2 ? 'une journée' : n > 30 ? 'plus d’un mois' : `environ ${n} jours`}.`;
}

const make = (className: string, html: string): HTMLElement => {
  const node = document.createElement('span');
  node.className = className;
  node.innerHTML = html;
  return node;
};
/** Writes only what changed: a figure untouched is a figure one can point at. */
const put = (node: HTMLElement, text: string): void => {
  if (node.textContent !== text) node.textContent = text;
};
const mark = (node: HTMLElement, name: string, value: string): void => {
  if (node.dataset[name] !== value) node.dataset[name] = value;
};

export class Stores {
  private samples: Sample[] = [];
  private readonly goods: Array<{ node: HTMLElement; count: HTMLElement }>;
  private readonly mood: HTMLElement;
  private readonly smile: HTMLElement;
  private readonly moodCount: HTMLElement;
  private readonly sum: HTMLElement;
  private readonly rate: HTMLElement;

  constructor(
    tray: HTMLElement,
    private readonly purse: HTMLElement,
  ) {
    this.goods = GOODS.map(({ id, emoji, name }) => {
      const node = make('store', `${emoji}<b>0</b><i class="trend" aria-hidden="true"></i><span class="bar" aria-hidden="true"><i></i></span>`);
      node.dataset.good = id;
      node.dataset.tipName = name;
      node.setAttribute('role', 'group');
      tray.append(node);
      return { node, count: node.querySelector('b')! };
    });
    this.mood = make('store mood', '<span class="smile"></span><b>0</b><span class="bar" aria-hidden="true"><i></i></span>');
    this.mood.dataset.tipName = 'Humeur du village';
    this.mood.setAttribute('role', 'group');
    tray.append(this.mood);
    this.smile = this.mood.querySelector('.smile')!;
    this.moodCount = this.mood.querySelector('b')!;
    purse.innerHTML = '<span class="purse-star" aria-hidden="true">✨</span><b id="purse-sum">0</b><span class="purse-name">Inspiration</span><small id="purse-rate"></small><span class="bar" aria-hidden="true"><i></i></span>';
    purse.dataset.tipName = 'Ton inspiration';
    this.sum = purse.querySelector('#purse-sum')!;
    this.rate = purse.querySelector('#purse-rate')!;
  }

  update(state: GameState): void {
    this.samples = watch(this.samples, state);
    const cap = stockCap(state);
    const days = foodDays(state);
    GOODS.forEach(({ id, name, use }, i) => {
      const { node, count } = this.goods[i]!;
      const have = Math.floor(state.stock[id]);
      const rate = perDay(this.samples, id);
      const way = heading(rate, cap);
      put(count, String(have));
      node.style.setProperty('--full', String(Math.min(1, have / cap)));
      mark(node, 'way', way);
      // An empty basket only alarms those who know how to fill it: before that, a prayer says it.
      mark(node, 'low', String(id === 'food' && days < 1.5 && state.known.length > 0));
      const turn = way === 'flat' ? '' : ` ${way === 'up' ? 'En hausse' : 'En baisse'} : ${way === 'up' ? '+' : '−'}${Math.abs(Math.round(rate!))} par jour.`;
      mark(node, 'tip', `${have} sur ${cap} que leurs réserves peuvent garder.${id === 'food' && have ? ` ${lasting(days)}` : ''}${turn} ${use}`);
      const said = `${name} : ${have} sur ${cap}${way === 'flat' ? '' : way === 'up' ? ', en hausse' : ', en baisse'}`;
      if (node.getAttribute('aria-label') !== said) node.setAttribute('aria-label', said);
    });
    const mood = Math.floor(averageMood(state));
    const [, emoji, said] = FACES.find(([above]) => mood > above)!;
    if (this.smile.dataset.face !== emoji) {
      this.smile.dataset.face = emoji;
      this.smile.textContent = emoji;
    }
    put(this.moodCount, String(mood));
    this.mood.style.setProperty('--full', String(mood / 100));
    mark(this.mood, 'low', String(mood <= 40));
    mark(this.mood, 'tip', `${mood} sur 100. ${said} Un village heureux t’inspire davantage.`);
    this.mood.setAttribute('aria-label', `Humeur du village : ${mood} sur 100`);
    this.fill(state);
  }

  /** The purse: what is there, how fast it comes, and a word when it overflows, since nothing else tells a player who only watches. */
  private fill(state: GameState): void {
    const have = Math.floor(state.inspiration);
    const full = state.inspiration >= MAX_INSPIRATION - 0.5;
    const rate = Math.max(1, Math.round(inspirationRate(state) * 60 * PACE));
    put(this.sum, String(have));
    put(this.rate, full ? 'pleine\u00a0!' : `+${rate} par minute`);
    this.purse.style.setProperty('--full', String(Math.min(1, state.inspiration / MAX_INSPIRATION)));
    this.purse.classList.toggle('full', full);
    mark(
      this.purse,
      'tip',
      full
        ? 'Elle déborde : tout ce qui vient en plus est perdu. Enseigne-leur quelque chose, offre un outil ou souffle une idée.'
        : 'Elle sert à enseigner, à offrir et à faire de petits miracles. Elle vient toute seule, plus vite quand ils sont nombreux et heureux ; le premier câlin du jour à chaque colon en donne aussi.',
    );
  }
}
