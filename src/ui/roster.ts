import { sweetheart } from '../sim/bonds';
import { activity } from '../sim/daily';
import { CRAFTS, childrenOf, partnerOf } from '../sim/people';
import { formatPop, population } from '../sim/ranks';
import { ADULT_AGE } from '../sim/sim';
import type { GameState, Settler } from '../sim/types';
import { ageOf, capitalize } from './person';
import { portraitOf } from './icons';
import './roster.css';

/**
 * Everyone who lives here, home by home, and what each one is at right now.
 * It stands beside the village rather than over it: one reads that Maya is
 * carving a flute, clicks, and is there.
 */

export interface Home {
  /** « Chez Axelle et Elsa » */
  title: string;
  members: Settler[];
}

/** Homes in the order they were founded: a couple, or whoever raises a child alone, and the children still under their roof; then those who live on their own. */
export function homesOf(state: GameState): Home[] {
  const housed = new Set<Settler>();
  const homes: Home[] = [];
  for (const s of state.settlers) {
    if (housed.has(s)) continue;
    const partner = partnerOf(state, s);
    const heads = partner ? [s, partner] : [s];
    // Whoever has found someone, or raises little ones, has a home of their own.
    const settled = (c: Settler): boolean => !!partnerOf(state, c) || childrenOf(state, c).length > 0;
    const children = [...new Set(heads.flatMap((h) => childrenOf(state, h)))].filter((c) => !housed.has(c) && !settled(c));
    if (!partner && !children.length) continue;
    const members = [...heads, ...children.sort((a, b) => b.age - a.age)];
    for (const m of members) housed.add(m);
    homes.push({ title: `Chez ${heads.map((h) => h.name).join(' et ')}`, members });
  }
  const alone = state.settlers.filter((s) => !housed.has(s));
  if (alone.length) homes.push({ title: homes.length ? 'Sans attache' : 'Au village', members: alone });
  return homes;
}

/** What calls for a look, if anything: trouble first, then what makes the heart beat. */
export function signOf(state: GameState, s: Settler): { emoji: string; why: string } | null {
  if (s.sick > 0) return { emoji: '🤒', why: 'De la fièvre' };
  if (s.hunger < 15) return { emoji: '🍞', why: 'Le ventre vide' };
  if (s.cold) return { emoji: '🥶', why: 'A froid' };
  if (s.mood < 25) return { emoji: '😢', why: 'Le cœur gros' };
  if (s.age >= ADULT_AGE && !partnerOf(state, s) && sweetheart(state, s)) return { emoji: '♥', why: 'Le cœur qui bat' };
  return null;
}

const role = (s: Settler): string => (s.age < ADULT_AGE || s.elder ? ageOf(s) : s.craft ? CRAFTS[s.craft].title : '');

interface Line {
  root: HTMLButtonElement;
  /** Writes only what changed: a line under the pointer, or being read, stays put. */
  show(state: GameState, s: Settler): void;
}

function lineOf(s: Settler): Line {
  const make = (tag: string, className = ''): HTMLElement => Object.assign(document.createElement(tag), { className });
  const root = Object.assign(document.createElement('button'), { type: 'button' as const, className: 'soul' });
  root.dataset.person = String(s.id);
  const [face, words, sign] = [make('span', 'portrait'), make('span', 'soul-words'), make('span', 'soul-sign')];
  const [name, what, now] = [make('strong'), make('em'), make('small')];
  name.textContent = s.name;
  words.append(name, ' ', what, now);
  root.append(face, words, sign);
  let said = '';
  let seen = '';
  let marked = '';
  return {
    root,
    show(state, s) {
      const url = portraitOf(s) ?? '';
      if (url !== seen) {
        seen = url;
        face.replaceChildren(...(url ? [Object.assign(document.createElement('img'), { src: url, alt: '' })] : []));
      }
      const doing = activity(state, s);
      const text = `${doing.emoji} ${capitalize(doing.text)}`;
      if (text !== said) {
        said = text;
        now.textContent = text;
      }
      const is = role(s);
      if (what.textContent !== is) what.textContent = is;
      const mark = signOf(state, s);
      if ((mark?.emoji ?? '') !== marked) {
        marked = mark?.emoji ?? '';
        sign.textContent = marked;
        sign.title = mark?.why ?? '';
      }
    },
  };
}

export class Roster {
  private readonly root = document.getElementById('folk') as HTMLElement;
  private readonly list = document.getElementById('folk-list') as HTMLElement;
  private readonly count = document.getElementById('folk-count') as HTMLElement;
  private readonly opener = document.getElementById('to-folk') as HTMLButtonElement;
  private lines = new Map<number, Line>();
  private world: GameState | null = null;
  /** Who lives with whom, as the list was last laid out. */
  private laid = '';
  private wanted = false;

  constructor(private readonly look: (id: number) => void) {
    this.list.addEventListener('click', (e) => {
      const id = (e.target as Element).closest<HTMLElement>('[data-person]')?.dataset.person;
      if (id) this.look(Number(id));
    });
  }

  get open(): boolean {
    return this.wanted;
  }
  toggle(on = !this.wanted): void {
    this.wanted = on;
    this.opener.setAttribute('aria-expanded', String(on));
  }

  /** `aside` while someone's card stands in its place. */
  update(state: GameState, aside: boolean): void {
    const up = this.wanted && !aside && state.settlers.length > 0;
    this.root.hidden = !up;
    const n = String(state.settlers.length);
    const badge = this.opener.querySelector('.badge')!;
    if (badge.textContent !== n) badge.textContent = n;
    if (!up) return;
    if (this.world !== state) {
      this.world = state;
      this.lines.clear();
      this.laid = '';
    }
    const homes = homesOf(state);
    const plan = homes.map((h) => `${h.title}:${h.members.map((m) => m.id).join()}`).join('|');
    if (plan !== this.laid) {
      this.laid = plan;
      this.lay(homes);
    }
    for (const s of state.settlers) this.lines.get(s.id)?.show(state, s);
    const crowd = population(state) - state.settlers.length;
    const text = crowd > 0 ? `et ${formatPop(crowd)} visages encore inconnus` : 'Ce que chacun fait';
    if (this.count.textContent !== text) this.count.textContent = text;
  }

  private lay(homes: readonly Home[]): void {
    const kept = new Map<number, Line>();
    const focused = (document.activeElement as HTMLElement | null)?.dataset?.person;
    const { scrollTop } = this.list;
    this.list.replaceChildren(
      ...homes.map((home) => {
        const box = document.createElement('section');
        box.append(Object.assign(document.createElement('h3'), { textContent: home.title }));
        for (const s of home.members) {
          const line = this.lines.get(s.id) ?? lineOf(s);
          kept.set(s.id, line);
          box.append(line.root);
        }
        return box;
      }),
    );
    this.lines = kept;
    this.list.scrollTop = scrollTop;
    if (focused) kept.get(Number(focused))?.root.focus({ preventScroll: true });
  }
}
