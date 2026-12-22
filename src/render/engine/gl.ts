import type { Affine } from './math';
import type { MeshData } from './mesh';

/** The thin layer over WebGL2: programs, textures, targets, and meshes drawn by the hundred. */

export type GL = WebGL2RenderingContext;

export class Program {
  readonly id: WebGLProgram;
  private readonly at = new Map<string, WebGLUniformLocation | null>();

  constructor(
    private readonly gl: GL,
    name: string,
    vertex: string,
    fragment: string,
    defines: Record<string, number | string> = {},
  ) {
    const head = `#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DShadow;\n${Object.entries(defines)
      .map(([k, v]) => `#define ${k} ${v}\n`)
      .join('')}`;
    const shader = (kind: number, source: string): WebGLShader => {
      const s = gl.createShader(kind) as WebGLShader;
      gl.shaderSource(s, head + source);
      gl.compileShader(s);
      return s;
    };
    const id = gl.createProgram() as WebGLProgram;
    const vs = shader(gl.VERTEX_SHADER, vertex);
    const fs = shader(gl.FRAGMENT_SHADER, fragment);
    gl.attachShader(id, vs);
    gl.attachShader(id, fs);
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`${name} : ${gl.getShaderInfoLog(vs) || gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(id)}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.id = id;
    const block = gl.getUniformBlockIndex(id, 'Globals');
    if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(id, block, 0);
  }

  use(): this {
    this.gl.useProgram(this.id);
    return this;
  }
  private where(name: string): WebGLUniformLocation | null {
    let l = this.at.get(name);
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.id, name);
      this.at.set(name, l);
    }
    return l;
  }
  set(name: string, ...v: number[]): this {
    const { gl } = this;
    const l = this.where(name);
    if (l === null) return this;
    if (v.length === 1) gl.uniform1f(l, v[0]);
    else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
    else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
    else gl.uniform4f(l, v[0], v[1], v[2], v[3]);
    return this;
  }
  matrix(name: string, m: Float32Array): this {
    const l = this.where(name);
    if (l) this.gl.uniformMatrix4fv(l, false, m);
    return this;
  }
  /** Puts a texture in a unit and tells the program where to look. */
  texture(name: string, unit: number, texture: WebGLTexture | null, kind: number = this.gl.TEXTURE_2D): this {
    const l = this.where(name);
    if (l === null) return this;
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(kind, texture);
    this.gl.uniform1i(l, unit);
    return this;
  }
}

export interface TextureOptions {
  format?: number;
  repeat?: boolean;
  mipmaps?: boolean;
  nearest?: boolean;
}

export function texture(gl: GL, w: number, h: number, data: ArrayBufferView | null, options: TextureOptions = {}): WebGLTexture {
  const id = gl.createTexture() as WebGLTexture;
  gl.bindTexture(gl.TEXTURE_2D, id);
  fill(gl, id, w, h, data, options);
  const wrap = options.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, options.nearest ? gl.NEAREST : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, options.mipmaps ? gl.LINEAR_MIPMAP_LINEAR : options.nearest ? gl.NEAREST : gl.LINEAR);
  return id;
}

/** (Re)fills a texture. */
export function fill(gl: GL, id: WebGLTexture, w: number, h: number, data: ArrayBufferView | null, options: TextureOptions = {}): void {
  const format = options.format ?? gl.RGBA8;
  gl.bindTexture(gl.TEXTURE_2D, id);
  const float = format === gl.RGBA16F;
  gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, gl.RGBA, float ? (data ? gl.FLOAT : gl.HALF_FLOAT) : gl.UNSIGNED_BYTE, data);
  if (options.mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
}

/** Somewhere to draw that is not the screen. */
export class Target {
  readonly fbo: WebGLFramebuffer;
  readonly color: WebGLTexture;
  constructor(
    private readonly gl: GL,
    readonly w: number,
    readonly h: number,
    format: number,
  ) {
    this.color = texture(gl, w, h, null, { format });
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.color, 0);
  }
  bind(): void {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.fbo);
    this.gl.viewport(0, 0, this.w, this.h);
  }
  free(): void {
    this.gl.deleteFramebuffer(this.fbo);
    this.gl.deleteTexture(this.color);
  }
}

// ----------------------------------------------------------- instances

/** Floats per instance: three rows of matrix, two packed tints, four parameters. */
const STRIDE = 18;

