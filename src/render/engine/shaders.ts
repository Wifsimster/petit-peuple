/**
 * What the graphics card runs. Colours are chosen as sRGB on our side and
 * turned linear here; light is counted beyond 1 and only brought back to the
 * screen at the very end (`GRADE`).
 */

/** Shared by every program: the frame's camera, sky and season. Mirrors `Globals` in stage.ts. */
const GLOBALS = /* glsl */ `
layout(std140) uniform Globals {
  mat4 u_vp;
  mat4 u_shadow;
  vec4 u_eye;     // xyz, seconds
  vec4 u_sun;     // towards the light, strength of its shadows
  vec4 u_sunCol;  // rgb, how much of a night it is
  vec4 u_sky;     // light from above, snow
  vec4 u_gnd;     // light from below, wetness
  vec4 u_haze;    // rgb, density
  vec4 u_wind;    // x, z, strength, gusts
  vec4 u_area;    // corner of the maps, 1 / their span, width of a shadow texel, frost
  vec4 u_look;    // what the camera looks at x z, radius seen, zoom
  vec4 u_season;  // spring, summer, autumn, winter
  vec4 u_grassA;
  vec4 u_grassB;
  vec4 u_grassC;
  vec4 u_sand;    // rgb, paved streets
  vec4 u_earth;   // rgb, square radius
  vec4 u_shallow; // rgb, how many of the lamps are out
  vec4 u_deep;    // rgb, how far the wild has taken the village back
  vec4 u_tune;    // cloud shadows, height of the grass, camp x, camp z
  vec4 u_peek;    // whoever must stay in sight: xyz, how much what hides them gives way
};
uniform sampler2D u_noise;
vec3 lin(vec3 c) { return c * c * (c * .305306 + .682171) + c * .012523; }
`;

const LIGHT = /* glsl */ `
uniform sampler2DShadow u_shadowMap;
uniform sampler2D u_lights;
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }

/** Soft shadow of the sun or the moon. */
float shadowAt(vec3 P, vec3 N) {
  vec3 Q = P + N * (u_area.z * 1.4 + .012);
  vec3 s = (u_shadow * vec4(Q, 1.)).xyz * .5 + .5;
  if (s.x < 0. || s.y < 0. || s.x > 1. || s.y > 1. || s.z > 1.) return 1.;
  float a = 6.2831853 * grain(gl_FragCoord.xy);
  float spread = max(1.1, .034 / u_area.z) * u_soft;
  float sum = 0.;
  for (int i = 0; i < TAPS; i++) {
    float f = sqrt((float(i) + .5) / float(TAPS));
    float t = a + float(i) * 2.39996;
    sum += texture(u_shadowMap, vec3(s.xy + vec2(cos(t), sin(t)) * f * spread * u_texel, s.z - .0004));
  }
  return mix(1., sum / float(TAPS), u_sun.w);
}

/** The shadows of clouds nobody sees, drifting over the land. */
float cloudAt(vec2 p) {
  vec2 q = p * .021 - u_wind.xy * u_eye.w * .012;
  float n = texture(u_noise, q).r * .65 + texture(u_noise, q * 2.3 + .37).g * .35;
  return 1. - u_tune.x * smoothstep(.5, .72, n);
}

/** Small lights of the village: fires, windows, lanterns, painted from above into one map. */
vec3 lightsAt(vec3 P, vec3 N) {
  vec2 uv = (P.xz - u_area.x) * u_area.y;
  float fall = exp(-max(0., P.y - .9) * .9);
  return texture(u_lights, uv).rgb * fall * (.62 + .38 * abs(N.y) + .2 * (1. - abs(N.y)));
}

vec3 lit(vec3 albedo, vec3 N, vec3 P, float ao, float leaf) {
  vec3 L = u_sun.xyz;
  vec3 V = normalize(u_eye.xyz - P);
  float ndl = dot(N, L);
  float wrap = mix(.16, .55, leaf);
  float dif = clamp((ndl + wrap) / (1. + wrap), 0., 1.);
  float sh = dif > 0. || leaf > 0. ? shadowAt(P, N) * cloudAt(P.xz) : 0.;
  vec3 sun = u_sunCol.rgb * sh;
  vec3 light = sun * dif;
  // Light comes through leaves when they stand against the sun.
  float through = pow(clamp(dot(-V, L) * .5 + .5, 0., 1.), 3.);
  light += sun * leaf * through * .55 * vec3(1., .95, .55);
  // The sky above, the ground's colour below, and what bounces between things in full sun.
  vec3 amb = mix(u_gnd.rgb, u_sky.rgb, N.y * .5 + .5);
  amb += u_sunCol.rgb * .07 * clamp(-ndl * .5 + .5, 0., 1.);
  float open = mix(ao * ao, 1., .12);
  light = light * mix(1., ao, .45) + amb * open;
  light += lightsAt(P, N) * mix(.55, 1., ao);
  // A rim of sky along the edges, so that shapes come off the ground.
  float rim = pow(1. - clamp(dot(N, V), 0., 1.), 3.5);
  light += (u_sky.rgb * .55 + sun * .18) * rim * ao;
  return albedo * light;
}

vec3 haze(vec3 c, vec3 P) {
  float d = length(u_eye.xyz - P) - u_look.z * 1.2;
  float far = length(P.xz - u_tune.zw);
  float f = 1. - exp(-max(0., d) * u_haze.w);
  f = max(f, smoothstep(42., 150., far) * .85);
  return clamp(mix(c, u_haze.rgb, clamp(f, 0., 1.)), 0., 40.);
}
`;

const GROUND = /* glsl */ `
uniform sampler2D u_shape;  // coast (tiles inland), sand, height, wood nearby
uniform sampler2D u_ways;   // street, wear, plots, spare
vec2 mapAt(vec2 p) { return (p - u_area.x) * u_area.y; }

/** The colour of a meadow at a place: large washes, smaller patches, then a fine grain. */
vec3 meadow(vec2 p) {
  float a = texture(u_noise, p * .041).r;
  float b = texture(u_noise, p * .13 + .3).g;
  float c = texture(u_noise, p * .47).r;
  vec3 g = mix(u_grassA.rgb, u_grassB.rgb, smoothstep(.38, .62, a));
  g = mix(g, u_grassC.rgb, smoothstep(.54, .74, b) * .6);
  return g * (.9 + .2 * c);
}
`;

