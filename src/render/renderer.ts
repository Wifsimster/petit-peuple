import { caravanAt, hamletPlots } from '../sim/history';
import { HAMLET_RADIUS, localDaughter } from '../sim/realm';
import { seasonOf } from '../sim/seasons';
import { ADULT_AGE, BUILDINGS, NIGHT_START, dayPhase } from '../sim/sim';
import type { Ancestor, Building, Colony, GameEvent, GameState, ResourceNode, SeasonId, Settler, Speciality, Tile } from '../sim/types';
import { SNOW, SNOW_SHADE, TH, TW, blob, diamond, hash, outline, roundRect, shadow, snowCap, toScreenX, toScreenY, type Ctx } from './shapes';
import { CITY } from '../sim/ranks';
import { METROPOLIS, buildTownscape, drawGate, drawLamp, drawStall, drawWallPiece, drawWallTower, glowSprite, townKey, type Townscape } from './village';

export { TH, TW };

const SKIN = ['#ffd9b8', '#f3c29b', '#d9a074', '#a8744f'];
const HAIR = ['#5a3a22', '#2e2a28', '#c98a3a', '#e8c66a', '#a14a2a', '#8d8d99'];
const TUNIC = ['#e4572e', '#4f86c6', '#76b041', '#e8a93a', '#a56cc1', '#3fb8af', '#e77fa1', '#8a6f4d'];
/** An elder's hair, whatever colour it used to be. */
const WHITE_HAIR = '#f1f1ee';
/** Leafy trees turn one of these in autumn: [dark, light]. */
const AUTUMN_LEAVES: ReadonlyArray<readonly [string, string]> = [
  ['#d07a26', '#eba23c'],
  ['#c0502c', '#de7240'],
  ['#cfa01f', '#efcb4c'],
];
/** Seconds (of real time) over which the ground fades from one season to the next. */
const SEASON_FADE = 4;

// ------------------------------------------------------------ nature

function drawTree(ctx: Ctx, node: ResourceNode, h: number, t: number, season: SeasonId): void {
  const winter = season === 'winter';
  if (node.amount < 3) {
    shadow(ctx, 8, 4);
    ctx.fillStyle = '#8a5a3a';
    roundRect(ctx, -5, -6, 10, 7, 2);
    ctx.fill();
    outline(ctx);
    ctx.beginPath();
    ctx.ellipse(0, -6, 5, 2.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = winter ? SNOW : '#d6a878';
    ctx.fill();
    if (node.amount > 0) {
      // A shoot already grows back.
      ctx.strokeStyle = '#5e8f3a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(3, -6);
      ctx.lineTo(4, -12);
      ctx.stroke();
      blob(ctx, 4, -13 - node.amount, 2 + node.amount, winter ? '#8fb98a' : '#7cc254');
    }
    return;
  }
  const size = 0.9 + h * 0.3;
  // Bare branches barely move.
  const sway = Math.sin(t * 1.2 + h * 40) * (winter ? 0.4 : 1.3);
  shadow(ctx, 15 * size, 6.5 * size);
  ctx.save();
  ctx.scale(size, size);
  ctx.fillStyle = '#8a5a3a';
  roundRect(ctx, -3, -18, 6, 19, 2);
  ctx.fill();
  outline(ctx);
  if (h > 0.62) {
    // Pine: green all year round, white on top in winter.
    const green = ['#2f7d4f', '#39905a', '#46a567'];
    for (let i = 0; i < 3; i++) {
      const y = -14 - i * 11;
      const w = 15 - i * 3.5;
      ctx.beginPath();
      ctx.moveTo(-w + sway * 0.3 * i, y);
      ctx.quadraticCurveTo(sway * 0.5 * i, y + 4, w + sway * 0.3 * i, y);
      ctx.lineTo(sway * 0.5 * (i + 1), y - 17);
      ctx.closePath();
      ctx.fillStyle = green[i] as string;
      ctx.fill();
      outline(ctx, 0.8);
      if (winter) {
        // Snow lies on the upper half of each tier.
        const tip = sway * 0.5 * (i + 1);
        ctx.beginPath();
        ctx.moveTo(tip, y - 17);
        ctx.lineTo(tip - w * 0.62, y - 6);
        ctx.quadraticCurveTo(tip - w * 0.3, y - 9, tip, y - 5.5);
        ctx.quadraticCurveTo(tip + w * 0.3, y - 9, tip + w * 0.62, y - 6);
        ctx.closePath();
        ctx.fillStyle = SNOW;
        ctx.fill();
      }
    }
  } else if (winter) {
    // Bare branches, each with its little load of snow.
    ctx.strokeStyle = '#7a5236';
    ctx.lineCap = 'round';
    const branches: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [0, -17, 0, -36, 2.6],
      [0, -22, -10, -31, 2],
      [0, -24, 10, -33, 2],
      [0, -29, -6, -40, 1.5],
      [0, -30, 7, -41, 1.5],
      [-6, -27.5, -12, -37, 1.2],
      [6, -29.5, 13, -27, 1.2],
    ];
    for (const [x1, y1, x2, y2, width] of branches) {
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2 + sway, y2);
      ctx.stroke();
    }
    for (const [, , x2, y2] of branches) snowCap(ctx, x2 + sway, y2 - 0.5, 4, 2);
  } else {
    let dark = h > 0.3 ? '#4c9a3f' : '#5aa83c';
    let light = h > 0.3 ? '#63b651' : '#78c24e';
    if (season === 'spring') {
      dark = h > 0.3 ? '#62ad4c' : '#70b94a';
      light = h > 0.3 ? '#85cc62' : '#96d665';
    } else if (season === 'autumn') {
      [dark, light] = AUTUMN_LEAVES[Math.floor(h * 97) % AUTUMN_LEAVES.length] as readonly [string, string];
    }
    blob(ctx, -8 + sway * 0.6, -25, 10.5, dark);
    blob(ctx, 8 + sway * 0.6, -25, 10.5, dark);
    blob(ctx, sway, -35, 12.5, light);
    blob(ctx, -4 + sway, -39, 4.5, 'rgba(255,255,220,0.25)');
    if (season === 'spring') {
      // Blossoms, pink on some trees and white on others.
      const petal = h > 0.3 ? '#ffd0e4' : '#fff6fa';
      for (let i = 0; i < 9; i++) {
        const bx = (hash(i + h * 50, 3) - 0.5) * 30 + sway * 0.8;
        const by = -22 - hash(3, i + h * 50) * 24;
        blob(ctx, bx, by, 1.7, petal);
        blob(ctx, bx, by, 0.6, '#f7a8c4');
      }
    } else if (season === 'autumn') {
      // A few leaves already on the ground.
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse((hash(i, h * 90) - 0.5) * 30, 1 + (hash(h * 90, i) - 0.5) * 8, 2, 1.1, hash(i, i) * 3, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 ? dark : light;
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

const BERRY_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [-5, -7],
  [4, -5],
  [0, -12],
  [7, -10],
];

function drawBush(ctx: Ctx, node: ResourceNode, season: SeasonId): void {
  shadow(ctx, 12, 5);
  if (season === 'winter') {
    // A tangle of bare twigs under the snow.
    blob(ctx, -6, -5, 6.5, '#8f7b66');
    blob(ctx, 6, -5, 6.5, '#8f7b66');
    blob(ctx, 0, -9.5, 8, '#a08b74');
    snowCap(ctx, 0, -13, 8.5, 3.2);
    snowCap(ctx, -7, -8, 4.5, 2);
    snowCap(ctx, 7, -8, 4.5, 2);
  } else {
    const [dark, light] = season === 'autumn' ? ['#9a8f35', '#b9a640'] : season === 'spring' ? ['#58aa40', '#74c456'] : ['#4f9d3a', '#62b548'];
    blob(ctx, -6, -5, 7, dark as string);
    blob(ctx, 6, -5, 7, dark as string);
    blob(ctx, 0, -10, 8.5, light as string);
    if (season === 'spring' && node.amount === 0) {
      // Not berries yet, but the promise of them.
      for (const [x, y] of BERRY_SPOTS) blob(ctx, x, y, 1.5, '#fff3f8');
    }
  }
  for (let i = 0; i < Math.min(node.amount, BERRY_SPOTS.length); i++) {
    const [x, y] = BERRY_SPOTS[i] as readonly [number, number];
    blob(ctx, x, y, 2.4, '#e23d5b');
    blob(ctx, x - 0.7, y - 0.8, 0.8, 'rgba(255,255,255,0.8)');
  }
}

function drawRock(ctx: Ctx, h: number, snowy: boolean): void {
  shadow(ctx, 13, 5);
  const s = 0.85 + h * 0.4;
  ctx.save();
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.lineTo(-9, -9);
  ctx.lineTo(-1, -14);
  ctx.lineTo(8, -10);
  ctx.lineTo(12, 0);
  ctx.closePath();
  ctx.fillStyle = '#98a2ad';
  ctx.fill();
  outline(ctx);
  ctx.beginPath();
  ctx.moveTo(-9, -9);
  ctx.lineTo(-1, -14);
  ctx.lineTo(8, -10);
  ctx.lineTo(0, -6);
  ctx.closePath();
  ctx.fillStyle = snowy ? SNOW : '#c3cbd3';
  ctx.fill();
  ctx.restore();
}

// --------------------------------------------------------- buildings

function drawFlame(ctx: Ctx, t: number, lit: boolean): void {
  shadow(ctx, 13, 5.5);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * 10, Math.sin(a) * 4.5, 3.2, 2.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#a7aeb6';
    ctx.fill();
    outline(ctx, 0.8);
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#7a4b2a';
  ctx.beginPath();
  ctx.moveTo(-7, 1);
  ctx.lineTo(6, -3);
  ctx.moveTo(7, 1);
  ctx.lineTo(-6, -3);
  ctx.stroke();
  if (!lit) return;
  const flick = Math.sin(t * 13) + Math.sin(t * 7.3);
  const tongue = (height: number, width: number, lean: number, fill: string): void => {
    ctx.beginPath();
    ctx.moveTo(-width, -2);
    ctx.quadraticCurveTo(-width, -height * 0.6, lean, -height);
    ctx.quadraticCurveTo(width, -height * 0.6, width, -2);
    ctx.quadraticCurveTo(0, 2, -width, -2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  tongue(19 + flick * 2, 6.5, flick * 1.5, '#f2792b');
  tongue(12 + flick * 1.5, 4, -flick, '#ffc83d');
  tongue(6 + flick, 2, 0, '#fff3b0');
}

function drawHut(ctx: Ctx, glow: boolean, snowy: boolean): void {
  shadow(ctx, 20, 8);
  ctx.beginPath();
  ctx.moveTo(-17, 2);
  ctx.quadraticCurveTo(-18, -29, 0, -32);
  ctx.quadraticCurveTo(18, -29, 17, 2);
  ctx.quadraticCurveTo(0, 7, -17, 2);
  ctx.fillStyle = '#dcb86c';
  ctx.fill();
  outline(ctx, 1.2);
  ctx.strokeStyle = 'rgba(140, 105, 50, 0.55)';
  ctx.lineWidth = 1;
  for (const x of [-11, -5.5, 5.5, 11]) {
    ctx.beginPath();
    ctx.moveTo(x * 0.25, -30);
    ctx.quadraticCurveTo(x * 0.9, -18, x, 1);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-5, 4);
  ctx.lineTo(-5, -6);
  ctx.quadraticCurveTo(0, -13, 5, -6);
  ctx.lineTo(5, 4);
  ctx.closePath();
  ctx.fillStyle = glow ? '#ffd27a' : '#5b3d22';
  ctx.fill();
  blob(ctx, 0, -33, 2.5, '#b88d44');
  if (snowy) {
    ctx.beginPath();
    ctx.moveTo(-14.5, -19);
    ctx.quadraticCurveTo(-13, -30, 0, -32.5);
    ctx.quadraticCurveTo(13, -30, 14.5, -19);
    ctx.quadraticCurveTo(9, -22.5, 5, -19.5);
    ctx.quadraticCurveTo(0, -23, -5, -19.5);
    ctx.quadraticCurveTo(-9, -22.5, -14.5, -19);
    ctx.fillStyle = SNOW;
    ctx.fill();
  }
}

/** Roofs: tiles for nearly everyone; from the city on, a few in slate, ochre or green copper. */
const ROOF = '#c5593f';
const ROOFS = ['#6d86a8', '#d19a45', '#5f9a8c', '#b04a3a'] as const;
const THATCH = '#d9b25e';
/** How much taller a dwelling is for each floor above the ground. */
const FLOOR = 13;

/** What a dwelling looks like at this rank: how many floors, which roof, which of its upper windows are lit at night. */
interface Dwelling {
  floors: number;
  roof: string;
  /** One bit per upper window. */
  lit: number;
  /** Its chimney smokes all year round: there is always someone cooking in a big city. */
  smokes: boolean;
}

const COTTAGE: Dwelling = { floors: 1, roof: ROOF, lit: 0, smokes: false };

function dwellingOf(b: Building, rank: number, night: boolean): Dwelling {
  if (b.kind !== 'house' || rank < CITY) return COTTAGE;
  const v = hash(b.id, 3);
  const floors = rank > METROPOLIS ? (v < 0.85 ? 3 : 2) : rank === METROPOLIS ? (v < 0.55 ? 3 : 2) : 2;
  const u = hash(b.id, 11);
  const roof = u < 0.6 ? ROOF : (ROOFS[Math.floor(hash(3, b.id) * ROOFS.length) % ROOFS.length] as string);
  let lit = 0;
  // The people on screen are a sample: the windows upstairs belong to all the others.
  if (night) for (let i = 0; i < (floors - 1) * 2; i++) if (hash(b.id + i * 7, 17) < 0.62) lit |= 1 << i;
  return { floors, roof, lit, smokes: rank >= METROPOLIS && hash(b.id, 29) < 0.6 };
}

function drawHouse(ctx: Ctx, glow: boolean, snowy: boolean, d: Dwelling = COTTAGE): void {
  const rise = (d.floors - 1) * FLOOR;
  shadow(ctx, 22, 8);
  ctx.fillStyle = '#ece0c8';
  roundRect(ctx, -16, -19 - rise, 32, 22 + rise, 2);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.fillStyle = 'rgba(150, 135, 110, 0.5)';
  for (const [x, y] of [[-12, -5], [8, -14], [-3, -1], [10, -2], [-13, -15]] as const) {
    roundRect(ctx, x, y, 5, 3, 1);
    ctx.fill();
  }
  // The floors above: a string course, two small windows, sometimes a box of flowers.
  for (let f = 1; f < d.floors; f++) {
    const base = -19 - (f - 1) * FLOOR;
    ctx.fillStyle = 'rgba(150, 135, 110, 0.55)';
    ctx.fillRect(-15.4, base - 0.6, 30.8, 1.2);
    [-10.5, 4].forEach((x, i) => {
      ctx.fillStyle = d.lit & (1 << ((f - 1) * 2 + i)) ? '#ffd27a' : '#9fd6ea';
      roundRect(ctx, x, base - 10, 6.5, 6.5, 1.4);
      ctx.fill();
      outline(ctx, 0.8);
      if (!snowy && hash(f * 5 + i, d.floors + x) < 0.4) {
        blob(ctx, x + 1.2, base - 3, 1.2, '#ff7fa8');
        blob(ctx, x + 3.3, base - 3.3, 1.2, '#ffe066');
        blob(ctx, x + 5.3, base - 3, 1.2, '#ff7fa8');
      }
    });
  }
  ctx.translate(0, -rise);
  ctx.fillStyle = '#a9a39b';
  ctx.fillRect(8, -40, 5, 10);
  ctx.beginPath();
  ctx.moveTo(-21, -18);
  ctx.lineTo(0, -39);
  ctx.lineTo(21, -18);
  ctx.closePath();
  ctx.fillStyle = d.roof;
  ctx.fill();
  outline(ctx, 1.2);
  if (snowy) {
    // Snow on the roof, the tiles showing along the eaves; a little on the chimney too.
    ctx.beginPath();
    ctx.moveTo(0, -38);
    ctx.lineTo(-16.5, -21.5);
    ctx.quadraticCurveTo(-11, -24, -6.5, -21.5);
    ctx.quadraticCurveTo(0, -25, 6.5, -21.5);
    ctx.quadraticCurveTo(11, -24, 16.5, -21.5);
    ctx.closePath();
    ctx.fillStyle = SNOW;
    ctx.fill();
    snowCap(ctx, 10.5, -40, 3.2, 1.6);
  }
  ctx.translate(0, rise);
  ctx.fillStyle = '#6b4426';
  roundRect(ctx, -11, -10, 8, 13, 2);
  ctx.fill();
  ctx.fillStyle = glow ? '#ffd27a' : '#9fd6ea';
  roundRect(ctx, 3, -11, 8, 7, 1.5);
  ctx.fill();
  outline(ctx, 0.8);
}

/** In a city nobody lives under a dome of reeds any more: the old huts have become small thatched houses. */
const THATCHED: Dwelling = { floors: 1, roof: THATCH, lit: 0, smokes: false };
const COTTAGE_SCALE = 0.84;

function drawCottage(ctx: Ctx, glow: boolean, snowy: boolean): void {
  ctx.scale(COTTAGE_SCALE, COTTAGE_SCALE);
  drawHouse(ctx, glow, snowy, THATCHED);
  ctx.scale(1 / COTTAGE_SCALE, 1 / COTTAGE_SCALE);
}

function drawFarm(ctx: Ctx, growth: number, built: boolean, snowy: boolean): void {
  diamond(ctx, 0, 0, 0.9);
  ctx.fillStyle = snowy ? '#b89a7c' : '#9c6d42';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#7a5231';
  ctx.stroke();
  if (snowy) {
    // The field sleeps under the snow, furrows showing through.
    diamond(ctx, 0, 0, 0.78);
    ctx.fillStyle = SNOW;
    ctx.fill();
    ctx.strokeStyle = 'rgba(150, 120, 90, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const k of [-1, 0, 1]) {
      ctx.moveTo(-14 + k * 9, -1.5 + k * 4.5);
      ctx.lineTo(5 + k * 9, -11 + k * 4.5);
    }
    ctx.stroke();
  }
  if (!built) return;
  // What was not reaped before the snow stays standing; nothing new comes up.
  if (snowy && growth < 1) return;
  const ripe = growth >= 1;
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const x = (i - j) * 9;
      const y = (i + j) * 4.5;
      const height = 2 + growth * 9;
      ctx.strokeStyle = ripe ? '#d9b23a' : '#5fa23f';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - height);
      ctx.stroke();
      if (growth > 0.35) blob(ctx, x, y - height, ripe ? 2.4 : 1.7, ripe ? '#f0cf55' : '#7cc254');
    }
  }
}

