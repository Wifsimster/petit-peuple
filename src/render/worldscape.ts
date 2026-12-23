import type { SeasonId } from '../sim/types';
import { fill, Program, Target, texture, type GL } from './engine/gl';
import { NOISE, noiseData } from './engine/stage';
import { GROUNDS } from './sky';

/**
 * The ground of the world map: land in relief, a living sea and a sea of
 * clouds, painted by the graphics card on a canvas of its own that the map
 * copies under its little pictures. What only depends on the world (heights,
 * shadows) is worked out once; a frame only colours it.
 */

/** Everything a world is painted from, on one coarse grid. */
export interface Lay {
  cols: number;
  rows: number;
  /** World pixels between two points of the grid. */
  grid: number;
  /** Size of the world in its own pixels, and how large its details are drawn. */
  w: number;
  h: number;
  k: number;
  /** Four numbers a point: height, distance to the shore in details (positive on land), woods or (negative) wheat, and hills. */
  data: Float32Array;
}

/** The window on the world: its corner in world pixels, and how many of them one pixel of the canvas covers. */
export interface View {
  x: number;
  y: number;
  step: number;
}

const QUAD = /* glsl */ `
void main() {
  gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.);
}
`;

const HEIGHTS = /* glsl */ `
uniform sampler2D u_lay;
uniform sampler2D u_noise;
uniform vec4 u_grid;   // columns, rows, and how many grid steps one texel is
uniform float u_scale; // details for one grid step
layout(location=0) out vec4 o_col;
// Smooth through every point of the coarse grid: straight joints would show as facets.
vec4 cubic(vec2 p) {
  vec2 i = floor(p - .5) + .5;
  vec2 f = p - i;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f));
  vec2 w1 = 1. + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (.5 + f * (2. - 1.5 * f));
  vec2 w3 = f * f * (-.5 + .5 * f);
  vec2 m = w1 + w2;
  vec2 s = 1. / u_grid.xy;
  vec2 a = (i - 1.) * s, b = (i + w2 / m) * s, c = (i + 2.) * s;
  vec4 o = texture(u_lay, vec2(b.x, a.y)) * m.x * w0.y + texture(u_lay, vec2(a.x, b.y)) * w0.x * m.y + texture(u_lay, b) * m.x * m.y
    + texture(u_lay, vec2(c.x, b.y)) * w3.x * m.y + texture(u_lay, vec2(b.x, c.y)) * m.x * w3.y;
  return o / (m.x * w0.y + w0.x * m.y + m.x * m.y + w3.x * m.y + m.x * w3.y);
}
float ridge(vec2 p) { return 1. - abs(texture(u_noise, p).r * 2. - 1.); }
void main() {
  vec2 g = gl_FragCoord.xy * u_grid.z;
  vec4 lay = cubic(g + .5);
  vec2 q = g * u_scale;
  float inland = smoothstep(4., 46., lay.g);
  float z = 1.6 * smoothstep(0., 7., lay.g) + 4.5 * inland + 15. * max(lay.r - .62, 0.) * inland;
  float a = ridge(q * .0061), b = ridge(q * .0143 + .37);
  z += lay.a * smoothstep(5., 34., lay.g) * (5. + 31. * a * a * a + 9. * b * b * a);
  z += (texture(u_noise, q * .012).g - .5) * 4. * inland + (texture(u_noise, q * .05).r - .5) * .7 * inland;
  o_col = vec4(z, lay.g, lay.b, lay.a);
}
`;

