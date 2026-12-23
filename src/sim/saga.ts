import { CAUSES, PROTECT, type DeathCause } from './doom';
import { SKILLS } from './catalog';
import { DAY_LENGTH, SEASON_DAYS, yearNumber } from './seasons';
import type { Ancestor, AnnalKind, Deed, GameState } from './types';

/**
 * What is left to tell of a people once nobody is there: a few dates out of
 * hundreds, the faces, what took them and what they leave behind. Everything
 * is read in their journal and their annals; nothing is written here.
 */

export interface Moment {
  time: number;
  emoji: string;
  text: string;
}

/** How much each kind of day says of a whole life: not how sorry one would be to have missed it, as in the gazette. */
const TELLING: Partial<Record<Deed, number>> = {
  arrival: 5, birth: 9, union: 8, death: 8, find: 6, belief: 8, name: 6, rank: 8, age: 7, trouble: 10, colony: 9,
  first: 6, custom: 4, build: 4, dream: 3, elder: 4, voyage: 3, love: 3, friend: 2, grown: 2,
};
/** The annals speak of the same days in their own words. */
const ANNALS: Record<AnnalKind, Deed> = { age: 'age', invention: 'find', monument: 'build', custom: 'custom', passing: 'death', winter: 'trouble', name: 'name', colony: 'colony', rank: 'rank', pioneers: 'voyage' };
const MARKS: Partial<Record<Deed, string>> = {
  arrival: '👣', birth: '👶', union: '❤', death: '🕯️', find: '💡', belief: '🙏', name: '💬', rank: '🏡', age: '📜', trouble: '🌪️', colony: '🏘️',
  first: '✨', custom: '🌿', build: '🏠', dream: '✨', elder: '🧓', voyage: '🧭', love: '💞', friend: '🤝', grown: '🌱',
};

/** An emoji at the head of a line says what it is about. */
const LEAD = /^(\p{Extended_Pictographic}\uFE0F?)\s*/u;
const SHORT = 118;
const LONG = 175;

/** The first words of a line, by whole sentences: a date in a life is one breath. */
export function brief(text: string): string {
  const sentences = text.match(/[^.!?…]+(?:[.!?…]+(?:\s»)?|$)/g) ?? [text];
  let out = '';
  for (const s of sentences) {
    if (out && out.length + s.length > SHORT) break;
    out += s;
  }
  out = out.trim();
  return out.length <= LONG ? out : `${out.slice(0, out.lastIndexOf(' ', LONG)).replace(/[\s,:;]+$/, '')}…`;
}

interface Candidate extends Moment {
  deed: Deed;
}

function candidates(state: GameState): Candidate[] {
  const all: Candidate[] = [];
  const told = (deed: Deed, time: number): Candidate | undefined => all.find((c) => c.deed === deed && Math.abs(c.time - time) < 2);
  for (const e of state.log) {
    if (!e.what || !TELLING[e.what]) continue;
    const lead = LEAD.exec(e.text)?.[1];
    all.push({ deed: e.what, time: e.time, emoji: lead ?? MARKS[e.what] ?? '📜', text: brief(e.text.replace(LEAD, '')) });
  }
  for (const a of state.chronicle) {
    const deed = ANNALS[a.kind];
    const same = told(deed, a.time);
    // The same day in both books: their own words are the ones to keep.
    if (same && a.text) same.text = brief(a.text);
    else if (!same) all.push({ deed, time: a.time, emoji: MARKS[deed] ?? '📜', text: brief(a.text ?? a.fact) });
  }
  return all.sort((a, b) => a.time - b.time);
}

/**
 * Their whole life in at most `max` dates, first to last. Each one is chosen
 * for what it says that the others have not said yet, and for the stretch of
 * their life nothing has been told of so far.
 */