function drawGranary(ctx: Ctx, snowy: boolean): void {
  shadow(ctx, 18, 7);
  ctx.strokeStyle = '#6e4a2a';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const x of [-10, 10]) {
    ctx.moveTo(x, 1);
    ctx.lineTo(x, -8);
  }
  ctx.stroke();
  ctx.fillStyle = '#c99d5e';
  roundRect(ctx, -14, -28, 28, 21, 4);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.strokeStyle = 'rgba(120, 85, 45, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const x of [-7, 0, 7]) {
    ctx.moveTo(x, -27);
    ctx.lineTo(x, -8);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-19, -27);
  ctx.quadraticCurveTo(0, -50, 19, -27);
  ctx.quadraticCurveTo(0, -22, -19, -27);
  ctx.fillStyle = '#a8763c';
  ctx.fill();
  outline(ctx, 1.2);
  if (snowy) {
    ctx.beginPath();
    ctx.moveTo(-13.5, -32.5);
    ctx.quadraticCurveTo(0, -45.5, 13.5, -32.5);
    ctx.quadraticCurveTo(7, -35.5, 0, -33.5);
    ctx.quadraticCurveTo(-7, -35.5, -13.5, -32.5);
    ctx.fillStyle = SNOW;
    ctx.fill();
  }
}

/** A standing stone with ochre signs, an offering table, and a small lamp that never goes out. */
function drawShrine(ctx: Ctx, t: number, lit: boolean, tier: number, snowy: boolean): void {
  if (tier === 2) return drawTemple(ctx, t, lit, snowy);
  shadow(ctx, 20, 8);
  if (tier === 1) {
    // Great T-shaped pillars around the old stone.
    for (const x of [-21, 21]) {
      ctx.fillStyle = '#d6cdb8';
      roundRect(ctx, x - 3.5, -30, 7, 32, 1.5);
      ctx.fill();
      outline(ctx, 1.2);
      roundRect(ctx, x - 8, -36, 16, 7, 2);
      ctx.fill();
      outline(ctx, 1.2);
      if (snowy) snowCap(ctx, x, -35.5, 8, 2.2);
      ctx.fillStyle = '#a3977c';
      ctx.fillRect(x - 1.5, -22, 3, 1.5);
      ctx.fillRect(x - 1.5, -17, 3, 1.5);
    }
  }
  // Low side stones.
  for (const [x, s] of [[-15, 0.55], [15, 0.5]] as const) {
    ctx.beginPath();
    ctx.moveTo(x - 6 * s * 2, 2);
    ctx.lineTo(x - 4 * s * 2, -14 * s * 2);
    ctx.lineTo(x + 4 * s * 2, -15 * s * 2);
    ctx.lineTo(x + 6 * s * 2, 2);
    ctx.closePath();
    ctx.fillStyle = '#a9b1ba';
    ctx.fill();
    outline(ctx, 1.2);
  }
  // The tall one.
  ctx.beginPath();
  ctx.moveTo(-8, 1);
  ctx.lineTo(-7, -34);
  ctx.quadraticCurveTo(0, -44, 7, -34);
  ctx.lineTo(8, 1);
  ctx.closePath();
  ctx.fillStyle = '#c3cbd3';
  ctx.fill();
  outline(ctx, 1.2);
  // Ochre signs: a spiral of dots and a hand-like mark.
  ctx.fillStyle = '#c0562c';
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * (1.5 + i * 0.6), -27 + Math.sin(a) * (1.5 + i * 0.6), 1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillRect(-3.5, -15, 7, 1.6);
  ctx.fillRect(-0.8, -18, 1.6, 8);
  if (snowy) {
    snowCap(ctx, 0, -37.5, 6.5, 2.6);
    snowCap(ctx, -15, -15.5, 4.5, 1.8);
    snowCap(ctx, 15, -14.5, 4.2, 1.8);
  }
  // Offering stone and its flame.
  ctx.fillStyle = '#8d96a0';
  roundRect(ctx, -7, 2, 14, 5, 2);
  ctx.fill();
  outline(ctx, 1);
  blob(ctx, -3, 1.5, 1.8, '#e0455a');
  if (lit) {
    const f = 1 + Math.sin(t * 9) * 0.15;
    blob(ctx, 3, 0.5 - 1.5 * f, 2.2 * f, '#ffb347');
    blob(ctx, 3, 0.2 - 1.2 * f, 1.1 * f, '#fff1b8');
  }
}

/** A mud-brick temple on its platform, rebuilt bigger over the old shrine. */
function drawTemple(ctx: Ctx, t: number, lit: boolean, snowy: boolean): void {
  shadow(ctx, 26, 10);
  ctx.fillStyle = '#c9a877';
  roundRect(ctx, -24, -6, 48, 10, 2);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.fillStyle = '#e3c795';
  roundRect(ctx, -17, -32, 34, 27, 2);
  ctx.fill();
  outline(ctx, 1.2);
  // Buttressed front, as on Mesopotamian temples.
  ctx.fillStyle = '#c9a877';
  for (const x of [-13, -6, 4, 11]) ctx.fillRect(x, -30, 2.5, 24);
  ctx.fillStyle = '#5b3d22';
  roundRect(ctx, -3.5, -19, 7, 14, 2);
  ctx.fill();
  ctx.fillStyle = '#d7b683';
  roundRect(ctx, -19, -36, 38, 5, 1.5);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.fillStyle = '#c0562c';
  for (const x of [-12, -4, 4, 12]) ctx.fillRect(x - 1.5, -35, 3, 3);
  if (snowy) {
    ctx.fillStyle = SNOW;
    roundRect(ctx, -19, -38.5, 38, 3.5, 1.7);
    ctx.fill();
    roundRect(ctx, -24, -7.5, 6, 2.5, 1.2);
    ctx.fill();
    roundRect(ctx, 18, -7.5, 6, 2.5, 1.2);
    ctx.fill();
  }
  if (lit) {
    const f = 1 + Math.sin(t * 9) * 0.15;
    for (const x of [-21, 21]) {
      blob(ctx, x, -8 - 1.5 * f, 2.2 * f, '#ffb347');
      blob(ctx, x, -8.3 - 1.2 * f, 1.1 * f, '#fff1b8');
    }
  }
}

// ------------------------------------------- buildings of their own

/**
 * A few puffs rising from (x, y). Each follows a fixed track derived from the
 * time, so nothing is stored; one flat colour and the alpha of the context, so
 * nothing is allocated either.
 */
function drawSmoke(ctx: Ctx, x: number, y: number, t: number, seed: number, size = 1): void {
  const before = ctx.globalAlpha;
  ctx.fillStyle = '#f4f1ea';
  for (let i = 0; i < 4; i++) {
    const f = (t * 0.26 + i / 4 + seed) % 1;
    ctx.globalAlpha = before * 0.55 * (1 - f) * Math.min(1, f * 6);
    ctx.beginPath();
    ctx.arc(x + Math.sin(f * 5 + seed * 9 + i) * 3 * f + f * 6, y - f * 28, (1.8 + f * 4.6) * size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = before;
}

/** A stone tower with a blue cap and a lit window: an observatory, a lighthouse, a belfry. */
function drawTower(ctx: Ctx, t: number, glow: boolean, snowy: boolean): void {
  shadow(ctx, 15, 6.5);
  ctx.beginPath();
  ctx.moveTo(-10.5, 2);
  ctx.lineTo(-8, -41);
  ctx.lineTo(8, -41);
  ctx.lineTo(10.5, 2);
  ctx.quadraticCurveTo(0, 6, -10.5, 2);
  ctx.fillStyle = '#d3cbb9';
  ctx.fill();
  outline(ctx, 1.2);
  ctx.fillStyle = 'rgba(150, 135, 110, 0.5)';
  for (const [x, y] of [[-6, -8], [2, -15], [-5, -24], [3, -31], [-1, -36], [4, -4]] as const) {
    roundRect(ctx, x, y, 4.5, 2.6, 1);
    ctx.fill();
  }
  ctx.fillStyle = '#6b4426';
  roundRect(ctx, -3.5, -9, 7, 12, 3);
  ctx.fill();
  ctx.fillStyle = '#3a2a22';
  ctx.fillRect(-1, -23, 2, 5);
  // The walkway, and the little room where someone watches the sky.
  ctx.fillStyle = '#b3a78f';
  roundRect(ctx, -11.5, -45, 23, 5, 2);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.fillStyle = '#ece2cc';
  roundRect(ctx, -7, -55, 14, 11, 2);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.fillStyle = glow ? '#ffd27a' : '#8fd0ea';
  roundRect(ctx, -2.5, -52.5, 5, 6.5, 2.2);
  ctx.fill();
  outline(ctx, 0.8);
  ctx.beginPath();
  ctx.moveTo(-10.5, -54);
  ctx.lineTo(0, -70);
  ctx.lineTo(10.5, -54);
  ctx.quadraticCurveTo(0, -51, -10.5, -54);
  ctx.fillStyle = '#4f86c6';
  ctx.fill();
  outline(ctx, 1.2);
  if (snowy) {
    ctx.beginPath();
    ctx.moveTo(0, -70);
    ctx.lineTo(-6.5, -60);
    ctx.quadraticCurveTo(-3, -62.5, 0, -60);
    ctx.quadraticCurveTo(3, -62.5, 6.5, -60);
    ctx.closePath();
    ctx.fillStyle = SNOW;
    ctx.fill();
  }
  // A star on top, twinkling.
  const k = 1 + Math.sin(t * 3) * 0.18;
  blob(ctx, 0, -72, 2.4 * k, '#ffd23f');
  blob(ctx, -0.6, -72.6, 0.9, '#fff6c9');
}

/** A market stall: a striped awning over a counter heaped with good things. */
function drawMarket(ctx: Ctx, snowy: boolean): void {
  shadow(ctx, 21, 8);
  ctx.strokeStyle = '#7a5236';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const x of [-16, 16]) {
    ctx.moveTo(x, 2);
    ctx.lineTo(x, -25);
  }
  ctx.stroke();
  ctx.fillStyle = '#c99d5e';
  roundRect(ctx, -17, -12, 34, 12, 2.5);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.strokeStyle = 'rgba(120, 85, 45, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-17, -6);
  ctx.lineTo(17, -6);
  ctx.stroke();
  // Berries, loaves, greens and a jar.
  for (const [x, colour] of [[-12, '#e23d5b'], [-9, '#ef5673'], [-10.5, '#e23d5b']] as const) blob(ctx, x, x === -10.5 ? -15.5 : -13.5, 2.2, colour);
  blob(ctx, -3, -14, 2.8, '#e9b96a');
  blob(ctx, 1.5, -13.5, 2.5, '#dca352');
  blob(ctx, 6.5, -14, 2.4, '#76b041');
  ctx.fillStyle = '#c0562c';
  roundRect(ctx, 10, -18.5, 5, 7, 2);
  ctx.fill();
  outline(ctx, 0.8);
  // The awning: five stripes, scalloped along the front.
  const stripes = ['#e4572e', '#fff3d6', '#e4572e', '#fff3d6', '#e4572e'];
  for (let i = 0; i < 5; i++) {
    const x0 = -20 + i * 8;
    const top0 = -17 + i * 6.8;
    ctx.beginPath();
    ctx.moveTo(top0, -35);
    ctx.lineTo(top0 + 6.8, -35);
    ctx.lineTo(x0 + 8, -24);
    ctx.quadraticCurveTo(x0 + 4, -19.5, x0, -24);
    ctx.closePath();
    ctx.fillStyle = stripes[i] as string;
    ctx.fill();
    outline(ctx, 0.8);
  }
  if (snowy) {
    ctx.fillStyle = SNOW;
    roundRect(ctx, -17.5, -37.5, 35, 4, 2);
    ctx.fill();
  }
}

/** A workshop: stone walls, a lean-to roof, a hearth that glows and a chimney that always smokes. */
function drawForge(ctx: Ctx, t: number, built: boolean, snowy: boolean): void {
  shadow(ctx, 22, 8.5);
  ctx.fillStyle = '#8f8880';
  roundRect(ctx, 6, -45, 9, 24, 1.5);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.fillStyle = '#b9b0a4';
  roundRect(ctx, -17, -20, 31, 23, 2);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.fillStyle = 'rgba(120, 110, 100, 0.5)';
  for (const [x, y] of [[-14, -6], [-13, -15], [7, -3], [8, -13]] as const) {
    roundRect(ctx, x, y, 5, 3, 1);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(-21, -19);
  ctx.lineTo(-4, -33);
  ctx.lineTo(18, -19);
  ctx.closePath();
  ctx.fillStyle = '#7a5a3c';
  ctx.fill();
  outline(ctx, 1.2);
  if (snowy) {
    ctx.beginPath();
    ctx.moveTo(-4, -32.5);
    ctx.lineTo(-16, -22.5);
    ctx.quadraticCurveTo(-10, -25, -5, -22.5);
    ctx.quadraticCurveTo(2, -25.5, 12, -22.5);
    ctx.closePath();
    ctx.fillStyle = SNOW;
    ctx.fill();
    snowCap(ctx, 10.5, -45, 5, 1.8);
  }
  // The hearth: a dark arch with embers breathing inside.
  ctx.beginPath();
  ctx.moveTo(-9, 3);
  ctx.lineTo(-9, -8);
  ctx.quadraticCurveTo(-2.5, -16, 4, -8);
  ctx.lineTo(4, 3);
  ctx.closePath();
  ctx.fillStyle = '#3a2a22';
  ctx.fill();
  if (built) {
    const f = 1 + Math.sin(t * 7) * 0.2;
    blob(ctx, -2.5, -1.5, 4.2 * f, '#f2792b');
    blob(ctx, -2.5, -1, 2.4 * f, '#ffc83d');
  }
  // The anvil, on its block.
  ctx.fillStyle = '#7a5236';
  roundRect(ctx, 14, -1, 7, 5, 1.5);
  ctx.fill();
  ctx.fillStyle = '#5d646d';
  ctx.beginPath();
  ctx.moveTo(12, -5);
  ctx.lineTo(23, -5);
  ctx.lineTo(21, -2.5);
  ctx.lineTo(19.5, -2.5);
  ctx.lineTo(19.5, -1);
  ctx.lineTo(15.5, -1);
  ctx.lineTo(15.5, -2.5);
  ctx.lineTo(14, -2.5);
  ctx.closePath();
  ctx.fill();
  if (built) drawSmoke(ctx, 10.5, -47, t, 0.37, 1.1);
}

/** A great hall: a long timber house under a tall roof, with pennants at both ends. */
function drawHall(ctx: Ctx, t: number, glow: boolean, snowy: boolean): void {
  shadow(ctx, 27, 10);
  ctx.fillStyle = '#e6d3a8';
  roundRect(ctx, -23, -15, 46, 18, 2);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.strokeStyle = '#8a5a3a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (const x of [-16, -8, 8, 16]) {
    ctx.moveTo(x, -14);
    ctx.lineTo(x, 2);
  }
  ctx.stroke();
  ctx.fillStyle = glow ? '#ffd27a' : '#9fd6ea';
  for (const x of [-15, 10]) {
    roundRect(ctx, x, -11, 5, 6, 1.5);
    ctx.fill();
    outline(ctx, 0.8);
  }
  ctx.beginPath();
  ctx.moveTo(-5.5, 3);
  ctx.lineTo(-5.5, -7);
  ctx.quadraticCurveTo(0, -14, 5.5, -7);
  ctx.lineTo(5.5, 3);
  ctx.closePath();
  ctx.fillStyle = glow ? '#ffd27a' : '#5b3d22';
  ctx.fill();
  outline(ctx, 0.8);
  // The roof, nearly twice as tall as the walls.
  ctx.beginPath();
  ctx.moveTo(-28, -13);
  ctx.quadraticCurveTo(-20, -27, -14, -39);
  ctx.lineTo(14, -39);
  ctx.quadraticCurveTo(20, -27, 28, -13);
  ctx.quadraticCurveTo(0, -9.5, -28, -13);
  ctx.fillStyle = '#a8763c';
  ctx.fill();
  outline(ctx, 1.2);
  ctx.strokeStyle = 'rgba(110, 75, 35, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const y of [-32, -25, -18]) {
    const w = 14 + (y + 39) * 0.55;
    ctx.moveTo(-w, y);
    ctx.quadraticCurveTo(0, y + 2.5, w, y);
  }
  ctx.stroke();
  if (snowy) {
    ctx.beginPath();
    ctx.moveTo(-14, -39.5);
    ctx.lineTo(14, -39.5);
    ctx.quadraticCurveTo(18, -32, 20.5, -27);
    ctx.quadraticCurveTo(13, -30.5, 7, -27.5);
    ctx.quadraticCurveTo(0, -31, -7, -27.5);
    ctx.quadraticCurveTo(-13, -30.5, -20.5, -27);
    ctx.quadraticCurveTo(-18, -32, -14, -39.5);
    ctx.fillStyle = SNOW;
    ctx.fill();
  }
  // Pennants on the ridge, stirring in the wind.
  for (const [x, colour] of [[-14, '#e4572e'], [14, '#4f86c6']] as const) {
    ctx.strokeStyle = '#7a5236';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, -38);
    ctx.lineTo(x, -51);
    ctx.stroke();
    const wave = Math.sin(t * 3 + x) * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, -51);
    ctx.lineTo(x + 8, -48.5 + wave);
    ctx.lineTo(x, -45.5);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
  }
}