const SHADES = /* glsl */ `
uniform sampler2D u_high;
uniform vec3 u_texel;  // one texel, and its size in details
uniform vec3 u_sun;
layout(location=0) out vec4 o_col;
void main() {
  vec2 uv = gl_FragCoord.xy * u_texel.xy;
  float z = texture(u_high, uv).r;
  vec2 e = u_texel.xy;
  float zx = texture(u_high, uv + vec2(e.x, 0.)).r - texture(u_high, uv - vec2(e.x, 0.)).r;
  float zy = texture(u_high, uv + vec2(0., e.y)).r - texture(u_high, uv - vec2(0., e.y)).r;
  vec2 slope = vec2(zx, zy) / (2. * u_texel.z);
  // Towards the sun, step by step: whatever rises above the ray darkens this point, softly.
  float light = 1.;
  vec2 to = normalize(u_sun.xy);
  float climb = u_sun.z / length(u_sun.xy);
  for (int k = 1; k <= 22; k++) {
    float s = float(k) * 1.7;
    float over = texture(u_high, uv + to * s / u_texel.z * e).r - (z + s * climb);
    light = min(light, 1. - smoothstep(-.35 - s * .03, .5 + s * .05, over));
  }
  float around = 0.;
  for (int k = 0; k < 10; k++) {
    float a = float(k) * 2.4;
    float s = 4. + float(k) * 1.5;
    around += max(texture(u_high, uv + vec2(cos(a), sin(a)) * s / u_texel.z * e).r - z, 0.) / s;
  }
  o_col = vec4(slope, light, clamp(1. - around * .16, .35, 1.));
}
`;

const COMMON = /* glsl */ `
uniform sampler2D u_noise;
uniform vec4 u_view;   // corner in world pixels, world pixels per pixel, height of the canvas
uniform vec3 u_size;   // the world, and the scale of its details
uniform float u_time;
vec2 here() { return u_view.xy + vec2(gl_FragCoord.x, u_view.w - gl_FragCoord.y) * u_view.z; }
`;