export interface Look {
  /** Packed colours, see `ink`. */
  a?: number;
  b?: number;
  /** 0 is not there, 1 is solid; in between it is screened through. */
  alpha?: number;
  /** Someone is home: the windows shine. */
  lit?: number;
  /** Nothing is drawn above this height, in world units: a wall going up. */
  clip?: number;
  /** A phase of its own, for the wind and the little stains of colour. */
  seed?: number;
  /** Extra trembling, as when an axe bites. */
  shake?: number;
  /** How much snow it wears against its surroundings; 1 by default. */
  snow?: number;
  /** Never thins out before whoever the eye follows: their neighbours are part of the scene. */
  firm?: boolean;
}

const inks = new Map<string, number>();
/** A colour packed the way the card reads it. */
export function ink(hex: string): number {
  let v = inks.get(hex);
  if (v === undefined) {
    const n = parseInt(hex.slice(1), 16);
    v = ((n >> 16) & 255) | (n & 0xff00) | ((n & 255) << 16);
    inks.set(hex, v);
  }
  return v;
}

const WHITE = 0xffffff;

/** One mesh and everything that wears it this frame. */
export class Batch {
  count = 0;
  private data = new Float32Array(STRIDE * 16);
  private bits = new Uint32Array(this.data.buffer);
  private readonly instances: WebGLBuffer;
  private readonly far: { vao: WebGLVertexArrayObject; length: number };
  private near: { vao: WebGLVertexArrayObject; length: number } | null = null;

  /** `mesh` is the sketch, seen from afar and by the sun; `make` gives the model in full, the first time someone comes close. */
  constructor(
    private readonly gl: GL,
    readonly mesh: MeshData,
    private readonly make: () => MeshData,
  ) {
    this.instances = gl.createBuffer() as WebGLBuffer;
    this.far = this.load(mesh);
  }

  /** True when the model still has to be built in full. */
  get pending(): boolean {
    return !this.near;
  }
  refine(): void {
    this.near ??= this.load(this.make());
  }

  private load(mesh: MeshData): { vao: WebGLVertexArrayObject; length: number } {
    const { gl } = this;
    const vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(vao);
    const put = (slot: number, data: ArrayBufferView, size: number, type: number, normal: boolean): void => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, type, normal, 0, 0);
    };
    put(0, mesh.pos, 3, gl.FLOAT, false);
    put(1, mesh.nrm, 4, gl.BYTE, true);
    put(2, mesh.col, 4, gl.UNSIGNED_BYTE, true);
    put(3, mesh.mat, 4, gl.UNSIGNED_BYTE, true);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    const bytes = STRIDE * 4;
    for (let k = 0; k < 6; k++) {
      const slot = 4 + k;
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribDivisor(slot, 1);
      if (k < 3) gl.vertexAttribPointer(slot, 4, gl.FLOAT, false, bytes, k * 16);
      else if (k < 5) gl.vertexAttribPointer(slot, 4, gl.UNSIGNED_BYTE, true, bytes, 48 + (k - 3) * 4);
      else gl.vertexAttribPointer(slot, 4, gl.FLOAT, false, bytes, 56);
    }
    gl.bindVertexArray(null);
    return { vao, length: mesh.idx.length };
  }

  add(m: Affine, look: Look = {}): void {
    let o = this.count * STRIDE;
    if (o + STRIDE > this.data.length) {
      const bigger = new Float32Array(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
      this.bits = new Uint32Array(bigger.buffer);
    }
    const { data, bits } = this;
    for (let k = 0; k < 12; k++) data[o + k] = m[k];
    o += 12;
    bits[o] = (((look.a ?? WHITE) & 0xffffff) | (Math.round((look.alpha ?? 1) * 255) << 24)) >>> 0;
    bits[o + 1] = (((look.b ?? WHITE) & 0xffffff) | (Math.round((look.lit ?? 0) * 255) << 24)) >>> 0;
    data[o + 2] = look.seed ?? 0;
    data[o + 3] = look.clip ?? 1e4;
    data[o + 4] = look.shake ?? 0;
    // Below zero, the same amount of snow on something firm: see THING_FS.
    data[o + 5] = look.firm ? -1 - (look.snow ?? 1) : look.snow ?? 1;
    this.count++;
  }

  upload(): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.count * STRIDE), gl.STREAM_DRAW);
  }

  /** `close` asks for the whole model, if it is ready. */
  draw(close: boolean): void {
    const { gl } = this;
    const { vao, length } = (close && this.near) || this.far;
    gl.bindVertexArray(vao);
    gl.drawElementsInstanced(gl.TRIANGLES, length, gl.UNSIGNED_INT, 0, this.count);
  }
}