/** A house of writings: pale walls, two columns, shelves of tablets seen through the door. */
function drawLibrary(ctx: Ctx, glow: boolean, snowy: boolean): void {
  shadow(ctx, 23, 8.5);
  ctx.fillStyle = '#d7c7a6';
  roundRect(ctx, -21, -4, 42, 7.5, 1.5);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.fillStyle = '#f1e5c9';
  roundRect(ctx, -17, -27, 34, 24, 2);
  ctx.fill();
  outline(ctx, 1.2);
  // The doorway and its shelves.
  ctx.fillStyle = glow ? '#7a5530' : '#5b3d22';
  roundRect(ctx, -6, -21, 12, 18, 1.5);
  ctx.fill();
  ctx.strokeStyle = '#a8763c';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const y of [-15, -9]) {
    ctx.moveTo(-6, y);
    ctx.lineTo(6, y);
  }
  ctx.stroke();
  ctx.fillStyle = glow ? '#ffd27a' : '#e2c592';
  for (const [x, y] of [[-4.5, -19.5], [-1, -19.5], [2.5, -19.5], [-4, -13.5], [0.5, -13.5], [-3, -7.5], [1.5, -7.5]] as const) {
    ctx.fillRect(x, y, 2.4, 3.6);
  }
  ctx.fillStyle = '#fff7e2';
  for (const x of [-13, 9.5]) {
    roundRect(ctx, x, -26, 3.5, 23, 1.5);
    ctx.fill();
    outline(ctx, 0.9);
  }
  ctx.fillStyle = '#5d7fa8';
  roundRect(ctx, -20, -32, 40, 6, 1.8);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.fillStyle = '#e8eef6';
  for (const x of [-14, -7, 0, 7, 14]) ctx.fillRect(x - 1, -30.5, 2, 3);
  // Their sign: a clay tablet, three rows of marks.
  ctx.fillStyle = '#d9b98a';
  roundRect(ctx, -5, -43, 10, 10.5, 2);
  ctx.fill();
  outline(ctx, 1);
  ctx.strokeStyle = '#8a5a3a';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (const y of [-40, -37.5, -35]) {
    ctx.moveTo(-3, y);
    ctx.lineTo(3, y);
  }
  ctx.stroke();
  if (snowy) {
    ctx.fillStyle = SNOW;
    roundRect(ctx, -20, -34.5, 14, 3.5, 1.7);
    ctx.fill();
    roundRect(ctx, 6, -34.5, 14, 3.5, 1.7);
    ctx.fill();
    snowCap(ctx, 0, -43, 5, 1.6);
  }
}

/** A well under its little roof, with a channel carrying the water away. */
function drawWell(ctx: Ctx, t: number, snowy: boolean): void {
  // The channel first: it lies on the ground.
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(27, 10);
  ctx.lineTo(21, 13);
  ctx.lineTo(1, 3);
  ctx.closePath();
  ctx.fillStyle = '#b9c0c8';
  ctx.fill();
  outline(ctx, 0.9);
  ctx.beginPath();
  ctx.moveTo(8, 1.8);
  ctx.lineTo(24.5, 10);
  ctx.lineTo(21.5, 11.5);
  ctx.lineTo(5, 3.3);
  ctx.closePath();
  ctx.fillStyle = snowy ? '#dff1f8' : '#6cc3e2';
  ctx.fill();
  if (!snowy) {
    // A glint running down the water.
    const f = (t * 0.5) % 1;
    blob(ctx, 8 + f * 14, 2.8 + f * 7, 1, 'rgba(255, 255, 255, 0.85)');
  }
  shadow(ctx, 15, 6.5);
  ctx.fillStyle = '#b9c0c8';
  ctx.beginPath();
  ctx.moveTo(-12, -9);
  ctx.lineTo(-12, -1);
  ctx.quadraticCurveTo(0, 6, 12, -1);
  ctx.lineTo(12, -9);
  ctx.closePath();
  ctx.fill();
  outline(ctx, 1.2);
  ctx.beginPath();
  ctx.ellipse(0, -9, 12, 5.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#cfd5db';
  ctx.fill();
  outline(ctx, 1.2);
  ctx.beginPath();
  ctx.ellipse(0, -8.6, 8, 3.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = snowy ? '#bfe3f1' : '#3f97c9';
  ctx.fill();
  ctx.strokeStyle = '#7a5236';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const x of [-10.5, 10.5]) {
    ctx.moveTo(x, -9);
    ctx.lineTo(x, -28);
  }
  ctx.moveTo(-10.5, -24);
  ctx.lineTo(10.5, -24);
  ctx.stroke();
  // Rope and bucket, swaying a little.
  const sway = Math.sin(t * 1.7) * 1.2;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(sway, -15.5);
  ctx.stroke();
  ctx.fillStyle = '#a8763c';
  roundRect(ctx, sway - 2.8, -15.5, 5.6, 5, 1.2);
  ctx.fill();
  outline(ctx, 0.8);
  ctx.beginPath();
  ctx.moveTo(-15, -26);
  ctx.lineTo(0, -38);
  ctx.lineTo(15, -26);
  ctx.quadraticCurveTo(0, -23, -15, -26);
  ctx.fillStyle = '#c5593f';
  ctx.fill();
  outline(ctx, 1.2);
  if (snowy) {
    ctx.beginPath();
    ctx.moveTo(0, -38);
    ctx.lineTo(-10, -30);
    ctx.quadraticCurveTo(-5, -32.5, 0, -30);
    ctx.quadraticCurveTo(5, -32.5, 10, -30);
    ctx.closePath();
    ctx.fillStyle = SNOW;
    ctx.fill();
  }
}

/**
 * A pier: planks running out over the water, a lantern on the shore and a
 * boat tied at the end. (ux, uy) leads from this tile to the water next to it.
 */
function drawPier(ctx: Ctx, t: number, ux: number, uy: number, built: boolean, snowy: boolean): void {
  const len = Math.hypot(ux, uy) || 1;
  const nx = (-uy / len) * 6.5;
  const ny = (ux / len) * 3.4;
  const out = 1.2;
  const sx = -ux * 0.15;
  const sy = -uy * 0.15;
  // Posts down into the water, then the deck over them.
  ctx.strokeStyle = '#6e4a2a';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const f of [0.45, 0.8, out]) {
    for (const side of [-1, 1]) {
      ctx.moveTo(ux * f + nx * side, uy * f + ny * side);
      ctx.lineTo(ux * f + nx * side, uy * f + ny * side + 6);
    }
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sx + nx, sy + ny);
  ctx.lineTo(ux * out + nx, uy * out + ny);
  ctx.lineTo(ux * out - nx, uy * out - ny);
  ctx.lineTo(sx - nx, sy - ny);
  ctx.closePath();
  ctx.fillStyle = snowy ? '#e4dccb' : '#c99d5e';
  ctx.fill();
  outline(ctx, 1.1);
  ctx.strokeStyle = 'rgba(110, 75, 35, 0.55)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let f = 0; f < out; f += 0.15) {
    ctx.moveTo(ux * f + nx, uy * f + ny);
    ctx.lineTo(ux * f - nx, uy * f - ny);
  }
  ctx.stroke();
  // Crates and a coil of rope where the deck meets the shore.
  ctx.fillStyle = '#b88d5a';
  roundRect(ctx, -ux * 0.3 - 11, -uy * 0.3 - 9, 9, 8, 1.5);
  ctx.fill();
  outline(ctx, 0.9);
  roundRect(ctx, -ux * 0.3 - 3, -uy * 0.3 - 6, 7, 6, 1.5);
  ctx.fill();
  outline(ctx, 0.9);
  // The lantern.
  const lx = -ux * 0.3 + 8;
  const ly = -uy * 0.3;
  ctx.strokeStyle = '#7a5236';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(lx, ly + 1);
  ctx.lineTo(lx, ly - 22);
  ctx.lineTo(lx + 4, ly - 24);
  ctx.stroke();
  blob(ctx, lx + 4, ly - 20.5, 2.8 + (built ? Math.sin(t * 5) * 0.25 : 0), built ? '#ffcf5a' : '#b7b0a2');
  if (built) blob(ctx, lx + 4, ly - 20.8, 1.2, '#fff6c9');
  if (!built) return;
  // The boat, rocking at the end of its rope.
  const bob = Math.sin(t * 1.9) * 1.1;
  ctx.save();
  ctx.translate(ux * (out + 0.12) + nx * 2.4, uy * (out + 0.12) + ny * 2.4 + bob + 3);
  ctx.rotate(Math.sin(t * 1.3) * 0.06);
  drawHull(ctx, 0.8);
  ctx.restore();
}

/** A small boat seen from the side: used moored at the pier, and under sail to the daughter village. */
function drawHull(ctx: Ctx, k: number): void {
  ctx.save();
  ctx.scale(k, k);
  ctx.beginPath();
  ctx.moveTo(-13, -5);
  ctx.quadraticCurveTo(-9, 4, 0, 4);
  ctx.quadraticCurveTo(10, 4, 14, -6);
  ctx.quadraticCurveTo(0, -2.5, -13, -5);
  ctx.fillStyle = '#9a6a42';
  ctx.fill();
  outline(ctx, 1.1);
  ctx.strokeStyle = '#d6a878';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-10, -2);
  ctx.quadraticCurveTo(0, 0.5, 11, -3);
  ctx.stroke();
  ctx.restore();
}

/** A monument: a stone figure on its plinth, holding up a little sun, with flowers laid at its feet. */
function drawStatue(ctx: Ctx, t: number, snowy: boolean): void {
  shadow(ctx, 15, 6.5);
  ctx.fillStyle = '#aab2bb';
  roundRect(ctx, -13, -5, 26, 8.5, 2);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.fillStyle = '#c3cbd3';
  roundRect(ctx, -9.5, -12, 19, 8, 2);
  ctx.fill();
  outline(ctx, 1.2);
  ctx.fillStyle = '#c0562c';
  for (const x of [-5, 0, 5]) ctx.fillRect(x - 1, -9, 2, 2);
  // The figure: the same round shape as the people it was carved after.
  ctx.beginPath();
  ctx.moveTo(-5, -26);
  ctx.quadraticCurveTo(-8.5, -18, -7, -12);
  ctx.lineTo(7, -12);
  ctx.quadraticCurveTo(8.5, -18, 5, -26);
  ctx.closePath();
  ctx.fillStyle = '#dfe4e8';
  ctx.fill();
  outline(ctx, 1.1);
  ctx.strokeStyle = '#dfe4e8';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-5.5, -23);
  ctx.lineTo(-6.5, -38);
  ctx.moveTo(5.5, -23);
  ctx.lineTo(6.5, -38);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -31, 6.8, 0, Math.PI * 2);
  ctx.fillStyle = '#e9edf0';
  ctx.fill();
  outline(ctx, 1.1);
  blob(ctx, -2.2, -31, 0.9, '#8d96a0');
  blob(ctx, 2.2, -31, 0.9, '#8d96a0');
  if (snowy) snowCap(ctx, 0, -36.5, 5.5, 1.8);
  // What it holds up to the sky.
  const k = 1 + Math.sin(t * 2.2) * 0.12;
  blob(ctx, 0, -43.5, 5 * k, 'rgba(255, 210, 63, 0.3)');
  blob(ctx, 0, -43.5, 3.4, '#ffd23f');
  blob(ctx, -1, -44.5, 1.2, '#fff6c9');
  if (snowy) return;
  for (const [x, colour] of [[-15, '#ff9ec4'], [-11, '#ffffff'], [13, '#ffe066'], [16.5, '#ff9ec4']] as const) {
    blob(ctx, x, 3, 1.8, colour);
    blob(ctx, x, 3, 0.7, '#f2b632');
  }
}