/** What hides what nobody has seen: the tone of the clouds, and the mist they leave on the ground. */
const MIST = /* glsl */ `
uniform sampler2D u_veil;
uniform vec4 u_known;       // one over the tiles of the land
/** The colour of a cloud that faces up by \`up\`, with so much sun and so much sky on it. */
vec3 cloudy(float up, float sun, float sky) {
  vec3 low = u_gnd.rgb * .3 + u_sky.rgb * vec3(.42, .5, .7);
  vec3 c = mix(low, u_sky.rgb * 1.04, clamp(up * .5 + .5, 0., 1.)) * mix(vec3(.74, .8, .95), vec3(1.), sky) * sky;
  c += u_sunCol.rgb * sun * .5;
  // At night they are a grey sea, darker than what the fires still show.
  c = mix(c, dot(c, vec3(.3, .55, .15)) * vec3(.62, .74, 1.05), u_sunCol.w * .6) * (1. - .38 * u_sunCol.w);
  return c * vec3(.965, .975, 1.);
}
/** How thick the mist lies at a place, 0..1. */
float mistAt(vec2 p) {
  float v = textureLod(u_veil, (p + .5) * u_known.xy, 0.).r;
  float n = textureLod(u_noise, p * .23 - u_wind.xy * u_eye.w * .01, 0.).r;
  return smoothstep(.34, .8, v + (n - .5) * .6 * smoothstep(0., .25, v));
}
/** Mist over whatever was going to be seen there. */
vec3 misted(vec3 c, vec3 P) {
  float m = mistAt(P.xz);
  return m > 0. ? mix(c, haze(cloudy(.6, u_sun.y * .5 * (.6 + .8 * textureLod(u_noise, P.xz * .31 - u_wind.xy * u_eye.w * .008, 0.).g), .86), P), m) : c;
}
`;

// -------------------------------------------------------------- things
// What varies is read inside the triangle (centroid): on the edge of a blade
// or a leaf seen from the side, the middle of a pixel can lie so far outside
// that a colour worked out there would be a black hole, or a sun.

export const THING_VS = /* glsl */ `
${GLOBALS}
layout(location=0) in vec3 a_pos;
layout(location=1) in vec4 a_nrm;
layout(location=2) in vec4 a_col;
layout(location=3) in vec4 a_mat;
layout(location=4) in vec4 i_x;
layout(location=5) in vec4 i_y;
layout(location=6) in vec4 i_z;
layout(location=7) in vec4 i_a;
layout(location=8) in vec4 i_b;
layout(location=9) in vec4 i_p;   // seed, clip, shake, snow
centroid out vec3 v_pos;
centroid out vec3 v_nrm;
centroid out vec4 v_col;
centroid out vec4 v_mat;
centroid out vec3 v_own;
flat out vec4 v_par;              // alpha, lit, clip, snow (below 0: what never thins out)
#ifndef SHADOW
uniform sampler2D u_veil;
uniform vec4 u_known;
flat out float v_mist;            // how much of the mist of the unknown still lies on it
#endif
void main() {
  vec4 p = vec4(a_pos, 1.);
  vec3 P = vec3(dot(i_x, p), dot(i_y, p), dot(i_z, p));
  float sway = a_mat.x;
  if (sway > 0.) {
    float t = u_eye.w;
    vec2 q = P.xz * .09 - u_wind.xy * t * .11;
    float gust = textureLod(u_noise, q, 0.).r;
    float k = u_wind.z * (.35 + u_wind.w * smoothstep(.35, .75, gust));
    float beat = sin(t * 1.7 + i_p.x * 40. + P.y * .8) * .5 + .5;
    P.xz += u_wind.xy * sway * k * (.55 + beat * .6);
    vec3 f = a_pos * 23. + i_p.x * 17.;
    P += vec3(sin(t * 3.1 + f.x), sin(t * 2.7 + f.y) * .6, cos(t * 3.3 + f.z)) * sway * (.018 + .03 * k);
  }
  if (i_p.z > 0.) P.xz += vec2(sin(u_eye.w * 47.), cos(u_eye.w * 53.)) * i_p.z * clamp(a_pos.y, 0., 1.5);
#ifdef SHADOW
  v_pos = P;
  gl_Position = u_shadow * vec4(P, 1.);
#else
  // Cofactors: normals stay right under uneven scales.
  mat3 m = mat3(i_x.xyz, i_y.xyz, i_z.xyz);
  vec3 n = vec3(dot(cross(m[1], m[2]), a_nrm.xyz), dot(cross(m[2], m[0]), a_nrm.xyz), dot(cross(m[0], m[1]), a_nrm.xyz));
  v_nrm = normalize(n);
  v_pos = P;
  v_own = a_pos * vec3(length(i_x.xyz)) + i_p.x * 7.3;
  vec3 tint = a_mat.w > .75 ? i_b.rgb : a_mat.w > .25 ? i_a.rgb : vec3(1.);
  v_col = vec4(lin(a_col.rgb) * lin(tint), a_col.a);
  gl_Position = u_vp * vec4(P, 1.);
  // Told by where it stands, all of it at once: a branch over the unknown is still a branch.
  vec2 at = (vec2(i_x.w, i_z.w) + .5) * u_known.xy;
  v_mist = clamp(at, 0., 1.) == at ? smoothstep(.1, .8, textureLod(u_veil, at, 0.).r) : 0.;
#endif
  v_mat = a_mat;
  v_par = vec4(i_a.a, i_b.a, i_p.y, i_p.w);
}
`;

/** Where a wall was cut short, the years have made its edge ragged. */
const CRUMBLED = /* glsl */ `
float crumbled(vec3 P) { return u_deep.w * (texture(u_noise, P.xz * .7 + P.y * .13).r * .5 + texture(u_noise, P.xz * 3.1).b * .12); }
`;

export const SHADOW_FS = /* glsl */ `
${GLOBALS}
${CRUMBLED}
centroid in vec3 v_pos;
centroid in vec4 v_mat;
flat in vec4 v_par;
void main() {
  if (v_pos.y > v_par.z - crumbled(v_pos)) discard;
  if (v_par.x < .98 && fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.067, .0058)))) > v_par.x) discard;
}
`;

