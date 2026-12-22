import { MODELS } from './assets';
import { Batch, Program, type GL, type Look } from './engine/gl';
import { lookAt, multiply, type Affine, type Mat4, type Vec3 } from './engine/math';
import type { MeshData } from './engine/mesh';

/**
 * Takes the picture of a model, alone on nothing: the icons of the interface
 * and the portraits of the settlers are photographs of what stands on the
 * island, so that both always look alike.
 */

const VS = /* glsl */ `
layout(location=0) in vec3 a_pos;
layout(location=1) in vec4 a_nrm;
layout(location=2) in vec4 a_col;
layout(location=3) in vec4 a_mat;
layout(location=4) in vec4 i_x;
layout(location=5) in vec4 i_y;
layout(location=6) in vec4 i_z;
layout(location=7) in vec4 i_a;
layout(location=8) in vec4 i_b;
uniform mat4 u_vp;
centroid out vec3 v_nrm;
centroid out vec4 v_col;
centroid out vec4 v_mat;
centroid out float v_up;
flat out float v_lit;
vec3 lin(vec3 c) { return c * c * (c * .305306 + .682171) + c * .012523; }
void main() {
  vec4 p = vec4(a_pos, 1.);
  vec3 P = vec3(dot(i_x, p), dot(i_y, p), dot(i_z, p));
  mat3 m = mat3(i_x.xyz, i_y.xyz, i_z.xyz);
  v_nrm = vec3(dot(cross(m[1], m[2]), a_nrm.xyz), dot(cross(m[2], m[0]), a_nrm.xyz), dot(cross(m[0], m[1]), a_nrm.xyz));
  vec3 tint = a_mat.w > .75 ? i_b.rgb : a_mat.w > .25 ? i_a.rgb : vec3(1.);
  v_col = vec4(lin(a_col.rgb) * lin(tint), a_col.a);
  v_mat = a_mat;
  v_lit = i_b.a;
  v_up = P.y;
  gl_Position = u_vp * vec4(P, 1.);
}
`;

const FS = /* glsl */ `
uniform vec3 u_from;   // towards the eye
uniform vec3 u_key;    // towards the light
centroid in vec3 v_nrm;
centroid in vec4 v_col;
centroid in vec4 v_mat;
centroid in float v_up;
flat in float v_lit;
layout(location=0) out vec4 o_col;
void main() {
  vec3 N = normalize(v_nrm);
  float leaf = clamp(v_mat.x * 8., 0., 1.);
  float ndl = dot(N, u_key);
  float wrap = mix(.22, .6, leaf);
  float dif = clamp((ndl + wrap) / (1. + wrap), 0., 1.);
  float ao = v_col.a;
  vec3 light = vec3(2.35, 2.12, 1.76) * dif * mix(1., ao, .6);
  light += mix(vec3(.5, .4, .34), vec3(.62, .76, 1.02), N.y * .5 + .5) * mix(ao * ao, 1., .12);
  float rim = pow(1. - clamp(dot(N, u_from), 0., 1.), 3.);
  light += vec3(.75, .86, 1.) * rim * ao * .9;
  vec3 c = v_col.rgb * light;
  int glow = int(v_mat.z * 3. + .5);
  if (glow == 1) c = mix(c + vec3(.1, .13, .17), vec3(1.5, .82, .3), v_lit);
  else if (glow == 2) c = v_col.rgb * 2.6;
  else if (glow == 3) c = mix(c, vec3(1.7, 1.05, .42), .6);
  // A shoulder for the lights, then a little more colour than nature gives: these are seen small.
  c = c * .62;
  c = (c * (c * 2.51 + .03)) / (c * (c * 2.43 + .59) + .14);
  float grey = dot(c, vec3(.3, .55, .15));
  c = max(mix(vec3(grey), c, 1.12), 0.);
  o_col = vec4(pow(c, vec3(1. / 2.2)), 1.);
}
`;

