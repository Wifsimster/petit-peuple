import { arrange, inside, room, wrap, type Sheet } from './bubbles';
import { clamp, ease } from './engine/math';

/**
 * What must stay readable whatever the hour: words, names, hearts and
 * confetti. A sheet of glass over the picture, drawn with the 2D canvas.
 */

const FONT = 'Fredoka, ui-rounded, "Segoe UI", system-ui, sans-serif';
const INK = '#4a382b';
const PAPER = 'rgba(255, 250, 238, 0.97)';

export interface At {
  x: number;
  y: number;
  /** Size of things there, against the middle of the picture. */
  k: number;
}

interface Particle {
  /** Point of the world it was let go from. */
  x: number;
  y: number;
  z: number;
  dx: number;
  life: number;
  max: number;
  glyph: 'heart' | 'star' | 'dot' | 'square';
  color: string;
  spin: number;
}
interface Banner {
  text: string;
  life: number;
}
interface Wrapped {
  text: string;
  lines: string[];
  w: number;
}
const BANNER_TIME = 4.8;
const CONFETTI = ['#e4572e', '#4f86c6', '#76b041', '#e8a93a', '#a56cc1', '#ffd23f', '#e77fa1'] as const;

export class Overlay {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private banners: Banner[] = [];
  private said: Array<{ id: number; at: At; text: string | null; alpha: number; first: boolean }> = [];
  /** How well each speaker's bubble shows, 0..1, and how far above them it stands. */
  private readonly places = new Map<number, { clear: number; lift: number; side: number }>();
  private readonly wrapped = new Map<number, Wrapped>();
  private t = 0;
  private width = 0;
  private height = 0;
  private dpr = 1;
  /** How large it is all written, 1 on a window of ordinary size. Everything below is measured before that. */
  ui = 1;
  /** Pixels covered at the top: what would be written there is not. */
  headroom = 0;
  /** What the panels cover, in pixels of the screen: nothing is said behind them either. */
  sheets: readonly Sheet[] = [];

  constructor(under: HTMLCanvasElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'overlay';
    this.canvas.setAttribute('aria-hidden', 'true');
    under.after(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponible');
    this.ctx = ctx;
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
  }

  burst(glyph: Particle['glyph'], x: number, y: number, z: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const max = 1.2 + Math.random() * 0.8;
      this.particles.push({ x, y, z, dx: (Math.random() - 0.5) * 34, life: max + i * 0.12, max, glyph, color, spin: Math.random() * 6 });
    }
    if (this.particles.length > 300) this.particles.splice(0, this.particles.length - 300);
  }
  confetti(x: number, z: number, y: number): void {
    for (let i = 0; i < 60; i++) {
      const max = 1.5 + Math.random();
      this.particles.push({ x: x + (Math.random() - 0.5) * 5, y: y + 0.6 + Math.random() * 0.8, z: z + (Math.random() - 0.5) * 5, dx: (Math.random() - 0.5) * 46, life: max + i * 0.045, max, glyph: i % 4 === 0 ? 'star' : i % 2 ? 'square' : 'dot', color: CONFETTI[i % CONFETTI.length], spin: Math.random() * 6 });
    }
  }
  announce(text: string): void {
    this.banners.push({ text, life: BANNER_TIME });
    if (this.banners.length > 3) this.banners.shift();
  }

  begin(t: number): void {
    this.t = t;
    const { ctx } = this;
    ctx.setTransform(this.dpr * this.ui, 0, 0, this.dpr * this.ui, 0, 0);
    ctx.clearRect(0, 0, this.wide, this.high);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
  }
  private get wide(): number {
    return this.width / this.ui;
  }
  private get high(): number {
    return this.height / this.ui;
  }
  /** From a pixel of the picture to a point of this sheet. */
  private on(at: At): At {
    return { x: at.x / this.ui, y: at.y / this.ui, k: at.k };
  }
  private seen(at: At, room = 160): boolean {
    return at.x > -room && at.y > -room && at.x < this.wide + room && at.y < this.high + room;
  }

  /** The breath of those who sleep, rising from a roof. */
  sleep(pixel: At, text: string, t: number, seed: number, zoom: number): void {
    const at = this.on(pixel);
    if (!this.seen(at)) return;
    const { ctx } = this;
    for (let k = 0; k < text.length + 1; k++) {
      const f = (t * 0.4 + seed * 0.3 + k * 0.36) % 1;
      const size = (8 + f * 6) * clamp(zoom, 0.8, 1.7);
      ctx.globalAlpha = Math.sin(f * Math.PI) * 0.9;
      ctx.font = `700 ${size}px ${FONT}`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(38, 44, 92, 0.55)';
      ctx.fillStyle = '#fff';
      const x = at.x + 6 + Math.sin(f * 5 + seed) * 4 + f * 9;
      const y = at.y - f * 26 * zoom;
      ctx.strokeText('z', x, y);
      ctx.fillText('z', x, y);
    }
    ctx.globalAlpha = 1;
  }

