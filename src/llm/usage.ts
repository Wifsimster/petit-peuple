/**
 * What the game itself spent on a mind: counted here, request by request,
 * from what each answer reports. It is the game's own share only; how much
 * of a subscription is left is not something its tool tells.
 */
export interface Usage {
  /** Tokens read by the model (prompt, cache included). */
  input: number;
  /** Tokens written by the model (thinking included). */
  output: number;
  /** What the request would cost at pay-as-you-go prices, in dollars, when the provider says. */
  cost?: number;
}

export interface Tally {
  requests: number;
  input: number;
  output: number;
  cost: number;
}

export interface UsageBook {
  /** Local day the `today` tallies belong to, as YYYY-MM-DD. */
  day: string;
  today: Record<string, Tally>;
  total: Record<string, Tally>;
  /** Most requests a mind may answer in a day; 0 means no limit. */
  limit: number;
  /** How often the settlers speak up on their own. It never touches the answers to the player's own messages. */
  talk: Talk;
}

/** How talkative the village is, from the home screen. Kept with the limit: both decide what the game may spend. */
export const TALKS = ['quiet', 'normal', 'chatty'] as const;
export type Talk = (typeof TALKS)[number];

/** Daily limits offered on the home screen. */
export const LIMITS = [0, 50, 150, 400] as const;
export const USAGE_KEY = 'petit-peuple-usage';

const ZERO: Tally = { requests: 0, input: 0, output: 0, cost: 0 };

export function dayKey(date: Date = new Date()): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function emptyBook(day: string = dayKey()): UsageBook {
  return { day, today: {}, total: {}, limit: 0, talk: 'normal' };
}

/** A new day starts from zero; the totals stay. */
function rollover(book: UsageBook, day: string): void {
  if (book.day === day) return;
  book.day = day;
  book.today = {};
}

export function spentToday(book: UsageBook, provider: string, day: string = dayKey()): Tally {
  return book.day === day ? (book.today[provider] ?? ZERO) : ZERO;
}

export function spentInAll(book: UsageBook, provider: string): Tally {
  return book.total[provider] ?? ZERO;
}

/** True once this mind answered as many requests today as the player allows. */
export function overLimit(book: UsageBook, provider: string, day: string = dayKey()): boolean {
  return book.limit > 0 && spentToday(book, provider, day).requests >= book.limit;
}

const count = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);

function add(tallies: Record<string, Tally>, provider: string, usage: Usage | null): void {
  const t = tallies[provider] ?? { ...ZERO };
  t.requests += 1;
  t.input += count(usage?.input);
  t.output += count(usage?.output);
  t.cost += count(usage?.cost);
  tallies[provider] = t;
}

/** Counts one answered request. `usage` is null when the provider reports no tokens. */
export function record(book: UsageBook, provider: string, usage: Usage | null, day: string = dayKey()): void {
  rollover(book, day);
  add(book.today, provider, usage);
  add(book.total, provider, usage);
}

function readTallies(raw: unknown): Record<string, Tally> {
  const out: Record<string, Tally> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, t] of Object.entries(raw as Record<string, Partial<Tally> | null>)) {
    if (!t || typeof t !== 'object') continue;
    out[id] = { requests: Math.floor(count(t.requests)), input: count(t.input), output: count(t.output), cost: count(t.cost) };
  }
  return out;
}

/** Reads a stored book; anything unreadable gives an empty one. */
export function parseBook(text: string | null, day: string = dayKey()): UsageBook {
  const book = emptyBook(day);
  if (!text) return book;
  try {
    const raw = JSON.parse(text) as Partial<UsageBook> | null;
    if (!raw || typeof raw !== 'object') return book;
    book.total = readTallies(raw.total);
    if (raw.day === day) book.today = readTallies(raw.today);
    const limit = Math.floor(count(raw.limit));
    if ((LIMITS as readonly number[]).includes(limit)) book.limit = limit;
    if ((TALKS as readonly unknown[]).includes(raw.talk)) book.talk = raw.talk as Talk;
  } catch {
    // A damaged book only loses the count, never the game.
  }
  return book;
}

export function loadBook(): UsageBook {
  try {
    return parseBook(localStorage.getItem(USAGE_KEY));
  } catch {
    return emptyBook();
  }
}

export function saveBook(book: UsageBook): void {
  try {
    localStorage.setItem(USAGE_KEY, JSON.stringify(book));
  } catch {
    // The count simply will not be remembered.
  }
}

/** 950 → "950", 12 400 → "12,4 k", 3 200 000 → "3,2 M". */
export function compact(n: number): string {
  const short = (v: number): string => v.toFixed(1).replace('.', ',').replace(/,0$/, '');
  if (n >= 1e6) return `${short(n / 1e6)} M`;
  if (n >= 1e3) return `${short(n / 1e3)} k`;
  return String(Math.round(n));
}
