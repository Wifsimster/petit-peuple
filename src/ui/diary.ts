import { TOOLS } from '../sim/catalog';
import { DREAMS } from '../sim/people';
import { DAY_LENGTH } from '../sim/seasons';
import { THINGS } from '../sim/things';
import type { Moment } from '../sim/types';
import { WORKSHOPS } from '../sim/workshops';
import { escapeHtml } from './chat';

/**
 * The notebook of a life, made pleasant to read: a small picture beside each
 * line, things that belong together told in one breath, and names one can
 * follow. The notebook itself holds plain sentences, which the mind reads too:
 * everything here is told from them, so that old villages are illustrated as well.
 */

/** One line of the notebook; what was gathered from several days covers them all. */
export interface Line {
  emoji: string;
  text: string;
  day: number;
  until: number;
}

const dayOf = (time: number): number => Math.floor(time / DAY_LENGTH) + 1;

/** What someone holds in the sentence, or got from the creator: the picture is the thing itself. */
const OBJECTS: ReadonlyArray<[string, string]> = [...Object.values(THINGS), ...Object.values(TOOLS)].map((d): [string, string] => [d.name, d.emoji]).sort((a, b) => b[0].length - a[0].length);
const objectIn = (text: string): string | undefined => OBJECTS.find(([name]) => text.includes(name))?.[1];
const toolIn = (text: string): string | undefined => Object.values(TOOLS).find((d) => text.startsWith(`A fabriqué ${d.one}`))?.emoji;
const placeIn = (text: string): string | undefined => Object.values(WORKSHOPS).find((d) => text.startsWith(`S’occupe d’un nouvel endroit : ${d.the}`))?.emoji;

/** From the most precise to the vaguest: the first that fits gives its picture. */
const SIGNS: ReadonlyArray<[RegExp, string | ((text: string) => string | undefined)]> = [
  [/^Ouvre les yeux|^La naissance /, '👶'],
  [/^S’est lié·e d’amitié|^Ne quitte plus/, '🤝'],
  [/^S’est disputé·e/, '💢'],
  [/^A fait la paix/, '🤗'],
  [/^Pense à .+ toute la journée$/, '♥'],
  [/^Partage sa vie avec/, '❤'],
  [/^A fabriqué /, toolIn],
  [/^S’occupe d’un nouvel endroit/, placeIn],
  [/^(?:A fait|A offert) | lui a offert |^Cadeau du créateur/, objectIn],
  [/ veillé sur sa fièvre$|grande fièvre$/, '🤒'],
  [/^A attrapé un gros rhume$/, '🤧'],
  [/ancêtres|^S’est recueilli·e| n’a pas survécu |(?: n’est jamais revenu| que ses traces)$/, '🕯️'],
  [/anciens du village/, '🧓'],
  [/^A quitté l’enfance$|^A vu grandir/, '🌱'],
  [/^A regardé .+ travailler/, '🔨'],
  [/^A écouté|^A raconté/, '🌙'],
  [/^Un câlin du créateur$/, '🤗'],
  [/^Une manne/, '🍞'],
  [/^Leçon du créateur/, '🎓'],
  [/^Le créateur a montré la voie/, '🧭'],
  [/^Est la voix du sanctuaire/, '🙏'],
  [/^Le créateur lui a dit/, '💬'],
  [/idée|^A trouvé avant tout le monde/, '💡'],
  [/coutume/, '🌿'],
  [/^A posé la dernière pierre/, '🏛️'],
  [/ parti·e fonder /, '🏘️'],
  [/ parti·e en pionnier /, '🎒'],
  [/ la mer|^La mer /, '⛵'],
  [/tour complet de l’île$/, '🧭'],
];

/** The picture that goes with a line of the notebook. */
export function glyphOf(text: string): string {
  const dream = Object.values(DREAMS).find((d) => d.memory === text);
  if (dream) return dream.emoji;
  for (const [shape, sign] of SIGNS) {
    if (!shape.test(text)) continue;
    const emoji = typeof sign === 'string' ? sign : sign(text);
    if (emoji) return emoji;
  }
  return '✨';
}

const listed = (names: readonly string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : (names[0] ?? ''));
const FRIEND = /^S’est lié·e d’amitié avec (.+)$/;
const NURSE = /^(.+) a veillé sur sa fièvre$/;
const MADE = /^A fait (.+) de ses mains$/;
const GAVE = /^A offert (.+) à ([^ ]+)$/;

/**
 * The notebook, told in fewer and fuller lines, oldest first: friendships made
 * one after the other, those who watched over the same fever, and a present
 * together with the hands that made it.
 */
export function linesOf(moments: readonly Moment[]): Line[] {
  const out: Array<Line & { names?: string[]; made?: string }> = [];
  for (const { time, text } of moments) {
    const day = dayOf(time);
    const last = out[out.length - 1];
    const today = out.filter((l) => l.until === day);
    if (today.some((l) => l.text === text)) continue;
    const friend = FRIEND.exec(text)?.[1];
    if (friend) {
      if (last?.names && FRIEND.test(last.text)) {
        if (!last.names.includes(friend)) last.names.push(friend);
        last.text = `S’est lié·e d’amitié avec ${listed(last.names)}`;
        last.until = day;
      } else out.push({ emoji: glyphOf(text), text, day, until: day, names: [friend] });
      continue;
    }
    const nurse = NURSE.exec(text)?.[1];
    if (nurse) {
      const others = today.find((l) => l.names && / veillé sur sa fièvre$/.test(l.text));
      if (others?.names) {
        others.names.push(nurse);
        others.text = `${listed(others.names)} ont veillé sur sa fièvre`;
      } else out.push({ emoji: glyphOf(text), text, day, until: day, names: [nurse] });
      continue;
    }
    const [, given, to] = GAVE.exec(text) ?? [];
    const work = given && today.find((l) => l.made === given);
    if (work) {
      work.text = `A fait ${given} pour ${to}`;
      delete work.made;
      continue;
    }
    const made = MADE.exec(text)?.[1];
    out.push({ emoji: glyphOf(text), text, day, until: day, ...(made ? { made } : {}) });
  }
  return out.map(({ emoji, text, day, until }) => ({ emoji, text, day, until }));
}

/** A sentence ready for the page: the names of those who live here lead to them. */
export function withNames(text: string, people: ReadonlyMap<string, number>): string {
  const safe = escapeHtml(text);
  if (!people.size) return safe;
  const names = [...people.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return safe.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join('|')})(?![\\p{L}\\p{N}])`, 'gu'), (name) => `<button type="button" class="named" data-person="${people.get(name)}" title="Voir ${name}">${name}</button>`);
}
