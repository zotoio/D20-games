/** Shader text shared by every material. Each block needs the ones above it. */

export const NOISE = /* glsl */ `
float hash1(float n) { return fract(sin(n) * 43758.5453); }
float hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hash3(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm2(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }`;

/** The uniforms in kit.ts, and what each palette colour is called. */
export const SHARED = /* glsl */ `
uniform float uTime, uPulse, uBass, uMid, uHigh, uReact, uHaze, uSpace;
uniform vec2 uView;
uniform vec4 uTear;
uniform float uBands[16];
uniform vec3 uPal[10];
uniform vec3 uSun;
#define ZENITH uPal[0]
#define HORIZON uPal[1]
#define SUNLIGHT uPal[2]
#define GROUND uPal[3]
#define STRATA uPal[4]
#define CONTOUR uPal[5]
#define RAIL uPal[6]
#define ACCENT uPal[7]
#define FLORA uPal[8]
#define WATER uPal[9]
float bandAt(float i) { return uBands[int(clamp(i, 0., 15.))]; }
/** Signed distance from the rift aperture edge on screen: negative inside the rift, positive on the circuit. */
float tearEdge(vec2 uv) {
  vec2 p = (uv - uTear.xy) * vec2(uView.x / max(uView.y, 1.), 1.);
  float a = atan(p.y, abs(p.x) + abs(p.y) > 1e-6 ? p.x : 1.);
  float wob = (sin(a * 6. + uTime * 2.4) * .022 + cos(a * 11. - uTime * 1.9) * .014) * smoothstep(0., .18, uTear.z) * (1. - smoothstep(1.35, 1.85, uTear.z));
  return length(p) + wob - uTear.z;
}
/** Light through a thin film, about 0 to 1 a channel. cosine is the angle to the surface, thick is in nanometres. */
vec3 film(float cosine, float thick) {
  float inside = sqrt(1. - (1. - cosine * cosine) / 1.77);
  return .5 + .5 * cos(6.28318 * 2. * 1.33 * thick * inside / vec3(650., 532., 450.));
}
/** The colours of a prism, red at 0 and violet at 1, black outside. */
vec3 spectrum(float t) {
  vec3 x = (vec3(t) - vec3(.18, .47, .78)) * vec3(3.4, 3.6, 3.6);
  vec3 c = max(vec3(0.), 1. - x * x);
  c.r += .35 * max(0., 1. - pow((t - .95) * 6., 2.));
  return c * step(0., t) * step(t, 1.);
}`;

/** The sky as a function of direction. The dome, the water, the haze and the reflections all look at the same one. */
export const SKY = /* glsl */ `
vec3 skyBase(vec3 d) {
  float up = mix(max(d.y, 0.), abs(d.y) * .8 + .04, uSpace);
  float mu = dot(d, uSun);
  // How much air the ray goes through, from one straight up to many along the ground.
  float air = 1. / (up + .13 * exp(-up * 6.) + .06);
  float thin = exp(-.17 * air);
  float rayleigh = .75 * (1. + mu * mu);
  vec3 c = mix(HORIZON, ZENITH, pow(max(1e-4, thin / .85), 1.35));
  c *= mix(1., rayleigh, .35);
  // Mie: haze throws light forwards, round the sun.
  float g = .78;
  float mie = (1. - g * g) / pow(max(1e-4, 1. + g * g - 2. * g * mu), 1.5) * .055;
  c += SUNLIGHT * mie * mix(clamp(air * .28, .3, 1.5), .55, uSpace);
  return max(c, 0.);
}`;

export const HAZE = /* glsl */ `
vec3 hazed(vec3 c, vec3 dir, float dist) {
  float k = 1. - exp(-pow(max(0., dist * uHaze), 1.5));
  return mix(c, skyBase(dir), k);
}`;