/** A garden: a hedge around flower beds, a little tree in bloom and an arch to walk under. */
function drawGarden(ctx: Ctx, t: number, snowy: boolean): void {
  diamond(ctx, 0, 0, 0.95);
  ctx.fillStyle = snowy ? SNOW : '#93d16c';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = snowy ? SNOW_SHADE : '#6aa84a';
  ctx.stroke();
  // A pale path across.
  ctx.strokeStyle = snowy ? SNOW_SHADE : '#eadfb8';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-14, 7);
  ctx.lineTo(10, -5);
  ctx.stroke();
  // The hedge along the two far sides.
  const hedge = snowy ? '#9bb59a' : '#4c9a3f';
  for (let i = 0; i <= 5; i++) {
    blob(ctx, -27 + i * 5.4, -1.5 - i * 2.7, 3.6, hedge);
    blob(ctx, 27 - i * 5.4, -1.5 - i * 2.7, 3.6, hedge);
  }
  if (snowy) {
    for (let i = 1; i <= 5; i += 2) {
      snowCap(ctx, -27 + i * 5.4, -4 - i * 2.7, 3.4, 1.4);
      snowCap(ctx, 27 - i * 5.4, -4 - i * 2.7, 3.4, 1.4);
    }
  }
  // A small tree: in bloom all summer, bare and white in winter.
  ctx.fillStyle = '#8a5a3a';
  roundRect(ctx, 7.5, -19, 3.4, 14, 1.5);
  ctx.fill();
  const sway = Math.sin(t * 1.3) * 0.8;
  if (snowy) {
    blob(ctx, 9 + sway, -22, 7, '#c9d6cf');
    snowCap(ctx, 9 + sway, -26, 6.5, 2.4);
  } else {
    blob(ctx, 5 + sway, -20, 6, '#f2a7c6');
    blob(ctx, 13 + sway, -20, 6, '#f2a7c6');
    blob(ctx, 9 + sway, -26, 7.2, '#ffc4dc');
    blob(ctx, 7 + sway, -28, 2.4, 'rgba(255, 255, 255, 0.55)');
  }
  // Flower beds in rows.
  if (!snowy) {
    const colours = ['#ff9ec4', '#ffe066', '#ffffff', '#e4572e', '#a56cc1'];
    for (let i = 0; i < 9; i++) {
      const x = -15 + (i % 5) * 4.6 + (i > 4 ? 6 : 0);
      const y = -1 + (i % 5) * 2.3 - (i > 4 ? 9 : 0) + (i > 4 ? 6 : 0);
      ctx.strokeStyle = '#5e8f3a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y + 2.5);
      ctx.lineTo(x, y);
      ctx.stroke();
      blob(ctx, x, y - 0.6, 1.9, colours[i % colours.length] as string);
      blob(ctx, x, y - 0.6, 0.7, '#f2b632');
    }
  }
  // The arch at the near corner.
  ctx.strokeStyle = '#8a5a3a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-7, 15);
  ctx.lineTo(-7, 2);
  ctx.quadraticCurveTo(0, -7, 7, 2);
  ctx.lineTo(7, 15);
  ctx.stroke();
  if (snowy) snowCap(ctx, 0, -2.5, 5, 1.6);
  else for (const [x, y] of [[-6.5, 3], [-3, -1.5], [3, -1.5], [6.5, 3]] as const) blob(ctx, x, y, 1.9, '#ff7fa8');
}

function drawMonument(ctx: Ctx, b: Building, t: number, glow: boolean, snowy: boolean, aim: readonly [number, number]): void {
  const built = b.progress >= 1;
  switch (b.monument?.shape) {
    case 'tower':
      return drawTower(ctx, t, built && glow, snowy);
    case 'market':
      return drawMarket(ctx, snowy);
    case 'forge':
      return drawForge(ctx, t, built, snowy);
    case 'hall':
      return drawHall(ctx, t, built && glow, snowy);
    case 'library':
      return drawLibrary(ctx, built && glow, snowy);
    case 'well':
      return drawWell(ctx, t, snowy);
    case 'pier':
      return drawPier(ctx, t, aim[0], aim[1], built, snowy);
    case 'garden':
      return drawGarden(ctx, t, snowy);
    default:
      return drawStatue(ctx, t, snowy);
  }
}

// --------------------------------------------- the daughter village

/** What each speciality leaves lying around: a boat, sheaves, logs, blocks, pots, a stele. */
function drawSpecialityProp(ctx: Ctx, speciality: Speciality, snowy: boolean): void {
  switch (speciality) {
    case 'fishers':
      // A rack of fish drying.
      ctx.strokeStyle = '#7a5236';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-7, 2);
      ctx.lineTo(-7, -9);
      ctx.moveTo(7, 2);
      ctx.lineTo(7, -9);
      ctx.moveTo(-8, -8.5);
      ctx.lineTo(8, -8.5);
      ctx.stroke();
      for (const x of [-4, 0, 4]) {
        ctx.beginPath();
        ctx.ellipse(x, -5, 1.3, 2.8, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#8fb8cf';
        ctx.fill();
      }
      break;
    case 'farmers':
      for (const x of [-6, 0, 6]) {
        ctx.beginPath();
        ctx.moveTo(x - 3.5, 2);
        ctx.lineTo(x, -8);
        ctx.lineTo(x + 3.5, 2);
        ctx.closePath();
        ctx.fillStyle = snowy ? '#e9deb0' : '#e8c356';
        ctx.fill();
        outline(ctx, 0.8);
      }
      break;
    case 'woodcutters':
      for (const [x, y] of [[-5, 0], [0, 0], [5, 0], [-2.5, -4.2], [2.5, -4.2]] as const) {
        blob(ctx, x, y, 2.8, '#8a5a3a');
        blob(ctx, x, y, 1.4, '#d6a878');
      }
      break;
    case 'quarriers':
      ctx.fillStyle = '#b9c0c8';
      for (const [x, y, w] of [[-8, -4, 8], [1, -4, 8], [-4, -9.5, 8]] as const) {
        roundRect(ctx, x, y, w, 5.5, 1);
        ctx.fill();
        outline(ctx, 0.8);
      }
      break;
    case 'artisans':
      for (const [x, colour] of [[-5, '#c0562c'], [1, '#d98a4e'], [6.5, '#c0562c']] as const) {
        ctx.beginPath();
        ctx.ellipse(x, -2.5, 2.8, 3.8, 0, 0, Math.PI * 2);
        ctx.fillStyle = colour;
        ctx.fill();
        outline(ctx, 0.8);
        ctx.fillStyle = '#5b3d22';
        ctx.fillRect(x - 1.6, -6.8, 3.2, 1.2);
      }
      break;
    case 'scholars':
      ctx.fillStyle = '#d9b98a';
      roundRect(ctx, -4.5, -12, 9, 14, 2.5);
      ctx.fill();
      outline(ctx, 0.9);
      ctx.strokeStyle = '#8a5a3a';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (const y of [-8.5, -6, -3.5, -1]) {
        ctx.moveTo(-2.5, y);
        ctx.lineTo(2.5, y);
      }
      ctx.stroke();
      break;
  }
}

/**
 * The ground of the daughter village: a trodden square around its hearth and
 * a path to every door. `doors` are the roofs, in tiles from the hearth.
 */
function drawHamletGround(ctx: Ctx, doors: ReadonlyArray<readonly [number, number]>, snowy: boolean): void {
  ctx.strokeStyle = snowy ? 'rgba(219, 231, 240, 0.75)' : 'rgba(214, 190, 138, 0.6)';
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineCap = 'round';
  ctx.lineWidth = 9;
  ctx.beginPath();
  for (const [dx, dy] of doors) {
    ctx.moveTo(0, 2);
    ctx.lineTo(toScreenX(dx, dy) * 0.86, toScreenY(dx, dy) * 0.86 + 2);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 2, 46, 23, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** The heart of the daughter village: its fire, its pennant in the colour of the mother village, and something of its trade. */
function drawHamletHeart(ctx: Ctx, colony: Colony, t: number, snowy: boolean): void {
  drawFlame(ctx, t, true);
  drawSmoke(ctx, 0, -20, t, 0.61, 1);
  ctx.save();
  ctx.translate(27, 9);
  drawSpecialityProp(ctx, colony.speciality, snowy);
  ctx.restore();
  ctx.strokeStyle = '#7a5236';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-25, 6);
  ctx.lineTo(-25, -34);
  ctx.stroke();
  const wave = Math.sin(t * 3.2) * 2;
  ctx.beginPath();
  ctx.moveTo(-25, -34);
  ctx.lineTo(-10, -29.5 + wave);
  ctx.lineTo(-25, -24);
  ctx.closePath();
  ctx.fillStyle = '#e4572e';
  ctx.fill();
  outline(ctx, 0.8);
}

/** A few of the hamlet's people, coming and going between the hearth and their doors: only a picture, like the rest of the hamlet. */
function hamletFolk(colony: Colony, doors: ReadonlyArray<{ x: number; y: number }>, at: { x: number; y: number }, t: number): Array<{ x: number; y: number; figure: Figure }> {
  const out: Array<{ x: number; y: number; figure: Figure }> = [];
  const n = Math.min(4, doors.length, Math.floor(colony.pop / 4));
  for (let i = 0; i < n; i++) {
    const door = doors[(i * 3 + 1) % doors.length] as { x: number; y: number };
    // A slow there-and-back with a rest at each end.
    const swing = Math.sin(t * (0.16 + i * 0.023) + i * 1.9);
    const f = Math.max(0, Math.min(1, swing * 0.9 + 0.5));
    const walking = f > 0 && f < 1;
    const side = (i % 2 ? 1 : -1) * 0.45;
    const x = at.x + side + (door.x - at.x) * 0.72 * f;
    const y = at.y - side + (door.y - at.y) * 0.72 * f;
    const going = Math.cos(t * (0.16 + i * 0.023) + i * 1.9) > 0 ? 1 : -1;
    const heading = toScreenX(door.x - at.x, door.y - at.y) * going;
    out.push({
      x,
      y,
      figure: {
        id: 9500 + colony.id * 16 + i,
        age: ADULT_AGE + 1,
        path: walking ? WALKING : STANDING,
        task: { kind: 'wander' },
        look: { skin: Math.floor(hash(colony.id + i, 5) * 4), hair: Math.floor(hash(colony.id + i, 9) * 6), tunic: Math.floor(hash(colony.id + i, 13) * 8) },
        cold: false,
        facing: heading < 0 ? -1 : 1,
        elder: false,
        carrying: null,
        sick: 0,
        mood: 80,
      },
    });
  }
  return out;
}

/** The name of the daughter village, on a small paper label: drawn above the night so it stays readable. */
function drawPlaceName(ctx: Ctx, name: string): void {
  ctx.font = '700 10px ui-rounded, "Segoe UI", system-ui, sans-serif';
  const label = name.length > 26 ? `${name.slice(0, 25).trimEnd()}…` : name;
  const w = ctx.measureText(label).width + 12;
  ctx.fillStyle = 'rgba(255, 248, 232, 0.92)';
  roundRect(ctx, -w / 2, -52, w, 15, 7.5);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#d9c7a3';
  ctx.stroke();
  ctx.fillStyle = '#4a382b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -44);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

/** What the cart or the boat is loaded with: provisions on the way out, the daughter's speciality on the way back. */
const LOADS: Record<Speciality | 'out', readonly [string, string]> = {
  out: ['#e9d9b0', '#d9c38f'],
  fishers: ['#8fb8cf', '#a9cfe2'],
  farmers: ['#e8c356', '#f0d67c'],
  woodcutters: ['#8a5a3a', '#a8763c'],
  quarriers: ['#aab2bb', '#c3cbd3'],
  artisans: ['#c0562c', '#d98a4e'],
  scholars: ['#d9b98a', '#ead2ab'],
};

function drawLoad(ctx: Ctx, x: number, y: number, load: readonly [string, string]): void {
  blob(ctx, x - 3, y, 3, load[0]);
  blob(ctx, x + 3, y, 3, load[0]);
  blob(ctx, x, y - 3.5, 3, load[1]);
}

/** The caravan: someone pulling a small cart along the path, there and back. */
function drawCaravan(ctx: Ctx, t: number, facing: number, load: readonly [string, string]): void {
  shadow(ctx, 15, 5);
  ctx.save();
  ctx.scale(facing, 1);
  const stride = t * 10;
  // The cart: a box on one wheel, its shafts in the walker's hands.
  ctx.strokeStyle = '#7a5236';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-3, -8);
  ctx.lineTo(8, -10);
  ctx.stroke();
  ctx.fillStyle = '#b88d5a';
  roundRect(ctx, -15, -11, 13, 6.5, 1.5);
  ctx.fill();
  outline(ctx, 1);
  drawLoad(ctx, -8.5, -13, load);
  ctx.beginPath();
  ctx.arc(-8.5, -3, 4.2, 0, Math.PI * 2);
  ctx.fillStyle = '#6e4a2a';
  ctx.fill();
  outline(ctx, 0.9);
  ctx.strokeStyle = '#d6a878';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = stride * 0.5 + (i * Math.PI) / 3;
    ctx.moveTo(-8.5 - Math.cos(a) * 3.4, -3 - Math.sin(a) * 3.4);
    ctx.lineTo(-8.5 + Math.cos(a) * 3.4, -3 + Math.sin(a) * 3.4);
  }
  ctx.stroke();
  // The walker, smaller than a settler seen up close: they are far from home.
  const bob = Math.abs(Math.sin(stride)) * 1.4;
  const lift = Math.sin(stride) * 1.6;
  ctx.fillStyle = '#5b4636';
  roundRect(ctx, 6.5, -4 - Math.max(0, lift), 2.6, 5, 1.2);
  ctx.fill();
  roundRect(ctx, 10.5, -4 - Math.max(0, -lift), 2.6, 5, 1.2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(6.5, -13 - bob);
  ctx.quadraticCurveTo(4, -8 - bob, 5.5, -3.5 - bob);
  ctx.lineTo(14, -3.5 - bob);
  ctx.quadraticCurveTo(15.5, -8 - bob, 13, -13 - bob);
  ctx.closePath();
  ctx.fillStyle = '#e4572e';
  ctx.fill();
  outline(ctx, 0.9);
  ctx.beginPath();
  ctx.arc(9.8, -17.5 - bob, 5.6, 0, Math.PI * 2);
  ctx.fillStyle = '#f3c29b';
  ctx.fill();
  outline(ctx, 0.9);
  // A wide straw hat against the sun.
  ctx.beginPath();
  ctx.ellipse(9.8, -21 - bob, 7.5, 2.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#e8cf7c';
  ctx.fill();
  outline(ctx, 0.8);
  blob(ctx, 9.8, -22.8 - bob, 3.2, '#e8cf7c');
  blob(ctx, 12.2, -17 - bob, 0.9, '#3a2a22');
  ctx.restore();
}

/** The boat that links the two villages when the mother has a harbour: one sail, one sailor, a little wake. */
function drawBoat(ctx: Ctx, t: number, facing: number, load: readonly [string, string]): void {
  const bob = Math.sin(t * 2.1) * 1.2;
  // The wake behind.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  // Whatever fades the whole boat fades its wake too.
  const alpha = ctx.globalAlpha;
  for (let i = 0; i < 3; i++) {
    const f = (t * 0.9 + i / 3) % 1;
    ctx.globalAlpha = alpha * (1 - f);
    ctx.beginPath();
    ctx.moveTo(-facing * (12 + f * 14) - 4, 3 + i);
    ctx.quadraticCurveTo(-facing * (12 + f * 14), 1 + i, -facing * (12 + f * 14) + 4, 3 + i);
    ctx.stroke();
  }
  ctx.globalAlpha = alpha;
  ctx.save();
  ctx.translate(0, bob);
  ctx.rotate(Math.sin(t * 1.4) * 0.05);
  ctx.scale(facing, 1);
  drawLoad(ctx, -5, -6, load);
  blob(ctx, 7, -8.5, 3.6, '#f3c29b');
  blob(ctx, 7, -11.5, 3.4, '#e8cf7c');
  drawHull(ctx, 1);
  ctx.strokeStyle = '#7a5236';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -3);
  ctx.lineTo(0, -29);
  ctx.stroke();
  // The sail fills and slackens a little.
  const belly = 12 + Math.sin(t * 1.7) * 1.5;
  ctx.beginPath();
  ctx.moveTo(1, -28);
  ctx.quadraticCurveTo(belly + 4, -19, 1, -8);
  ctx.closePath();
  ctx.fillStyle = '#fff8e8';
  ctx.fill();
  outline(ctx, 1);
  ctx.strokeStyle = '#e4572e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(1.5, -20);
  ctx.quadraticCurveTo(belly * 0.55, -18.5, belly * 0.6 + 1, -17);
  ctx.stroke();
  ctx.restore();
}

function drawBuilding(ctx: Ctx, b: Building, t: number, glow: boolean, shrineTier: number, snowy: boolean, aim: readonly [number, number], home: Dwelling, rank: number): void {
  const built = b.progress >= 1;
  if (b.kind === 'farm') {
    ctx.globalAlpha = built ? 1 : 0.55;
    drawFarm(ctx, b.growth, built, snowy);
    ctx.globalAlpha = 1;
  } else {
    // A roof shaken by a storm still stands, askew: it is being mended, not built.
    // A hut being redone in brick is half standing too.
    ctx.globalAlpha = built ? 1 : b.damaged || b.renewal ? 0.75 : 0.4;
    if (b.damaged) ctx.rotate(-0.07);
    if (b.kind === 'campfire') drawFlame(ctx, t, built && b.fuel > 0);
    else if (b.kind === 'hut') rank >= CITY ? drawCottage(ctx, built && glow, snowy) : drawHut(ctx, built && glow, snowy);
    else if (b.kind === 'house') drawHouse(ctx, built && glow, snowy, home);
    else if (b.kind === 'shrine') drawShrine(ctx, t, built, shrineTier, snowy);
    else if (b.kind === 'monument') drawMonument(ctx, b, t, glow, snowy, aim);
    else drawGranary(ctx, snowy);
    if (b.damaged) ctx.rotate(0.07);
    ctx.globalAlpha = 1;
    // A fire that burns smokes, and in winter every chimney does.
    if (built && b.kind === 'campfire' && b.fuel > 0) drawSmoke(ctx, 0, -20, t, b.id * 0.37, 1);
    else if (built && b.kind === 'house' && (snowy || home.smokes)) drawSmoke(ctx, 10.5, -42 - (home.floors - 1) * FLOOR, t, b.id * 0.37, 0.8);
    else if (built && snowy && b.kind === 'hut' && rank >= CITY) drawSmoke(ctx, 9, -36, t, b.id * 0.37, 0.7);
  }
  if (built) return;
  // Building site: two stakes and how far along it is.
  ctx.strokeStyle = '#8a5a3a';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-14, 3);
  ctx.lineTo(-14, -12);
  ctx.moveTo(14, 3);
  ctx.lineTo(14, -12);
  ctx.stroke();
  const top = b.kind === 'farm' || b.kind === 'campfire' ? -24 : b.monument?.shape === 'tower' ? -80 : -48 - (home.floors - 1) * FLOOR;
  ctx.fillStyle = 'rgba(60, 45, 30, 0.55)';
  roundRect(ctx, -14, top, 28, 5, 2.5);
  ctx.fill();
  ctx.fillStyle = '#8fd45c';
  roundRect(ctx, -13, top + 1, Math.max(3, 26 * b.progress), 3, 1.5);
  ctx.fill();
}