const GROUND = COMMON + /* glsl */ `
uniform sampler2D u_high;
uniform sampler2D u_shade;
uniform vec3 u_grass0;
uniform vec3 u_grass1;
uniform vec3 u_grass2;
uniform vec3 u_sand;
uniform vec3 u_shallow;
uniform vec3 u_deep;
uniform vec3 u_sun;
uniform vec2 u_cold;   // snow on the ground, dry grass
layout(location=0) out vec4 o_col;

vec3 land(vec2 q, vec4 E, vec4 S, float d) {
  float n1 = texture(u_noise, q * .0047).r, n2 = texture(u_noise, q * .019 + .31).g;
  vec4 n3 = texture(u_noise, q * .083);
  float fine = texture(u_noise, q * .31).b;
  float steep = length(S.xy);
  vec3 c = mix(u_grass0, u_grass1, smoothstep(.3, .7, n1 + (n2 - .5) * .5));
  c = mix(c, u_grass2, smoothstep(.58, .82, n2) * .6);
  // Under the trees the ground is dark, on the plains it is ripe.
  c = mix(c, u_grass1 * vec3(.55, .66, .5), clamp(E.b, 0., 1.) * .8);
  c = mix(c, mix(u_grass2, vec3(.42, .3, .09), .55), clamp(-E.b, 0., 1.) * smoothstep(.35, .62, n2 + n3.r * .2) * .75);
  // Bare rock where it is steep or high, in strata.
  float height = E.r + (n3.r - .5) * 5.;
  float rock = smoothstep(.55, 1.05, steep + (n3.g - .5) * .35) * smoothstep(5., 9., E.r) + smoothstep(17., 25., height) * .9;
  rock = clamp(rock, 0., 1.) * smoothstep(.02, .25, E.a);
  vec3 stone = mix(vec3(.25, .2, .165), vec3(.36, .3, .245), smoothstep(.35, .65, n2 + (n3.g - .5) * .3)) * (.86 + .28 * smoothstep(.4, .6, texture(u_noise, vec2(q.x * .006, E.r * .09)).r));
  c = mix(c, stone, rock);
  // The beach, damp at its edge.
  float beach = 1. - smoothstep(4.4, 7.2, d + (n2 - .5) * 5. + (n3.r - .5) * 2.);
  vec3 sand = u_sand * (.92 + .16 * n3.g);
  c = mix(c, sand * mix(.68, 1., smoothstep(.2, 2.6, d + (n3.r - .5) * 1.4)), beach);
  // Snow on the summits, everywhere in winter.
  float snow = smoothstep(24., 29., height - steep * 3.) * step(.05, E.a);
  snow = max(snow, u_cold.x * smoothstep(1.35, .5, steep) * smoothstep(2., 6., d) * smoothstep(.22, .5, n2 + n1 * .35));
  c = mix(c, mix(vec3(.78, .84, .93), vec3(.6, .7, .83), u_cold.x * .55 * smoothstep(.35, .7, n1)), snow);
  c *= .93 + .14 * fine * (1. - snow);

  vec3 N = normalize(vec3(-S.xy * 1.25 + (n3.rg - .5) * mix(.13, .05, max(snow, rock)), 1.));
  float sun = clamp((dot(N, u_sun) + .12) / 1.12, 0., 1.) * S.z;
  vec3 light = vec3(2.62, 2.3, 1.74) * sun + mix(vec3(.62, .5, .42), vec3(.62, .82, 1.16), N.z) * S.w * .95;
  return c * light;
}

vec3 sea(vec2 P, vec2 q, vec4 E, float d) {
  float t = u_time;
  float n1 = texture(u_noise, q * .0052 + vec2(t * .0011, t * .0007)).r;
  float n2 = texture(u_noise, q * .024 - vec2(t * .0021, -t * .0015)).g;
  // Small waves: two sheets of noise sliding over one another.
  vec2 qa = q * .017 + vec2(t * .0034, t * .0022), qb = q * .041 + vec2(-t * .0046, t * .0033);
  vec2 e = vec2(.008, 0.);
  float h0 = texture(u_noise, qa).r + texture(u_noise, qb).g * .6;
  float hx = texture(u_noise, qa + e.xy).r + texture(u_noise, qb + e.xy).g * .6;
  float hy = texture(u_noise, qa + e.yx).r + texture(u_noise, qb + e.yx).g * .6;
  vec3 N = normalize(vec3((h0 - hx) * 1.5, (h0 - hy) * 1.5, 1.));
  float shelf = 1. - exp(-d * .036);
  float far = smoothstep(70., 210., d + (n1 - .5) * 90.);
  vec3 c = mix(u_shallow, u_deep, smoothstep(.05, .96, shelf + (n1 - .5) * .16));
  c = mix(c, u_deep * vec3(.62, .68, .8), far);
  c = mix(c, u_sand * 1.1, (1. - smoothstep(0., 9., d)) * .42);
  // Light dances on the sand where it is shallow.
  float web = texture(u_noise, q * .045 + vec2(n2 * .06, t * .004)).a;
  c += vec3(.05, .1, .09) * smoothstep(.5, .85, web) * (1. - shelf);
  c *= .92 + .2 * smoothstep(.42, .7, n1) * (1. - shelf * .4);
  float sun = clamp(dot(N, u_sun), 0., 1.);
  c *= vec3(1.9, 1.84, 1.62) * sun + vec3(.38, .5, .66);
  vec3 H = normalize(u_sun + vec3(0., .42, .9));
  float s = clamp(dot(N, H), 0., 1.);
  c += vec3(1., .95, .8) * step(.86, texture(u_noise, q * .21 + vec2(t * .006, -t * .004)).b) * pow(s, 26.) * .34;
  // Foam: a line that breathes along the shore, and two rings that come in and fade.
  float lace = texture(u_noise, q * .033 + vec2(t * .002, 0.)).a;
  float foam = smoothstep(2.3 + .9 * n2, .9, d + sin(t * .7 + n1 * 9.) * .55);
  for (int k = 0; k < 2; k++) {
    float f = fract(t * .055 + float(k) * .5 + n1 * .4);
    float at = mix(15., 1.5, f);
    foam = max(foam, smoothstep(1.25, .1, abs(d - at)) * smoothstep(0., .3, f) * (1. - f * .45) * smoothstep(.74, .36, lace) * .8);
  }
  foam *= 1. - .4 * u_cold.x;
  c = mix(c, vec3(1.62, 1.72, 1.74), foam);
  // In winter the sea freezes along the shore, in plates.
  float ice = u_cold.x * smoothstep(13., 9., d + (lace - .5) * 9. + (n1 - .5) * 8.);
  float crack = smoothstep(.02, .1, abs(texture(u_noise, q * .021).a - .46));
  return mix(c, mix(vec3(.62, .95, 1.15), vec3(1.42, 1.6, 1.7), crack), ice * .9);
}

void main() {
  vec2 P = here();
  vec2 uv = P / u_size.xy;
  vec2 q = P / u_size.z;
  vec4 E = texture(u_high, uv);
  float ragged = (texture(u_noise, q * .021).g - .5) * 5. + (texture(u_noise, q * .09).r - .5) * 2.2;
  float d = E.g + ragged * smoothstep(-14., -2., E.g) * smoothstep(20., 3., E.g);
  float px = u_view.z / u_size.z;
  float shore = smoothstep(-.7 * px, .7 * px, d);
  vec3 c = vec3(0.);
  if (shore < 1.) c = sea(P, q, E, max(-d, 0.));
  if (shore > 0.) c = mix(c, land(q, E, texture(u_shade, uv), max(d, 0.)), shore);
  // The shadows of clouds one does not see.
  c *= 1. - .2 * smoothstep(.56, .74, texture(u_noise, q * .0021 + u_time * vec2(.0016, .0005)).r);
  c *= 1.02;
  c = (c * (c * 2.51 + .03)) / (c * (c * 2.43 + .59) + .14);
  c = mix(vec3(dot(c, vec3(.3, .55, .15))), c, 1.1);
  o_col = vec4(pow(max(c, 0.), vec3(1. / 2.2)), 1.);
}
`;