export const THING_FS = /* glsl */ `
${GLOBALS}
uniform float u_soft;
uniform float u_texel;
${LIGHT}
${MIST}
centroid in vec3 v_pos;
centroid in vec3 v_nrm;
centroid in vec4 v_col;
centroid in vec4 v_mat;
centroid in vec3 v_own;
flat in vec4 v_par;
flat in float v_mist;
layout(location=0) out vec4 o_col;
${CRUMBLED}
void main() {
  if (v_pos.y > v_par.z - crumbled(v_pos)) discard;
  if (v_par.x < .98 && grain(gl_FragCoord.xy + 5.) > v_par.x) discard;
  bool firm = v_par.w < 0.;
  if (u_peek.w > 0. && !firm) {
    // A roof or a tree between the eye and whoever it follows thins out around them.
    vec3 way = u_peek.xyz - u_eye.xyz;
    float far = length(way);
    way /= far;
    vec3 from = v_pos - u_eye.xyz;
    float along = dot(from, way);
    float off = length(from - way * along);
    float gone = u_peek.w * smoothstep(.4, .75, far - along) * (1. - smoothstep(.24, .58, off));
    if (grain(gl_FragCoord.xy + 11.) < gone) discard;
  }
  vec3 N = normalize(v_nrm);
  vec3 albedo = v_col.rgb;
  // Brush marks: nothing in this world is of one flat colour.
  vec3 w = abs(N) + .001;
  w /= w.x + w.y + w.z;
  float n = texture(u_noise, v_own.zy * .55).r * w.x + texture(u_noise, v_own.xz * .55).r * w.y + texture(u_noise, v_own.xy * .55).r * w.z;
  float fine = texture(u_noise, (v_own.xy + v_own.z) * 2.1).b;
  float leaf = clamp(v_mat.x * 8., 0., 1.);
  albedo *= mix(.78 + .36 * n + .08 * fine, 1., leaf * .7);
  float up = N.y + (n - .5) * .9;
  if (u_deep.w > 0. && !firm) {
    // Moss on what faces the sky, damp climbing the walls, and colours the sun has eaten.
    float years = u_deep.w * (1. - leaf) * min(1., v_mat.y);
    float patches = texture(u_noise, v_pos.xz * .42 + v_pos.y * .21).g;
    float moss = smoothstep(.36, .62, up * .5 + patches * .62) * years;
    albedo = mix(albedo, vec3(dot(albedo, vec3(.3, .55, .15))) * vec3(.96, .98, .9), years * .42);
    albedo = mix(albedo, mix(vec3(.07, .13, .03), vec3(.17, .25, .06), fine * .6 + n * .4), moss * .88);
  }
  float snow = smoothstep(.28, .62, up) * u_sky.w * v_mat.y * (firm ? -1. - v_par.w : v_par.w);
  albedo = mix(albedo, vec3(.88, .93, 1.), clamp(snow, 0., 1.));
  // Rain leaves everything a little darker.
  albedo *= 1. - u_gnd.w * .22;
  vec3 c = lit(albedo, N, v_pos, v_col.a, leaf * (1. - snow));
  int glow = int(v_mat.z * 3. + .5);
  float burning = 1. - u_shallow.w;
  if (glow == 1) {
    vec3 V = normalize(u_eye.xyz - v_pos);
    c += u_sky.rgb * .5 * (.2 + pow(1. - clamp(dot(N, V), 0., 1.), 2.)) * (1. - v_par.y * burning);
    c = mix(c, vec3(1., .52, .16) * (2.1 + .5 * n), v_par.y * burning);
  } else if (glow == 2) {
    c = mix(c, v_col.rgb * 4.2, burning);
  } else if (glow == 3) {
    c = mix(c, vec3(1., .56, .2) * 4.5, smoothstep(.15, .6, u_sunCol.w) * burning);
  }
  // Trees come out of the mist as shapes first.
  if (v_mist > 0.) c = mix(c, cloudy(.35 + N.y * .4, u_sun.y * .62, .95), v_mist);
  o_col = vec4(haze(c, v_pos), 1.);
}
`;

// -------------------------------------------------------------- ground

export const GROUND_VS = /* glsl */ `
${GLOBALS}
layout(location=0) in vec3 a_pos;
layout(location=1) in vec4 a_nrm;
out vec3 v_pos;
out vec3 v_nrm;
void main() {
  v_pos = a_pos;
  v_nrm = a_nrm.xyz;
  gl_Position = u_vp * vec4(a_pos, 1.);
}
`;

/** For what is solid whatever the height: only its depth counts. */
export const PLAIN_SHADOW_FS = /* glsl */ `void main() {}`;