function drawStockpile(ctx: Ctx, state: GameState): void {
  diamond(ctx, 0, 0, 0.8);
  ctx.fillStyle = 'rgba(190, 155, 105, 0.75)';
  ctx.fill();
  const { food, wood, stone } = state.stock;
  if (wood >= 1) {
    const logs = Math.min(5, Math.ceil(wood / 6));
    for (let i = 0; i < logs; i++) {
      const row = i < 3 ? 0 : 1;
      const x = 6 + (i % 3) * 5 + row * 2.5;
      const y = 3 - row * 4.5;
      blob(ctx, x, y, 2.8, '#8a5a3a');
      blob(ctx, x, y, 1.4, '#d6a878');
    }
  }
  if (stone >= 1) {
    const n = Math.min(4, Math.ceil(stone / 6));
    for (let i = 0; i < n; i++) blob(ctx, -3 + i * 3.5 - (i > 2 ? 5 : 0), 8 - (i > 2 ? 3.5 : 0), 2.6, '#a2abb5');
  }
  if (food >= 1) {
    ctx.fillStyle = '#c99d5e';
    roundRect(ctx, -17, -4, 12, 7, 3);
    ctx.fill();
    outline(ctx, 0.8);
    const n = Math.min(5, Math.ceil(food / 5));
    for (let i = 0; i < n; i++) blob(ctx, -15 + i * 2.2, -5 - (i % 2) * 1.6, 2, '#e23d5b');
  }
}

/** Where the stones of the ancestors stand around the sanctuary, in tiles from its centre: front first, then the sides. */
const STONE_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [0.95, 0.35],
  [0.35, 0.95],
  [1.05, -0.35],
  [-0.35, 1.05],
  [0.85, 0.85],
  [-0.95, 0.5],
  [0.5, -0.95],
  [-0.85, -0.6],
];

/** A small rounded stone with a flower in the colour they used to wear. */
function drawAncestorStone(ctx: Ctx, a: Ancestor, t: number, snowy: boolean): void {
  shadow(ctx, 6, 2.6);
  ctx.beginPath();
  ctx.moveTo(-4, 1);
  ctx.lineTo(-4, -6);
  ctx.quadraticCurveTo(0, -11.5, 4, -6);
  ctx.lineTo(4, 1);
  ctx.closePath();
  ctx.fillStyle = '#c9cfd6';
  ctx.fill();
  outline(ctx, 0.9);
  ctx.fillStyle = '#c0562c';
  ctx.beginPath();
  ctx.arc(0, -5.2, 1, 0, Math.PI * 2);
  ctx.fill();
  if (snowy) {
    snowCap(ctx, 0, -8.6, 3.6, 1.6);
    return;
  }
  // The flower nods a little in the wind.
  const lean = Math.sin(t * 1.5 + a.time) * 0.6;
  ctx.strokeStyle = '#5e8f3a';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(6, 2);
  ctx.quadraticCurveTo(6.5, -2, 6 + lean, -5);
  ctx.stroke();
  const colour = TUNIC[a.tunic % TUNIC.length] as string;
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    blob(ctx, 6 + lean + Math.cos(angle) * 1.7, -5.5 + Math.sin(angle) * 1.7, 1.25, colour);
  }
  blob(ctx, 6 + lean, -5.5, 1, '#ffe38a');
}

// ------------------------------------------------------------ settlers

function drawCarried(ctx: Ctx, res: 'food' | 'wood' | 'stone'): void {
  if (res === 'food') {
    blob(ctx, -3, -35, 3, '#e23d5b');
    blob(ctx, 3, -35, 3, '#e23d5b');
    blob(ctx, 0, -39, 3, '#ef5673');
  } else if (res === 'wood') {
    ctx.fillStyle = '#8a5a3a';
    roundRect(ctx, -8, -38, 16, 5, 2.5);
    ctx.fill();
    outline(ctx, 0.8);
    blob(ctx, 7, -35.5, 1.6, '#d6a878');
  } else {
    ctx.beginPath();
    ctx.moveTo(-5, -33);
    ctx.lineTo(-3, -39);
    ctx.lineTo(3, -40);
    ctx.lineTo(6, -33);
    ctx.closePath();
    ctx.fillStyle = '#a2abb5';
    ctx.fill();
    outline(ctx, 0.8);
  }
}

/** A soft golden ring on the ground, breathing slowly: « this one ». */
function drawRing(ctx: Ctx, s: Settler, t: number, alpha: number): void {
  const k = (s.age < ADULT_AGE ? 0.68 : 1) * (1 + 0.06 * Math.sin(t * 3));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.ellipse(0, 1, 13 * k, 6.5 * k, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 214, 102, 0.28)';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#ffd666';
  ctx.stroke();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.stroke();
  ctx.restore();
}

/** What the drawing of a settler reads of them: enough to draw someone who is not in the simulation any more. */
type Figure = Pick<Settler, 'id' | 'age' | 'path' | 'task' | 'look' | 'cold' | 'facing' | 'elder' | 'carrying' | 'sick' | 'mood'>;

