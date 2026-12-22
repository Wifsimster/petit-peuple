/**
 * The pieces of a conversation with an LLM, after shadcn/ui's chat components
 * (Message, Bubble, Marker, MessageScroller and the prompt input), rewritten
 * without React nor Tailwind: the game has no runtime dependency. The names and
 * the anatomy are theirs; the colours and shapes are the game's (chat.css).
 *
 * Everything that draws returns HTML: the HUD redraws by comparing strings.
 */
import type { ChatLine, LogEntry, Prayer } from '../sim/types';
import './chat.css';

export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** Whose side of the conversation a message sits on: theirs at the start, the player's at the end. */
export type Align = 'start' | 'end';
/** `primary` is the player, `muted` a settler, `outline` a prayer still waiting for its answer. */
export type BubbleVariant = 'primary' | 'muted' | 'outline';

/** A settler's line with the gestures they put between asterisks set apart, as an LLM writes them. */
export function richText(text: string): string {
  return escapeHtml(text).replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
}

/** The surface a message is written on. `html` is already safe. */
export function bubble(html: string, variant: BubbleVariant = 'muted'): string {
  return `<div class="bubble" data-variant="${variant}"><div class="bubble-content">${html}</div></div>`;
}

export interface MessageParts {
  align?: Align;
  /** A short mark for who speaks: an emoji or an initial. */
  avatar?: string;
  /** Address of a portrait, shown instead of the mark. */
  face?: string | null;
  /** The tint of the avatar, in degrees: each speaker keeps their own. */
  hue?: number;
  /** Who speaks, above the bubble. Plain text. */
  header?: string;
  /** What is said: one or several bubbles, already drawn. */
  content: string;
  /** Extra classes and attributes for the row, already safe. */
  className?: string;
  attrs?: string;
}

/** One turn of the conversation: avatar, name and bubble, on the side of whoever speaks. */
export function message({ align = 'start', avatar, face, hue, header, content, className, attrs }: MessageParts): string {
  return (
    `<div class="message${className ? ` ${className}` : ''}" data-align="${align}"${attrs ? ` ${attrs}` : ''}>` +
    (face
      ? `<span class="message-avatar face" aria-hidden="true"${hue === undefined ? '' : ` style="--hue:${hue}"`}><img src="${escapeHtml(face)}" alt=""></span>`
      : avatar
        ? `<span class="message-avatar" aria-hidden="true"${hue === undefined ? '' : ` style="--hue:${hue}"`}>${escapeHtml(avatar)}</span>`
        : '') +
    `<div class="message-content">${header ? `<div class="message-header">${escapeHtml(header)}</div>` : ''}${content}</div></div>`
  );
}

/** What is not said by anyone: an event, a system note. `html` is already safe. */
export function marker(html: string, className = '', attrs = ''): string {
  return `<div class="marker${className ? ` ${className}` : ''}"${attrs ? ` ${attrs}` : ''}><span class="marker-content">${html}</span></div>`;
}

/** Someone is finding their words. */
export function typing(who: string): string {
  return `<div class="marker typing" role="status"><span class="marker-content"><span class="shimmer">${escapeHtml(who)} réfléchit</span><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></span></div>`;
}