  /** The name of a place, on a small paper label. */
  place(pixel: At, name: string, alpha: number): void {
    const at = this.on(pixel);
    const clear = clamp((at.y - 26 - this.headroom / this.ui) / 14, 0, 1);
    if (!this.seen(at) || alpha * clear <= 0) return;
    const { ctx } = this;
    ctx.globalAlpha = alpha * clear;
    ctx.font = `700 13px ${FONT}`;
    const label = name.length > 26 ? `${name.slice(0, 25).trimEnd()}…` : name;
    const w = ctx.measureText(label).width + 22;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.shadowColor = 'rgba(52, 34, 20, 0.28)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -24, w, 24, 12);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.moveTo(-5, -0.5);
    ctx.lineTo(0, 6);
    ctx.lineTo(5, -0.5);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, -11);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** An idea from the creator, carried in someone's head. */
  idea(pixel: At, t: number, seed: number): void {
    const at = this.on(pixel);
    if (!this.seen(at)) return;
    const { ctx } = this;
    const y = at.y - 12 + Math.sin(t * 2 + seed) * 2;
    const glow = ctx.createRadialGradient(at.x, y, 1, at.x, y, 17);
    glow.addColorStop(0, `rgba(255, 224, 110, ${0.65 + 0.2 * Math.sin(t * 4 + seed)})`);
    glow.addColorStop(1, 'rgba(255, 224, 110, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(at.x - 18, y - 18, 36, 36);
    ctx.fillStyle = '#fff6cf';
    ctx.strokeStyle = '#d99a1f';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(at.x, y - 1, 5.4, Math.PI * 0.72, Math.PI * 2.28);
    ctx.lineTo(at.x + 2.4, y + 6);
    ctx.lineTo(at.x - 2.4, y + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(at.x - 2, y + 8.4);
    ctx.lineTo(at.x + 2, y + 8.4);
    ctx.stroke();
  }

  /** The lines of what someone says; worked out once, as it stays up for a few seconds. */
  private linesOf(id: number, text: string): Wrapped {
    const had = this.wrapped.get(id);
    if (had?.text === text) return had;
    const measure = (line: string): number => this.ctx.measureText(line).width;
    const lines = wrap(text, 210, measure);
    const made = { text, lines, w: Math.max(...lines.map(measure)) + 24 };
    this.wrapped.set(id, made);
    return made;
  }

  /** What someone says, or that they are looking for their words. `first` for whoever one is looking at: the others make room. */
  bubble(id: number, pixel: At, text: string | null, alpha: number, first: boolean): void {
    const at = this.on(pixel);
    if (this.seen(at)) this.said.push({ id, at, text, alpha, first });
  }

  /** Finds a place for every bubble: one over another rather than on top of it, and none at all where there are too many to read. */
  private speak(dt: number): void {
    const { ctx, places } = this;
    ctx.font = `600 13.5px ${FONT}`;
    // Whoever is already read keeps their place.
    const place = (id: number): number => places.get(id)?.clear ?? 0;
    const sheets = this.sheets.map(({ x0, y0, x1, y1 }) => ({ x0: x0 / this.ui, y0: y0 / this.ui, x1: x1 / this.ui, y1: y1 / this.ui }));
    this.said.sort((a, b) => Number(b.first) - Number(a.first) || place(b.id) - place(a.id) || a.id - b.id);
    const papers = this.said.map((s) => {
      const { lines, w } = s.text === null ? { lines: [], w: 46 } : this.linesOf(s.id, s.text);
      const h = s.text === null ? 26 : lines.length * 17 + 14;
      const foot = s.at.y - 15;
      const [left, right] = room(s.at.x, foot - h, foot, this.wide, sheets);
      const x = inside(s.at.x, w, right, left);
      // What would still be cut is not said: half a sentence is no sentence.
      return { ...s, lines, w, h, x, foot, away: x - w / 2 < left || x + w / 2 > right || s.at.y > this.high + 30 };
    });
    const lifts = arrange(papers, this.headroom / this.ui);
    const showing: Array<() => void> = [];
    papers.forEach((p, k) => {
      const lift = lifts[k]!;
      const spot = places.get(p.id) ?? { clear: 0, lift: 0, side: 0 };
      places.set(p.id, spot);
      spot.clear = clamp(spot.clear + (lift === null ? -dt : dt) * 7, 0, 1);
      if (lift !== null) spot.lift = spot.clear < 0.2 ? lift : spot.lift + (lift - spot.lift) * ease(9, dt);
      if (lift !== null) spot.side = spot.clear < 0.2 ? p.x - p.at.x : spot.side + (p.x - p.at.x - spot.side) * ease(9, dt);
      if (spot.clear > 0) showing.push(() => this.paper(p, p.alpha * spot.clear, spot.lift, spot.side));
    });
    // Whoever comes first is drawn last: the tail of a bubble that had to rise passes behind the words of the others.
    for (const show of showing.reverse()) show();
    for (const id of places.keys())
      if (!papers.some((p) => p.id === id)) {
        places.delete(id);
        this.wrapped.delete(id);
      }
    this.said = [];
  }

  private paper({ at, text, lines, w, h }: { at: At; text: string | null; lines: readonly string[]; w: number; h: number }, alpha: number, lift: number, mid: number): void {
    const { ctx, t } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    const pop = 0.92 + 0.08 * alpha;
    ctx.translate(at.x, at.y - 8 - lift);
    ctx.scale(pop, pop);
    // The tail stays on whoever speaks; the paper may stand a little to one side, its middle at `mid`.
    ctx.shadowColor = 'rgba(52, 34, 20, 0.3)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.roundRect(mid - w / 2, -h - 7, w, h, 13);
    ctx.moveTo(-7, -7.5);
    ctx.quadraticCurveTo(-3, -3, 0, 1 + lift * 0.8);
    ctx.quadraticCurveTo(2, -4, 7, -7.5);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = INK;
    if (text === null) {
      for (let k = 0; k < 3; k++) {
        ctx.globalAlpha = alpha * (0.35 + 0.65 * Math.max(0, Math.sin(t * 5 - k * 0.9)));
        ctx.beginPath();
        ctx.arc(mid + (k - 1) * 10, -h / 2 - 7 - Math.max(0, Math.sin(t * 5 - k * 0.9)) * 2.5, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.textBaseline = 'middle';
      lines.forEach((l, k) => ctx.fillText(l, mid, -h - 7 + 15.5 + k * 17));
    }
    ctx.restore();
  }

  /** Hearts, stars, confetti, then the banners; `where` turns a point of the world into a pixel. */
  end(dt: number, middle: At, where: (x: number, y: number, z: number) => At): void {
    const { ctx } = this;
    const camp = this.on(middle);
    this.speak(dt);
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0 || p.life > p.max) continue;
      const f = 1 - p.life / p.max;
      const at = this.on(where(p.x, p.y + 0.62, p.z));
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 2, f * 8);
      ctx.translate(at.x + p.dx * f, at.y - f * 46);
      const s = 5 + f * 3;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      if (p.glyph === 'heart') {
        ctx.rotate(Math.sin(f * 6 + p.spin) * 0.25);
        ctx.moveTo(0, s);
        ctx.bezierCurveTo(-s * 1.7, -s * 0.1, -s * 0.9, -s * 1.35, 0, -s * 0.45);
        ctx.bezierCurveTo(s * 0.9, -s * 1.35, s * 1.7, -s * 0.1, 0, s);
      } else if (p.glyph === 'star') {
        ctx.rotate(p.spin + f * 2);
        for (let k = 0; k < 8; k++) ctx.lineTo(Math.cos((k * Math.PI) / 4) * s * (k % 2 ? 0.36 : 1.15), Math.sin((k * Math.PI) / 4) * s * (k % 2 ? 0.36 : 1.15));
      } else if (p.glyph === 'square') {
        ctx.rotate(p.spin + f * 7);
        ctx.scale(1, Math.cos(f * 14 + p.spin));
        ctx.rect(-3.4, -2.4, 6.8, 4.8);
      } else ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    this.banners.forEach((banner, i) => {
      banner.life -= dt;
      if (banner.life <= 0) return;
      const age = BANNER_TIME - banner.life;
      // It pops in a little too big, then settles.
      const pop = age < 0.3 ? 0.55 + (age / 0.3) * 0.53 : Math.max(1, 1.08 - (age - 0.3) * 0.4);
      ctx.save();
      ctx.translate(clamp(camp.x, 170, this.wide - 170), clamp(camp.y - 120, 130, this.high - 60) - (this.banners.length - 1 - i) * 56);
      ctx.scale(pop, pop);
      ctx.globalAlpha = Math.min(1, age / 0.15, banner.life / 0.7);
      ctx.font = `800 25px ${FONT}`;
      const w = ctx.measureText(banner.text).width + 60;
      // A ribbon: two tails behind, the name in front.
      ctx.fillStyle = '#b8411f';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo((s * w) / 2 - s * 14, -13);
        ctx.lineTo((s * w) / 2 + s * 24, -13);
        ctx.lineTo((s * w) / 2 + s * 13, 6);
        ctx.lineTo((s * w) / 2 + s * 24, 25);
        ctx.lineTo((s * w) / 2 - s * 14, 25);
        ctx.fill();
      }
      ctx.shadowColor = 'rgba(52, 24, 10, 0.4)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = '#e4572e';
      ctx.beginPath();
      ctx.roundRect(-w / 2, -22, w, 42, 7);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255, 226, 168, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 5, -17, w - 10, 32, 4);
      ctx.stroke();
      ctx.fillStyle = '#fff6e2';
      ctx.textBaseline = 'middle';
      ctx.fillText(banner.text, 0, 0.5);
      ctx.restore();
    });
    this.banners = this.banners.filter((b) => b.life > 0);
    ctx.globalAlpha = 1;
  }
}
