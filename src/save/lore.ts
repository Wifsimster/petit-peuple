import { CAUSES, type DeathCause, type Omen, type Toll } from '../sim/doom';
import { parseRecord, type RunRecord } from '../sim/run';

/**
 * What the game remembers from one world to the next: how the peoples before
 * died, what each of those deaths taught, and how far the best of them went.
 * A new people is born wary of what killed the others, and the mind that
 * leads it is told their lessons before every choice.
 *
 * It lives beside the settings (one localStorage key, mirrored to disk by the
 * server like the others), so it survives a new game, a new browser profile
 * and a reinstall.
 */

export const LORE_KEY = 'petit-peuple-lore';
const MAX_LESSONS = 40;
// Every fallen people is a run of the experiment: enough are kept to compare minds.
const MAX_FALLS = 200;

export interface Lesson {
  text: string;
  cause: DeathCause;
  /** Noted by the game from the facts, or drawn by the people's own mind when it fell. */
  by: 'game' | 'llm';
  people: string;
  day: number;
}

export interface FallenPeople {
  people: string;
  days: number;
  peak: number;
  cause: DeathCause;
  /** Their last words, when a mind wrote them. */
  epitaph?: string;
  at: number;
  /** Which mind led them and how it did; absent for peoples from before the record. */
  record?: RunRecord;
}

export interface Lore {
  version: 1;
  /** Worlds begun. */
  worlds: number;
  /** Every death of every world, by cause. */
  toll: Toll;
  lessons: Lesson[];
  falls: FallenPeople[];
  best: { days: number; peak: number };
}

export function emptyLore(): Lore {
  return { version: 1, worlds: 0, toll: {}, lessons: [], falls: [], best: { days: 0, peak: 0 } };
}

const isCause = (v: unknown): v is DeathCause => typeof v === 'string' && v in CAUSES;
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** Reads a stored lore, keeping only what is well formed. */
export function parseLore(raw: string | null): Lore {
  const lore = emptyLore();
  if (!raw) return lore;
  let obj: Partial<Lore>;
  try {
    obj = JSON.parse(raw) as Partial<Lore>;
  } catch {
    return lore;
  }
  if (!obj || typeof obj !== 'object') return lore;
  lore.worlds = count(obj.worlds);
  for (const cause of Object.keys(CAUSES) as DeathCause[]) {
    const n = count((obj.toll as Record<string, unknown> | undefined)?.[cause]);
    if (n) lore.toll[cause] = n;
  }
  for (const l of Array.isArray(obj.lessons) ? obj.lessons : []) {
    if (!l || !isCause(l.cause) || !text(l.text, 400)) continue;
    lore.lessons.push({ text: text(l.text, 400), cause: l.cause, by: l.by === 'llm' ? 'llm' : 'game', people: text(l.people, 40) || 'Un peuple sans nom', day: count(l.day) });
  }
  for (const f of Array.isArray(obj.falls) ? obj.falls : []) {
    if (!f || !isCause(f.cause)) continue;
    const epitaph = text(f.epitaph, 240);
    const record = parseRecord(f.record);
    lore.falls.push({ people: text(f.people, 40) || 'Un peuple sans nom', days: count(f.days), peak: count(f.peak), cause: f.cause, at: count(f.at), ...(epitaph ? { epitaph } : {}), ...(record ? { record } : {}) });
  }
  lore.lessons = lore.lessons.slice(-MAX_LESSONS);
  lore.falls = lore.falls.slice(-MAX_FALLS);
  lore.best = { days: count(obj.best?.days), peak: count(obj.best?.peak) };
  return lore;
}

