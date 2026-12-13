import { namePlace, pendingPlaces } from '../sim/realm';
import type { GameState } from '../sim/types';
import type { Mind } from './mind';

/** Seconds between two looks at the places waiting for a name. */
const LOOK_EVERY = 20;
/** Places named in one request. */
export const PLACES_BATCH = 6;

/**
 * Decides when the LLM is asked to name the places pioneers are about to
 * found. Frugal like the scribe: ONE request names every place that waits,
 * each place is asked about once only, and nothing is sent when the mind is
 * absent, busy or capped. Nothing waits for it either: pioneers who arrive
 * without a name take one from the game's own list.
 */
export class Namer {
  private wait: number;
  /** Places already asked about: a model that could not name one is not asked again. */
  private readonly asked = new Set<string>();

  constructor(firstIn = 5) {
    this.wait = firstIn;
  }

  tick(dt: number): void {
    this.wait -= dt;
  }

  get due(): boolean {
    return this.wait <= 0;
  }

  /** A new world: what was asked for the old one does not count. */
  clear(): void {
    this.asked.clear();
  }

  /** Asks for the pending names, if it is time. Returns how many places were named. */
  async name(state: GameState, mind: Mind): Promise<number> {
    if (!this.due) return 0;
    this.wait = LOOK_EVERY;
    const pending = pendingPlaces(state, 99)
      .filter((p) => !this.asked.has(`${state.seed}:${p.key}`))
      .slice(0, PLACES_BATCH);
    if (!pending.length || !mind.model || mind.busy || mind.capped) return 0;
    // Marked before the request leaves, so it cannot leave twice.
    for (const p of pending) this.asked.add(`${state.seed}:${p.key}`);
    const names = await mind.placeNames(state, pending);
    let named = 0;
    for (const n of names) if (namePlace(state, n.key, n.name, n.desc)) named++;
    return named;
  }
}