/** "Name : words" as the game writes a spoken line, split into who and what. Null when the line is not someone speaking. */
export function spoken(text: string): { who: string; words: string } | null {
  const said = /^([\p{L}\p{M}'’. -]{1,24}?) : ([\s\S]+)$/u.exec(text);
  return said ? { who: said[1]!, words: said[2]! } : null;
}

/** The first letter of a name, for an avatar. */
export const initial = (name: string): string => [...name.trim()][0]?.toUpperCase() ?? '?';

/** A tint that a name always gets again. */
export function hueOf(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + (c.codePointAt(0) ?? 0)) % 360;
  return h;
}

/** Finds the portrait of whoever bears a name; the HUD, which knows the people, sets it. */
export const gallery: { of(name: string): string | null } = { of: () => null };

/** A settler speaking: their portrait or their initial, their name, their words. A line that names nobody still gets a bubble. */
function settlerMessage(text: string, className = '', attrs = ''): string {
  const said = spoken(text);
  return said
    ? message({ avatar: initial(said.who), face: gallery.of(said.who), hue: hueOf(said.who), header: said.who, content: bubble(richText(said.words)), className, attrs })
    : message({ avatar: '💬', content: bubble(richText(text)), className, attrs });
}

/** What the player's own lines start with in the journal, and what stands above the bubble instead. */
const OWN: [prefix: string, header?: string][] = [['Toi : '], ['Toi, au sanctuaire : ', 'Au sanctuaire']];

/**
 * A line of the journal, over the map: what the player said on their side, what
 * a settler answered on theirs, and everything that merely happened as a marker.
 * `className` and `attrs` go on the row whatever its shape; `faces` are the
 * portraits of those a marker is about.
 */
export function journalLine(entry: Pick<LogEntry, 'kind' | 'text'>, className = '', attrs = '', faces: readonly string[] = []): string {
  const cls = `entry ${entry.kind}${className ? ` ${className}` : ''}`;
  if (entry.kind === 'creator') {
    const own = OWN.find(([prefix]) => entry.text.startsWith(prefix));
    if (own) return message({ align: 'end', header: own[1], content: bubble(escapeHtml(entry.text.slice(own[0].length)), 'primary'), className: cls, attrs });
  }
  if (entry.kind === 'settler' && spoken(entry.text)) return settlerMessage(entry.text, cls, attrs);
  if (!faces.length) return marker(escapeHtml(entry.text), cls, attrs);
  const seen = faces.map((src) => `<img src="${escapeHtml(src)}" alt="">`).join('');
  return marker(`<span class="entry-faces" aria-hidden="true">${seen}</span><span>${escapeHtml(entry.text)}</span>`, `${cls} faced`, attrs);
}

/**
 * Brings a list to what it should show, one element per piece of HTML, touching only what changed:
 * the line being read, pointed at or read aloud stays the same one while others come and go.
 */
export function relay(box: HTMLElement, had: ReadonlyMap<string, Element>, wanted: readonly string[]): Map<string, Element> {
  const now = new Map<string, Element>();
  const mould = document.createElement('template');
  for (const html of wanted) {
    let node = had.get(html);
    if (!node) {
      mould.innerHTML = html;
      node = mould.content.firstElementChild!;
    }
    now.set(html, node);
  }
  // The leavers first: those that stay are then in their place already, and moving one would drop its focus.
  const staying = new Set(now.values());
  for (const node of [...box.children]) if (!staying.has(node)) node.remove();
  let at = box.firstElementChild;
  for (const node of staying) {
    if (node === at) at = at.nextElementSibling;
    else box.insertBefore(node, at);
  }
  return now;
}

/** A line of the conversation held at the sanctuary. */
export function chatLine(line: Pick<ChatLine, 'kind' | 'text'>): string {
  if (line.kind === 'creator') return message({ align: 'end', content: bubble(escapeHtml(line.text), 'primary') });
  if (line.kind === 'settler') return settlerMessage(line.text);
  return marker(escapeHtml(line.text));
}

/** A prayer still unanswered, among the messages. */
export function prayerLine(prayer: Pick<Prayer, 'text'>): string {
  return message({ avatar: '🙏', header: 'Une prière', content: bubble(`« ${escapeHtml(prayer.text)} »`, 'outline') });
}

/** What an empty conversation shows instead of nothing. */
export function emptyState(icon: string, title: string, hint: string): string {
  return `<div class="message-scroller-empty"><span aria-hidden="true">${escapeHtml(icon)}</span><strong>${escapeHtml(title)}</strong><p>${escapeHtml(hint)}</p></div>`;
}

/**
 * The list of messages: it follows the conversation while the reader is at the
 * bottom, stays put when they scrolled up to read, and then offers a way back.
 */
export class MessageScroller {
  private html = '';
  private readonly button: HTMLButtonElement;

  constructor(private readonly viewport: HTMLElement) {
    viewport.classList.add('message-scroller');
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'message-scroller-button';
    this.button.title = 'Revenir aux derniers messages';
    this.button.setAttribute('aria-label', this.button.title);
    this.button.innerHTML = ARROW_DOWN;
    this.button.hidden = true;
    viewport.after(this.button);
    this.button.addEventListener('click', () => this.toBottom(true));
    viewport.addEventListener('scroll', () => this.sync(), { passive: true });
  }

  private get atBottom(): boolean {
    const v = this.viewport;
    return v.scrollHeight - v.scrollTop - v.clientHeight < 24;
  }

  private sync(): void {
    this.button.hidden = this.atBottom;
  }

  toBottom(smooth = false): void {
    this.viewport.scrollTo({ top: this.viewport.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    this.button.hidden = true;
  }

  /** Draws the conversation when it changed. */
  render(html: string): void {
    if (html === this.html) return;
    const follow = this.atBottom || !this.html;
    this.html = html;
    this.viewport.innerHTML = html;
    if (follow) this.toBottom();
    else this.sync();
  }
}

/**
 * The prompt input: a field that grows with what is written, sends on Enter
 * (Shift+Enter breaks the line) and whose button wakes up once there is
 * something to say.
 */
export class Composer {
  readonly input: HTMLTextAreaElement;
  private readonly submit: HTMLButtonElement | null;

  constructor(
    form: HTMLFormElement,
    private readonly send: (text: string) => void,
  ) {
    form.classList.add('composer');
    const input = form.querySelector('textarea');
    if (!input) throw new Error('Zone de saisie sans champ');
    this.input = input;
    this.submit = form.querySelector('button[type="submit"]');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.flush();
    });
    input.addEventListener('input', () => this.sync());
    input.addEventListener('keydown', (e) => {
      // Enter while composing an accent or a kana chooses it: it is not a message yet.
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      this.flush();
    });
    // A click anywhere on the frame writes in it, as in a single field.
    form.addEventListener('click', (e) => {
      if (e.target === form) input.focus();
    });
    this.sync();
  }

  get value(): string {
    return this.input.value;
  }

  /** Writes for the player: dictated words, for instance. */
  set value(text: string) {
    this.input.value = text;
    this.sync();
  }

  /** Sends what is written, if anything. */
  flush(): void {
    const text = this.input.value.trim();
    if (!text) return;
    this.value = '';
    this.send(text);
  }

  private sync(): void {
    const input = this.input;
    if (this.submit) this.submit.disabled = !input.value.trim();
    input.style.height = 'auto';
    // Nothing to measure while hidden: the field keeps the one line of its CSS.
    if (input.scrollHeight) input.style.height = `${input.scrollHeight}px`;
  }
}

const ARROW_DOWN =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>';