const CLOUDS = COMMON + /* glsl */ `
uniform sampler2D u_seen;
uniform vec4 u_isle;   // the home island: the clouds always part around it
uniform vec3 u_sun;
layout(location=0) out vec4 o_col;
float unseen(vec2 P) {
  float c = 1. - texture(u_seen, P / u_size.xy).r;
  return c * smoothstep(.95, 1.45, length((P - u_isle.xy) / u_isle.zw));
}
// Three numbers drawn for each cell of a grid.
vec3 draw(vec2 c, float salt) {
  uvec3 v = uvec3(ivec3(ivec2(c), int(salt)) + 4096) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v >> 8u) / 16777216.;
}
// Balls of cotton, one in each cell of a grid. They melt into one another where they meet: sum gathers how high
// they all stand (as exponentials, so that the highest one leads), face which way they turn, rim how full they are.
// Where the clouds part, each of them shrinks and drifts off towards the open.
const float MELT = .42;
const float SHADOW = 26.; // how far a cloud throws its shadow, in details
void puffs(vec2 q, float cell, float lift, float salt, inout float sum, inout vec3 face, inout float rim) {
  vec2 p = q / cell;
  vec2 g = floor(p);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = g + vec2(i, j);
    vec3 h = draw(c, salt);
    vec2 o = c + .5 + (h.xy - .5) * .7 + .07 * vec2(sin(u_time * .31 + h.x * 40.), cos(u_time * .27 + h.y * 40.));
    float left = smoothstep(.2 + cell * .005, .7 + cell * .003, unseen(o * cell * u_size.z) + (h.x - .5) * .2);
    float size = (.66 + .38 * h.z) * mix(.45, 1., left);
    vec2 d = p - o;
    float room = size * size - dot(d, d);
    if (room <= 0. || left <= .02) continue;
    float up = sqrt(room);
    float w = exp((up + (h.y - .5) * .5 + lift) * cell * MELT) * left;
    sum += w;
    face += vec3(d, up) / size * w;
    rim = max(rim, up / size * smoothstep(0., .55, left));
  }
}
// The long swells under the balls: how high the bank stands at a place. Two sheets turned against one another, so
// that the picture they are drawn from never shows that it repeats.
const mat2 ONE = mat2(.8, .6, -.6, .8);
const mat2 TWO = mat2(.28, .96, -.96, .28);
float swell(vec2 q) {
  return texture(u_noise, ONE * q * .0031 - u_time * .0004).r * .6 + texture(u_noise, TWO * q * .0053 + u_time * .0003).g * .4;
}
void main() {
  vec2 P = here() + vec2(sin(u_time * .21) * 3., cos(u_time * .17) * 2.) * u_size.z;
  float k = u_size.z;
  float around = unseen(P);
  // Neither a cloud above nor the shadow of one: most of the time there is nothing to do.
  float close = around;
  vec2 from = P - u_sun.xy * SHADOW * k;
  for (int j = 0; j < 4; j++) {
    vec2 e = 42. * k * vec2(j == 0 ? 1. : j == 1 ? -1. : 0., j == 2 ? 1. : j == 3 ? -1. : 0.);
    close = max(close, max(unseen(P + e), unseen(from + e)));
  }
  if (close < .01) {
    o_col = vec4(0.);
    return;
  }
  vec2 q = P / k;
  // No ball is quite round: its outline is teased out like wool.
  vec2 wool = vec2(texture(u_noise, ONE * q * .0093).g + texture(u_noise, TWO * q * .0137).r, texture(u_noise, ONE * q * .0093 + .43).g + texture(u_noise, TWO * q * .0137 + .61).r) - 1.;
  vec2 fluff = vec2(texture(u_noise, TWO * q * .053).r, texture(u_noise, ONE * q * .053 + .27).r) - .5;
  float grain = texture(u_noise, ONE * q * .021 + u_time * .002).g;
  vec2 t = q + wool * 6. + fluff * 1.8;
  float sum = 0., rim = 0.;
  vec3 face = vec3(0.);
  puffs(t, 72., -.26, 5., sum, face, rim);
  puffs(t, 42., .2, 61., sum, face, rim);
  puffs(t, 24., .95, 113., sum, face, rim);
  float solid = smoothstep(.72, .97, around);
  // The shadow the bank throws on the world, where nothing hides it.
  float s = 0., full = 0.;
  vec3 f = vec3(0.);
  if (solid < 1.) puffs(t - u_sun.xy * SHADOW, 72., 0., 5., s, f, full);
  vec4 under = vec4(vec3(.03, .08, .15), 1.) * smoothstep(0., .75, full) * .34;
  if (sum <= 0. && solid <= 0.) {
    o_col = under;
    return;
  }
  float top = sum > 0. ? log(sum) / MELT : 0.;
  float high = swell(q);
  vec2 slope = vec2(high - swell(q + vec2(9., 0.)), high - swell(q + vec2(0., 9.)));
  vec3 N = sum > 0. ? normalize(face / sum + vec3(slope * 2.2 + fluff * .16, 0.)) : normalize(vec3(slope * 5., 1.));
  float lit = smoothstep(-.45, .95, dot(N, u_sun));
  // How deep between the balls, and in the hollow of the swells.
  float open = smoothstep(14., 50., top) * smoothstep(.12, .55, high + (grain - .5) * .22);
  // Cream where the sun falls, a soft blue in the folds and underneath.
  vec3 c = mix(vec3(.62, .74, .89), vec3(.86, .915, .97), smoothstep(.05, .58, lit));
  c = mix(c, vec3(.995, .972, .925), smoothstep(.48, .94, lit) * mix(.45, 1., open));
  c = mix(c * vec3(.8, .87, .96), c, .2 + .8 * open);
  // Thin where they come apart, and torn rather than cut.
  float thin = smoothstep(.02, .42, rim + (grain - .5) * .3 * (1. - solid) + fluff.x * .22);
  float a = max(thin * smoothstep(0., .12, rim), solid);
  o_col = vec4(c * a, a) + under * (1. - a);
}
`;

