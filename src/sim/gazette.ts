import { DAY_LENGTH } from './seasons';
import type { Deed, GameState, LogEntry } from './types';

/**
 * What happened since a given moment, for whoever looked away: the journal
 * sorted out. One thing goes on the front page, the rest is told by theme, the
 * great days first in line and everything in the order it was lived. It reads
 * the journal and nothing else, and never touches the world.
 */

export type Page = 'folk' | 'mind' | 'hands' | 'world';

export const PAGES: Record<Page, string> = {
  folk: 'Les uns et les autres',
  mind: 'Ce qu’ils ont trouvé',
  hands: 'Ce qu’ils ont bâti et fabriqué',
  world: 'Le village et le monde',
};

interface DeedDef {
  page: Page;
  /** How sorry one would be to have missed it. */
  weight: number;
  /** When the line itself starts with none. */
  emoji: string;
  one: string;
  many: string;
}

export const DEEDS: Record<Deed, DeedDef> = {
  death: { page: 'folk', weight: 10, emoji: '🕯️', one: 'un deuil', many: 'deuils' },
  birth: { page: 'folk', weight: 9, emoji: '👶', one: 'une naissance', many: 'naissances' },
  union: { page: 'folk', weight: 9, emoji: '❤', one: 'une union', many: 'unions' },
  rank: { page: 'world', weight: 9, emoji: '🏡', one: 'un palier franchi', many: 'paliers franchis' },
  trouble: { page: 'world', weight: 9, emoji: '🌪️', one: 'un coup dur', many: 'coups durs' },
  age: { page: 'world', weight: 8, emoji: '📜', one: 'une page tournée', many: 'pages tournées' },
  colony: { page: 'world', weight: 8, emoji: '🏘️', one: 'un village fondé', many: 'villages fondés' },
  arrival: { page: 'folk', weight: 7, emoji: '👣', one: 'une arrivée', many: 'arrivées' },
  name: { page: 'world', weight: 7, emoji: '💬', one: 'un nouveau nom', many: 'nouveaux noms' },
  belief: { page: 'world', weight: 7, emoji: '🕯️', one: 'une croyance', many: 'croyances' },
  first: { page: 'hands', weight: 6, emoji: '✨', one: 'une première', many: 'premières' },
  find: { page: 'mind', weight: 6, emoji: '💡', one: 'une découverte', many: 'découvertes' },
  dream: { page: 'folk', weight: 6, emoji: '✨', one: 'un rêve réalisé', many: 'rêves réalisés' },
  custom: { page: 'mind', weight: 5, emoji: '🌿', one: 'une coutume', many: 'coutumes' },
  grown: { page: 'folk', weight: 5, emoji: '🌱', one: 'une enfance terminée', many: 'enfances terminées' },
  elder: { page: 'folk', weight: 5, emoji: '🧓', one: 'une tête blanche', many: 'têtes blanches' },
  love: { page: 'folk', weight: 5, emoji: '💞', one: 'un cœur qui bat', many: 'cœurs qui battent' },
  voyage: { page: 'world', weight: 4, emoji: '🧭', one: 'un départ', many: 'départs' },
  build: { page: 'hands', weight: 4, emoji: '🏠', one: 'un chantier fini', many: 'chantiers finis' },
  friend: { page: 'folk', weight: 3, emoji: '🤝', one: 'une amitié', many: 'amitiés' },
  quarrel: { page: 'folk', weight: 3, emoji: '💢', one: 'une dispute', many: 'disputes' },
  peace: { page: 'folk', weight: 3, emoji: '🤗', one: 'une réconciliation', many: 'réconciliations' },
  trade: { page: 'folk', weight: 3, emoji: '🌱', one: 'un métier trouvé', many: 'métiers trouvés' },
  gift: { page: 'folk', weight: 1, emoji: '🧺', one: 'un cadeau', many: 'cadeaux' },
};

/** Worth keeping in the journal long after the day it was written. */
export const lasting = (e: Pick<LogEntry, 'what'>): boolean => !!e.what && DEEDS[e.what].weight >= 5;

/** The turns of their history, all of them kept: there are only so many. */
const TURNS: ReadonlySet<Deed> = new Set(['age', 'rank']);

/** What the journal never lets go of, however long they live: the first time of each thing, and the turns of their history. */
export function founding(log: readonly LogEntry[]): Set<LogEntry> {
  const seen = new Set<Deed>();
  return new Set(
    log.filter((e) => {
      if (!e.what || !lasting(e) || (seen.has(e.what) && !TURNS.has(e.what))) return false;
      seen.add(e.what);
      return true;
    }),
  );
}

