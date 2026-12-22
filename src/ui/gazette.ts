import { DEEDS, PAGES, gazetteOf, headline, pageOf, worthTelling, type Gazette, type Page, type Section } from '../sim/gazette';
import { DAY_LENGTH, SEASONS, SEASON_DAYS, seasonOf } from '../sim/seasons';
import type { GameState, LogEntry, Settler } from '../sim/types';
import { headOf, leaveBeside } from './dialog';
import { showTopic, topics, type Topic } from './explain';
import { portraitOf } from './icons';
import './gazette.css';

/**
 * The gazette: what happened while one was not looking, on one page. It comes
 * by itself to whoever returns after a while, and can be read at any moment.
 * A face leads to its owner, a discovery to its card.
 */

/** What can be read: since one left, or the last days whether one was there or not. */
type Span = 'away' | 'days' | 'season' | 'all';
const SPANS: ReadonlyArray<readonly [Span, string]> = [['away', 'Ton absence'], ['days', 'Trois jours'], ['season', 'La saison'], ['all', 'Tout']];

/** The emoji a line of the journal starts with; and the one it has further on, which says what it is about. */
const LEAD = /^(\p{Extended_Pictographic}\uFE0F?)\s*/u;
const INSIDE = /\p{Extended_Pictographic}\uFE0F?/u;

/** What stands for a line that shows nothing of itself. */
const STANDS: Record<Page, string> = { folk: '💬', mind: '💡', hands: '🏠', world: '📜' };

const dayOf = (time: number): number => Math.floor(time / DAY_LENGTH) + 1;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

export interface GazetteHooks {
  state(): GameState;
  /** Goes to someone and stays by their side. */
  meet(id: number): void;
}

export class Newsstand {
  private dialog: HTMLDialogElement | null = null;
  private since = 0;
  private span: Span = 'days';
  /** When one last came back from somewhere: read again on demand, for as long as it is still recent. */
  private left: { state: GameState; time: number; back: number } | null = null;

  constructor(private readonly hooks: GazetteHooks) {}

  /** What there is to tell someone who left at that moment, or null when it can wait. */
  missed(since: number): Gazette | null {
    const state = this.hooks.state();
    const g = gazetteOf(state, since);
    if (!worthTelling(g)) return null;
    this.left = { state, time: since, back: state.time };
    return g;
  }

  /** Opens it on what happened since then, or on the last few days. */
  open(since?: number): void {
    if (this.dialog || document.querySelector('dialog[open], #tour')) return;
    const state = this.hooks.state();
    if (since !== undefined) this.left = { state, time: since, back: state.time };
    // An absence of long ago is no longer one.
    if (this.left && (this.left.state !== state || state.time - this.left.back > DAY_LENGTH)) this.left = null;
    this.span = this.left ? 'away' : 'days';
    const dialog = el('dialog', { id: 'gazette' });
    dialog.dataset.key = 'g';
    this.dialog = dialog;
    dialog.append(headOf(dialog, { title: '🗞️ La gazette du village', note: '' }), el('div', { id: 'gazette-body' }));
    dialog.addEventListener('click', (e) => this.press(e.target as Element));
    dialog.addEventListener('close', () => {
      dialog.remove();
      this.dialog = null;
    });
    leaveBeside(dialog);
    document.body.append(dialog);
    this.print();
    dialog.showModal();
  }

  private press(on: Element): void {
    const span = on.closest<HTMLElement>('[data-span]')?.dataset.span as Span | undefined;
    if (span) {
      this.span = span;
      this.print();
      this.dialog?.querySelector<HTMLElement>(`[data-span="${span}"]`)?.focus();
      return;
    }
    const more = on.closest<HTMLElement>('[data-more]');
    if (more) {
      const list = more.closest('section');
      list?.classList.add('whole');
      list?.querySelector<HTMLElement>('.late button, .late')?.focus();
      more.remove();
      return;
    }
    const id = on.closest<HTMLElement>('[data-person]')?.dataset.person;
    if (!id) return;
    this.dialog?.close();
    this.hooks.meet(Number(id));
  }

  private sinceOf(state: GameState): number {
    if (this.span === 'away') return this.left?.time ?? 0;
    if (this.span === 'days') return state.time - 3 * DAY_LENGTH;
    const season = SEASON_DAYS * DAY_LENGTH;
    return this.span === 'season' ? Math.floor(state.time / season) * season : -1;
  }

