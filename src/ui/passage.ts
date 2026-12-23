import './passage.css';

/**
 * From one village to another: clouds close over the first, say where one is
 * going, and open on the second. What takes a moment (a town drawn from its
 * seed, a landscape to build) is done behind them.
 */

export interface Destination {
  emoji: string;
  name: string;
  /** A few words under the name: what kind of place it is. */
  about: string;
}

/** Milliseconds the clouds take to close, and the least they stay: long enough to read a name. */
const CLOSING = 250;
const READING = 750;
const OPENING = 520;

export class Passage {
  private readonly veil = Object.assign(document.createElement('div'), { id: 'passage', hidden: true });
  private going = false;

  constructor() {
    this.veil.setAttribute('role', 'status');
    document.body.append(this.veil);
  }

  /** True while the clouds are closed or closing: one journey at a time. */
  get on(): boolean {
    return this.going;
  }

  through(to: Destination, change: () => void): void {
    if (this.going) return;
    this.going = true;
    const words = document.createElement('div');
    words.append(
      Object.assign(document.createElement('span'), { textContent: to.emoji, ariaHidden: 'true' }),
      Object.assign(document.createElement('strong'), { textContent: to.name }),
      Object.assign(document.createElement('span'), { textContent: to.about }),
    );
    this.veil.replaceChildren(words);
    this.veil.hidden = false;
    // Laid out once open, so that closing is seen.
    void this.veil.offsetWidth;
    this.veil.classList.add('shut');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => {
      try {
        change();
      } finally {
        // Two pictures of the new place are drawn before anyone sees it: the first one is where everything is built.
        const drawn = new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
        const read = new Promise<void>((done) => window.setTimeout(done, READING - CLOSING));
        void Promise.all([drawn, read]).then(() => {
          this.veil.classList.remove('shut');
          this.going = false;
          window.setTimeout(() => (this.veil.hidden = !this.going), still ? 0 : OPENING);
        });
      }
    }, still ? 0 : CLOSING);
  }
}
