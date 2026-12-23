import { fluffData } from '../assets/fluff';
import { cloud, tuft } from '../assets/nature';
import type { Land } from '../land';
import { landMesh } from '../land';
import type { Tier } from '../quality';
import { Batch, fill, Program, Target, texture, type GL } from './gl';
import { clamp, dice, invert, lookAt, multiply, ortho, type Mat4, type Vec3 } from './math';
import { sketch, type MeshData } from './mesh';
import * as S from './shaders';

/**
 * The stage: everything that talks to the graphics card. It is given a camera,
 * a light and lists of things, and paints them in this order: the shadows seen
 * from the sun, the small lights of the village seen from above, the scene in
 * high range, then what a lens does to it (contact shadows, bloom, depth of
 * field, colour).
 */

export type Rgb = readonly [number, number, number];

export interface View {
  eye: Vec3;
  target: Vec3;
  matrix: Mat4;
  near: number;
  far: number;
  /** Half the width of the land in sight. */
  radius: number;
  zoom: number;
  /** Pixels per tile at the target, in CSS pixels. */
  scale: number;
  right: Vec3;
  up: Vec3;
}

/** What the hour, the season and the weather make of the light; colours are linear. */
export interface Light {
  sun: Vec3;
  sunColor: Rgb;
  shadows: number;
  night: number;
  sky: Rgb;
  ground: Rgb;
  haze: Rgb;
  density: number;
  snow: number;
  wet: number;
  frost: number;
  wind: readonly [number, number, number, number];
  clouds: number;
  season: readonly [number, number, number, number];
  grass: readonly [Rgb, Rgb, Rgb];
  sand: Rgb;
  earth: Rgb;
  shallow: Rgb;
  deep: Rgb;
  /** Colour of the shadows and of the lights in the final picture, exposure, saturation. */
  tint: Rgb;
  warm: Rgb;
  exposure: number;
  saturation: number;
  /** A veil over everything: a dry spell, a frost. */
  wash: readonly [number, number, number, number];
}

export interface Frame {
  time: number;
  view: View;
  light: Light;
  camp: { x: number; y: number };
  paved: boolean;
  square: number;
  /** 0..1: how tall the grass stands. */
  meadow: number;
  /** Whoever must stay in sight, and how much what stands before them gives way, 0..1. */
  peek: { at: Vec3; much: number };
  /** 0..1: how many of the village's lamps are out, and how far the wild has taken it back. */
  out: number;
  wild: number;
}

const GLOBAL_FLOATS = 108;
const GRASS_CHUNK = 6;
export const NOISE = 256;
const LIGHTS = 512;

/** A growing list of numbers for the card. */
class List {
  data = new Float32Array(1024);
  length = 0;
  push(...v: number[]): void {
    if (this.length + v.length > this.data.length) {
      const bigger = new Float32Array(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
    }
    for (const x of v) this.data[this.length++] = x;
  }
}

/** Tileable noise: large washes, medium washes, fine grain, and cells. */
export function noiseData(): Uint8Array {
  const n = NOISE;
  const r = dice(77);
  const out = new Uint8Array(n * n * 4);
  const lattice = (cells: number): ((x: number, y: number) => number) => {
    const t = Array.from({ length: cells * cells }, r);
    return (x, y) => {
      const u = (x / n) * cells;
      const v = (y / n) * cells;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const fu = u - i;
      const fv = v - j;
      const su = fu * fu * (3 - 2 * fu);
      const sv = fv * fv * (3 - 2 * fv);
      const at = (a: number, b: number): number => t[(b % cells) * cells + (a % cells)];
      return (at(i, j) * (1 - su) + at(i + 1, j) * su) * (1 - sv) + (at(i, j + 1) * (1 - su) + at(i + 1, j + 1) * su) * sv;
    };
  };
  const a = [4, 8, 16, 32, 64].map(lattice);
  const b = [5, 10, 20, 40].map(lattice);
  const cells = Array.from({ length: 100 }, (_, k) => [((k % 10) + r()) * (n / 10), (Math.floor(k / 10) + r()) * (n / 10)]);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4;
      const sum = (l: typeof a): number => {
        let s = 0;
        let w = 1;
        let all = 0;
        for (const f of l) {
          s += f(x, y) * w;
          all += w;
          w *= 0.55;
        }
        return s / all;
      };
      out[k] = clamp((sum(a) - 0.5) * 1.75 + 0.5, 0, 1) * 255;
      out[k + 1] = clamp((sum(b) - 0.5) * 1.75 + 0.5, 0, 1) * 255;
      out[k + 2] = r() * 255;
      let near = 1e9;
      const ci = Math.floor(x / (n / 10));
      const cj = Math.floor(y / (n / 10));
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const c = cells[((cj + j + 10) % 10) * 10 + ((ci + i + 10) % 10)];
          let dx = Math.abs(c[0] - x);
          let dy = Math.abs(c[1] - y);
          dx = Math.min(dx, n - dx);
          dy = Math.min(dy, n - dy);
          near = Math.min(near, dx * dx + dy * dy);
        }
      }
      out[k + 3] = clamp(Math.sqrt(near) / (n / 11), 0, 1) * 255;
    }
  }
  return out;
}

