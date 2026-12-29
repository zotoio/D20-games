import * as THREE from "three";

/** What the shaders know about the place: the sun, the ball of rock and its air. Shared, so one write reaches everything. */
export const shared = {
  uTime: { value: 0 },
  /** Towards the star. */
  uSun: { value: new THREE.Vector3(1, 0, 0) },
  uSunColor: { value: new THREE.Color(1, 0.94, 0.84) },
  /** Radius of the world, or 0 where there is none. */
  uR: { value: 0 },
  /** Light scattered out of a metre of air at the ground, and the same for haze. */
  uAirS: { value: new THREE.Vector3() },
  uAirM: { value: new THREE.Vector3() },
  /** Height over which the air thins to a third. */
  uAirH: { value: 1000 },
  /** Extra fog hugging the ground, per metre, and its thickness. */
  uHaze: { value: new THREE.Vector2(0, 200) },
  /** Raymarch step budget for atmospheric scattering (14 desktop, 7 mobile/low). */
  uAirSteps: { value: 14 },
};

export const AIR_UNIFORMS = /* glsl */ `
uniform float uTime; uniform vec3 uSun; uniform vec3 uSunColor; uniform float uR; uniform vec3 uAirS; uniform vec3 uAirM; uniform float uAirH; uniform vec2 uHaze; uniform float uAirSteps;`;

/**
 * Single scattering by marching the view ray. Good from orbit, from a cockpit and from the ground, because it only ever
 * asks how dense the air is and how much sun reaches it.
 */
export const AIR = /* glsl */ `
float airTop() { return uAirH * 7.0; }
/** Share of direct sun left at height h where the sun stands at cosine c. */
vec3 sunThrough(float h, float c) {
  float r = uR + max(h, 0.0);
  float dip = -sqrt(max(0.0, 1.0 - (uR / r) * (uR / r)));
  float lit = smoothstep(dip - 0.05, dip + 0.07, c);
  float edge = sqrt(uAirH / max(uR, 1.0)) * 0.8;
  float path = uAirH * exp(-max(h, 0.0) / uAirH) / (max(c - dip * 0.6, 0.0) + edge);
  vec3 k = uAirS + uAirM * 0.4;
  // Held near grey: dusk under yellow air would otherwise turn a pure blue.
  return exp(-mix(vec3(dot(k, vec3(0.333))), k, 0.55) * path) * lit;
}
/** Adds the air between ro and ro + rd * tmax. Returns light scattered in; 'through' is what survives from behind. */
vec3 airlight(vec3 ro, vec3 rd, float tmax, int steps, out vec3 through) {
  through = vec3(1.0);
  if (uR <= 0.0) return vec3(0.0);
  float top = uR + airTop();
  float b = dot(ro, rd);
  float c = dot(ro, ro) - top * top;
  float q = b * b - c;
  if (q <= 0.0) return vec3(0.0);
  q = sqrt(q);
  float t0 = max(0.0, -b - q);
  float t1 = min(tmax, -b + q);
  if (t1 <= t0) return vec3(0.0);
  float n = float(steps);
  float mu = dot(rd, uSun);
  float ray = 0.75 * (1.0 + mu * mu);
  // Dual-lobe Henyey-Greenstein Mie phase: gentle sky aureole plus capped forward solar corona
  // so dusty skies stay vivid without blowing out an entire quadrant to white.
  float g1 = 0.66;
  float g2 = 0.90;
  float hg1 = (1.0 - g1 * g1) / pow(max(1.0 + g1 * g1 - 2.0 * g1 * mu, 0.002), 1.5);
  float hg2 = (1.0 - g2 * g2) / pow(max(1.0 + g2 * g2 - 2.0 * g2 * mu, 0.004), 1.5);
  float mie = min(0.24 * hg1 + 0.045 * hg2, 3.8) + 0.28;
  vec3 sum = vec3(0.0);
  float prev = t0;
  for (int i = 1; i <= 16; i++) {
    if (i > steps) break;
    // Steps bunch up near the eye, where the air is seen in detail.
    float f = float(i) / n;
    float t = t0 + (t1 - t0) * f * f * (t0 > 0.0 ? 1.0 / max(f, 0.001) : 1.0);
    float ds = t - prev;
    vec3 p = ro + rd * (prev + ds * 0.5);
    prev = t;
    float r = length(p);
    float h = r - uR;
    float d = exp(-max(h, 0.0) / uAirH);
    float fog = uHaze.x * exp(-max(h, 0.0) / uHaze.y);
    vec3 s = uAirS * d * ray + (uAirM * d + fog * normalize(uAirM + uAirS + 1e-7)) * mie;
    vec3 k = exp(-(uAirS * d + uAirM * d + fog) * ds);
    vec3 sun = sunThrough(h, dot(p, uSun) / r);
    // Multi-scatter sky bounce keeps shadowed twilight air luminous instead of flat black.
    vec3 li = sun + 0.085 * smoothstep(-0.34, 0.24, dot(p, uSun) / r);
    sum += through * s * li * ds * 0.5 * (1.0 + k);
    through *= k;
  }
  // Luminous Rayleigh Fresnel atmospheric limb glow when viewing planets from orbit!
  float orbital = smoothstep(uAirH * 2.2, uAirH * 6.5, max(0.0, length(ro) - uR));
  float limbBoost = 1.0 + orbital * 0.58 * smoothstep(0.96, 0.15, dot(through, vec3(0.333)));
  return sum * uSunColor * 1.38 * limbBoost;
}`;

