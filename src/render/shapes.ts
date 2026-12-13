/**
 * The few primitives every drawing shares: the isometric grid, a stable
 * hash, and the soft shapes the whole game is made of. Kept apart from the
 * renderer so that the townscape (streets, walls, skyline) can use them too.
 */

/** Size of a tile on screen, in world pixels. */
export const TW = 64;
export const TH = 32;

export type Ctx = CanvasRenderingContext2D;

export const OUTLINE = 'rgba(70, 45, 30, 0.6)';
export const SNOW = '#f6fafd';
export const SNOW_SHADE = '#dbe7f0';

export const toScreenX = (x: number, y: number): number => ((x - y) * TW) / 2;
export const toScreenY = (x: number, y: number): number => ((x + y) * TH) / 2;

/** Stable pseudo-random value in [0, 1) for a tile, so decoration never flickers. */
export function hash(x: number, y: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

export function diamond(ctx: Ctx, cx: number, cy: number, scale = 1): void {
  const hw = (TW / 2) * scale;
  const hh = (TH / 2) * scale;
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
}

export function blob(ctx: Ctx, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function shadow(ctx: Ctx, rx: number, ry: number, y = 1): void {
  ctx.beginPath();
  ctx.ellipse(0, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40, 50, 30, 0.2)';
  ctx.fill();
}

export function outline(ctx: Ctx, width = 1): void {
  ctx.lineWidth = width;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A soft white cap, as wide as `w`, sitting on y. */
export function snowCap(ctx: Ctx, x: number, y: number, w: number, thick = 3.5): void {
  ctx.beginPath();
  ctx.moveTo(x - w, y);
  ctx.quadraticCurveTo(x, y - thick * 2.4, x + w, y);
  ctx.quadraticCurveTo(x + w * 0.5, y + thick * 0.7, x, y + thick * 0.2);
  ctx.quadraticCurveTo(x - w * 0.5, y + thick * 0.7, x - w, y);
  ctx.fillStyle = SNOW;
  ctx.fill();
}