/** Worth a word over the village the moment it happens: what is said to the player and by them, the seasons, and what one would tell a friend. Presents and squabbles are for whoever opens the journal. */
export const newsworthy = (e: Pick<LogEntry, 'what' | 'kind'>): boolean => (e.what ? DEEDS[e.what].weight >= 4 : e.kind !== 'bond' && e.kind !== 'craft');

/** Where a line that says nothing of itself belongs; what the player said and was told stays in the journal. */
const KINDS: Record<LogEntry['kind'], Page | null> = { story: 'world', learn: 'mind', build: 'hands', craft: 'hands', birth: 'folk', bond: 'folk', creator: null, settler: null, system: null };

/** The page a line belongs to; none for what the player said and was told. */
export const pageOf = (e: Pick<LogEntry, 'what' | 'kind'>): Page | null => (e.what ? DEEDS[e.what].page : KINDS[e.kind]);
const weightOf = (e: LogEntry): number => (e.what ? DEEDS[e.what].weight : 0);

export interface Section {
  page: Page;
  /** What is told at once. */
  entries: LogEntry[];
  /** And what waits for whoever wants to know everything. */
  more: LogEntry[];
}

export interface Gazette {
  since: number;
  until: number;
  /** The one thing to know, if there is one. */
  front: LogEntry | null;
  sections: Section[];
  /** How many of each, the front page included. */
  count: Partial<Record<Deed, number>>;
}

/** Lines told at once in each section. */
const SHOWN: Record<Page, number> = { folk: 7, mind: 5, hands: 5, world: 4 };
/** Below this, nothing deserves the front page. */
const FRONT = 4;

export function gazetteOf(state: Pick<GameState, 'log' | 'time'>, since: number): Gazette {
  const news = state.log.filter((e) => e.time > since && pageOf(e));
  const count: Gazette['count'] = {};
  for (const e of news) if (e.what) count[e.what] = (count[e.what] ?? 0) + 1;
  // The weightiest, and of two alike the latest.
  const front = news.reduce<LogEntry | null>((best, e) => (weightOf(e) >= Math.max(FRONT, best ? weightOf(best) : 0) ? e : best), null);
  const sections: Section[] = [];
  for (const page of Object.keys(PAGES) as Page[]) {
    const all = news.filter((e) => e !== front && pageOf(e) === page);
    if (!all.length) continue;
    // Chosen by weight, told in the order of the days. One line hidden alone would take the place of its own button.
    const chosen = new Set(all.length <= SHOWN[page] + 1 ? all : [...all].sort((a, b) => weightOf(b) - weightOf(a) || b.time - a.time).slice(0, SHOWN[page]));
    sections.push({ page, entries: all.filter((e) => chosen.has(e)), more: all.filter((e) => !chosen.has(e)) });
  }
  return { since, until: state.time, front, sections, count };
}

const FEW = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
const said = (n: number): string => FEW[n] ?? String(n);

/** « trois jours », as one would say it. */
export function spell(time: number): string {
  const days = Math.round(time / DAY_LENGTH);
  return time < DAY_LENGTH * 0.75 ? 'quelques heures' : days <= 1 ? 'un jour' : `${said(days)} jours`;
}

/** Kinds of news the summary names before it says « and more ». */
const NAMED = 4;

/** All of it in one sentence: « Trois jours ont passé : une naissance, deux découvertes et une dispute. » */
export function headline(g: Gazette): string {
  const time = spell(g.until - g.since);
  const passed = `${time.charAt(0).toUpperCase()}${time.slice(1)} ${time.startsWith('un ') ? 'a' : 'ont'} passé`;
  const told = (Object.entries(g.count) as Array<[Deed, number]>)
    .sort(([a], [b]) => DEEDS[b].weight - DEEDS[a].weight)
    .slice(0, NAMED)
    .map(([deed, n]) => (n === 1 ? DEEDS[deed].one : `${said(n)} ${DEEDS[deed].many}`));
  // A journal written before its lines said what they tell has news, but no names for them.
  if (!told.length) return g.sections.length ? `${passed}. Voici ce que le journal en garde.` : `${passed}, sans histoire.`;
  const last = told.pop();
  return `${passed} : ${told.length ? `${told.join(', ')} et ` : ''}${last}.`;
}

/** Whether there is enough to tell to stop someone on their way in: one great thing, or a few small ones. */
export function worthTelling(g: Gazette): boolean {
  return (Object.entries(g.count) as Array<[Deed, number]>).reduce((sum, [deed, n]) => sum + n * DEEDS[deed].weight, 0) >= 6;
}