/** `bundle`: they carry all they own on a stick over the shoulder, as those who leave do. */
function drawSettler(ctx: Ctx, s: Figure, t: number, bundle = false): void {
  const child = s.age < ADULT_AGE;
  const k = child ? 0.68 : 1;
  const moving = s.path.length > 0;
  const asleep = s.task.kind === 'sleep' && s.task.phase === 'sleep';
  const working =
    (s.task.kind === 'gather' && s.task.phase === 'work') || (s.task.kind === 'build' && s.task.phase === 'work');
  const stride = t * 10 + s.id * 1.7;
  // At work, the whole body goes with the tool: up, and down on the stroke.
  const stroke = working ? Math.sin(t * 9 + s.id * 1.3) : 0;
  const bob = asleep ? 0 : moving ? Math.abs(Math.sin(stride)) * 2.2 : working ? Math.max(0, -stroke) * -1.6 : Math.sin(t * 2 + s.id) * 0.6;
  const tool = working ? toolOf(s) : null;
  const skin = SKIN[s.look.skin % SKIN.length] as string;

  shadow(ctx, 9 * k, 4 * k);
  ctx.save();
  if (s.cold) ctx.translate(Math.sin(t * 42 + s.id) * 0.7, 0);
  // Elders stand a little smaller, leaning on their stick.
  ctx.scale(k * s.facing, k * (asleep ? 0.93 : s.elder ? 0.95 : 1));
  ctx.translate(0, -bob);
  const hair = s.elder ? WHITE_HAIR : (HAIR[s.look.hair % HAIR.length] as string);
  if (s.elder && !asleep && !s.carrying && !tool) {
    ctx.strokeStyle = '#7a5236';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(8.5, -11);
    ctx.lineTo(10.5, 1);
    ctx.stroke();
  }

  // Legs
  ctx.fillStyle = '#5b4636';
  const lift = moving ? Math.sin(stride) * 2 : 0;
  roundRect(ctx, -4.5, -5 - Math.max(0, lift), 3.4, 6, 1.5);
  ctx.fill();
  roundRect(ctx, 1.1, -5 - Math.max(0, -lift), 3.4, 6, 1.5);
  ctx.fill();

  // Tunic
  ctx.beginPath();
  ctx.moveTo(-5, -16);
  ctx.quadraticCurveTo(-8.5, -9, -7, -4);
  ctx.quadraticCurveTo(0, -2, 7, -4);
  ctx.quadraticCurveTo(8.5, -9, 5, -16);
  ctx.closePath();
  ctx.fillStyle = TUNIC[s.look.tunic % TUNIC.length] as string;
  ctx.fill();
  outline(ctx);

  if (bundle) {
    ctx.strokeStyle = '#7a5236';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(7, -11);
    ctx.lineTo(-11, -25);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-11.5, -24.5, 4.8, 0, Math.PI * 2);
    ctx.fillStyle = '#f3e3c0';
    ctx.fill();
    outline(ctx, 0.9);
    blob(ctx, -9.5, -21.5, 1.3, '#e4572e');
  }

  // Hands
  const swing = working ? (tool ? -stroke * 3.5 : Math.sin(t * 12) * 3) : moving ? Math.sin(stride) * 1.5 : 0;
  const up = s.carrying ? -17 : 0;
  blob(ctx, -7.5, -10 - swing * 0.4 + up, 2.3, skin);
  if (tool) drawTool(ctx, tool, 7.5, -10 + swing, stroke, t + s.id);
  blob(ctx, 7.5, -10 + swing + up, 2.3, skin);

  // Head
  ctx.beginPath();
  ctx.arc(0, -22, 7.6, 0, Math.PI * 2);
  ctx.fillStyle = skin;
  ctx.fill();
  outline(ctx);
  ctx.beginPath();
  ctx.arc(0, -23.2, 7.7, Math.PI * 1.02, Math.PI * 1.98);
  ctx.quadraticCurveTo(2, -27, -7.5, -23.6);
  ctx.fillStyle = hair;
  ctx.fill();
  // White on a fair skin needs its edge to be seen.
  if (s.elder) outline(ctx, 0.7);
  if (child) blob(ctx, 0, -30.5, 2, hair);
  if (s.sick > 0) {
    // A cold: a warm scarf, and further down a very red nose.
    ctx.fillStyle = '#d8483b';
    roundRect(ctx, -6, -16.8, 12, 3.2, 1.6);
    ctx.fill();
    roundRect(ctx, -6.5, -15.5, 3, 6.5, 1.4);
    ctx.fill();
  }

  // Face, turned a little towards where they walk
  blob(ctx, -0.6, -19.4, 1.7, 'rgba(240, 120, 130, 0.45)');
  blob(ctx, 6.2, -19.4, 1.7, 'rgba(240, 120, 130, 0.45)');
  ctx.strokeStyle = '#3a2a22';
  ctx.fillStyle = '#3a2a22';
  ctx.lineWidth = 1;
  ctx.lineCap = 'round';
  if (asleep || Math.sin(t * 0.9 + s.id * 3) > 0.985) {
    ctx.beginPath();
    ctx.moveTo(-0.4, -21.5);
    ctx.lineTo(1.6, -21.5);
    ctx.moveTo(4, -21.5);
    ctx.lineTo(6, -21.5);
    ctx.stroke();
  } else {
    blob(ctx, 0.6, -21.6, 1.15, '#3a2a22');
    blob(ctx, 5, -21.6, 1.15, '#3a2a22');
    blob(ctx, 0.95, -22, 0.4, '#ffffff');
    blob(ctx, 5.35, -22, 0.4, '#ffffff');
  }
  ctx.beginPath();
  if (s.mood < 35) ctx.arc(2.8, -17.2, 1.5, Math.PI * 1.15, Math.PI * 1.85);
  else ctx.arc(2.8, -19.2, 1.6, Math.PI * 0.15, Math.PI * 0.85);
  ctx.strokeStyle = '#3a2a22';
  ctx.stroke();
  if (s.sick > 0) blob(ctx, 3, -19.9, 1.25, '#ee4d5f');

  if (s.carrying) drawCarried(ctx, s.carrying.res);
  ctx.restore();

  if (asleep) {
    const f = (t * 0.6 + s.id * 0.37) % 1;
    ctx.globalAlpha = 1 - f;
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${8 + f * 5}px ui-rounded, system-ui, sans-serif`;
    ctx.fillText('z', 8 + f * 6, -30 * k - f * 14);
    ctx.globalAlpha = 1;
  }
}

type Tool = 'axe' | 'pick' | 'hoe' | 'hammer' | 'rod';

/** What a settler holds while working; picking berries is done with bare hands. */
function toolOf(s: Pick<Settler, 'task'>): Tool | null {
  if (s.task.kind === 'build') return 'hammer';
  if (s.task.kind !== 'gather') return null;
  switch (s.task.source) {
    case 'tree':
      return 'axe';
    case 'rock':
      return 'pick';
    case 'farm':
      return 'hoe';
    case 'fish':
      return 'rod';
    default:
      return null;
  }
}

/**
 * The tool in a working hand at (hx, hy): raised, then brought down. `stroke`
 * goes from -1 (down) to 1 (up). A rod is not swung: it is held out, its float
 * bobbing on the water.
 */
function drawTool(ctx: Ctx, tool: Tool, hx: number, hy: number, stroke: number, t: number): void {
  ctx.lineCap = 'round';
  if (tool === 'rod') {
    ctx.strokeStyle = '#7a5236';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(hx - 2, hy + 2);
    ctx.lineTo(hx + 13, hy - 15);
    ctx.stroke();
    const dip = Math.sin(t * 2.3) * 1.2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(hx + 13, hy - 15);
    ctx.lineTo(hx + 15, hy + 9 + dip);
    ctx.stroke();
    blob(ctx, hx + 15, hy + 9 + dip, 1.5, '#e4572e');
    return;
  }
  ctx.save();
  ctx.translate(hx, hy);
  // From leaning back over the shoulder to striking in front.
  ctx.rotate(0.55 - stroke * 0.75);
  ctx.strokeStyle = '#7a5236';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.lineTo(0, -12);
  ctx.stroke();
  ctx.fillStyle = '#aeb6bf';
  ctx.strokeStyle = '#8d96a0';
  if (tool === 'axe') {
    ctx.beginPath();
    ctx.moveTo(-0.5, -13.5);
    ctx.lineTo(5.5, -15);
    ctx.quadraticCurveTo(7, -11.5, 5.5, -8);
    ctx.lineTo(-0.5, -9.5);
    ctx.closePath();
    ctx.fill();
    outline(ctx, 0.7);
  } else if (tool === 'pick') {
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, -9.5);
    ctx.quadraticCurveTo(0, -15, 6, -9.5);
    ctx.stroke();
  } else if (tool === 'hoe') {
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(5, -9.5);
    ctx.stroke();
  } else {
    roundRect(ctx, -3.5, -15.5, 7, 4.5, 1.2);
    ctx.fill();
    outline(ctx, 0.7);
  }
  ctx.restore();
}

function wrap(ctx: Ctx, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= 4) return lines;
  // Never cut a bubble mid-sentence without saying so.
  return [...lines.slice(0, 3), `${lines[3]}…`];
}

function drawBubble(ctx: Ctx, text: string, alpha: number, lift: number): void {
  ctx.font = '600 11px ui-rounded, "Segoe UI", system-ui, sans-serif';
  const lines = wrap(ctx, text, 150);
  const width = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 14;
  const height = lines.length * 14 + 9;
  const top = -lift - height;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#fffdf6';
  roundRect(ctx, -width / 2, top, width, height, 8);
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#6b5340';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-4, top + height - 0.6);
  ctx.lineTo(0, top + height + 6);
  ctx.lineTo(4, top + height - 0.6);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(-3.4, top + height - 1.6, 6.8, 1.8);
  ctx.fillStyle = '#4a382b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, 0, top + 12 + i * 14));
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------ renderer

interface Particle {
  x: number;
  y: number;
  dx: number;
  life: number;
  max: number;
  glyph: string;
  color: string;
}

/** Pioneers walking away from the village: a farewell that only the eyes see, the simulation has already let them go. */
interface Farewell {
  walkers: Figure[];
  /** The way out, in tile units: x0, y0, x1, y1… */
  pts: number[];
  /** Length walked when each point is reached. */
  cum: number[];
  length: number;
  /** Tiles per second. */
  speed: number;
  t: number;
  /** When the last one has gone. */
  end: number;
  /** A boat waits at the end of the way: where it floats and which way the open water lies, in tile units. */
  boat: { x: number; y: number; dx: number; dy: number } | null;
  nextHeart: number;
}

/** Seconds a boat takes to sail out of sight once everyone is aboard. */
const SAIL_AWAY = 4;
/** Tiles between two pioneers walking in a line. */
const FILE_GAP = 0.7;

interface Banner {
  text: string;
  life: number;
}

const BANNER_TIME = 4.5;
const CONFETTI = ['#e4572e', '#4f86c6', '#76b041', '#e8a93a', '#a56cc1', '#ffd23f', '#e77fa1'] as const;

interface Drawable {
  depth: number;
  sx: number;
  sy: number;
  draw: () => void;
}

export class Renderer {
  readonly cam = { x: 0, y: 0, zoom: 1.4 };
  /** Id of the settler who is working out what the creator said. */
  thinking: number | null = null;
  /** Id of the settler whose card is open: they get a soft ring at their feet. */
  selected: number | null = null;
  private readonly ctx: Ctx;
  private terrain: HTMLCanvasElement | null = null;
  private terrainOf: Tile[] | null = null;
  /** The season the cached ground was painted for: it is repainted when the season turns. */
  private terrainSeason: SeasonId | null = null;
  /** The ground of the season that just ended, fading out. */
  private formerTerrain: HTMLCanvasElement | null = null;
  private fade = 0;
  private caravanX = 0;
  private caravanFacing = 1;
  /** Streets, wall, stalls, skyline: redone only when `townKey` changes. */
  private town: Townscape | null = null;
  private townKey = '';
  private townOf: Tile[] | null = null;
  /**
   * What is actually blitted under everything: the terrain with the streets and
   * the far skyline painted over it. Put together once whenever either changes,
   * so that a town costs a frame no more than a meadow does.
   */
  private ground: HTMLCanvasElement | null = null;
  private glow: HTMLCanvasElement | null = null;
  /** Events that need the state to be staged: kept until the next frame. */
  private pending: GameEvent[] = [];
  private farewells: Farewell[] = [];
  private banners: Banner[] = [];
  private particles: Particle[] = [];
  private sparkles: Array<{ x: number; y: number; h: number }> = [];
  private t = 0;
  private width = 0;
  private height = 0;
  private dpr = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponible');
    this.ctx = ctx;
    this.resize();
  }

  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  centerOn(x: number, y: number): void {
    this.cam.x = toScreenX(x, y);
    this.cam.y = toScreenY(x, y);
  }

  pan(dxPixels: number, dyPixels: number): void {
    this.cam.x -= dxPixels / this.cam.zoom;
    this.cam.y -= dyPixels / this.cam.zoom;
  }

  zoomAt(px: number, py: number, factor: number): void {
    const before = this.toWorld(px, py);
    this.cam.zoom = Math.min(3, Math.max(0.5, this.cam.zoom * factor));
    const after = this.toWorld(px, py);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
  }

  /** Canvas pixel to world pixel. */
  private toWorld(px: number, py: number): { x: number; y: number } {
    return {
      x: (px - this.width / 2) / this.cam.zoom + this.cam.x,
      y: (py - this.height / 2) / this.cam.zoom + this.cam.y,
    };
  }

  /** True when the pointer is on the sanctuary. */
  shrineAt(state: GameState, px: number, py: number): boolean {
    const p = this.toWorld(px, py);
    return state.buildings.some(
      (b) => b.kind === 'shrine' && b.progress >= 1 && Math.abs(p.x - toScreenX(b.x, b.y)) < 22 && Math.abs(p.y - (toScreenY(b.x, b.y) - 18)) < 28,
    );
  }

  /** What stands under the pointer besides the sanctuary: a building of their own, or the daughter village. */
  landmarkAt(state: GameState, px: number, py: number): { building: Building } | { colony: Colony } | null {
    const p = this.toWorld(px, py);
    for (const b of state.buildings) {
      if (!b.monument) continue;
      const tall = b.monument.shape === 'tower' ? 74 : b.monument.shape === 'garden' || b.monument.shape === 'pier' ? 30 : 50;
      const dy = p.y - toScreenY(b.x, b.y);
      if (Math.abs(p.x - toScreenX(b.x, b.y)) < 24 && dy < 12 && dy > -tall) return { building: b };
    }
    const c = localDaughter(state);
    const at = c?.local;
    // The whole of it: its roofs stand up to two tiles from its hearth, its fields three.
    if (c && at && Math.abs(p.x - toScreenX(at.x, at.y)) < 100 && Math.abs(p.y - (toScreenY(at.x, at.y) - 14)) < 64) return { colony: c };
    return null;
  }

  /** The settler under the pointer, if any. */
  settlerAt(state: GameState, px: number, py: number): Settler | null {
    const p = this.toWorld(px, py);
    let best: Settler | null = null;
    let bestDist = 16;
    for (const s of state.settlers) {
      if (this.isIndoors(state, s)) continue;
      const k = s.age < ADULT_AGE ? 0.68 : 1;
      const d = Math.hypot(p.x - toScreenX(s.x, s.y), p.y - (toScreenY(s.x, s.y) - 15 * k));
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  emit(events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.type === 'heart') this.spawn(e.x, e.y, '♥', '#ff5c8a', 3);
      else if (e.type === 'sparkle') this.spawn(e.x, e.y, '✦', '#ffd23f', 7);
      else if (e.type === 'departure' || e.type === 'rank') this.pending.push(e);
    }
  }

  /** Turns the events kept by `emit` into scenes, now that the state is at hand. */
  private stage(state: GameState): void {
    const { camp, w, h } = state;
    for (const e of this.pending) {
      if (e.type === 'rank') {
        const name = e.name.trim();
        this.banners.push({ text: `${name.charAt(0).toLocaleUpperCase('fr')}${name.slice(1)}\u00a0!`, life: BANNER_TIME });
        if (this.banners.length > 3) this.banners.shift();
        // Confetti over the camp, let go little by little.
        for (let i = 0; i < 34; i++) {
          const max = 1.3 + Math.random() * 0.9;
          this.particles.push({
            x: camp.x + (Math.random() - 0.5) * 5,
            y: camp.y + (Math.random() - 0.5) * 5,
            dx: (Math.random() - 0.5) * 36,
            life: max + i * 0.07,
            max,
            glyph: i % 3 === 0 ? '✦' : i % 3 === 1 ? '●' : '◆',
            color: CONFETTI[i % CONFETTI.length] as string,
          });
        }
      } else if (e.type === 'departure' && e.walkers.length > 0) {
        const pts = [camp.x, camp.y];
        for (const i of e.route) {
          if (!Number.isInteger(i) || i < 0 || i >= w * h) continue;
          const x = i % w;
          const y = (i - x) / w;
          if (x !== pts[pts.length - 2] || y !== pts[pts.length - 1]) pts.push(x, y);
        }
        const cum = [0];
        for (let i = 2; i < pts.length; i += 2) {
          cum.push((cum[cum.length - 1] as number) + Math.hypot((pts[i] as number) - (pts[i - 2] as number), (pts[i + 1] as number) - (pts[i - 1] as number)));
        }
        const length = cum[cum.length - 1] as number;
        const walkers = e.walkers.slice(0, 8).map(
          (wk, i): Figure => ({
            id: 9000 + i * 3 + this.farewells.length * 31,
            age: ADULT_AGE + 1,
            path: length > 0 ? [0] : [],
            task: { kind: 'wander' },
            look: wk.look,
            cold: false,
            facing: 1,
            elder: false,
            carrying: null,
            sick: 0,
            mood: 80,
          }),
        );
        // A real way out takes 12 to 20 seconds whatever its length; a few steps take a few seconds, so that nobody
        // crawls; with nowhere to go at all, they fade where they stand.
        const speed = length > 0 ? length / Math.min(20, Math.max(length / 1.5, Math.min(12, 3 + length * 1.1))) : 1;
        const end = length > 0 ? (length + (walkers.length - 1) * FILE_GAP) / speed : 4;
        let boat: Farewell['boat'] = null;
        if (e.bySea && length > 0) {
          const lx = pts[pts.length - 2] as number;
          const ly = pts[pts.length - 1] as number;
          for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
            const x = lx + dx;
            const y = ly + dy;
            if (x >= 0 && y >= 0 && x < w && y < h && (state.tiles[y * w + x] as Tile).terrain !== 'water') continue;
            // Beside the boat that is moored there for good, not on top of it.
            boat = { x: lx + dx * 1.75 - dy * 0.3, y: ly + dy * 1.75 + dx * 0.3, dx, dy };
            break;
          }
        }
        this.farewells.push({ walkers, pts, cum, length, speed, t: 0, end, boat, nextHeart: 0.4 });
        if (this.farewells.length > 6) this.farewells.shift();
      }
    }
    this.pending.length = 0;
  }

  /** Where someone who has walked `d` tiles of a farewell stands; before the start, they queue behind the camp. */
  private along(f: Farewell, d: number): { x: number; y: number; facing: 1 | -1 } {
    const { pts, cum } = f;
    if (pts.length < 4) return { x: pts[0] as number, y: pts[1] as number, facing: 1 };
    let i = 1;
    while (i < cum.length - 1 && (cum[i] as number) < d) i++;
    const ax = pts[i * 2 - 2] as number;
    const ay = pts[i * 2 - 1] as number;
    const bx = pts[i * 2] as number;
    const by = pts[i * 2 + 1] as number;
    const from = cum[i - 1] as number;
    const k = (d - from) / ((cum[i] as number) - from || 1);
    return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, facing: bx - ax - (by - ay) < 0 ? -1 : 1 };
  }

  private spawn(x: number, y: number, glyph: string, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const max = 1.2 + Math.random() * 0.8;
      this.particles.push({ x, y, dx: (Math.random() - 0.5) * 30, life: max + i * 0.12, max, glyph, color });
    }
    if (this.particles.length > 300) this.particles.splice(0, this.particles.length - 300);
  }

  private isIndoors(state: GameState, s: Settler): boolean {
    if (s.task.kind !== 'sleep' || s.task.phase !== 'sleep') return false;
    const id = state.tiles[Math.round(s.y) * state.w + Math.round(s.x)]?.building;
    if (id === null || id === undefined) return false;
    const b = state.buildings.find((x) => x.id === id);
    return !!b && b.progress >= 1 && BUILDINGS[b.kind].housing > 0;
  }

  private buildTerrain(state: GameState, season: SeasonId): void {
    const { w, h } = state;
    const winter = season === 'winter';
    const canvas = document.createElement('canvas');
    canvas.width = ((w + h) * TW) / 2;
    canvas.height = ((w + h) * TH) / 2 + 48;
    const ctx = canvas.getContext('2d') as Ctx;
    ctx.translate((h * TW) / 2, TH);
    this.sparkles = [];
    const at = (x: number, y: number): Tile | undefined =>
      x >= 0 && y >= 0 && x < w && y < h ? state.tiles[y * w + x] : undefined;
    const isWater = (x: number, y: number): boolean => (at(x, y)?.terrain ?? 'water') === 'water';

    // Shallows first, so that the shore sits on top of them.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!isWater(x, y)) continue;
        const nearLand = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(
          ([dx, dy]) => !isWater(x + (dx as number), y + (dy as number)),
        );
        if (!nearLand) {
          if (hash(x, y) > 0.8) this.sparkles.push({ x, y, h: hash(y, x) });
          continue;
        }
        diamond(ctx, toScreenX(x, y), toScreenY(x, y), 1.02);
        // In winter the shore freezes over: pale ice, and no ripples on it.
        ctx.fillStyle = winter ? `hsl(196, 58%, ${86 + hash(y, x) * 6}%)` : '#7fd0e6';
        ctx.fill();
        if (!winter && hash(x, y) > 0.5) this.sparkles.push({ x, y, h: hash(y, x) });
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const tile = at(x, y) as Tile;
        if (tile.terrain === 'water') continue;
        const sx = toScreenX(x, y);
        const sy = toScreenY(x, y);
        const v = hash(x, y);
        // A little earth shows where the land ends towards the viewer.
        if (isWater(x + 1, y) || isWater(x, y + 1)) {
          ctx.beginPath();
          ctx.moveTo(sx - TW / 2, sy);
          ctx.lineTo(sx, sy + TH / 2);
          ctx.lineTo(sx + TW / 2, sy);
          ctx.lineTo(sx + TW / 2, sy + 7);
          ctx.lineTo(sx, sy + TH / 2 + 7);
          ctx.lineTo(sx - TW / 2, sy + 7);
          ctx.closePath();
          ctx.fillStyle = tile.terrain === 'sand' ? '#cdb780' : '#8c6f4a';
          ctx.fill();
        }
        diamond(ctx, sx, sy, 1.02);
        const u = hash(y, x);
        let fill: string;
        if (tile.terrain === 'sand') fill = winter ? `hsl(42, 30%, ${86 + v * 5}%)` : `hsl(45, 62%, ${76 + v * 5}%)`;
        else if (winter) fill = `hsl(${204 + v * 8}, 32%, ${91 + u * 5}%)`;
        else if (season === 'autumn') fill = `hsl(${60 + v * 14}, ${40 + v * 8}%, ${54 + u * 7}%)`;
        else if (season === 'summer') fill = `hsl(${82 + v * 10}, ${46 + v * 8}%, ${55 + u * 7}%)`;
        else fill = `hsl(${98 + v * 10}, ${48 + v * 8}%, ${58 + u * 7}%)`;
        ctx.fillStyle = fill;
        ctx.fill();
        if (tile.terrain !== 'grass') continue;
        const tuft = (colour: string): void => {
          ctx.strokeStyle = colour;
          ctx.lineWidth = 1;
          ctx.beginPath();
          const gx = sx + (hash(x + 9, y) - 0.5) * 30;
          const gy = sy + (hash(x, y + 9) - 0.5) * 12;
          ctx.moveTo(gx - 2, gy);
          ctx.lineTo(gx - 3, gy - 4);
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx, gy - 5);
          ctx.moveTo(gx + 2, gy);
          ctx.lineTo(gx + 3, gy - 4);
          ctx.stroke();
        };
        const dot = (dx: number, dy: number): { fx: number; fy: number } => ({
          fx: sx + (hash(x + dx, y) - 0.5) * 30,
          fy: sy + (hash(x, y + dy) - 0.5) * 12,
        });
        if (winter) {
          // Dry grass pokes through here and there, and the snow has soft blue hollows.
          if (v > 0.84) tuft('rgba(140, 125, 90, 0.6)');
          else if (v < 0.22) {
            const { fx, fy } = dot(5, 5);
            ctx.beginPath();
            ctx.ellipse(fx, fy, 7, 2.6, 0, 0, Math.PI * 2);
            ctx.fillStyle = SNOW_SHADE;
            ctx.fill();
          }
          continue;
        }
        if (v > 0.72) {
          tuft(season === 'autumn' ? 'rgba(130, 110, 40, 0.5)' : 'rgba(60, 120, 50, 0.45)');
        } else if (season === 'autumn') {
          // Fallen leaves instead of flowers.
          if (v < 0.3) {
            for (let i = 0; i < 2; i++) {
              const { fx, fy } = dot(5 + i * 4, 5 + i * 3);
              ctx.beginPath();
              ctx.ellipse(fx, fy, 2.2, 1.2, hash(x + i, y) * 3, 0, Math.PI * 2);
              ctx.fillStyle = ['#d07a26', '#c0502c', '#e2b338'][Math.floor(hash(x, y + i) * 3) % 3] as string;
              ctx.fill();
            }
          }
        } else if (v < (season === 'spring' ? 0.3 : 0.08)) {
          // Spring is when the meadow is full of flowers; a few last through the summer.
          const n = season === 'spring' ? 2 : 1;
          for (let i = 0; i < n; i++) {
            const { fx, fy } = dot(5 + i * 6, 5 + i * 2);
            blob(ctx, fx, fy, 1.6, ['#ffffff', '#ffe066', '#ff9ec4'][Math.floor(hash(x + i, y) * 30) % 3] as string);
            blob(ctx, fx, fy, 0.6, '#f2b632');
          }
        }
      }
    }
    this.terrain = canvas;
    this.terrainOf = state.tiles;
    this.terrainSeason = season;
  }

  /**
   * What falls from the sky, in screen space: snow in winter, petals in spring,
   * leaves in autumn, rain during a storm. Each speck follows a fixed track
   * derived from its index, so nothing has to be stored or simulated.
   */
  private drawSky(season: SeasonId, raining: boolean, t: number): void {
    const ctx = this.ctx;
    const { width, height } = this;
    if (raining) {
      ctx.strokeStyle = 'rgba(222, 236, 255, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 140; i++) {
        const x = (hash(i, 1) * (width + 200) + t * 90) % (width + 200) - 100;
        const y = (hash(1, i) * height + t * (620 + hash(i, i) * 260)) % height;
        ctx.moveTo(x, y);
        ctx.lineTo(x - 6, y + 20);
      }
      ctx.stroke();
      return;
    }
    if (season === 'summer') return;
    const count = season === 'winter' ? 90 : 26;
    for (let i = 0; i < count; i++) {
      const speed = season === 'winter' ? 22 + hash(i, 7) * 26 : 16 + hash(i, 7) * 18;
      const y = (hash(7, i) * height + t * speed) % height;
      const drift = Math.sin(t * (0.5 + hash(i, 3)) + i) * (season === 'winter' ? 14 : 26);
      const x = ((hash(i, 11) * width + t * (season === 'winter' ? 6 : 14) + drift) % width + width) % width;
      if (season === 'winter') {
        ctx.globalAlpha = 0.55 + hash(11, i) * 0.4;
        blob(ctx, x, y, 1.2 + hash(i, 5) * 1.6, '#ffffff');
      } else {
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.ellipse(x, y, 3, 1.6, t * (1 + hash(i, 2)) + i, 0, Math.PI * 2);
        ctx.fillStyle = season === 'spring' ? (i % 3 ? '#ffd3e6' : '#ffffff') : (['#d07a26', '#c0502c', '#e2b338'][i % 3] as string);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  private fog: HTMLCanvasElement | null = null;
  private fogKey = '';

  /**
   * The fog of war: a bank of clouds over every tile nobody has seen. It is
   * painted once for each state of the fog and blitted over the scene, with a
   * slow drift so that it reads as weather and not as a hole in the map.
   */
  private drawFog(state: GameState, t: number): void {
    if (state.mapped || !this.ground) return;
    const key = `${state.fog}|${state.seed}|${state.seen.length}`;
    if (!this.fog || key !== this.fogKey) {
      const canvas = this.fog ?? document.createElement('canvas');
      canvas.width = this.ground.width;
      canvas.height = this.ground.height;
      const g = canvas.getContext('2d');
      if (!g) return;
      g.clearRect(0, 0, canvas.width, canvas.height);
      const ox = (state.h * TW) / 2;
      const oy = TH + SKY_ROOM;
      // Two passes: the body of the bank, then lighter crests on top.
      for (const pass of [0, 1]) {
        for (let i = 0; i < state.seen.length; i++) {
          if (state.seen[i]) continue;
          const x = i % state.w;
          const y = (i - x) / state.w;
          const h = hash(x + 11, y + 5);
          const sx = toScreenX(x, y) + ox;
          const sy = toScreenY(x, y) + oy;
          g.beginPath();
          if (pass === 0) {
            g.fillStyle = '#dfe8ef';
            g.ellipse(sx, sy, TW * 0.72, TH * 0.95, 0, 0, Math.PI * 2);
          } else {
            g.fillStyle = h > 0.5 ? 'rgba(255, 255, 255, 0.75)' : 'rgba(241, 246, 250, 0.7)';
            g.ellipse(sx + (h - 0.5) * 22, sy - 7 - h * 6, TW * (0.3 + h * 0.18), TH * (0.36 + h * 0.2), 0, 0, Math.PI * 2);
          }
          g.fill();
        }
      }
      this.fog = canvas;
      this.fogKey = key;
    }
    const ctx = this.ctx;
    const drift = Math.sin(t * 0.25) * 3;
    ctx.globalAlpha = 0.97;
    ctx.drawImage(this.fog, -(state.h * TW) / 2 + drift, -TH - SKY_ROOM + Math.cos(t * 0.2) * 1.5);
    ctx.globalAlpha = 1;
  }

  draw(state: GameState, dt: number): void {
    this.t += dt;
    const t = this.t;
    const ctx = this.ctx;
    const season = seasonOf(state);
    const winter = season === 'winter';
    let stale = false;
    if (this.terrainOf !== state.tiles) {
      // Another world altogether: nothing to fade from.
      this.formerTerrain = null;
      this.buildTerrain(state, season);
      stale = true;
    } else if (this.terrainSeason !== season) {
      // The season has turned: the old ground, streets and all, fades into the new one.
      this.formerTerrain = this.ground;
      this.fade = SEASON_FADE;
      this.buildTerrain(state, season);
      stale = true;
    }
    // The townscape: redone when the village changes, and painted into the ground then.
    const colony = localDaughter(state);
    const hamlet = colony?.local;
    const key = townKey(state, season, hamlet);
    if (!this.town || key !== this.townKey || this.townOf !== state.tiles) {
      this.town = buildTownscape(state, season, hamlet);
      this.townKey = key;
      this.townOf = state.tiles;
      stale = true;
    }
    const town = this.town;
    if (stale && this.terrain) {
      const canvas = document.createElement('canvas');
      canvas.width = this.terrain.width;
      canvas.height = this.terrain.height + SKY_ROOM;
      const g = canvas.getContext('2d') as Ctx;
      g.drawImage(this.terrain, 0, SKY_ROOM);
      g.translate((state.h * TW) / 2, TH + SKY_ROOM);
      for (const layer of [town.skyline, town.streets]) if (layer) g.drawImage(layer.canvas, layer.x, layer.y);
      // Their work is done: only the lights of the skyline are still needed, at night.
      town.skyline = null;
      town.streets = null;
      this.ground = canvas;
    }
    const happening = state.happening;
    const raining = happening?.kind === 'storm' && state.time - happening.started < STORM_RAIN;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const sea = ctx.createLinearGradient(0, 0, 0, this.height);
    // A colder, greyer sea in winter.
    sea.addColorStop(0, winter ? '#7fb5cf' : '#58b4dc');
    sea.addColorStop(1, winter ? '#5d95b4' : '#3f97c9');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, this.width, this.height);

    const world = (): void => {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.translate(this.width / 2, this.height / 2);
      ctx.scale(this.cam.zoom, this.cam.zoom);
      ctx.translate(-this.cam.x, -this.cam.y);
    };
    world();
    if (this.ground) ctx.drawImage(this.ground, -(state.h * TW) / 2, -TH - SKY_ROOM);
    if (this.formerTerrain) {
      this.fade -= dt;
      if (this.fade <= 0) {
        this.formerTerrain = null;
      } else {
        ctx.globalAlpha = this.fade / SEASON_FADE;
        ctx.drawImage(this.formerTerrain, -(state.h * TW) / 2, -TH - SKY_ROOM);
        ctx.globalAlpha = 1;
      }
    }

    if (this.pending.length > 0) this.stage(state);

    for (const sp of this.sparkles) {
      const a = Math.sin(t * 1.3 + sp.h * 20);
      if (a < 0.4) continue;
      ctx.strokeStyle = `rgba(255, 255, 255, ${(a - 0.4) * 0.9})`;
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      const sx = toScreenX(sp.x, sp.y) + (sp.h - 0.5) * 20;
      const sy = toScreenY(sp.x, sp.y);
      ctx.beginPath();
      ctx.moveTo(sx - 5, sy);
      ctx.quadraticCurveTo(sx, sy - 2.5, sx + 5, sy);
      ctx.stroke();
    }

    // What the camera sees, with room for tall things at the edges.
    const halfW = this.width / 2 / this.cam.zoom + 80;
    const halfH = this.height / 2 / this.cam.zoom + 90;
    const visible = (sx: number, sy: number): boolean =>
      Math.abs(sx - this.cam.x) < halfW && Math.abs(sy - this.cam.y) < halfH;

    const phase = dayPhase(state);
    const dark = darkness(phase);
    const items: Drawable[] = [];
    const add = (x: number, y: number, bias: number, draw: () => void): void => {
      const sx = toScreenX(x, y);
      const sy = toScreenY(x, y);
      if (visible(sx, sy)) items.push({ depth: x + y + bias, sx, sy, draw });
    };

    for (let i = 0; i < state.tiles.length; i++) {
      const node = (state.tiles[i] as Tile).node;
      // What nobody has seen stays under the clouds.
      if (!node || !state.seen[i]) continue;
      const x = i % state.w;
      const y = (i - x) / state.w;
      const h = hash(x + 3, y + 7);
      add(x, y, 0, () => {
        if (node.kind === 'tree') drawTree(ctx, node, h, t, season);
        else if (node.kind === 'bush') drawBush(ctx, node, season);
        else drawRock(ctx, h, winter);
      });
    }
    const indoors = new Map<number, number>();
    for (const s of state.settlers) {
      if (!this.isIndoors(state, s)) continue;
      const id = state.tiles[Math.round(s.y) * state.w + Math.round(s.x)]?.building as number;
      indoors.set(id, (indoors.get(id) ?? 0) + 1);
    }
    const shrineTier = state.known.includes('temple') ? 2 : state.known.includes('megaliths') ? 1 : 0;
    const night = dark > 0.3;
    const rank = state.rank;
    for (const b of state.buildings) {
      // A lit window for a home with sleepers in it, and for their own buildings as soon as night falls.
      const lit = night && (indoors.has(b.id) || b.kind === 'monument');
      const aim = b.monument?.shape === 'pier' ? waterSide(state, b) : NO_AIM;
      const home = dwellingOf(b, rank, night && b.progress >= 1);
      add(b.x, b.y, b.kind === 'farm' || b.monument?.shape === 'garden' ? -0.6 : 0, () => drawBuilding(ctx, b, t, lit, shrineTier, winter, aim, home, rank));
    }
    for (const piece of town.wall) {
      add(piece.x, piece.y, 0, piece.gate ? () => drawGate(ctx, town, piece, t, night, winter) : () => drawWallPiece(ctx, town, piece));
    }
    for (const tower of town.towers) add(tower.x, tower.y, 0, () => drawWallTower(ctx, town, tower.near, night, winter));
    for (const stall of town.stalls) add(stall.x, stall.y, 0, () => drawStall(ctx, stall.colour, winter));
    for (const lamp of town.lamps) add(lamp.x, lamp.y, 0, () => drawLamp(ctx, night, winter));
    // Those who leave: they walk out in a line, then fade (into a boat, when the way goes by sea).
    for (const f of this.farewells) {
      f.t += dt;
      if (f.t >= f.nextHeart && f.t < f.end) {
        f.nextHeart = f.t + 1.6 + Math.random() * 1.4;
        this.spawn(state.camp.x + (Math.random() - 0.5) * 7, state.camp.y + (Math.random() - 0.5) * 7, '♥', '#ff5c8a', 1 + Math.floor(Math.random() * 2));
      }
      f.walkers.forEach((walker, i) => {
        const d = f.length > 0 ? f.t * f.speed - i * FILE_GAP : 0;
        const left = f.length > 0 ? f.length - d : (f.end - f.t) * 0.5;
        if (left <= 0) return;
        const first = f.pts.length >= 4 ? this.along(f, 0.01) : null;
        let at = this.along(f, Math.max(0, d));
        if (f.length <= 0) {
          // Nowhere to walk to: a small group standing by the camp.
          at = { x: at.x + 0.7 + (i % 3) * 0.45, y: at.y + 0.4 + Math.floor(i / 3) * 0.5 - (i % 3) * 0.2, facing: 1 };
        } else if (d < 0 && first) {
          // Not their turn yet: they wait in line behind the first steps of the way.
          const ux = (f.pts[2] as number) - (f.pts[0] as number);
          const uy = (f.pts[3] as number) - (f.pts[1] as number);
          const len = Math.hypot(ux, uy) || 1;
          at = { x: (f.pts[0] as number) + (ux / len) * d, y: (f.pts[1] as number) + (uy / len) * d, facing: first.facing };
        }
        walker.facing = at.facing;
        walker.path = f.length > 0 && d > 0 ? WALKING : STANDING;
        const alpha = Math.min(1, f.t / 0.6, left / 0.8);
        add(at.x, at.y, 0.2, () => {
          ctx.globalAlpha = alpha;
          drawSettler(ctx, walker, t, true);
          ctx.globalAlpha = 1;
        });
      });
      const boat = f.boat;
      if (boat) {
        // It comes alongside as they near the shore, and sails off once the last one is aboard.
        const gone = Math.max(0, f.t - f.end);
        const alpha = Math.min(1, (f.t - (f.end - 6)) / 1.5, (SAIL_AWAY - gone) / 1.5);
        if (alpha > 0) {
          const bx = boat.x + boat.dx * gone * 0.55;
          const by = boat.y + boat.dy * gone * 0.55;
          const facing = boat.dx - boat.dy < 0 ? -1 : 1;
          add(bx, by, 0.2, () => {
            ctx.globalAlpha = alpha;
            drawBoat(ctx, t, facing, LOADS.out);
            ctx.globalAlpha = 1;
          });
        }
      }
    }
    if (this.farewells.length > 0) this.farewells = this.farewells.filter((f) => f.t < f.end + (f.boat ? SAIL_AWAY : 0));
    // The daughter village, drawn like the village itself: real roofs around a fire, fields, and a few people about.
    const plots = colony && hamlet ? hamletPlots(state, colony) : null;
    if (colony && hamlet && plots) {
      const stone = state.known.includes('masonry');
      const doors = plots.homes.map((p) => [p.x - hamlet.x, p.y - hamlet.y] as const);
      // Under everything that stands there, whatever its row.
      add(hamlet.x, hamlet.y, -2 * HAMLET_RADIUS - 1, () => drawHamletGround(ctx, doors, winter));
      add(hamlet.x, hamlet.y, 0, () => drawHamletHeart(ctx, colony, t, winter));
      plots.homes.forEach((p, i) => {
        // Like the mother village, they rebuild in brick once it knows how.
        add(p.x, p.y, 0, () => {
          if (stone) drawHouse(ctx, night, winter);
          else drawHut(ctx, night, winter);
          if (stone && winter) drawSmoke(ctx, 10.5, -42, t, i * 0.37, 0.8);
        });
      });
      plots.fields.forEach((p, i) => {
        const growth = Math.min(1, ((state.time / 150 + hash(p.x, p.y) * 0.8 + i * 0.13) % 1) * 1.3);
        add(p.x, p.y, -0.6, () => drawFarm(ctx, growth, true, winter));
      });
      // By day they are out and about; at night everyone is home.
      if (!night) {
        for (const one of hamletFolk(colony, plots.homes, hamlet, t)) add(one.x, one.y, 0.2, () => drawSettler(ctx, one.figure, t));
      }
    }
    const caravan = caravanAt(state);
    if (colony && caravan) {
      const sx = toScreenX(caravan.x, caravan.y);
      // It faces where it goes: told from where it was at the last frame.
      if (Math.abs(sx - this.caravanX) > 0.01) this.caravanFacing = sx > this.caravanX ? 1 : -1;
      this.caravanX = sx;
      const load = LOADS[caravan.back ? colony.speciality : 'out'];
      const facing = this.caravanFacing;
      add(caravan.x, caravan.y, 0.2, () => (caravan.boat ? drawBoat(ctx, t, facing, load) : drawCaravan(ctx, t, facing, load)));
    }
    // Those who joined the ancestors rest around the sanctuary (or the camp, should it ever be gone).
    const resting = state.buildings.find((b) => b.kind === 'shrine' && b.progress >= 1) ?? state.camp;
    state.ancestors.slice(-STONE_SPOTS.length).forEach((a, i) => {
      const [dx, dy] = STONE_SPOTS[i] as readonly [number, number];
      add(resting.x + dx, resting.y + dy, 0, () => drawAncestorStone(ctx, a, t, winter));
    });
    add(state.camp.x, state.camp.y, -0.6, () => drawStockpile(ctx, state));
    for (const s of state.settlers) {
      if (this.isIndoors(state, s)) continue;
      const chosen = s.id === this.selected;
      add(s.x, s.y, 0.2, () => {
        if (chosen) drawRing(ctx, s, t, 0.9);
        drawSettler(ctx, s, t);
      });
    }
    items.sort((a, b) => a.depth - b.depth);
    for (const item of items) {
      ctx.save();
      ctx.translate(item.sx, item.sy);
      item.draw();
      ctx.restore();
    }
    this.drawFog(state, t);

    // The sky's own events: a rainbow over the island, the light of a dry spell, of a frost, of a storm.
    if (happening?.kind === 'rainbow') {
      const age = state.time - happening.started;
      const alpha = 0.42 * Math.min(1, age / 4, (happening.until - state.time) / 6) * (1 - dark);
      if (alpha > 0) {
        // It stands over the village, one foot on each side of the camp, small enough to be seen whole.
        const cx = toScreenX(state.camp.x, state.camp.y);
        const cy = toScreenY(state.camp.x, state.camp.y) + 70;
        ctx.lineWidth = 7.5;
        ctx.lineCap = 'butt';
        ['#f2566b', '#f79a45', '#f7dc5b', '#6ccf7a', '#58a8ea', '#9b7be0'].forEach((colour, i) => {
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = colour;
          ctx.beginPath();
          ctx.arc(cx, cy, 300 - i * 7, Math.PI, Math.PI * 2);
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
      }
    }
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (happening?.kind === 'dry') {
      ctx.fillStyle = 'rgba(255, 196, 80, 0.13)';
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (happening?.kind === 'frost') {
      ctx.fillStyle = 'rgba(196, 228, 255, 0.2)';
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (raining) {
      ctx.fillStyle = 'rgba(46, 58, 92, 0.3)';
      ctx.fillRect(0, 0, this.width, this.height);
    }
    this.drawSky(season, raining, t);
    world();

    if (dark > 0) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = `rgba(20, 26, 72, ${0.58 * dark})`;
      ctx.fillRect(0, 0, this.width, this.height);
      world();
      if (town.skylineLights) {
        ctx.globalAlpha = dark;
        ctx.drawImage(town.skylineLights.canvas, town.skylineLights.x, town.skylineLights.y);
        ctx.globalAlpha = 1;
      }
      ctx.globalCompositeOperation = 'lighter';
      // The small lights of a town: one halo, painted once, laid wherever a lantern or an upstairs window shines.
      const halo = (this.glow ??= glowSprite());
      ctx.globalAlpha = 0.5 * dark;
      for (const lamp of town.lamps) {
        const sx = toScreenX(lamp.x, lamp.y);
        const sy = toScreenY(lamp.x, lamp.y) - 17.5;
        if (visible(sx, sy)) ctx.drawImage(halo, sx - 24, sy - 24, 48, 48);
      }
      if (rank >= CITY) {
        ctx.globalAlpha = 0.32 * dark;
        for (const b of state.buildings) {
          if (b.kind !== 'house' || b.progress < 1) continue;
          const home = dwellingOf(b, rank, true);
          if (home.lit === 0) continue;
          const sx = toScreenX(b.x, b.y);
          const sy = toScreenY(b.x, b.y) - 24 - ((home.floors - 1) * FLOOR) / 2;
          if (visible(sx, sy)) ctx.drawImage(halo, sx - 36, sy - 36, 72, 72);
        }
      }
      ctx.globalAlpha = 1;
      // The daughter village at night: its fire, and a light at every door.
      if (hamlet && plots) {
        for (const [p, radius] of [[hamlet, 110 + Math.sin(t * 9) * 5] as const, ...plots.homes.map((h) => [h, 46] as const)]) {
          const sx = toScreenX(p.x, p.y);
          const sy = toScreenY(p.x, p.y) - 8;
          if (!visible(sx, sy)) continue;
          const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, radius);
          glow.addColorStop(0, `rgba(255, 170, 70, ${(radius > 46 ? 0.5 : 0.3) * dark})`);
          glow.addColorStop(1, 'rgba(255, 170, 70, 0)');
          ctx.fillStyle = glow;
          ctx.fillRect(sx - radius, sy - radius, radius * 2, radius * 2);
        }
      }
      for (const b of state.buildings) {
        if (b.progress < 1) continue;
        const fire = b.kind === 'campfire' && b.fuel > 0;
        if (!fire && !indoors.has(b.id)) continue;
        const sx = toScreenX(b.x, b.y);
        const sy = toScreenY(b.x, b.y) - 8;
        const radius = fire ? 150 + Math.sin(t * 9) * 6 : 46;
        const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, radius);
        glow.addColorStop(0, `rgba(255, 170, 70, ${(fire ? 0.5 : 0.3) * dark})`);
        glow.addColorStop(1, 'rgba(255, 170, 70, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(sx - radius, sy - radius, radius * 2, radius * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // Above the night: what must stay readable.
    world();
    for (const [id, count] of indoors) {
      const b = state.buildings.find((x) => x.id === id);
      if (!b) continue;
      const f = (t * 0.5 + id * 0.3) % 1;
      ctx.globalAlpha = 1 - f;
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${9 + f * 5}px ui-rounded, system-ui, sans-serif`;
      const rise = (dwellingOf(b, rank, false).floors - 1) * FLOOR;
      ctx.fillText(count > 1 ? 'zz' : 'z', toScreenX(b.x, b.y) + 12 + f * 6, toScreenY(b.x, b.y) - 36 - rise - f * 14);
      ctx.globalAlpha = 1;
    }
    // The names of the island: the daughter village, and the quarters that were hamlets once.
    const places: Array<{ x: number; y: number; name: string }> = [...state.realm.quarters];
    if (colony && hamlet) places.push({ x: hamlet.x, y: hamlet.y, name: colony.name });
    for (const place of places) {
      const sx = toScreenX(place.x, place.y);
      // Above the roofs that stand behind the hearth.
      const sy = toScreenY(place.x, place.y) - 46;
      if (!visible(sx, sy)) continue;
      ctx.save();
      ctx.translate(sx, sy);
      drawPlaceName(ctx, place.name);
      ctx.restore();
    }
    // The ring of the selected settler must not drown in the night.
    const chosen = dark > 0 ? state.settlers.find((s) => s.id === this.selected) : undefined;
    if (chosen && !this.isIndoors(state, chosen)) {
      ctx.save();
      ctx.translate(toScreenX(chosen.x, chosen.y), toScreenY(chosen.x, chosen.y));
      drawRing(ctx, chosen, t, 0.55 * dark);
      ctx.restore();
    }
    // Those who carry the creator's idea wear it above their head.
    if (state.notion) {
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const s of state.settlers) {
        if (s.say || !state.notion.holders.includes(s.id) || this.isIndoors(state, s)) continue;
        const sx = toScreenX(s.x, s.y);
        const sy = toScreenY(s.x, s.y);
        if (!visible(sx, sy)) continue;
        ctx.globalAlpha = 0.75 + 0.25 * Math.sin(t * 4 + s.id);
        ctx.fillText('💡', sx, sy - (s.age < ADULT_AGE ? 30 : 42) + Math.sin(t * 2 + s.id) * 1.5);
      }
      ctx.globalAlpha = 1;
    }
    for (const s of state.settlers) {
      const text = s.say ? s.say.text : this.thinking === s.id ? '.'.repeat(1 + (Math.floor(t * 3) % 3)) : null;
      if (text === null || this.isIndoors(state, s)) continue;
      const sx = toScreenX(s.x, s.y);
      const sy = toScreenY(s.x, s.y);
      if (!visible(sx, sy)) continue;
      ctx.save();
      ctx.translate(sx, sy);
      drawBubble(ctx, text, s.say ? Math.min(1, s.say.ttl / 0.4) : 1, (s.age < ADULT_AGE ? 30 : 42) + (s.carrying ? 10 : 0));
      ctx.restore();
    }
    ctx.textAlign = 'center';
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0 || p.life > p.max) continue;
      const f = 1 - p.life / p.max;
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.fillStyle = p.color;
      ctx.font = `${11 + f * 5}px ui-rounded, system-ui, sans-serif`;
      ctx.fillText(p.glyph, toScreenX(p.x, p.y) + p.dx * f, toScreenY(p.x, p.y) - 34 - f * 30);
    }
    ctx.globalAlpha = 1;
    // A new rank: its name on a paper banner over the camp, rising a little and gone in a few seconds.
    this.banners.forEach((banner, i) => {
      banner.life -= dt;
      if (banner.life <= 0) return;
      const age = BANNER_TIME - banner.life;
      // It pops in a little too big, then settles.
      const pop = age < 0.35 ? 0.6 + (age / 0.35) * 0.5 : Math.max(1, 1.1 - (age - 0.35) * 0.5);
      ctx.save();
      ctx.translate(toScreenX(state.camp.x, state.camp.y), toScreenY(state.camp.x, state.camp.y) - 78 - age * 5 - (this.banners.length - 1 - i) * 30);
      ctx.scale(pop, pop);
      ctx.globalAlpha = Math.min(1, age / 0.2, banner.life / 0.8);
      ctx.font = '800 19px ui-rounded, "Segoe UI", system-ui, sans-serif';
      const label = `✦ ${banner.text} ✦`;
      const bw = ctx.measureText(label).width + 26;
      ctx.fillStyle = 'rgba(255, 248, 232, 0.96)';
      roundRect(ctx, -bw / 2, -15, bw, 30, 15);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#e8b54a';
      ctx.stroke();
      ctx.fillStyle = '#4a382b';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 1);
      ctx.textBaseline = 'alphabetic';
      ctx.restore();
    });
    if (this.banners.length > 0) this.banners = this.banners.filter((b) => b.life > 0);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'start';
    this.particles = this.particles.filter((p) => p.life > 0);
  }
}