export const GROUND_FS = /* glsl */ `
${GLOBALS}
uniform float u_soft;
uniform float u_texel;
${LIGHT}
${MIST}
${GROUND}
uniform sampler2D u_cobble;  // how far from a joint, a tone per stone
in vec3 v_pos;
in vec3 v_nrm;
layout(location=0) out vec4 o_col;
void main() {
  vec2 p = v_pos.xz;
  vec3 N = normalize(v_nrm);
  vec4 shape = texture(u_shape, mapAt(p));
  vec4 ways = texture(u_ways, mapAt(p));
  float n1 = texture(u_noise, p * .31).r;
  float n2 = texture(u_noise, p * 1.7).b;
  float n3 = texture(u_noise, p * .9 + .5).g;
  float drift = texture(u_noise, p * .09 + .2).g;
  float sandy = smoothstep(.4, .6, shape.g + (n1 - .5) * .42 + (drift - .5) * .4 + (n2 - .5) * .16);

  vec3 grass = meadow(p);
  // Woods keep a darker floor, strewn with what falls from the trees.
  grass = mix(grass, grass * vec3(.72, .78, .62), smoothstep(.1, .9, shape.a) * .8);
  vec3 sand = u_sand.rgb * (.86 + .2 * n1 + .1 * n2);
  // Ripples the last tide left.
  float ripple = sin(shape.r * 26. + n1 * 9.) * .5 + .5;
  sand *= 1. - .05 * ripple * smoothstep(.9, .2, shape.r);
  vec3 c = mix(grass, sand, sandy);
  float bump = 0.;

  // A worn patch around doors and fires.
  float wear = smoothstep(.35, .75, ways.g + (n1 - .5) * .5) * .75 * (1. - u_deep.w * .8);
  vec3 earth = u_earth.rgb * (.84 + .26 * n3 + .08 * n2);
  c = mix(c, mix(earth, c, .35), wear * (1. - sandy));

  // Streets: trodden earth with a ragged edge, then paving.
  float street = ways.r;
  float paved = u_sand.w;
  // Nobody walks here any more: the meadow closes over it, and only islands of it are left.
  float ragged = street + (n3 - .5) * mix(.34, .1, paved) + (n2 - .5) * .1 - u_deep.w * (.16 + smoothstep(.3, .7, n1 * .6 + n2 * .4) * .55);
  float way = smoothstep(.44, .56, ragged);
  if (way > 0. || street > .3) {
    vec4 stone = texture(u_cobble, p * .5);
    vec3 dirt = earth * (1.02 + .12 * n1);
    dirt = mix(dirt, dirt * 1.22, smoothstep(.72, .9, n2) * .6);
    float joint = smoothstep(.05, .2, stone.r);
    vec3 slab = mix(vec3(.2, .165, .125), mix(vec3(.36, .33, .285), vec3(.5, .46, .4), stone.g), joint);
    slab *= .86 + .22 * n1;
    // Moss in the joints, near the edges.
    slab = mix(slab, grass * .7, (1. - joint) * smoothstep(.75, .5, street) * .8);
    c = mix(c, mix(dirt, slab, paved), way);
    // A dark lip where the ground gives way to the street.
    c *= 1. - .22 * smoothstep(.36, .47, ragged) * smoothstep(.6, .5, ragged);
    bump = way * paved;
    if (bump > 0.) {
      vec2 e = vec2(1. / 256., 0.);
      float hx = smoothstep(.0, .3, texture(u_cobble, p * .5 + e.xy).r) - smoothstep(.0, .3, texture(u_cobble, p * .5 - e.xy).r);
      float hz = smoothstep(.0, .3, texture(u_cobble, p * .5 + e.yx).r) - smoothstep(.0, .3, texture(u_cobble, p * .5 - e.yx).r);
      N = normalize(N - vec3(hx, 0., hz) * .5 * bump);
    }
  }

  // The shore: wet sand, then the bed of the sea.
  float wet = smoothstep(.55, .02, shape.r + (n1 - .5) * .12);
  c *= mix(vec3(1.), vec3(.68, .64, .6), wet * smoothstep(-.3, .1, shape.r));
  if (v_pos.y < 0.) {
    float deep = clamp(-v_pos.y, 0., 1.);
    c = mix(c, u_sand.rgb, .6) * mix(vec3(.82, .92, .86), vec3(.3, .66, .66), smoothstep(.02, .4, deep));
    vec2 q = p * .42;
    float t = u_eye.w * .045;
    float caustic = min(texture(u_noise, q + vec2(t, t * .7)).a, texture(u_noise, q * 1.13 - vec2(t * .8, t)).a);
    c *= 1. + pow(1. - caustic, 6.) * 1.1 * (1. - deep) * (1. - u_season.w);
  }

  // Snow lies thick on the meadow, thin where people walk and where the sea reaches.
  float snowline = u_sky.w * 1.7 - (1. - n1) * .55 - way * (.62 - paved * .1) - wear * .25;
  float snow = smoothstep(.2, .55, snowline) * smoothstep(-.02, .3, shape.r + (n1 - .5) * .3) * smoothstep(.3, .8, N.y);
  vec3 white = mix(vec3(.72, .81, .95), vec3(.94, .97, 1.), smoothstep(.25, .75, n1 * .6 + n3 * .4));
  c = mix(c, white, snow);
  c *= 1. - u_gnd.w * .25 * (1. - snow);

  float ao = mix(1., .82, smoothstep(.2, 1., shape.a) * (1. - snow));
  vec3 lightly = lit(c, N, v_pos, ao, 0.);
  // Snow and wet stones glint.
  vec3 V = normalize(u_eye.xyz - v_pos);
  vec3 H = normalize(V + u_sun.xyz);
  float glint = snow * step(.93, texture(u_noise, p * 5.3).b) * pow(clamp(dot(N, H), 0., 1.), 24.) * 3.;
  glint += (u_gnd.w * .5 + wet * .25) * (1. - snow) * pow(clamp(dot(N, H), 0., 1.), 60.) * 1.5;
  lightly += u_sunCol.rgb * glint;
  o_col = vec4(misted(haze(lightly, v_pos), v_pos), 1.);
}
`;

// --------------------------------------------------------------- grass

export const GRASS_VS = /* glsl */ `
${GLOBALS}
${GROUND}
uniform sampler2D u_veil;
uniform vec4 u_known;
layout(location=0) in vec3 a_pos;    // across, up, blade
layout(location=1) in vec4 i_at;     // x, height, z, seed
centroid out vec3 v_pos;
centroid out vec3 v_col;
centroid out float v_up;
void main() {
  float s = i_at.w;
  float tall = u_tune.y * (.55 + .75 * fract(s * 7.31));
  // Under the snow only a few dry blades still show, and none from high up, where they would be specks.
  tall *= 1. - u_sky.w * (fract(s * 17.3) < .955 ? 1. : 1. - .55 * smoothstep(1.5, 2.2, u_look.w));
  float a = s * 6.2831853 * 13. + a_pos.z * 2.1;
  vec2 dir = vec2(cos(a), sin(a));
  vec2 foot = i_at.xz + vec2(cos(a * 1.7), sin(a * 2.3)) * .11 * a_pos.z * .4;
  float up = a_pos.y;
  // Nothing grows through the clouds.
  tall *= 1. - smoothstep(.08, .45, textureLod(u_veil, (foot + .5) * u_known.xy, 0.).r);
  float t = u_eye.w;
  float gust = textureLod(u_noise, foot * .09 - u_wind.xy * t * .11, 0.).r;
  float k = u_wind.z * (.3 + u_wind.w * smoothstep(.35, .75, gust));
  vec2 bend = dir * .35 + u_wind.xy * k * 1.5 + vec2(sin(t * 2.3 + s * 50.), cos(t * 1.9 + s * 70.)) * .08;
  vec3 P = vec3(foot.x, i_at.y, foot.y);
  P.xz += vec2(-dir.y, dir.x) * a_pos.x * .032 * (1. + (1. - u_tune.y));
  P += vec3(bend.x * up * up, up * (1. - .15 * dot(bend, bend)), bend.y * up * up) * tall * .3;
  vec4 shape = textureLod(u_shape, mapAt(foot), 0.);
  vec3 base = meadow(foot);
  base = mix(base, base * vec3(.72, .78, .62), smoothstep(.1, .9, shape.a) * .8);
  // The tip catches the light; now and then a blade has dried.
  vec3 tip = base * 1.42 + vec3(.012, .016, .0);
  tip = mix(tip, u_grassC.rgb * 1.35, step(.8, fract(s * 31.7)) * .7);
  v_col = mix(base * .96, tip, up);
  v_col = mix(v_col, vec3(.86, .92, 1.), u_sky.w * smoothstep(.2, .9, up) * .8);
  v_pos = P;
  v_up = up;
  gl_Position = u_vp * vec4(P, 1.);
}
`;

