import { attemptAnnals, inscribe, pendingAnnals } from '../sim/history';
import type { GameState } from '../sim/types';
import { CHRONICLE_BATCH, CHRONICLE_EVERY, type Mind } from './mind';

/** Seconds before looking again when there was nothing to write, or nobody to write it. */
const LOOK_AGAIN = 30;

/**
 * Decides when the chronicle is handed to the LLM. It is the frugal part of
 * the game: the facts are already in the annals, the rewriting is a luxury.
 * So it asks rarely (once every several minutes, by the talkativeness the
 * player chose), for several entries in ONE request, and never when the mind
 * is busy, absent or has reached its limit for the day.
 *
 * Like `Chatter`, all its time is handed to it, so it can be tested without a clock.
 */
export class Scribe {
  private wait: number;

  /** `firstIn`: seconds of play before the very first request. */
  constructor(firstIn = 120) {
    this.wait = firstIn;
  }

  /** `dt` seconds went by while the game was being played. */
  tick(dt: number): void {
    this.wait -= dt;
  }

  get due(): boolean {
    return this.wait <= 0;
  }

  /**
   * Asks for the pending entries to be told in the people's voice, if it is
   * time. Returns how many entries were rewritten. The next request is put
   * off before this one leaves, so it cannot leave twice.
   */
  async write(state: GameState, mind: Mind): Promise<number> {
    if (!this.due) return 0;
    const pending = pendingAnnals(state, CHRONICLE_BATCH);
    if (!pending.length || !mind.model || mind.busy || mind.capped) {
      this.wait = LOOK_AGAIN;
      return 0;
    }
    this.wait = CHRONICLE_EVERY[mind.book.talk];
    // Counted before the answer: an entry the model cannot tell is given up on after a couple of tries, not asked for ever.
    attemptAnnals(
      state,
      pending.map((a) => a.id),
    );
    const lines = await mind.annals(state, pending);
    let written = 0;
    for (const line of lines) if (inscribe(state, line.id, line.text)) written++;
    return written;
  }
}