/** The sky itself: a shell around the air, laid over the stars. */
export function skyShell(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    uniforms: shared,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      ${AIR_UNIFORMS}
      varying vec3 vW;
      ${AIR}
      void main() {
        #include <logdepthbuf_fragment>
        vec3 through;
        vec3 l = airlight(cameraPosition, normalize(vW - cameraPosition), 1e9, int(uAirSteps), through);
        // A bright sky hides the stars behind it, as it does to an eye.
        float day = exp(-dot(l, vec3(0.3, 0.5, 0.2)) * 9.0);
        gl_FragColor = vec4(l, 1.0 - dot(through, vec3(0.3, 0.5, 0.2)) * day);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 40), mat);
  m.renderOrder = 5;
  m.frustumCulled = false;
  return m;
}

const s1 = new THREE.Color();
/** Points the shared uniforms at a world, or at nothing. */
export function setAir(world: { radius: number; density: number; scale: number; scatter: number; glow: number; haze: number } | null): void {
  shared.uR.value = world?.radius ?? 0;
  if (!world) return;
  const { density, scale } = world;
  // How much a straight look up loses. Thin air still shows as a band at the horizon.
  const tau = 0.03 + (0.6 * density) / (1 + 2.2 * density);
  s1.set(world.scatter);
  const top = Math.max(s1.r, s1.g, s1.b);
  shared.uAirS.value.set(s1.r / top, s1.g / top, s1.b / top).multiplyScalar(tau / scale);
  s1.set(world.glow);
  const t2 = Math.max(s1.r, s1.g, s1.b);
  shared.uAirM.value.set(s1.r / t2, s1.g / t2, s1.b / t2).multiplyScalar((tau * (0.11 + 0.26 * world.haze)) / scale);
  shared.uAirH.value = scale;
  shared.uHaze.value.set(world.haze / 2500, 135);
}

/** The same sum as `sunThrough` in the shader, for the light that falls on the player. */
export function sunAtHeight(h: number, c: number, out: THREE.Color): THREE.Color {
  const R = shared.uR.value;
  if (R === 0) return out.setRGB(1, 1, 1);
  const H = shared.uAirH.value;
  const r = R + Math.max(h, 0);
  const dip = -Math.sqrt(Math.max(0, 1 - (R / r) ** 2));
  const x = Math.min(1, Math.max(0, (c - dip + 0.05) / 0.12));
  const lit = x * x * (3 - 2 * x);
  const path = (H * Math.exp(-Math.max(h, 0) / H)) / (Math.max(c - dip * 0.6, 0) + Math.sqrt(H / R) * 0.8);
  const s = shared.uAirS.value;
  const m = shared.uAirM.value;
  const grey = (s.x + s.y + s.z + (m.x + m.y + m.z) * 0.4) / 3;
  const left = (k: number) => Math.exp(-(grey + (k - grey) * 0.55) * path) * lit;
  return out.setRGB(left(s.x + m.x * 0.4), left(s.y + m.y * 0.4), left(s.z + m.z * 0.4));
}