/** Paving, two tiles wide: how far each point is from a joint, and a tone for each stone. */
function cobbleData(): Uint8Array {
  const n = 256;
  const side = 11;
  const r = dice(5);
  const stones = Array.from({ length: side * side }, (_, k) => {
    const row = Math.floor(k / side);
    return [((k % side) + 0.5 + (row % 2) * 0.5 + (r() - 0.5) * 0.4) * (n / side), (row + 0.5 + (r() - 0.5) * 0.35) * (n / side), r()];
  });
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let one = 1e9;
      let two = 1e9;
      let tone = 0;
      for (const [sx, sy, t] of stones) {
        let dx = Math.abs(sx - x);
        let dy = Math.abs(sy - y);
        dx = Math.min(dx, Math.abs(n - dx));
        dy = Math.min(dy, Math.abs(n - dy));
        const d = Math.hypot(dx, dy);
        if (d < one) {
          two = one;
          one = d;
          tone = t;
        } else if (d < two) two = d;
      }
      const k = (y * n + x) * 4;
      out[k] = clamp((two - one) / (n / side), 0, 1) * 255;
      out[k + 1] = tone * 255;
      out[k + 3] = 255;
    }
  }
  return out;
}

export class Stage {
  readonly card: string;
  private readonly float: boolean;
  private readonly batches = new Map<string, Batch>();
  private readonly noise: WebGLTexture;
  private readonly cobble: WebGLTexture;
  private readonly globals: WebGLBuffer;
  private readonly data = new Float32Array(GLOBAL_FLOATS);
  private readonly quad: WebGLVertexArrayObject;
  private readonly sheet: WebGLVertexArrayObject;
  private readonly lamps: { vao: WebGLVertexArrayObject; buffer: WebGLBuffer };
  private readonly motes: { vao: WebGLVertexArrayObject; buffer: WebGLBuffer };
  /** The tufts the clouds are made of, from the farthest to the nearest. */
  private readonly woolly: { vao: WebGLVertexArrayObject; buffer: WebGLBuffer };
  private readonly fluffs: WebGLTexture;
  readonly tufts = new List();
  private veil: { id: WebGLTexture; w: number; h: number } | null = null;
  private readonly puffs: Array<{ vao: WebGLVertexArrayObject; buffer: WebGLBuffer; length: number; list: List }>;
  private readonly lightMap: Target;
  private readonly tuft: ReturnType<typeof tuft>;

  private tier!: Tier;
  /** The last look from the sun: where from, and how wide a texel. */
  private cast: { matrix: Mat4; texel: number } | null = null;
  private turn = 0;
  private programs!: Record<'thing' | 'thingShadow' | 'cloudShadow' | 'ground' | 'grass' | 'water' | 'fluff' | 'speck' | 'glow' | 'ao' | 'aoBlur' | 'down' | 'up' | 'grade', Program>;
  private shadow: { fbo: WebGLFramebuffer; map: WebGLTexture; size: number } | null = null;
  private width = 0;
  private height = 0;
  private scene: Target | null = null;
  private depth: WebGLTexture | null = null;
  private many: { fbo: WebGLFramebuffer; color: WebGLRenderbuffer; depth: WebGLRenderbuffer } | null = null;
  private ao: Target[] = [];
  private chain: Target[] = [];