/** Takes in what a world noted. Returns true when something was added. */
export function absorb(lore: Lore, news: readonly Omen[], now = Date.now()): boolean {
  for (const omen of news) {
    if (omen.kind === 'fall') {
      // A world noted before its peak was kept apart only says it in its own words.
      const peak = omen.peak ?? Number(/compté (\d+)/.exec(omen.text)?.[1] ?? 0);
      lore.falls.push({ people: omen.people, days: omen.day, peak, cause: omen.cause, at: now, ...(omen.record ? { record: omen.record } : {}) });
      lore.best = { days: Math.max(lore.best.days, omen.day), peak: Math.max(lore.best.peak, peak) };
    }
    lore.lessons.push({ text: omen.text, cause: omen.cause, by: 'game', people: omen.people, day: omen.day });
  }
  lore.lessons = lore.lessons.slice(-MAX_LESSONS);
  lore.falls = lore.falls.slice(-MAX_FALLS);
  return news.length > 0;
}

/** Counts the dead of a world into the memory of all worlds: `before` is what was already counted from it. */
export function countToll(lore: Lore, toll: Toll, before: Toll): void {
  for (const cause of Object.keys(toll) as DeathCause[]) {
    const more = (toll[cause] ?? 0) - (before[cause] ?? 0);
    if (more > 0) lore.toll[cause] = (lore.toll[cause] ?? 0) + more;
  }
}

/** What a fallen people's own mind drew from its end. */
export function addReflection(lore: Lore, people: string, cause: DeathCause, day: number, lesson: string, epitaph: string): void {
  const l = text(lesson, 400);
  if (l) lore.lessons.push({ text: l, cause, by: 'llm', people, day });
  const last = [...lore.falls].reverse().find((f) => f.people === people && f.days === day);
  const e = text(epitaph, 240);
  if (last && e) last.epitaph = e;
  lore.lessons = lore.lessons.slice(-MAX_LESSONS);
}

const tollLine = (toll: Toll): string =>
  (Object.keys(toll) as DeathCause[])
    .sort((a, b) => (toll[b] ?? 0) - (toll[a] ?? 0))
    .map((c) => `${toll[c]} ${CAUSES[c].of}`)
    .join(', ');

/**
 * The lessons of the peoples before, for the mind that leads the next one:
 * its own reflections first, then the most recent facts, one per people and cause.
 * Empty when there is nothing to tell.
 */
export function lessonsFor(lore: Lore, max = 8): string {
  if (!lore.lessons.length) return '';
  const seen = new Set<string>();
  const picked: Lesson[] = [];
  for (const l of [...lore.lessons].reverse().sort((a, b) => Number(b.by === 'llm') - Number(a.by === 'llm'))) {
    const key = `${l.people}|${l.cause}|${l.by}`;
    if (seen.has(key) || picked.length >= max) continue;
    seen.add(key);
    picked.push(l);
  }
  const lines = picked.map((l) => `- ${l.people}${l.by === 'llm' ? ' (leur propre conclusion)' : ''} : ${l.text}`);
  const dead = tollLine(lore.toll);
  return [
    `Mémoire des peuples d'avant (${lore.falls.length} ${lore.falls.length > 1 ? 'se sont éteints' : "s'est éteint"}${dead ? ` ; morts en tout : ${dead}` : ''}). Leurs leçons, payées cher :`,
    ...lines,
    'Ne refais pas leurs erreurs : ce qui les a tués peut te tuer aussi.',
  ].join('\n');
}

/** The legend a new people hears at birth, when others lived before. */
export function legendOf(lore: Lore): string {
  const last = lore.falls[lore.falls.length - 1];
  if (!last) return '';
  return `Une vieille légende court déjà parmi eux : avant eux, « ${last.people} » a vécu ${last.days} jours, puis s’est éteint, ${CAUSES[last.cause].of}. Ils s’en méfieront.`;
}

// ---- storage ---------------------------------------------------------------

export function loadLore(): Lore {
  try {
    return parseLore(localStorage.getItem(LORE_KEY));
  } catch {
    return emptyLore();
  }
}

export function saveLore(lore: Lore): void {
  try {
    localStorage.setItem(LORE_KEY, JSON.stringify(lore));
  } catch {
    // No storage: the memory lasts as long as the page.
  }
}
