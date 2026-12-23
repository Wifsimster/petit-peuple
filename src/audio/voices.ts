import type { Whence } from './scape';
import { clamp01, rand, type Kit } from './kit';

/**
 * How they speak. Nobody says words: a rough wave goes through two hollows, as
 * in a throat, and the hollows follow the vowels of what is written above
 * their head. The tune of it comes from the text and from who speaks, so that
 * a sentence is always said the same way, and by nobody else.
 */

/** The two hollows of each vowel, in hertz. */
const VOWELS: Record<string, readonly [number, number]> = {
  a: [720, 1250], â: [680, 1150], à: [720, 1250], e: [430, 1500], é: [390, 2050], è: [530, 1800], ê: [530, 1800], i: [290, 2250], î: [290, 2250], o: [460, 900], ô: [410, 800], u: [300, 1800], û: [300, 1800], y: [290, 2200],
  ou: [320, 780], oui: [300, 1900], ui: [300, 2000], au: [410, 800], eau: [410, 800], ai: [530, 1800], ei: [530, 1800], eu: [400, 1450], oi: [620, 1200], on: [430, 820], an: [600, 980], en: [600, 980], in: [560, 1550],
};
/** What stops the breath, and what lets it through. */
const STOPS = new Set('pbtdkgqc');

export interface Syllable {
  vowel: readonly [number, number];
  /** Closed for an instant before it opens. */
  stop: boolean;
  /** How long it is held against the others, and the silence after it. */
  length: number;
  rest: number;
}

const CUT = /eau|oui|ui|ou|au|ai|ei|eu|oi|(?:on|an|en|in)(?![aeiouyéèê])|[aâàeéèêiîoôuûy]/g;

/** What is written, cut into what is heard. */
export function syllables(text: string, most = 14): Syllable[] {
  const out: Syllable[] = [];
  for (const [, word = '', after = ''] of text.toLocaleLowerCase('fr').matchAll(/(\p{L}+)([^\p{L}]*)/gu)) {
    const found = [...word.matchAll(CUT)];
    // The e at the end of a word is not said, unless it is all there is.
    if (found.length > 1 && /[^aeiouyéèê]e(s|nt)?$/.test(word)) found.pop();
    found.forEach((m, i) => {
      const last = i === found.length - 1;
      const rest = !last ? 0 : /[.!?…:;]/.test(after) ? 0.16 : /,/.test(after) ? 0.09 : 0.018;
      out.push({ vowel: VOWELS[m[0]] as readonly [number, number], stop: STOPS.has(word[m.index - 1] ?? ''), length: m[0].length > 1 ? 1.15 : 0.95, rest });
    });
    if (out.length >= most) break;
  }
  return out.length ? out.slice(0, most) : [{ vowel: [430, 1500], stop: false, length: 1, rest: 0 }];
}

/** What keeps a voice from being anybody's: how high, how deep the throat, how fast. */
export function voiceOf(id: number, child: boolean): { pitch: number; throat: number; pace: number; rough: number } {
  // The id alone picks it, spread by the golden ratio: neighbours never sound alike.
  const seat = (Math.abs(Math.trunc(id)) * 0.618034) % 1;
  const other = (Math.abs(Math.trunc(id)) * 0.754878) % 1;
  return child ? { pitch: 330 * 2 ** (seat * 0.55), throat: 1.3 + other * 0.12, pace: 0.105, rough: other } : { pitch: 118 * 2 ** (seat * 1.05), throat: 0.92 + seat * 0.2, pace: 0.112 + other * 0.03, rough: other };
}

/** The notes a voice goes through when it speaks: no two of them clash, whoever answers. */
const TUNE = [0, 2, 4, 7, 9] as const;