  private shape: WebGLTexture | null = null;
  private ways: WebGLTexture | null = null;
  private soil: { vao: WebGLVertexArrayObject; length: number; buffers: WebGLBuffer[] } | null = null;
  private area: readonly [number, number] = [0, 1];
  private meadow: { vao: WebGLVertexArrayObject; buffers: WebGLBuffer[]; chunks: Array<{ x: number; z: number; from: number; count: number }>; at: WebGLBuffer } | null = null;

  /** Small lights of this frame: x, z, radius, then linear colour. */
  readonly lights = new List();
  /** Specks of this frame, see `SPECK_VS`. */
  readonly specks = new List();

  constructor(
    private readonly gl: GL,
    private readonly make: Record<string, () => MeshData>,
    tier: Tier,
  ) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.card = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    this.float = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    this.noise = texture(gl, NOISE, NOISE, noiseData(), { repeat: true, mipmaps: true });
    this.cobble = texture(gl, 256, 256, cobbleData(), { repeat: true, mipmaps: true });
    this.globals = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.globals);
    gl.bufferData(gl.UNIFORM_BUFFER, GLOBAL_FLOATS * 4, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.globals);

    const flat = (points: number[], instances?: { sizes: number[]; first: number }): { vao: WebGLVertexArrayObject; buffer: WebGLBuffer } => {
      const vao = gl.createVertexArray() as WebGLVertexArrayObject;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const buffer = gl.createBuffer() as WebGLBuffer;
      if (instances) this.instanced(buffer, instances.first, instances.sizes);
      return { vao, buffer };
    };
    const corners = [-1, -1, 1, -1, -1, 1, 1, 1];
    this.quad = flat(corners).vao;
    // Three edges are far away; the sheet of water has nothing to follow, so four corners are enough.
    this.sheet = flat(corners.map((v) => v * 420)).vao;
    this.lamps = flat(corners, { first: 1, sizes: [4, 4] });
    this.motes = flat(corners, { first: 1, sizes: [4, 4, 4] });
    this.woolly = flat(corners, { first: 1, sizes: [4, 4] });
    const { size, data } = fluffData();
    this.fluffs = texture(gl, size, size, data, { mipmaps: true });
    // Two shapes for the shadows they cast.
    this.puffs = [0, 1].map((v) => {
      const mesh = cloud(v);
      const vao = gl.createVertexArray() as WebGLVertexArrayObject;
      gl.bindVertexArray(vao);
      this.attribute(0, mesh.pos, 3, gl.FLOAT, false);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
      const buffer = gl.createBuffer() as WebGLBuffer;
      this.instanced(buffer, 4, [4, 4]);
      return { vao, buffer, length: mesh.idx.length, list: new List() };
    });
    this.lightMap = new Target(gl, LIGHTS, LIGHTS, this.float ? gl.RGBA16F : gl.RGBA8);
    this.tuft = tuft();
    gl.bindVertexArray(null);
    this.setTier(tier);
  }

  private attribute(slot: number, data: ArrayBufferView, size: number, type: number, normal: boolean): WebGLBuffer {
    const { gl } = this;
    const buffer = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, size, type, normal, 0, 0);
    return buffer;
  }
  private instanced(buffer: WebGLBuffer, first: number, sizes: number[]): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = sizes.reduce((s, v) => s + v, 0) * 4;
    let at = 0;
    sizes.forEach((size, k) => {
      gl.enableVertexAttribArray(first + k);
      gl.vertexAttribPointer(first + k, size, gl.FLOAT, false, stride, at);
      gl.vertexAttribDivisor(first + k, 1);
      at += size * 4;
    });
  }

  // ------------------------------------------------------ what it costs

  setTier(tier: Tier): void {
    if (this.tier === tier) return;
    const { gl } = this;
    const first = !this.tier;
    this.tier = tier;
    const taps = { TAPS: tier.taps };
    const shade = { SHADOW: 1 };
    const make = (name: string, vs: string, fs: string, defines: Record<string, number> = {}): Program => new Program(gl, name, vs, fs, defines);
    if (!first) for (const p of Object.values(this.programs)) gl.deleteProgram(p.id);
    this.programs = {
      thing: make('thing', S.THING_VS, S.THING_FS, taps),
      thingShadow: make('thing shadow', S.THING_VS, S.SHADOW_FS, shade),
      cloudShadow: make('cloud shadow', S.CLOUD_VS, S.PLAIN_SHADOW_FS, shade),
      ground: make('ground', S.GROUND_VS, S.GROUND_FS, taps),
      grass: make('grass', S.GRASS_VS, S.GRASS_FS, taps),
      water: make('water', S.WATER_VS, S.WATER_FS, taps),
      fluff: make('cloud', S.FLUFF_VS, S.FLUFF_FS, taps),
      speck: make('speck', S.SPECK_VS, S.SPECK_FS),
      glow: make('glow', S.GLOW_VS, S.GLOW_FS),
      ao: make('contact shadows', S.SCREEN_VS, S.AO_FS),
      aoBlur: make('contact shadows, softened', S.SCREEN_VS, S.AO_BLUR_FS),
      down: make('halving', S.SCREEN_VS, S.DOWN_FS),
      up: make('doubling', S.SCREEN_VS, S.UP_FS),
      grade: make('grade', S.SCREEN_VS, S.GRADE_FS),
    };
    if (this.shadow) {
      gl.deleteTexture(this.shadow.map);
      gl.deleteFramebuffer(this.shadow.fbo);
    }
    const size = Math.min(tier.shadow, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
    this.cast = null;
    const map = this.depthTexture(size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const fbo = gl.createFramebuffer() as WebGLFramebuffer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
    this.shadow = { fbo, map, size };
    const { width, height } = this;
    this.width = 0;
    if (width) this.resize(width, height);
  }

  private depthTexture(w: number, h: number): WebGLTexture {
    const { gl } = this;
    const id = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, id);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return id;
  }

  /** Device pixels of the picture. */
  resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return;
    const { gl, tier } = this;
    this.width = width;
    this.height = height;
    this.scene?.free();
    if (this.depth) gl.deleteTexture(this.depth);
    if (this.many) {
      gl.deleteFramebuffer(this.many.fbo);
      gl.deleteRenderbuffer(this.many.color);
      gl.deleteRenderbuffer(this.many.depth);
      this.many = null;
    }
    for (const t of [...this.ao, ...this.chain]) t.free();
    const format = this.float ? gl.RGBA16F : gl.RGBA8;
    this.scene = new Target(gl, width, height, format);
    this.depth = this.depthTexture(width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
    const samples = tier.msaa ? Math.min(tier.msaa, ...[(gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0]) : 0;
    if (samples > 1) {
      const color = gl.createRenderbuffer() as WebGLRenderbuffer;
      gl.bindRenderbuffer(gl.RENDERBUFFER, color);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
      const depth = gl.createRenderbuffer() as WebGLRenderbuffer;
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, width, height);
      const fbo = gl.createFramebuffer() as WebGLFramebuffer;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      this.many = { fbo, color, depth };
    }
    const half = (n: number, by: number): number => Math.max(1, Math.ceil(n / by));
    this.ao = tier.ao ? [0, 1].map(() => new Target(gl, half(width, 2), half(height, 2), gl.RGBA8)) : [];
    this.chain = [];
    if (tier.bloom || tier.lens > 0) {
      for (let k = 1; k <= 6 && Math.min(width, height) >> k > 6; k++) this.chain.push(new Target(gl, half(width, 1 << k), half(height, 1 << k), format));
    }
  }

  // ------------------------------------------------------- the island

  setLand(land: Land): void {
    const { gl } = this;
    if (this.soil) {
      gl.deleteVertexArray(this.soil.vao);
      for (const b of this.soil.buffers) gl.deleteBuffer(b);
    }
    if (this.shape) gl.deleteTexture(this.shape);
    this.shape = texture(gl, land.size, land.size, land.shape, { format: gl.RGBA16F });
    this.area = [land.origin, 1 / land.span];
    const mesh = landMesh(land, this.tier.ground);
    const vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(vao);
    const buffers = [this.attribute(0, mesh.pos, 3, gl.FLOAT, false), this.attribute(1, mesh.nrm, 4, gl.FLOAT, false)];
    const idx = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.soil = { vao, length: mesh.idx.length, buffers: [...buffers, idx] };
  }

  setWays(size: number, data: Uint8Array): void {
    if (this.ways) fill(this.gl, this.ways, size, size, data);
    else this.ways = texture(this.gl, size, size, data);
  }

  /** How much of the unknown lies on each tile (red). */
  setVeil(w: number, h: number, data: Uint8Array): void {
    if (this.veil && this.veil.w === w && this.veil.h === h) fill(this.gl, this.veil.id, w, h, data);
    else {
      if (this.veil) this.gl.deleteTexture(this.veil.id);
      this.veil = { id: texture(this.gl, w, h, data), w, h };
    }
  }

  /** Where every tuft of grass stands: x, height, z, seed. */
  setMeadow(tufts: Float32Array): void {
    const { gl } = this;
    if (this.meadow) {
      gl.deleteVertexArray(this.meadow.vao);
      for (const b of this.meadow.buffers) gl.deleteBuffer(b);
      this.meadow = null;
    }
    const n = tufts.length / 4;
    if (n === 0) return;
    // By squares of land, so that only those in sight are drawn.
    const bins = new Map<number, number[]>();
    for (let k = 0; k < n; k++) {
      const key = Math.floor((tufts[k * 4] + 64) / GRASS_CHUNK) * 256 + Math.floor((tufts[k * 4 + 2] + 64) / GRASS_CHUNK);
      let bin = bins.get(key);
      if (!bin) bins.set(key, (bin = []));
      bin.push(k);
    }
    const sorted = new Float32Array(tufts.length);
    const chunks: Array<{ x: number; z: number; from: number; count: number }> = [];
    let at = 0;
    for (const [key, bin] of bins) {
      chunks.push({ x: (Math.floor(key / 256) + 0.5) * GRASS_CHUNK - 64, z: ((key % 256) + 0.5) * GRASS_CHUNK - 64, from: at, count: bin.length });
      for (const k of bin) sorted.set(tufts.subarray(k * 4, k * 4 + 4), at++ * 4);
    }
    const vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(vao);
    const pos = this.attribute(0, this.tuft.pos, 3, gl.FLOAT, false);
    const idx = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.tuft.idx, gl.STATIC_DRAW);
    const buffer = this.attribute(1, sorted, 4, gl.FLOAT, false);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
    this.meadow = { vao, buffers: [pos, idx, buffer], chunks, at: buffer };
  }

  // ------------------------------------------------------- the frame

  /** The things of one model for this frame; the model is built the first time it is needed. */
  batch(name: string): Batch {
    let b = this.batches.get(name);
    if (!b) {
      const make = this.make[name];
      if (!make) throw new Error(`Modèle inconnu : ${name}`);
      b = new Batch(this.gl, sketch(make), make);
      this.batches.set(name, b);
    }
    return b;
  }

  /** Empties the lists, before the scene is set for a new frame. */
  clear(): void {
    for (const b of this.batches.values()) b.count = 0;
    this.lights.length = 0;
    this.specks.length = 0;
    this.tufts.length = 0;
    for (const p of this.puffs) p.list.length = 0;
  }

  /** The shadow of a bank of clouds. */
  puff(kind: number, x: number, y: number, z: number, size: number, yaw: number, seed: number, left: number, flat: number): void {
    this.puffs[kind].list.push(x, y, z, size, yaw, seed, left, flat);
  }
  /** One tuft of cloud, to be given from the farthest to the nearest; `gone` is 0 when whole, 1 once melted. */
  fluff(x: number, y: number, z: number, size: number, turn: number, seed: number, gone: number): void {
    this.tufts.push(x, y, z, size, turn, seed, gone, 0);
  }
  /** Light on whatever stands within `radius` tiles; `power` 1 is a good fire. */
  glow(x: number, z: number, radius: number, color: Rgb, power: number): void {
    this.lights.push(x, z, radius, 0, color[0] * power, color[1] * power, color[2] * power, 0);
  }
  /** kind: 0 smoke, 1 flake, 2 petal, 3 spark, 4 rain, 5 fire, 6 halo, 7 ring on the ground, 8 ripple, 9 rainbow. */
  speck(kind: number, x: number, y: number, z: number, size: number, color: Rgb, alpha: number, turn = 0, stretch = 1, life = 0): void {
    this.specks.push(x, y, z, size, color[0], color[1], color[2], alpha, kind, turn, stretch, life);
  }

  private send(frame: Frame, texel: number, shadow: Mat4): void {
    const { gl, data } = this;
    const { view, light } = frame;
    data.set(view.matrix, 0);
    data.set(shadow, 16);
    let o = 32;
    const put = (v: readonly number[], w: number): void => {
      data[o++] = v[0];
      data[o++] = v[1];
      data[o++] = v[2];
      data[o++] = w;
    };
    put(view.eye, frame.time);
    put(light.sun, light.shadows);
    put(light.sunColor, light.night);
    put(light.sky, light.snow);
    put(light.ground, light.wet);
    put(light.haze, light.density);
    put(light.wind, light.wind[3]);
    put([this.area[0], this.area[1], texel], light.frost);
    put([view.target[0], view.target[2], view.radius], view.zoom);
    put(light.season, light.season[3]);
    for (const g of light.grass) put(g, 0);
    put(light.sand, frame.paved ? 1 : 0);
    put(light.earth, frame.square);
    put(light.shallow, frame.out);
    put(light.deep, frame.wild);
    put([light.clouds, frame.meadow, frame.camp.x], frame.camp.y);
    put(frame.peek.at, frame.peek.much);
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.globals);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data);
  }

  render(frame: Frame): void {
    const { gl, tier } = this;
    const { view, light } = frame;
    if (!this.scene || !this.shadow || !this.shape || !this.ways || !this.soil) return;
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.globals);

    // The sun looks at what the camera looks at, by whole texels so that edges do not crawl.
    const half = Math.min(view.radius, 36);
    const { size } = this.shadow;
    const texel = (half * 2) / size;
    const from = lookAt([light.sun[0] * 60, light.sun[1] * 60, light.sun[2] * 60], [0, 0, 0]);
    const [tx, , tz] = view.target;
    const cx = Math.round((from[0] * tx + from[8] * tz) / texel) * texel;
    const cy = Math.round((from[1] * tx + from[9] * tz) / texel) * texel;
    from[12] = -cx;
    from[13] = -cy;
    // A modest machine only looks at the shadows every other picture: until then the last look, and where it was taken from, still hold.
    const fresh = this.cast === null || this.turn++ % tier.rest === 0;
    if (fresh) this.cast = { matrix: multiply(ortho(half, -20, 130), from), texel };
    const cast = this.cast as { matrix: Mat4; texel: number };
    this.send(frame, cast.texel, cast.matrix);

    const things = [...this.batches.values()].filter((b) => b.count > 0);
    for (const b of things) b.upload();
    // From close, models are shown in full. They are built a few at a time, so that coming closer never stutters.
    const close = view.zoom * this.pixels > tier.near;
    if (close) {
      const start = performance.now();
      for (const b of things) {
        if (!b.pending) continue;
        b.refine();
        if (performance.now() - start > 5) break;
      }
    }
    for (const p of this.puffs) {
      gl.bindBuffer(gl.ARRAY_BUFFER, p.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, p.list.data.subarray(0, p.list.length), gl.STREAM_DRAW);
    }

    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.colorMask(true, true, true, true);
    gl.disable(gl.CULL_FACE);

    if (fresh) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fbo);
      gl.viewport(0, 0, size, size);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.6, 2);
      this.programs.thingShadow.use().texture('u_noise', 0, this.noise);
      for (const b of things) b.draw(false);
      this.programs.cloudShadow.use().texture('u_noise', 0, this.noise);
      this.drawPuffs();
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    // The village's own lights, from above.
    this.lightMap.bind();
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.lights.length > 0) {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.programs.glow.use().set('u_map', this.area[0], this.area[1], 0, 0);
      this.drawList(this.lamps, this.lights, 8);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.many ? this.many.fbo : this.scene.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(light.haze[0], light.haze[1], light.haze[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const ready = (p: Program): Program => {
      p.use().texture('u_noise', 0, this.noise).texture('u_lights', 2, this.lightMap.color).texture('u_shape', 3, this.shape).texture('u_ways', 4, this.ways).texture('u_cobble', 5, this.cobble);
      p.texture('u_shadowMap', 1, (this.shadow as { map: WebGLTexture }).map);
      if (this.veil) p.texture('u_veil', 6, this.veil.id).set('u_known', 1 / this.veil.w, 1 / this.veil.h, 0, 0);
      return p.set('u_soft', 1).set('u_texel', 1 / size);
    };
    gl.enable(gl.CULL_FACE);
    ready(this.programs.thing);
    for (const b of things) b.draw(close);
    gl.disable(gl.CULL_FACE);
    if (this.meadow && tier.grass > 0) {
      ready(this.programs.grass);
      const reach = view.radius + GRASS_CHUNK;
      gl.bindVertexArray(this.meadow.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.meadow.at);
      for (const c of this.meadow.chunks) {
        if (Math.hypot(c.x - tx, c.z - tz) > reach) continue;
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, c.from * 16);
        gl.drawElementsInstanced(gl.TRIANGLES, this.tuft.idx.length, gl.UNSIGNED_INT, 0, c.count);
      }
    }
    ready(this.programs.ground);
    gl.bindVertexArray(this.soil.vao);
    gl.drawElements(gl.TRIANGLES, this.soil.length, gl.UNSIGNED_INT, 0);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    ready(this.programs.water);
    gl.bindVertexArray(this.sheet);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (this.tufts.length > 0) {
      gl.depthMask(false);
      ready(this.programs.fluff).texture('u_fluff', 7, this.fluffs).set('u_right', ...view.right, 0).set('u_up', ...view.up, 0);
      this.drawList(this.woolly, this.tufts, 8);
      gl.depthMask(true);
    }
    if (this.specks.length > 0) {
      gl.depthMask(false);
      ready(this.programs.speck).set('u_right', ...view.right, 0).set('u_up', ...view.up, 0);
      this.drawList(this.motes, this.specks, 12);
      gl.depthMask(true);
    }
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    if (this.many) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.many.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene.fbo);
      const { width: w, height: h } = this;
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    }
    this.develop(frame);
  }

  private drawPuffs(): void {
    const { gl } = this;
    for (const p of this.puffs) {
      if (p.list.length === 0) continue;
      gl.bindVertexArray(p.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, p.length, gl.UNSIGNED_INT, 0, p.list.length / 8);
    }
  }
  private drawList(to: { vao: WebGLVertexArrayObject; buffer: WebGLBuffer }, list: List, stride: number): void {
    const { gl } = this;
    gl.bindVertexArray(to.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, to.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, list.data.subarray(0, list.length), gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length / stride);
  }

  /** What the lens and the paper do to the picture. */
  private develop(frame: Frame): void {
    const { gl, tier, programs } = this;
    const { view, light } = frame;
    const scene = this.scene as Target;
    const full = (): void => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(this.quad);
    if (this.ao.length > 0) {
      const [a, b] = this.ao;
      a.bind();
      programs.ao.use().texture('u_depth', 0, this.depth).matrix('u_inv', invert(view.matrix)).set('u_size', 1 / a.w, 1 / a.h, 0.42, (view.scale * a.h) / (this.height / this.pixels));
      full();
      for (const [to, src, x, y] of [[b, a, 1 / a.w, 0], [a, b, 0, 1 / a.h]] as const) {
        to.bind();
        programs.aoBlur.use().texture('u_src', 0, src.color).texture('u_depth', 1, this.depth).set('u_size', x, y, view.near, view.far);
        full();
      }
    }
    const { chain } = this;
    chain.forEach((to, k) => {
      const src = k === 0 ? scene : chain[k - 1];
      to.bind();
      programs.down.use().texture('u_src', 0, src.color).set('u_size', 1 / src.w, 1 / src.h, k === 0 ? 1 : 0, 0);
      full();
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    // The wide blurs go back up to the third size; the two sharpest are kept clean, for the depth of field.
    for (let k = chain.length - 1; k > 2; k--) {
      chain[k - 1].bind();
      programs.up.use().texture('u_src', 0, chain[k].color).set('u_size', 1 / chain[k].w, 1 / chain[k].h, 0.55, 0);
      full();
    }
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    const white = this.lightMap.color;
    programs.grade
      .use()
      .texture('u_src', 0, scene.color)
      .texture('u_near', 1, chain[0]?.color ?? white)
      .texture('u_soft2', 2, chain[1]?.color ?? white)
      .texture('u_glow', 3, chain[2]?.color ?? white)
      .texture('u_ao', 4, this.ao[0]?.color ?? white)
      .set('u_tint', ...light.tint, light.exposure)
      .set('u_warm', ...light.warm, light.saturation)
      .set('u_lens', chain.length > 1 ? tier.lens * this.focus : 0, 0.52, this.ao.length > 0 ? 0.85 : 0, 0.2)
      .set('u_wash', ...light.wash)
      .set('u_bloom', tier.bloom && chain.length > 2 ? 1 : 0)
      .set('u_time', frame.time % 10);
    full();
  }

  /** Device pixels per CSS pixel, and how much of the lens is used (less when seen from far). */
  pixels = 1;
  focus = 1;
}