  private print(): void {
    const state = this.hooks.state();
    const body = this.dialog?.querySelector('#gazette-body');
    if (!body) return;
    this.since = Math.max(-1, this.sinceOf(state));
    const g = gazetteOf(state, this.since);
    const about = topics(state);
    const note = this.dialog!.querySelector('.sheet-note')!;
    note.textContent = headline(g);
    const spans = el(
      'div',
      { className: 'segmented gazette-spans' },
      ...SPANS.filter(([span]) => span !== 'away' || this.left).map(([span, name]) => {
        const b = el('button', { type: 'button', className: span === this.span ? 'on' : '', textContent: span === 'season' ? SEASONS[seasonOf(state)].name : name });
        b.dataset.span = span;
        b.setAttribute('aria-pressed', String(span === this.span));
        return b;
      }),
    );
    spans.setAttribute('role', 'group');
    spans.setAttribute('aria-label', 'Depuis quand');
    const nothing = !g.front && !g.sections.length;
    body.replaceChildren(
      spans,
      ...(g.front ? [this.line(state, g.front, about, true)] : []),
      nothing ? el('p', { className: 'empty' }, 'Rien que des jours tranquilles. Cela aussi, c’est une nouvelle.') : el('div', { className: 'gazette-pages' }, ...g.sections.map((s) => this.section(state, s, about))),
    );
    this.dialog!.scrollTop = 0;
  }

  private section(state: GameState, s: Section, about: (text: string) => Topic | null): HTMLElement {
    // Everything stands at its own day: what was left out opens in its place, among the rest.
    const late = new Set(s.more);
    const lines = [...s.entries, ...s.more].sort((a, b) => a.time - b.time || a.id - b.id);
    const list = el(
      'ul',
      {},
      ...lines.map((e) => el('li', late.has(e) ? { className: 'late' } : {}, this.line(state, e, about))),
    );
    const box = el('section', { className: `gazette-${s.page}` }, el('h2', {}, PAGES[s.page]), list);
    if (s.more.length) {
      const more = el('button', { type: 'button', className: 'gazette-more', textContent: `Et ${s.more.length} autres nouvelles` });
      more.dataset.more = '';
      box.append(more);
    }
    return box;
  }

  /** One piece of news: who or what it is about, what happened, and which day. */
  private line(state: GameState, e: LogEntry, about: (text: string) => Topic | null, front = false): HTMLElement {
    const [, lead] = LEAD.exec(e.text) ?? [];
    const words = lead ? e.text.replace(LEAD, '') : e.text;
    const page = pageOf(e) ?? 'world';
    const people = (e.who ?? []).map((id) => state.settlers.find((s) => s.id === id)).filter((s): s is Settler => !!s);
    const topic = page === 'folk' ? null : about(e.text);
    const emoji = lead ?? topic?.emoji ?? INSIDE.exec(words)?.[0] ?? (e.what ? DEEDS[e.what].emoji : STANDS[page]);
    const look = el('span', { className: 'gazette-look' });
    // Of people one sees the faces, of things the thing, and of the front page both.
    const faces = page === 'folk' ? people.slice(0, front ? 3 : 2) : front ? people.slice(0, 1) : [];
    if (!faces.length || topic) look.append(el('span', { className: 'art' }, emoji));
    for (const s of faces) {
      const src = portraitOf(s);
      if (src) look.append(el('img', { src, alt: '' }));
    }
    if (faces.length && !topic && emoji) look.append(el('span', { className: 'gazette-mark' }, emoji));
    const text = el('span', { className: 'gazette-words' }, el('span', { className: 'gazette-day' }, `Jour ${dayOf(e.time)}`), el(front ? 'strong' : 'span', {}, words));
    const to = topic ? null : people[0];
    const row = topic || to ? el('button', { type: 'button' }, look, text) : el('div', {}, look, text);
    row.className = front ? 'gazette-front' : 'gazette-line';
    if (topic) {
      row.title = 'En savoir plus';
      row.addEventListener('click', () => showTopic(topic));
    } else if (to) {
      row.title = `Aller voir ${to.name}`;
      row.dataset.person = String(to.id);
    }
    return row;
  }
}

/** Real time without a sign of life after which one is said to have been away. */
export const AWAY = 10 * 60_000;

/** Notices that someone is back after a while: the screen was left on, and the village went on living in front of nobody. */
export class Absence {
  private seen: number;
  private since = 0;

  constructor(private readonly clock: () => number = () => performance.now()) {
    this.seen = clock();
  }

  /** A sign of life, at this hour of the village. Gives the hour at which one had left, when it was long enough ago. */
  back(time: number): number | null {
    const now = this.clock();
    const gone = now - this.seen >= AWAY ? this.since : null;
    this.seen = now;
    this.since = time;
    return gone;
  }
}
