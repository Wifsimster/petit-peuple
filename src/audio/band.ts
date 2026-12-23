import { DANCE_BEAT } from './scape';
import { compose, type Note, type Piece, type Setting } from './score';
import { midi, rand, type Kit } from './kit';

/**
 * Those who play. They take a piece from the composer, play it a third of a
 * second ahead of the clock, and then keep quiet for a good while: over an
 * evening of play, music is worth what the silences around it are worth.
 */

/** How far ahead notes are handed to the audio clock. */
const AHEAD = 0.35;
/** A clock that jumps by more than this was stopped: the piece waits where it was. */
const STOPPED = 0.6;

/** How loud each is, and where they sit. */
const SEATS: Record<Note['part'], readonly [number, number]> = {
  flute: [0.085, -0.22], lyre: [0.21, 0.2], wood: [0.12, 0.34], hum: [0.15, -0.1], strings: [0.1, 0.28], bass: [0.19, 0],
  drum: [0.24, 0.06], rim: [0.2, -0.12], shaker: [0.12, 0.4], clap: [0.24, -0.3], bell: [0.06, -0.38],
};

export class Band {
  private piece: Piece | null = null;
  private origin = 0;
  private next = 0;
  private rest = rand(3, 7);
  private seen = -1;
  private vigil: Setting['vigil'] = null;

  constructor(
    private readonly kit: Kit,
    private readonly bus: AudioNode,
  ) {}

  /** Seconds of silence, whatever was being played: something has happened. */
  hush(seconds: number): void {
    this.piece = null;
    this.rest = Math.max(this.rest, seconds);
  }

  /** `beat` is how far the dancers are into their step, so that the drum falls when their feet do. */
  update(setting: Setting, now: number, dt: number, beat: number): void {
    if (this.seen >= 0 && now - this.seen > STOPPED) this.origin += now - this.seen;
    this.seen = now;
    const vigil = setting.vigil ?? null;
    if (vigil !== this.vigil) {
      // The evening begins with music, or has just stopped having any.
      if (vigil || this.vigil) this.piece = null;
      this.rest = vigil ? 0.8 : rand(25, 60);
      this.vigil = vigil;
    }
    if (!this.piece) {
      this.rest -= dt;
      if (this.rest > 0) return;
      this.piece = compose(setting, Math.random);
      this.next = 0;
      this.origin = vigil === 'dance' ? now + 0.12 + (((1 - beat) * DANCE_BEAT - 0.12 + DANCE_BEAT) % DANCE_BEAT) : now + 0.15;
    }
    const { notes, seconds } = this.piece;
    for (let n = notes[this.next]; n && this.origin + n.at < now + AHEAD; n = notes[++this.next]) this.play(n, Math.max(now, this.origin + n.at), vigil === 'dance');
    if (now > this.origin + seconds) {
      this.piece = null;
      this.rest = vigil === 'dance' ? 1.2 : vigil ? 4 : setting.night > 0.5 ? rand(70, 150) : rand(40, 100);
    }
  }

  private play(note: Note, at: number, strict: boolean): void {
    const { kit, bus } = this;
    const [level, pan] = SEATS[note.part];
    const peak = level * note.force;
    // A hand is never perfectly even, and neither is this one.
    const t = at + (strict ? rand(0, 0.006) : rand(0, 0.018));
    const freq = midi(note.pitch);
    kit.as('background', () => {
      if (!kit.room(4)) return;
      switch (note.part) {
        case 'flute':
          return kit.flute(bus, t, freq, peak, note.length, pan);
        case 'lyre':
          return kit.pluck(bus, t, note.pitch, peak, note.length, pan);
        case 'wood':
          return kit.mallet(bus, t, freq, peak, Math.max(0.7, note.length * 1.2), 0.8, pan);
        case 'hum':
          return kit.hum(bus, t, freq, peak, note.length, 0.25, pan);
        case 'strings':
          return kit.bowed(bus, t, freq, peak, note.length, pan);
        case 'bass':
          kit.pluck(bus, t, note.pitch, peak * 0.8, note.length, pan);
          return kit.tone(bus, t, { freq, peak: peak * 0.5, attack: 0.05, decay: note.length * 1.1 });
        case 'drum':
        case 'rim':
          return kit.drum(bus, t, peak, note.part === 'rim', pan);
        case 'shaker':
          return kit.shaker(bus, t, peak, pan);
        case 'clap':
          kit.burst(bus, t, { freq: 1500, q: 1, peak, decay: 0.055, pan });
          return kit.burst(bus, t + 0.012, { freq: 2300, q: 1, peak: peak * 0.6, decay: 0.04, pan: -pan });
        case 'bell':
          return kit.bell(bus, t, freq, peak, 2.6, pan);
      }
    });
  }
}
