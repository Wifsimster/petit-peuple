import { isNight, voiceLevel, type VoiceLevel } from '../sim/sim';
import type { Act, GameState, Settler } from '../sim/types';
import type { Murmur } from './mind';

/** Seconds of play after which a remark nobody could say is forgotten: it was written for a moment that is gone. */
export const STALE_AFTER = 300;

interface Waiting extends Murmur {
  /** Seconds of play since the line was written. */
  age: number;
  /** How they talked and whether it was night when it was written: a line from before either changed would ring false. */
  voice: VoiceLevel;
  night: boolean;
}

/**
 * Awake, outdoors and silent. Only sleepers are indoors (see the renderer),
 * and those walking to bed are left alone too: their bubble would vanish
 * through the door.
 */
export const canSpeak = (s: Settler): boolean => s.task.kind !== 'sleep' && !s.say && !(s.task.kind === 'life' && s.task.phase === 'do' && TOGETHER.includes(s.task.act));

/** Scenes for two that a stray remark would cut short. */
const TOGETHER: readonly Act[] = ['chat', 'gift', 'care', 'walk'];

/**
 * The remarks a batch brought back, waiting to be said one by one, and the
 * two clocks around them: when the next one may be heard, when the next batch
 * may be asked for. It holds no reference to the mind nor to the screen, and
 * all its time is handed to it, so it can be tested without either.
 */
export class Chatter {
  private waiting: Waiting[] = [];
  private toRequest: number;
  private toLine = 0;

  /** `firstIn`: seconds of play before the very first request. */
  constructor(firstIn = 20) {
    this.toRequest = firstIn;
  }

  get pending(): number {
    return this.waiting.length;
  }

  /** A new world: nothing written for the old one may be said in it. */
  clear(): void {
    this.waiting = [];
  }

  /** `dt` seconds went by in the village. */
  tick(dt: number): void {
    this.toRequest -= dt;
    this.toLine -= dt;
    for (const w of this.waiting) w.age += dt;
  }

  /** True when it is time to ask for more: the wait is over and everything received was said or dropped. */
  get due(): boolean {
    return this.toRequest <= 0 && this.waiting.length === 0;
  }

  /** Nothing more is asked for during the next `seconds`. Call it before the request leaves, so it cannot leave twice. */
  rest(seconds: number): void {
    this.toRequest = seconds;
  }

  /** Remarks just received, written for the village as it is now. */
  add(state: GameState, lines: readonly Murmur[]): void {
    const voice = voiceLevel(state);
    const night = isNight(state);
    for (const line of lines) this.waiting.push({ ...line, age: 0, voice, night });
  }

  /**
   * The remark to say now, if one is due and its settler is free. Stale ones
   * are dropped on the way. `gap` is the silence that follows a remark.
   */
  next(state: GameState, gap: number, free: (s: Settler) => boolean = canSpeak): { settler: Settler; text: string } | null {
    if (!this.waiting.length) return null;
    const voice = voiceLevel(state);
    const night = isNight(state);
    const who = new Map(state.settlers.map((s) => [s.id, s]));
    this.waiting = this.waiting.filter((w) => w.age <= STALE_AFTER && w.voice === voice && w.night === night && who.has(w.settlerId));
    if (this.toLine > 0) return null;
    const i = this.waiting.findIndex((w) => free(who.get(w.settlerId) as Settler));
    if (i < 0) return null;
    const [line] = this.waiting.splice(i, 1) as [Waiting];
    this.toLine = gap;
    return { settler: who.get(line.settlerId) as Settler, text: line.text };
  }
}