export function saga(state: GameState, max = 9): Moment[] {
  const all = candidates(state);
  const end = state.doom.fallen?.time ?? state.time;
  const life = Math.max(DAY_LENGTH, end);
  const chosen: Candidate[] = [];
  const last = state.doom.fallen ? state.ancestors[state.ancestors.length - 1] : undefined;
  const closing: Moment[] = state.doom.fallen
    ? [{ time: end, emoji: '🕯️', text: last ? `${last.name} ferme les yeux en dernier. Après ${last.name}, plus personne.` : 'Il n’y a plus personne.' }]
    : [];
  const pool = new Set(all);
  // It always begins where they did, when their journal goes back that far.
  const dawn = all.find((c) => c.deed === 'arrival' && c.time < DAY_LENGTH / 2);
  if (dawn) {
    chosen.push(dawn);
    pool.delete(dawn);
  }
  const room = life / max;
  while (chosen.length + closing.length < max && pool.size) {
    let best: Candidate | null = null;
    let top = 0;
    for (const c of pool) {
      const alike = chosen.filter((o) => o.deed === c.deed).length;
      const near = Math.min(...[...chosen, ...closing].map((o) => Math.abs(o.time - c.time)), room * 1.5);
      const score = ((TELLING[c.deed] ?? 0) / (1 + alike * 1.4)) * (0.12 + 0.88 * Math.min(1, near / room));
      if (score > top) {
        top = score;
        best = c;
      }
    }
    if (!best || top < 0.8) break;
    chosen.push(best);
    pool.delete(best);
  }
  return [...chosen.sort((a, b) => a.time - b.time), ...closing].map(({ time, emoji, text }) => ({ time, emoji, text }));
}

/** What took them, the deadliest first, and what they never learnt that would have helped. */
export interface Blow {
  cause: DeathCause;
  dead: number;
  wanting: string[];
}

export function blows(state: GameState): Blow[] {
  return (Object.keys(state.doom.toll) as DeathCause[])
    .map((cause) => ({ cause, dead: state.doom.toll[cause] ?? 0, wanting: PROTECT[cause].filter((id) => !state.known.includes(id)).map((id) => SKILLS[id].name) }))
    .filter((b) => b.dead > 0)
    .sort((a, b) => b.dead - a.dead);
}

/** One sentence on a blow, for whoever watched it fall: what was missing, or that nothing was. */
export function regret(state: GameState, { cause, wanting }: Blow): string {
  if (cause === 'alone') return 'On ne tient pas longtemps sans personne à qui parler.';
  if (wanting.length) return `Ils n’ont jamais appris : ${wanting.map((w) => w.toLowerCase()).join(', ')}.`;
  if (cause === 'hunger') return state.stock.food < 1 ? 'Ils savaient se nourrir, mais il ne restait plus rien.' : 'Ils savaient pourtant se nourrir. Cela n’a pas suffi.';
  if (cause === 'strife') return 'Ils savaient se parler, et ne l’ont plus fait.';
  return `Ils savaient pourtant ce qu’il faut contre ${CAUSES[cause].name}. Cela n’a pas suffi.`;
}

export interface Trace {
  emoji: string;
  n: number;
  what: string;
}

/** Years nobody counts between the last fire and the first visit to the ruins. */
export const YEARS = 30;

/** A morning of early summer, long after: when one comes back to look at what is left. */
export const longAfter = (time: number): number => ((yearNumber({ time }) - 1 + YEARS) * 4 + 1) * SEASON_DAYS * DAY_LENGTH + DAY_LENGTH * 0.2;

/** What stays on the island and beyond, in numbers. */
export function traces(state: GameState): Trace[] {
  const works = state.buildings.filter((b) => b.kind === 'monument' && b.progress >= 1).length;
  const roofs = state.buildings.filter((b) => b.progress >= 1 && b.kind !== 'monument' && b.kind !== 'campfire' && b.kind !== 'farm').length;
  const own = state.inventions.length;
  const all: Array<[string, number, string, string]> = [
    ['🏠', roofs, 'bâtiment', 'bâtiments'],
    ['🗿', works, 'monument', 'monuments'],
    ['💡', state.known.length + own, 'savoir', 'savoirs'],
    ['🛠️', state.tools.length, 'outil', 'outils'],
    ['🌿', state.customs.length, 'coutume', 'coutumes'],
    ['🏘️', state.realm.settlements.length, 'village au loin', 'villages au loin'],
  ];
  return all.filter(([, n]) => n > 0).map(([emoji, n, one, many]) => ({ emoji, n, what: n > 1 ? many : one }));
}

/** Those whose faces were kept, the first gone first, and how many more there were. */
export function faces(state: GameState): { shown: Ancestor[]; more: number } {
  const shown = state.ancestors.filter((a) => a.look && a.id !== undefined);
  const dead = (Object.values(state.doom.toll) as number[]).reduce((a, b) => a + b, 0);
  return { shown, more: Math.max(0, Math.max(dead, state.ancestors.length) - shown.length) };
}
