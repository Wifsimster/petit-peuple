/**
 * What one hears of a village where thirty people talk at once: one
 * conversation, from close by, and every line for as long as it takes to read.
 * The simulation goes on saying everything it has to say; here is only chosen
 * what is written over their heads.
 */

/** Someone is speaking, in sight. */
export interface Speech {
  id: number;
  text: string;
  /** They, or whoever they speak with, are the one the player looks at. */
  first: boolean;
  /** Something meant to be heard: an answer to the player, a discovery, a farewell. */
  aloud: boolean;
  /** Those who speak together share it. */
  circle: string;
  /** Distance to the middle of the picture. */
  far: number;
}

export interface Heard {
  text: string;
  alpha: number;
}

interface Line {
  text: string;
  circle: string;
  age: number;
  /** Seconds since nobody says it any more and it has been read. */
  gone: number;
}

/** Bubbles that can be followed at once, everything included. */
export const MOST_HEARD = 3;
/** Real seconds a conversation keeps the floor while its people think of what to say next. */
export const SILENCE = 3.5;
const FADE = 0.35;

/** Real seconds one needs to notice a line and to read it without hurrying. */
export const reading = (text: string): number => Math.max(2.8, 1.8 + text.length * 0.07);

export class Ear {
  private readonly lines = new Map<number, Line>();
  /** The conversation being followed, and for how long it has been silent. */
  private circle: string | null = null;
  private silent = 0;

  /** What is written over each head now. `dt` in real seconds; 0 while the game is paused leaves everything up. */
  listen(speeches: readonly Speech[], dt: number): ReadonlyMap<number, Heard> {
    const saying = new Map(speeches.map((s) => [s.id, s]));
    for (const [id, line] of this.lines) {
      const now = saying.get(id);
      line.age += dt;
      const read = line.age >= reading(line.text);
      if (now?.text === line.text) line.gone = 0;
      else if (read && now && (now.first || now.aloud || now.circle === line.circle)) Object.assign(line, { text: now.text, circle: now.circle, age: 0, gone: 0 });
      else if (read && (line.gone += dt) > FADE) this.lines.delete(id);
    }

    // The conversation goes on as long as one of them speaks, or is about to.
    const mine = [...this.lines.values()].some((l) => l.circle === this.circle) || speeches.some((s) => s.circle === this.circle);
    this.silent = mine ? 0 : this.silent + dt;
    if (this.silent > SILENCE) this.circle = null;

    const watched = speeches.some((s) => s.first);
    const waiting = speeches.filter((s) => !this.lines.has(s.id)).sort((a, b) => Number(b.first) - Number(a.first) || Number(b.aloud) - Number(a.aloud) || a.far - b.far);
    for (const s of waiting) {
      if (this.lines.size >= MOST_HEARD) break;
      if (!s.first && !s.aloud) {
        // Beside whoever is looked at, the others keep their voices down.
        if (watched || (this.circle !== null && this.circle !== s.circle)) continue;
        this.circle = s.circle;
        this.silent = 0;
      }
      this.lines.set(s.id, { text: s.text, circle: s.circle, age: 0, gone: 0 });
    }
    return new Map([...this.lines].map(([id, l]) => [id, { text: l.text, alpha: Math.max(0, 1 - l.gone / FADE) }]));
  }

  /** Another village, or another day: nothing said before matters. */
  clear(): void {
    this.lines.clear();
    this.circle = null;
    this.silent = 0;
  }
}
