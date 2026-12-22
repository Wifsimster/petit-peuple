import type { SeasonId } from '../sim/types';
import { NIGHT_START, SEASON_IDS } from '../sim/seasons';
import { clamp, lerp, smoothstep, type Vec3 } from './engine/math';
import type { Light, Rgb } from './engine/stage';

/** What the hour, the season and the weather make of the light. */

const channel = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** A colour of the palette, as light: linear, and possibly beyond 1. */
export function tone(hex: string, k = 1): Rgb {
  const v = parseInt(hex.slice(1), 16);
  return [channel(((v >> 16) & 255) / 255) * k, channel(((v >> 8) & 255) / 255) * k, channel((v & 255) / 255) * k];
}
const blend = (a: Rgb, b: Rgb, f: number): Rgb => [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];

interface Hour {
  at: number;
  sun: Rgb;
  sky: Rgb;
  ground: Rgb;
  haze: Rgb;
  /** Colours of the shadows and of the lights in the finished picture. */
  tint: Rgb;
  warm: Rgb;
  exposure: number;
}
const night = (at: number): Hour => ({ at, sun: tone('#9db8ff', 0.62), sky: tone('#5570c8', 0.46), ground: tone('#2c3560', 0.42), haze: tone('#26346a', 0.8), tint: [0.86, 0.94, 1.22], warm: [1.04, 1, 0.98], exposure: 1.12 });
/** The light of a day, hour by hour. */
const HOURS: readonly Hour[] = [
  { at: 0, sun: tone('#ffb58a', 1.5), sky: tone('#b9aee0', 0.62), ground: tone('#8a7a78', 0.4), haze: tone('#f0c8ba', 0.85), tint: [0.96, 0.94, 1.12], warm: [1.05, 1, 0.95], exposure: 0.86 },
  { at: 0.08, sun: tone('#ffe0b2', 2.3), sky: tone('#a9cdf2', 0.72), ground: tone('#9fae7c', 0.42), haze: tone('#cfe6f2', 0.9), tint: [0.94, 0.97, 1.1], warm: [1.03, 1, 0.95], exposure: 0.76 },
  { at: 0.3, sun: tone('#fff0d4', 2.7), sky: tone('#a5d0ff', 0.8), ground: tone('#a9b884', 0.46), haze: tone('#c6e6f6', 0.95), tint: [0.93, 0.98, 1.1], warm: [1.02, 1, 0.96], exposure: 0.7 },
  { at: 0.52, sun: tone('#ffe2ac', 2.65), sky: tone('#aed0f6', 0.74), ground: tone('#b0ac7c', 0.44), haze: tone('#e2e6e0', 0.92), tint: [0.94, 0.96, 1.12], warm: [1.04, 1, 0.94], exposure: 0.72 },
  { at: 0.62, sun: tone('#ffbf74', 2.55), sky: tone('#b4b8ec', 0.68), ground: tone('#b8946e', 0.44), haze: tone('#f6d4ae', 0.88), tint: [0.96, 0.92, 1.16], warm: [1.07, 1, 0.9], exposure: 0.78 },
  { at: 0.69, sun: tone('#ff8456', 1.5), sky: tone('#9486d0', 0.6), ground: tone('#7a5a6a', 0.38), haze: tone('#e39a88', 0.7), tint: [0.96, 0.9, 1.2], warm: [1.07, 0.98, 0.94], exposure: 0.92 },
  night(NIGHT_START + 0.045),
  night(0.93),
  { at: 1, sun: tone('#ffb58a', 1.5), sky: tone('#b9aee0', 0.62), ground: tone('#8a7a78', 0.4), haze: tone('#f0c8ba', 0.85), tint: [0.96, 0.94, 1.12], warm: [1.05, 1, 0.95], exposure: 0.86 },
];

function hourAt(phase: number): Hour {
  let k = 1;
  while (k < HOURS.length - 1 && HOURS[k].at < phase) k++;
  const a = HOURS[k - 1];
  const b = HOURS[k];
  const f = smoothstep(a.at, b.at, phase);
  return {
    at: phase,
    sun: blend(a.sun, b.sun, f),
    sky: blend(a.sky, b.sky, f),
    ground: blend(a.ground, b.ground, f),
    haze: blend(a.haze, b.haze, f),
    tint: blend(a.tint, b.tint, f),
    warm: blend(a.warm, b.warm, f),
    exposure: lerp(a.exposure, b.exposure, f),
  };
}

export interface Ground {
  grass: readonly [Rgb, Rgb, Rgb];
  sand: Rgb;
  earth: Rgb;
  shallow: Rgb;
  deep: Rgb;
}
/** What the ground sends back of the light: about half, or a sunny meadow would blind. */
const soil = (hex: string, k = 0.5): Rgb => tone(hex, k);
export const GROUNDS: Record<SeasonId, Ground> = {
  spring: { grass: [soil('#8ab85a'), soil('#66a350'), soil('#b4c86c')], sand: soil('#f0d9a8', 0.6), earth: soil('#cda57a', 0.7), shallow: tone('#5fd0c6', 0.8), deep: tone('#1c74a6') },
  summer: { grass: [soil('#92b350'), soil('#699e4a'), soil('#c2bf66')], sand: soil('#f2daa4', 0.6), earth: soil('#d2ac7a', 0.7), shallow: tone('#5bd0c4', 0.8), deep: tone('#1a72a4') },
  autumn: { grass: [soil('#b9a552'), soil('#96964a'), soil('#cf9049')], sand: soil('#e8cd9c', 0.6), earth: soil('#bf956a', 0.7), shallow: tone('#6cc0b6', 0.75), deep: tone('#236890') },
  winter: { grass: [soil('#a9b08a'), soil('#8f9c7c'), soil('#c9b38e')], sand: soil('#e4dccb', 0.62), earth: soil('#b9a48a', 0.7), shallow: tone('#94cad4', 0.85), deep: tone('#3f7696') },
};