/** Says it, and returns when it will be over. */
export function speak(kit: Kit, bus: AudioNode, t: number, id: number, text: string, child: boolean, at: Whence): number {
  const { ctx } = kit;
  const said = syllables(text);
  const { pitch, throat, pace, rough } = voiceOf(id, child);
  const asks = /\?\s*$/.test(text);
  const shouts = /!\s*$/.test(text);

  const cords = ctx.createOscillator();
  const mix = kit.gain(1);
  cords.type = 'sawtooth';
  const low = kit.filter('bandpass', 500, 4);
  const high = kit.filter('bandpass', 1500, 7);
  const highLevel = kit.gain(0.42);
  // From afar the words are lost, the tune is not.
  const air = kit.filter('lowpass', 900 + 4200 * at.near, 0.3);
  const amp = kit.gain(0);
  cords.connect(low);
  cords.connect(high);
  low.connect(mix);
  high.connect(highLevel);
  highLevel.connect(mix);
  mix.connect(air);
  air.connect(amp);

  const peak = (0.12 + 0.36 * clamp01(at.near)) * (shouts ? 1.25 : 1) * (child ? 0.8 : 1);
  let clock = t;
  amp.gain.setValueAtTime(0, t);
  said.forEach((s, i) => {
    const last = i === said.length - 1;
    const far = i / Math.max(1, said.length - 1);
    let step = (Math.round(s.vowel[1] / 90) + i * 3 + text.length) % 5;
    // One comes down at the end of what one says, and goes up at the end of what one asks.
    if (last) step = asks ? 4 : 0;
    const note = pitch * 2 ** ((TUNE[step] as number) / 12) * (1.06 - 0.1 * far) * (shouts ? 1.1 : 1);
    const length = pace * s.length * (last ? 1.5 : 1);
    const open = clock + (s.stop ? 0.022 : 0.006);
    cords.frequency.setValueAtTime(note * (0.95 - rough * 0.03), clock);
    cords.frequency.linearRampToValueAtTime(note, clock + length * 0.45);
    cords.frequency.linearRampToValueAtTime(note * (last && asks ? 1.18 : 0.96), clock + length);
    low.frequency.setTargetAtTime(s.vowel[0] * throat, clock, 0.014);
    high.frequency.setTargetAtTime(s.vowel[1] * throat, clock, 0.014);
    amp.gain.setTargetAtTime(peak * (last ? 0.85 : 1), open, 0.012);
    amp.gain.setTargetAtTime(s.rest || last || said[i + 1]?.stop ? 0 : peak * 0.3, clock + length * 0.72, 0.016);
    clock += length + s.rest;
  });
  const end = clock + 0.09;
  const extra = kit.route(amp, bus, at.pan);
  kit.run(cords, [cords, low, high, highLevel, mix, air, amp, ...extra], t, end);
  return end;
}

/** Someone small who is having the best time. */
export function laugh(kit: Kit, bus: AudioNode, t: number, peak: number, pan: number): void {
  const base = rand(480, 640);
  const n = 3 + Math.floor(Math.random() * 3);
  const strokes = Array.from({ length: n }, (_, i) => ({ from: base * (1.18 - i * 0.05), to: base * (0.95 - i * 0.05), length: 0.075, gap: 0.05, level: 1 - i * 0.13 }));
  kit.line(bus, t, strokes, { peak, wave: 'sawtooth', pan, rise: 0.2, through: [kit.filter('bandpass', rand(1050, 1350), 1.6)] });
}

/** A crowd, far enough that no word comes through: dozens of voices written over each other, once and for all. */
export function murmur(kit: Kit): AudioBufferSourceNode {
  const vowels = Object.values(VOWELS);
  return kit.loop(7, (data, rate) => {
    const size = data.length;
    const talkers = 11;
    for (let who = 0; who < talkers; who++) {
      const { pitch, throat } = voiceOf(who * 7 + 3, who % 5 === 4);
      let i = Math.floor(Math.random() * size);
      const until = i + size * 0.82;
      let phase = 0;
      // Two hollows, each a small resonator the wave goes through.
      const y = [0, 0, 0, 0];
      while (i < until) {
        const vowel = vowels[Math.floor(Math.random() * vowels.length)] as readonly [number, number];
        const length = Math.floor(rate * rand(0.09, 0.19));
        const note = pitch * 2 ** (rand(-2, 5) / 12);
        const c = [0, 1].map((k) => {
          const w = (2 * Math.PI * Math.min(rate * 0.45, (vowel[k as 0 | 1] as number) * throat)) / rate;
          const r = Math.exp((-Math.PI * (k ? 160 : 110)) / rate);
          return [2 * r * Math.cos(w), -r * r, (1 - r) * (k ? 0.5 : 1)] as const;
        });
        for (let k = 0; k < length; k++) {
          phase = (phase + (note * (1 - (k / length) * 0.06)) / rate) % 1;
          const x = (phase * 2 - 1) * Math.sin((Math.PI * k) / length);
          let sum = 0;
          for (const n of [0, 1]) {
            const [a, b, g] = c[n] as readonly [number, number, number];
            const v = a * (y[n * 2] as number) + b * (y[n * 2 + 1] as number) + x * g;
            y[n * 2 + 1] = y[n * 2] as number;
            y[n * 2] = v;
            sum += v;
          }
          const to = (i + k) % size;
          data[to] = (data[to] as number) + sum;
        }
        i += length + (Math.random() < 0.16 ? Math.floor(rate * rand(0.2, 0.9)) : Math.floor(rate * rand(0, 0.04)));
      }
    }
    let top = 1e-6;
    for (const v of data) top = Math.max(top, Math.abs(v));
    for (let i = 0; i < size; i++) data[i] = (data[i] as number) / top;
  }, 16000);
}