/** Pixels kept free above the terrain in the ground canvas, for the skyline that rises over the island's far tip. */
const SKY_ROOM = 120;

const NO_AIM: readonly [number, number] = [TW / 2, TH / 2];
/** The two states of a pioneer's legs: `drawSettler` only looks at whether there is a way left to walk. */
const WALKING: number[] = [0];
const STANDING: number[] = [];

/** On screen, the way from a building on the shore to the water next to it: where a pier points. */
function waterSide(state: GameState, b: Building): readonly [number, number] {
  // Towards the viewer first: a pier that runs behind its own crates would hardly be seen.
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
    const x = b.x + dx;
    const y = b.y + dy;
    if (x < 0 || y < 0 || x >= state.w || y >= state.h) continue;
    if ((state.tiles[y * state.w + x] as Tile).terrain === 'water') return [toScreenX(dx, dy), toScreenY(dx, dy)];
  }
  return NO_AIM;
}

/** Seconds of simulated time during which it visibly rains after a storm breaks. */
const STORM_RAIN = 60;

/** 0 by day, 1 in the dead of night, with a soft dusk and dawn. */
export function darkness(phase: number): number {
  const ramp = (from: number, to: number, v: number): number => {
    const x = Math.min(1, Math.max(0, (v - from) / (to - from)));
    return x * x * (3 - 2 * x);
  };
  return Math.min(ramp(NIGHT_START - 0.05, NIGHT_START + 0.03, phase), 1 - ramp(0.95, 1, phase));
}