export const GRASS_FS = /* glsl */ `
${GLOBALS}
uniform float u_soft;
uniform float u_texel;
${LIGHT}
centroid in vec3 v_pos;
centroid in vec3 v_col;
centroid in float v_up;
layout(location=0) out vec4 o_col;
void main() {
  vec3 c = lit(v_col * (1. - u_gnd.w * .2), vec3(0., 1., 0.), v_pos, mix(.86, 1., v_up), .25);
  o_col = vec4(haze(c, v_pos), 1.);
}
`;

// --------------------------------------------------------------- water

export const WATER_VS = /* glsl */ `
${GLOBALS}
layout(location=0) in vec2 a_pos;
out vec3 v_pos;
void main() {
  v_pos = vec3(a_pos.x, 0., a_pos.y);
  gl_Position = u_vp * vec4(v_pos, 1.);
}
`;

export const WATER_FS = /* glsl */ `
${GLOBALS}
uniform float u_soft;
uniform float u_texel;
${LIGHT}
${MIST}
${GROUND}
in vec3 v_pos;
layout(location=0) out vec4 o_col;
void main() {
  vec2 p = v_pos.xz;
  vec2 uv = mapAt(p);
  vec2 edge = max(abs(uv - .5) - .5, 0.) / u_area.y;
  float coast = texture(u_shape, uv).r - length(edge);
  float t = u_eye.w;
  float n1 = texture(u_noise, p * .11 + vec2(t * .008, t * .005)).r;
  float n2 = texture(u_noise, p * .27 - vec2(t * .013, -t * .009)).g;
  float swash = sin(t * .55 + n1 * 5.) * .09;
  float d = -coast + swash - .06;            // tiles out at sea
  if (d < 0.) discard;

  // Small waves: two sheets of the same noise sliding over one another.
  vec2 e = vec2(.012, 0.);
  vec2 qa = p * .19 + vec2(t * .017, t * .011);
  vec2 qb = p * .43 + vec2(-t * .021, t * .016);
  float h0 = texture(u_noise, qa).r + texture(u_noise, qb).g * .6;
  float hx = texture(u_noise, qa + e.xy).r + texture(u_noise, qb + e.xy).g * .6;
  float hz = texture(u_noise, qa + e.yx).r + texture(u_noise, qb + e.yx).g * .6;
  float calm = mix(1., .25, u_season.w);
  vec3 N = normalize(vec3((h0 - hx) * 2.4 * calm, 1., (h0 - hz) * 2.4 * calm));

  float deep = 1. - exp(-d * .62);
  float far = smoothstep(2.5, 11., d + (n1 - .5) * 3.);
  vec3 body = mix(u_shallow.rgb, u_deep.rgb, smoothstep(0., .95, deep));
  body = mix(body, u_deep.rgb * .72, far);
  // Broad lighter bands, as wind draws on water.
  body *= .93 + .18 * smoothstep(.45, .7, n1) * (1. - deep * .4);

  vec3 V = normalize(u_eye.xyz - v_pos);
  float sh = shadowAt(v_pos, vec3(0., 1., 0.)) * cloudAt(p);
  vec3 light = u_sunCol.rgb * sh * .62 + u_sky.rgb * .85;
  vec3 c = body * light;
  float fres = pow(1. - clamp(dot(N, V), 0., 1.), 4.);
  c = mix(c, u_sky.rgb * 1.25 + u_haze.rgb * .2, clamp(fres * 1.6 + .04, 0., .75));
  // Sun on the water: a scatter of sparks rather than one streak.
  vec3 H = normalize(V + u_sun.xyz);
  float spec = pow(clamp(dot(N, H), 0., 1.), 90.);
  float spark = step(.8, texture(u_noise, p * 1.9 + vec2(t * .05, -t * .03)).b) * pow(clamp(dot(N, H), 0., 1.), 22.);
  // From high up they would merge into snow: fewer, and fainter.
  float near = smoothstep(.5, 1.6, u_look.w);
  c += u_sunCol.rgb * sh * (spec * mix(.35, 1.1, near) + spark * mix(.1, .5, near)) * calm;
  c += lightsAt(v_pos, N) * (.35 + .5 * n2) * mix(vec3(1.), body * 2., .5);

  // Foam: a bright line that breathes at the shore, and two rings that come in and fade.
  float lace = texture(u_noise, p * .34 + vec2(t * .014, 0.)).a;
  float line = smoothstep(.13 + .06 * n2, .05, d);
  float wave = 0.;
  for (int k = 0; k < 2; k++) {
    float f = fract(t * .085 + float(k) * .5 + n1 * .25);
    float at = mix(1.55, .1, f);
    float band = smoothstep(.1, .0, abs(d - at)) * smoothstep(0., .25, f) * (1. - f * .35);
    wave = max(wave, band * smoothstep(.7, .34, lace));
  }
  float foam = clamp(line + wave * .85, 0., 1.) * mix(1., .35, u_season.w);
  c = mix(c, vec3(.95, .98, 1.) * (u_sunCol.rgb * sh * .55 + u_sky.rgb * .9 + lightsAt(v_pos, N) * .6), foam);

  // In winter the sea freezes along the shore, in plates.
  float ice = u_season.w * smoothstep(1.5, 1.1, d + (lace - .5) * .9 + (n1 - .5) * .9);
  if (ice > 0.) {
    float crack = smoothstep(.02, .09, abs(texture(u_noise, p * .23).a - .46));
    vec3 plate = mix(vec3(.55, .74, .84), vec3(.86, .94, .98), crack * (.6 + .4 * n2));
    vec3 cold = lit(plate, normalize(vec3(N.x * .15, 1., N.z * .15)), v_pos + vec3(0., .01, 0.), 1., 0.);
    cold += u_sunCol.rgb * sh * pow(clamp(dot(vec3(0., 1., 0.), H), 0., 1.), 40.) * .5;
    c = mix(c, cold, ice);
  }
  float a = clamp(mix(.3, 1., smoothstep(0., .62, deep)) + foam + ice + fres * .4, 0., 1.);
  a *= smoothstep(0., .035, d);
  a = max(a, mistAt(p) * step(0., d));
  c = misted(haze(c, v_pos), v_pos);
  o_col = vec4(c * a, a);
}
`;

// ------------------------------------------- the clouds of the unknown