/** Where models are put to be looked at: the island's stage, or this one. */
export interface Shelf {
  batch(name: string): { add(m: Affine, look?: Look): void };
}

export interface Shot {
  /** Which side it is seen from, and from how high, in radians. */
  yaw?: number;
  pitch?: number;
  /** Share of the frame it fills. */
  fill?: number;
  /** Only what stands above this height decides of the frame: a bust rather than a whole body. */
  above?: number;
  width?: number;
  height?: number;
}

export class Studio {
  private readonly canvas = document.createElement('canvas');
  private readonly gl: GL;
  private readonly program: Program;
  private readonly batches = new Map<string, Batch>();

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, premultipliedAlpha: true, preserveDrawingBuffer: true }) as GL | null;
    if (!gl) throw new Error('WebGL2 indisponible');
    this.gl = gl;
    this.program = new Program(gl, 'studio', VS, FS);
  }

  /** Poses models, frames them whole and draws them; the picture stays on the canvas until the next one. */
  shoot(pose: (shelf: Shelf) => void, shot: Shot = {}): HTMLCanvasElement {
    const { gl, canvas } = this;
    const { yaw = 0.62, pitch = 0.5, fill = 0.94, above = -Infinity, width = 96, height = width } = shot;
    const used = new Map<string, { mesh: MeshData; at: Affine[]; batch: Batch }>();
    pose({
      batch: (name) => {
        let u = used.get(name);
        if (!u) {
          let batch = this.batches.get(name);
          if (!batch) {
            const make = MODELS[name];
            if (!make) throw new Error(`Modèle inconnu : ${name}`);
            this.batches.set(name, (batch = new Batch(gl, make(), make)));
          }
          batch.count = 0;
          used.set(name, (u = { mesh: batch.mesh, at: [], batch }));
        }
        const { at, batch } = u;
        return {
          add(m, look) {
            at.push(m);
            batch.add(m, look);
          },
        };
      },
    });

    const from: Vec3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const eye = lookAt([from[0] * 10, from[1] * 10, from[2] * 10], [0, 0, 0]);
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const { mesh, at } of used.values()) {
      for (const m of at) {
        for (let k = 0; k < mesh.pos.length; k += 3) {
          const px = mesh.pos[k];
          const py = mesh.pos[k + 1];
          const pz = mesh.pos[k + 2];
          const x = m[0] * px + m[1] * py + m[2] * pz + m[3];
          const y = m[4] * px + m[5] * py + m[6] * pz + m[7];
          const z = m[8] * px + m[9] * py + m[10] * pz + m[11];
          if (y < above) continue;
          const u = eye[0] * x + eye[4] * y + eye[8] * z;
          const v = eye[1] * x + eye[5] * y + eye[9] * z;
          x0 = Math.min(x0, u);
          x1 = Math.max(x1, u);
          y0 = Math.min(y0, v);
          y1 = Math.max(y1, v);
        }
      }
    }
    const span = Math.max((x1 - x0) / width, (y1 - y0) / height, 1e-6) / fill;
    const w = span * width;
    const h = span * height;
    const frame: Mat4 = new Float32Array([2 / w, 0, 0, 0, 0, 2 / h, 0, 0, 0, 0, -1 / 12, 0, -(x0 + x1) / w, -(y0 + y1) / h, -10 / 12, 1]);

    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    // The light comes over the left shoulder of whoever looks.
    const a = yaw - 0.75;
    const key: Vec3 = [Math.sin(a) * 0.68, 0.73, Math.cos(a) * 0.68];
    this.program.use().matrix('u_vp', multiply(frame, eye)).set('u_from', ...from).set('u_key', ...key);
    for (const { batch } of used.values()) {
      batch.upload();
      batch.draw(false);
    }
    return canvas;
  }

  /** The picture as an address an `<img>` or a style can point to. */
  static address(canvas: HTMLCanvasElement): string {
    const [, data] = canvas.toDataURL('image/png').split(',');
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
  }
}