export interface Weather {
  /** Share of each season in the picture, summing to 1. */
  season: readonly [number, number, number, number];
  rain: number;
  dry: number;
  frost: number;
}

/** 0 by day, 1 in the dead of night, with a soft dusk and dawn. */
export const darkness = (phase: number): number => Math.min(smoothstep(NIGHT_START - 0.05, NIGHT_START + 0.03, phase), 1 - smoothstep(0.95, 1, phase));

/** Towards the sun by day, towards the moon by night. */
function sunAt(phase: number): { dir: Vec3; there: number } {
  const from = (yaw: number, up: number): Vec3 => [Math.sin(yaw) * Math.cos(up), Math.sin(up), Math.cos(yaw) * Math.cos(up)];
  const turn = NIGHT_START + 0.012;
  const back = 0.968;
  if (phase > turn && phase < back) return { dir: from(-1.05, 0.95), there: Math.min(smoothstep(turn, turn + 0.03, phase), 1 - smoothstep(back - 0.02, back, phase)) };
  // The day runs from just before the first minute to just after the last: low at both ends, always from the left.
  const day = phase >= back ? phase - 1 : phase;
  const f = clamp((day + 0.032) / (turn + 0.032), 0, 1);
  const there = Math.min(smoothstep(back - 1, back - 1 + 0.03, day), 1 - smoothstep(turn - 0.03, turn, day));
  return { dir: from(lerp(-0.1, -1.75, f), 0.36 + Math.sin(f * Math.PI) * 0.58), there };
}

export function lightAt(phase: number, weather: Weather): Light {
  const h = hourAt(phase);
  const { dir, there } = sunAt(phase);
  const dark = darkness(phase);
  const { rain, dry, frost, season } = weather;
  const mixed = (pick: (g: Ground) => Rgb): Rgb => {
    const out: [number, number, number] = [0, 0, 0];
    SEASON_IDS.forEach((id, k) => {
      const c = pick(GROUNDS[id]);
      for (let a = 0; a < 3; a++) out[a] += c[a] * season[k];
    });
    return out;
  };
  const winter = season[3];
  const snow = smoothstep(0.1, 0.9, winter);
  const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
  const grey: Rgb = [0.42, 0.5, 0.62];
  // Rain hides the sun; a dry spell bleaches; winter pales, and its snow already sends back a lot of light.
  const sun = scale(blend(blend(h.sun, tone('#fff0c2', 2.9), dry * 0.35 * (1 - dark)), [h.sun[2], h.sun[2], h.sun[2] * 1.05], rain * 0.7), (1 - rain * 0.72) * there * (1 - snow * 0.16 * (1 - dark)));
  const sky = scale(blend(blend(h.sky, scale(grey, 0.9 - dark * 0.7), rain * 0.7), tone('#c2dcff', 0.8 - dark * 0.45), snow * 0.35), 1 - snow * 0.08);
  return {
    sun: dir,
    sunColor: sun,
    shadows: 0.96 - rain * 0.35,
    night: dark,
    sky,
    ground: blend(h.ground, tone('#dfe8f4', 0.5 - dark * 0.3), snow * 0.7),
    haze: blend(blend(h.haze, scale(grey, 0.8 - dark * 0.62), rain * 0.8), tone('#dbe8f6', 0.9 - dark * 0.78), snow * 0.5),
    density: 0.0035 + rain * 0.008 + frost * 0.006 + snow * 0.002,
    snow,
    wet: rain,
    frost,
    wind: [0.86, 0.5, 0.42 + rain * 0.9 + season[2] * 0.2, 1 + rain * 0.8],
    clouds: (0.34 + rain * 0.2) * (1 - dark * 0.6),
    season,
    grass: [
      blend(mixed((g) => g.grass[0]), soil('#cfc26a'), dry * 0.55),
      blend(mixed((g) => g.grass[1]), soil('#b3ab56'), dry * 0.55),
      blend(mixed((g) => g.grass[2]), soil('#e2c878'), dry * 0.55),
    ],
    sand: mixed((g) => g.sand),
    earth: mixed((g) => g.earth),
    shallow: mixed((g) => g.shallow),
    // By night the sea goes dark rather than electric.
    deep: blend(blend(mixed((g) => g.deep), tone('#3d6a86'), rain * 0.5), tone('#22405e'), dark * 0.6),
    tint: h.tint,
    // Snow is white or blue, never cream.
    warm: blend(h.warm, [1, 1, 1.03], snow * 0.6),
    exposure: h.exposure * (1 + rain * 0.18 - snow * 0.1 * (1 - dark)),
    saturation: 1.03 - rain * 0.2 - frost * 0.12 - snow * 0.06 - dark * 0.14,
    wash: frost > dry ? [0.72, 0.84, 1, frost * 0.09] : [1, 0.82, 0.5, dry * 0.07 * (1 - dark)],
  };
}