/** Only their shadow is a solid: what the eye sees of them is made of soft tufts, see `FLUFF_VS`. */
export const CLOUD_VS = /* glsl */ `
${GLOBALS}
layout(location=0) in vec3 a_pos;
layout(location=4) in vec4 i_at;    // xyz, size
layout(location=5) in vec4 i_more;  // yaw, seed, how much of it is left, flatness
void main() {
  float c = cos(i_more.x), s = sin(i_more.x);
  vec3 q = vec3(a_pos.x * c + a_pos.z * s, a_pos.y * i_more.w, -a_pos.x * s + a_pos.z * c) * i_at.w * i_more.z;
  gl_Position = u_shadow * vec4(i_at.xyz + q, 1.);
}
`;

export const FLUFF_VS = /* glsl */ `
${GLOBALS}
layout(location=0) in vec2 a_pos;
layout(location=1) in vec4 i_at;    // xyz, size
layout(location=2) in vec4 i_more;  // turn, seed, how much of it has melted
uniform vec4 u_right;
uniform vec4 u_up;
out vec2 v_uv;
out vec3 v_pos;
flat out vec2 v_turn;
flat out vec2 v_own;                // seed, melted
void main() {
  float t = u_eye.w;
  float seed = i_more.y;
  // Every tuft breathes and turns a little, at its own pace.
  float size = i_at.w * (1. + .035 * sin(t * .45 + seed * 31.));
  float a = i_more.x + .1 * sin(t * .11 + seed * 17.);
  float c = cos(a), s = sin(a);
  vec3 P = i_at.xyz + vec3(sin(t * .12 + seed * 9.), 0., cos(t * .1 + seed * 7.)) * .1;
  P += u_right.xyz * a_pos.x * size + u_up.xyz * a_pos.y * size * .84;
  v_uv = vec2(a_pos.x * c - a_pos.y * s, a_pos.x * s + a_pos.y * c);
  v_turn = vec2(c, s);
  v_own = vec2(seed, i_more.z);
  v_pos = P;
  gl_Position = u_vp * vec4(P, 1.);
  // It bulges towards the eye: what stands within it does not show through its middle plane.
  vec4 front = u_vp * vec4(P + cross(u_right.xyz, u_up.xyz) * size * .42 * (1. - i_more.z), 1.);
  gl_Position.z = front.z / front.w * gl_Position.w;
}
`;

export const FLUFF_FS = /* glsl */ `
${GLOBALS}
uniform float u_soft;
uniform float u_texel;
${LIGHT}
${MIST}
${GROUND}
uniform sampler2D u_fluff;   // which way it faces, how thick it is, how open
uniform vec4 u_right;
uniform vec4 u_up;
in vec2 v_uv;
in vec3 v_pos;
flat in vec2 v_turn;
flat in vec2 v_own;
layout(location=0) out vec4 o_col;
void main() {
  float t = u_eye.w;
  float gone = v_own.y;
  float kind = floor(v_own.x * 3.999);
  vec2 cell = vec2(mod(kind, 2.), floor(kind * .5));
  vec4 tuft = texture(u_fluff, (cell + clamp(v_uv * .5 + .5, .008, .992)) * .5);
  if (tuft.b < .01) discard;
  // Finer billows than the sheet holds, and the wind working at the edges.
  vec2 drift = u_wind.xy * t * .012;
  float big = texture(u_noise, v_pos.xz * .19 + v_pos.y * .13 - drift).r;
  float fine = texture(u_noise, v_uv * .42 + v_own.x * 3.7 + drift * 1.6).g;
  float tiny = texture(u_noise, v_uv * 1.1 - v_own.x * 5.1 - drift * 2.).r;
  float thick = tuft.b + ((big - .5) * .3 + (fine - .5) * mix(.42, 1.1, gone) + (tiny - .5) * mix(.16, .5, gone)) * smoothstep(0., .3, tuft.b);
  // It melts from its edges and from wherever it was thin.
  float cut = mix(.14, .98, gone);
  float a = smoothstep(cut, cut + mix(.3, .62, gone), thick) * (1. - smoothstep(.5, 1., gone));
  // No line where it touches the ground.
  float over = v_pos.y - max(0., texture(u_shape, mapAt(v_pos.xz)).b);
  a *= smoothstep(.02, .62, over + (fine - .5) * .3);
  if (a < .006) discard;

  vec2 face = tuft.rg * 2. - 1.;
  face += (vec2(fine, tiny) - .5) * .7;
  // The tuft was turned, what it faces was not.
  face = vec2(face.x * v_turn.x + face.y * v_turn.y, -face.x * v_turn.y + face.y * v_turn.x);
  vec3 back = cross(u_right.xyz, u_up.xyz);
  vec3 N = normalize(u_right.xyz * face.x + u_up.xyz * face.y + back * sqrt(max(.05, 1. - dot(face, face))) + vec3(0., .28, 0.));
  float open = tuft.a;
  float up = smoothstep(0., 1.7, over + N.y * .3);
  float dif = clamp((dot(N, u_sun.xyz) + .12) / 1.12, 0., 1.);
  vec3 c = cloudy(N.y, dif * mix(.35, 1., open) * mix(.6, 1., up), mix(.5, 1., open) * mix(.7, 1., up));
  // Light comes through where they are thin, all the more when they stand against the sun.
  vec3 V = normalize(u_eye.xyz - v_pos);
  float thin = 1. - smoothstep(cut, cut + .7, thick);
  c += u_sunCol.rgb * thin * (.1 + .5 * pow(clamp(dot(-V, u_sun.xyz) * .5 + .5, 0., 1.), 3.)) * (1. - u_sunCol.w);
  c *= .94 + .12 * big;
  c += lightsAt(v_pos, N) * .4;
  o_col = vec4(haze(c, v_pos) * a, a);
}
`;

// --------------------------------------------- specks, smoke and flames