/** Towards the sun, on a map seen from above: x to the east, y to the south, z up. The little pictures are lit from the same side. */
const SUN = ((): [number, number, number] => {
  const v = [-0.8, -0.3, 0.62];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
})();

export class Worldscape {
  readonly canvas = document.createElement('canvas');
  private readonly gl: GL;
  private readonly programs: { heights: Program; shades: Program; ground: Program; clouds: Program };
  private readonly noise: WebGLTexture;
  private readonly lay: WebGLTexture;
  private readonly seen: WebGLTexture;
  private high: Target | null = null;
  private shade: Target | null = null;
  private world = { w: 1, h: 1, k: 1 };

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true }) as GL | null;
    if (!gl) throw new Error('WebGL2 indisponible');
    this.gl = gl;
    gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float');
    const make = (name: string, source: string): Program => new Program(gl, name, QUAD, source);
    this.programs = { heights: make('hauteurs', HEIGHTS), shades: make('ombres', SHADES), ground: make('monde', GROUND), clouds: make('nuages', CLOUDS) };
    this.noise = texture(gl, NOISE, NOISE, noiseData(), { repeat: true, mipmaps: true });
    this.lay = texture(gl, 1, 1, null, { format: gl.RGBA16F });
    this.seen = texture(gl, 1, 1, new Uint8Array(4));
    gl.bindVertexArray(gl.createVertexArray());
  }

  /** The browser took the graphics card back: everything has to be made again, elsewhere. */
  get lost(): boolean {
    return this.gl.isContextLost();
  }

  /** Raises a world: its heights, then what its hills hide from the sun. */
  raise(lay: Lay): void {
    const { gl } = this;
    fill(gl, this.lay, lay.cols, lay.rows, lay.data, { format: gl.RGBA16F });
    this.world = { w: lay.w, h: lay.h, k: lay.k };
    // Half a grid step for one texel is as fine as it gets on screen at the closest look.
    const fine = Math.max(lay.grid / 2, Math.max(lay.w, lay.h) / Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number));
    const w = Math.ceil(lay.w / fine);
    const h = Math.ceil(lay.h / fine);
    this.high?.free();
    this.shade?.free();
    this.high = new Target(gl, w, h, gl.RGBA16F);
    this.shade = new Target(gl, w, h, gl.RGBA16F);
    this.high.bind();
    this.programs.heights.use().texture('u_lay', 0, this.lay).texture('u_noise', 1, this.noise).set('u_grid', lay.cols, lay.rows, fine / lay.grid, 0).set('u_scale', lay.grid / lay.k);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.shade.bind();
    this.programs.shades.use().texture('u_high', 0, this.high.color).set('u_texel', 1 / w, 1 / h, fine / lay.k).set('u_sun', ...SUN);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Runs everything once on next to nothing: a graphics card only gets a program really ready the first time it is used. */
  rehearse(): void {
    // Too late if a world stands already: it would be replaced by the next to nothing.
    if (this.high) return;
    this.raise({ cols: 2, rows: 2, grid: 1, w: 2, h: 2, k: 1, data: new Float32Array(16) });
    const view = { x: 0, y: 0, step: 1 };
    this.ground(2, 2, view, 0, 'summer');
    this.clouds(2, 2, view, 0, { x: 0, y: 0, rx: 1, ry: 1 });
  }

  /** What has been seen of the world: a square grid, from 0 under the clouds to 1 where they have parted. */
  chart(side: number, open: ArrayLike<number>): void {
    const { gl } = this;
    const data = new Uint8Array(side * side * 4);
    for (let k = 0; k < side * side; k++) data[k * 4] = Math.round(open[k] * 255);
    fill(gl, this.seen, side, side, data);
  }

  private frame(w: number, h: number): void {
    const { canvas, gl } = this;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** Land and sea through a window of `w` × `h` pixels. The picture stays on the canvas until the next one. */
  ground(w: number, h: number, view: View, t: number, season: SeasonId): HTMLCanvasElement {
    this.frame(w, h);
    const { grass, sand, shallow, deep } = GROUNDS[season];
    this.programs.ground
      .use()
      .texture('u_noise', 0, this.noise)
      .texture('u_high', 1, this.high?.color ?? null)
      .texture('u_shade', 2, this.shade?.color ?? null)
      .set('u_view', view.x, view.y, view.step, h)
      .set('u_size', this.world.w, this.world.h, this.world.k)
      .set('u_time', t)
      .set('u_grass0', ...grass[0])
      .set('u_grass1', ...grass[1])
      .set('u_grass2', ...grass[2])
      .set('u_sand', ...sand)
      .set('u_shallow', ...shallow)
      .set('u_deep', ...deep)
      .set('u_sun', ...SUN)
      .set('u_cold', season === 'winter' ? 1 : 0, 0);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
    return this.canvas;
  }

  /** The clouds over what nobody has seen, through the same window; `isle` is the ellipse they always leave open. */
  clouds(w: number, h: number, view: View, t: number, isle: { x: number; y: number; rx: number; ry: number }): HTMLCanvasElement {
    this.frame(w, h);
    this.programs.clouds
      .use()
      .texture('u_noise', 0, this.noise)
      .texture('u_seen', 1, this.seen)
      .set('u_view', view.x, view.y, view.step, h)
      .set('u_size', this.world.w, this.world.h, this.world.k)
      .set('u_time', t)
      .set('u_isle', isle.x, isle.y, isle.rx, isle.ry)
      .set('u_sun', ...SUN);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
    return this.canvas;
  }
}