export const SPECK_VS = /* glsl */ `
${GLOBALS}
layout(location=0) in vec2 a_pos;
layout(location=1) in vec4 i_at;    // xyz, size
layout(location=2) in vec4 i_col;   // rgb, alpha
layout(location=3) in vec4 i_kind;  // kind, turn, stretch, life or seed
uniform vec4 u_right;
uniform vec4 u_up;
out vec2 v_uv;
out vec4 v_col;
out vec3 v_pos;
flat out float v_kind;
flat out float v_life;
void main() {
  float c = cos(i_kind.y), s = sin(i_kind.y);
  vec2 q = vec2(a_pos.x, a_pos.y * i_kind.z);
  q = vec2(q.x * c - q.y * s, q.x * s + q.y * c) * i_at.w;
  vec3 up = u_up.xyz;
  vec3 P;
  // Flames and smoke stand up in the world; rings lie on the ground; the rest faces the eye.
  if (i_kind.x > 6.5 && i_kind.x < 7.5) P = i_at.xyz + vec3(q.x, 0., q.y);
  else if (i_kind.x > 4.5 && i_kind.x < 5.5) P = i_at.xyz + u_right.xyz * q.x + vec3(0., 1., 0.) * q.y;
  else P = i_at.xyz + u_right.xyz * q.x + up * q.y;
  v_uv = a_pos;
  v_col = vec4(lin(i_col.rgb), i_col.a);
  v_kind = i_kind.x;
  v_life = i_kind.w;
  v_pos = P;
  gl_Position = u_vp * vec4(P, 1.);
}
`;

export const SPECK_FS = /* glsl */ `
${GLOBALS}
in vec2 v_uv;
in vec4 v_col;
in vec3 v_pos;
flat in float v_kind;
flat in float v_life;
layout(location=0) out vec4 o_col;
void main() {
  int kind = int(v_kind + .5);
  vec2 u = v_uv;
  float r = length(u);
  float a = 0.;
  vec3 c = v_col.rgb;
  vec3 light = u_sunCol.rgb * .55 + u_sky.rgb * .9;
  float add = 0.;
  if (kind == 0) {            // a puff of smoke
    float n = texture(u_noise, u * .23 + v_life * 3.1 + u_eye.w * .02).r;
    a = smoothstep(1., .1, r + (n - .5) * .9);
    c *= light * (.75 + .35 * (u.y * .5 + .5));
  } else if (kind == 1) {     // a flake, a seed
    a = smoothstep(1., .35, r);
    c *= light;
  } else if (kind == 2) {     // a petal, a leaf
    vec2 q = vec2(u.x, u.y * 1.9);
    a = smoothstep(1., .8, length(q) + .25 * u.x * u.x * step(0., u.x));
    c *= light * (.85 + .3 * u.x);
  } else if (kind == 3) {     // a spark
    a = pow(clamp(1. - r, 0., 1.), 2.);
    c *= 5.;
    add = 1.;
  } else if (kind == 4) {     // a drop of rain
    a = smoothstep(1., .2, abs(u.x)) * smoothstep(1., .3, abs(u.y));
    c *= light;
  } else if (kind == 5) {     // a tongue of fire
    float t = u_eye.w;
    float y = u.y * .5 + .5;
    float n = texture(u_noise, vec2(u.x * .16 + v_life, y * .2 - t * .55)).r;
    float m = texture(u_noise, vec2(u.x * .36 - v_life, y * .34 - t * .95)).g;
    float x = u.x + (n - .5) * 1.3 * y;
    float w = mix(.78, .02, pow(y, .85)) * smoothstep(-.02, .16, y);
    float body = smoothstep(w, w * .25, abs(x)) * smoothstep(1.05, .55, y + (m - .5) * .8);
    float heat = clamp(body * 1.5 - y * .75, 0., 1.);
    c = mix(vec3(1., .16, .02), vec3(1., .52, .08), smoothstep(.1, .5, heat));
    c = mix(c, vec3(1., .9, .5), smoothstep(.55, 1., heat));
    c *= 2.2 + 3. * heat;
    a = clamp(body * 1.25, 0., 1.);
    add = .55;
  } else if (kind == 6) {     // a halo
    a = pow(clamp(1. - r, 0., 1.), 2.4);
    add = 1.;
  } else if (kind == 7) {     // a ring on the ground
    a = smoothstep(.13, .05, abs(r - .8)) + smoothstep(.8, .1, r) * .22;
    c *= 1.6;
    add = .4;
  } else if (kind == 8) {     // a ripple
    a = smoothstep(.16, .0, abs(r - .82)) * .8;
    c *= light;
  } else if (kind == 9) {     // a rainbow, both feet on the ground
    float f = (r - .8) / .17;
    a = smoothstep(0., .22, f) * smoothstep(1., .78, f) * smoothstep(-.02, .3, u.y);
    c = clamp(abs(fract(vec3(.86, .53, .2) + (1. - f) * .78) * 6. - 3.) - 1., 0., 1.) * 1.25;
    add = .6;
  }
  a *= v_col.a;
  if (a < .004) discard;
  o_col = vec4(c * a, a * (1. - add));
}
`;

// -------------------------------------------------------------- lights

export const GLOW_VS = /* glsl */ `
layout(location=0) in vec2 a_pos;
layout(location=1) in vec4 i_at;    // x, z, radius
layout(location=2) in vec4 i_col;
uniform vec4 u_map;                 // corner, 1 / span
out vec2 v_uv;
out vec3 v_col;
void main() {
  v_uv = a_pos;
  v_col = i_col.rgb;
  vec2 p = (i_at.xy + a_pos * i_at.z - u_map.x) * u_map.y;
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}
`;
export const GLOW_FS = /* glsl */ `
in vec2 v_uv;
in vec3 v_col;
layout(location=0) out vec4 o_col;
void main() {
  float d = clamp(1. - dot(v_uv, v_uv), 0., 1.);
  o_col = vec4(v_col * d * d * (.35 + .65 * d), 1.);
}
`;

// -------------------------------------------------------- after the scene

export const SCREEN_VS = /* glsl */ `
layout(location=0) in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * .5 + .5;
  gl_Position = vec4(a_pos, 0., 1.);
}
`;

/** Creases and contacts, read from the depth of the picture itself. */
export const AO_FS = /* glsl */ `
uniform sampler2D u_depth;
uniform mat4 u_inv;
uniform vec4 u_size;      // 1/w, 1/h, radius in tiles, pixels per tile
in vec2 v_uv;
layout(location=0) out vec4 o_col;
vec3 at(vec2 uv) {
  vec4 p = u_inv * vec4(vec3(uv, texture(u_depth, uv).r) * 2. - 1., 1.);
  return p.xyz / p.w;
}
void main() {
  vec3 P = at(v_uv);
  vec2 e = u_size.xy;
  vec3 r = at(v_uv + vec2(e.x, 0.)) - P, l = P - at(v_uv - vec2(e.x, 0.));
  vec3 u = at(v_uv + vec2(0., e.y)) - P, d = P - at(v_uv - vec2(0., e.y));
  vec3 dx = dot(r, r) < dot(l, l) ? r : l;
  vec3 dy = dot(u, u) < dot(d, d) ? u : d;
  vec3 N = normalize(cross(dx, dy));
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  float reach = u_size.z;
  float px = clamp(reach * u_size.w, 3., 70.);
  float sum = 0.;
  const int COUNT = 14;
  for (int i = 0; i < COUNT; i++) {
    float f = (float(i) + .6) / float(COUNT);
    float a = turn + float(i) * 2.39996;
    vec3 v = at(v_uv + vec2(cos(a), sin(a)) * f * px * e) - P;
    float dd = dot(v, v);
    sum += max(0., dot(v, N) / sqrt(dd + 1e-5) - .12) * smoothstep(reach * reach * 2.2, reach * reach * .1, dd);
  }
  o_col = vec4(vec3(clamp(1. - 1.75 * sum / float(COUNT), 0., 1.)), 1.);
}
`;

export const AO_BLUR_FS = /* glsl */ `
uniform sampler2D u_src;
uniform sampler2D u_depth;
uniform vec4 u_size;      // step, near, far
in vec2 v_uv;
layout(location=0) out vec4 o_col;
float z(vec2 uv) { return u_size.z * u_size.w / (u_size.w - texture(u_depth, uv).r * (u_size.w - u_size.z)); }
void main() {
  float mid = z(v_uv);
  float sum = 0., all = 0.;
  for (int i = -3; i <= 3; i++) {
    vec2 q = v_uv + u_size.xy * float(i);
    float w = exp(-float(i * i) * .14) * exp(-abs(z(q) - mid) * 5.);
    sum += texture(u_src, q).r * w;
    all += w;
  }
  o_col = vec4(vec3(sum / all), 1.);
}
`;

export const DOWN_FS = /* glsl */ `
uniform sampler2D u_src;
uniform vec4 u_size;     // texel, first step?
in vec2 v_uv;
layout(location=0) out vec4 o_col;
vec3 s(float x, float y) { return min(texture(u_src, v_uv + vec2(x, y) * u_size.xy).rgb, vec3(24.)); }
float calm(vec3 c) { return u_size.z > .5 ? 1. / (1. + max(c.r, max(c.g, c.b))) : 1.; }
void main() {
  vec3 a = s(-1., -1.), b = s(1., -1.), c = s(-1., 1.), d = s(1., 1.);
  vec3 e = s(-2., -2.), f = s(0., -2.), g = s(2., -2.), h = s(-2., 0.), i = s(0., 0.), j = s(2., 0.), k = s(-2., 2.), l = s(0., 2.), m = s(2., 2.);
  vec3 g0 = (a + b + c + d) * .25, g1 = (e + f + h + i) * .25, g2 = (f + g + i + j) * .25, g3 = (h + i + k + l) * .25, g4 = (i + j + l + m) * .25;
  float w0 = .5 * calm(g0), w1 = .125 * calm(g1), w2 = .125 * calm(g2), w3 = .125 * calm(g3), w4 = .125 * calm(g4);
  o_col = vec4((g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4), 1.);
}
`;

export const UP_FS = /* glsl */ `
uniform sampler2D u_src;
uniform vec4 u_size;     // texel, share
in vec2 v_uv;
layout(location=0) out vec4 o_col;
vec3 s(float x, float y) { return texture(u_src, v_uv + vec2(x, y) * u_size.xy).rgb; }
void main() {
  vec3 c = s(0., 0.) * 4. + (s(-1., 0.) + s(1., 0.) + s(0., -1.) + s(0., 1.)) * 2. + s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.);
  o_col = vec4(c / 16., u_size.z);
}
`;

/** The last touch: contact shadows, soft edges of the diorama, glow, exposure and colour. */
export const GRADE_FS = /* glsl */ `
uniform sampler2D u_src;
uniform sampler2D u_near;    // half-size blur
uniform sampler2D u_soft2;   // quarter-size blur
uniform sampler2D u_glow;
uniform sampler2D u_ao;
uniform vec4 u_tint;         // shadows' colour, exposure
uniform vec4 u_warm;         // lights' colour, saturation
uniform vec4 u_lens;         // tilt-shift, middle, ambient occlusion, vignette
uniform vec4 u_wash;         // a veil over everything
uniform float u_bloom;
uniform float u_time;
in vec2 v_uv;
layout(location=0) out vec4 o_col;

/** Khronos PBR Neutral: keeps the hues of the palette, only folds the highlights. */
vec3 fold(vec3 c) {
  float x = min(c.r, min(c.g, c.b));
  float off = x < .08 ? x - 6.25 * x * x : .04;
  c -= off;
  float peak = max(c.r, max(c.g, c.b));
  const float start = .76;
  if (peak < start) return c;
  float d = 1. - start;
  float now = 1. - d * d / (peak + d - start);
  c *= now / peak;
  float g = 1. - 1. / (.15 * (peak - now) + 1.);
  return mix(c, vec3(now), g);
}
void main() {
  vec3 c = texture(u_src, v_uv).rgb;
  float y = abs(v_uv.y - u_lens.y);
  float blur = u_lens.x * smoothstep(.2, .62, y);
  if (blur > .001) {
    vec3 a = texture(u_near, v_uv).rgb;
    vec3 b = texture(u_soft2, v_uv).rgb;
    c = blur < .5 ? mix(c, a, blur * 2.) : mix(a, b, blur * 2. - 1.);
  }
  float ao = mix(1., texture(u_ao, v_uv).r, u_lens.z);
  c *= mix(vec3(.3, .26, .4), vec3(1.), ao);
  vec3 glow = texture(u_glow, v_uv).rgb * u_bloom;
  c = mix(c, glow, .07 * u_bloom) + max(glow - .9, 0.) * .16;
  c = mix(c, u_wash.rgb, u_wash.a);
  c *= u_tint.a;
  float l = dot(c, vec3(.2126, .7152, .0722));
  c *= mix(u_tint.rgb, u_warm.rgb, smoothstep(.0, .7, l));
  c = max(vec3(0.), mix(vec3(l), c, u_warm.a));
  c = fold(c);
  vec2 q = (v_uv - .5) * vec2(1.05, 1.);
  c *= 1. - u_lens.w * smoothstep(.28, .85, dot(q, q) * 1.7);
  c = mix(12.92 * c, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
  float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(u_time) * 61., vec2(.06711056, .00583715))));
  o_col = vec4(c + (g - .5) / 200., 1.);
}
`;
