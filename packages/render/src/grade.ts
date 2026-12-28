import * as THREE from "three";

/**
 * Shared NaN-safe HDR bloom high-pass filter.
 * Clamps corrupt half-float infinities/NaNs to black so bloom never whites out the frame.
 */
export function nanSafeBloomHighPass(brightest = 64, broken = 1000): string {
  return /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float luminosityThreshold;
  uniform float smoothWidth;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    c = all(lessThan(abs(c), vec3(${broken.toFixed(1)}))) ? clamp(c, 0.0, ${brightest.toFixed(1)}) : vec3(0.0);
    float a = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, luminance(c));
    gl_FragColor = vec4(c * a, a);
  }`;
}

/**
 * Shared GLSL filmic grading helpers:
 * - Subtle local micro-contrast clarity (unsharp mask on luminance, guarded against haloing)
 * - Cinematic shadow/highlight split-toning & smooth shoulder roll-off
 * - Triangular-PDF dithering to eliminate 8-bit sky/atmosphere banding
 */
export const CINEMATIC_GRADE_GLSL = /* glsl */ `
vec3 applyClarity(sampler2D tex, vec2 uv, vec3 col, vec2 texel, float amount) {
  if (amount <= 0.001) return col;
  vec3 blur =
    texture2D(tex, uv + vec2(texel.x, texel.y)).rgb +
    texture2D(tex, uv + vec2(-texel.x, texel.y)).rgb +
    texture2D(tex, uv + vec2(texel.x, -texel.y)).rgb +
    texture2D(tex, uv + vec2(-texel.x, -texel.y)).rgb;
  blur *= 0.25;
  vec3 detail = clamp(col - blur, vec3(-0.14), vec3(0.14));
  // Protect deep shadows and near-white highlights from sharpening artifacts.
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float mask = smoothstep(0.03, 0.18, l) * (1.0 - smoothstep(0.76, 0.96, l));
  return max(vec3(0.0), col + detail * amount * mask);
}

vec3 cinematicToneBalance(vec3 col, float sat, float contrast, vec3 shadowTint, vec3 highlightTint, float sCurve) {
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  // Vibrance-aware saturation: boosts muted midtones gently without clipping already vivid hues.
  float cMax = max(col.r, max(col.g, col.b));
  float cMin = min(col.r, min(col.g, col.b));
  float chroma = cMax - cMin;
  float effSat = mix(sat, 1.0 + (sat - 1.0) * 0.45, smoothstep(0.35, 0.85, chroma));
  col = mix(vec3(l), col, effSat);
  // Subtle cool-shadow / warm-highlight filmic split toning.
  col += mix(shadowTint, highlightTint, smoothstep(0.08, 0.82, l));
  // Gentle S-curve for production depth and rich blacks without crushing detail.
  vec3 sc = col * col * (3.0 - 2.0 * clamp(col, 0.0, 1.0));
  col = mix(col, sc, sCurve);
  col = max(vec3(0.0), (col - 0.44) * contrast + 0.44);
  return col;
}
`;

const SHADOW_MAT_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SHADOW_MAT_FRAG = /* glsl */ `
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float r2 = dot(d, d);
  if (r2 >= 1.0) discard;
  float core = exp(-r2 * 3.4) * 0.82;
  float soft = pow(max(1.0 - r2, 0.0), 1.8) * 0.35;
  float a = clamp((core + soft) * uOpacity, 0.0, 0.85);
  gl_FragColor = vec4(0.02, 0.025, 0.035, a);
}`;

/**
 * Reusable soft elliptical ground-contact shadow material.
 * Anchors characters, creatures, robots, and vehicles visually to terrain even under soft/grazing light.
 */
export function createContactShadowMaterial(opacity = 0.52): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: opacity } },
    vertexShader: SHADOW_MAT_VERT,
    fragmentShader: SHADOW_MAT_FRAG,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/**
 * Creates a unit XZ-plane contact shadow mesh (`rx` x `rz` radius in metres) sitting just above y=0.
 */
export function createContactShadowMesh(
  geo: THREE.PlaneGeometry,
  mat: THREE.ShaderMaterial,
  rx: number,
  rz = rx,
  y = 0.028,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(rx * 2, 1, rz * 2);
  m.position.y = y;
  m.renderOrder = 2;
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}

/**
 * Refcounted owner for a shared contact-shadow plane + material.
 * Call `retain()` once per live mesh that uses the pair, and `release()` from that mesh's dispose path.
 * GPU resources are freed only when the last retainer lets go, so simultaneous rigs stay safe.
 */
export class SharedContactShadow {
  private geo: THREE.PlaneGeometry | null = null;
  private mat: THREE.ShaderMaterial | null = null;
  private refs = 0;

  readonly opacity: number;

  constructor(opacity: number) {
    this.opacity = opacity;
  }

  get refCount(): number {
    return this.refs;
  }

  retain(): { geo: THREE.PlaneGeometry; mat: THREE.ShaderMaterial } {
    if (!this.geo) {
      this.geo = new THREE.PlaneGeometry(1, 1);
      this.geo.rotateX(-Math.PI / 2);
    }
    if (!this.mat) this.mat = createContactShadowMaterial(this.opacity);
    this.refs++;
    return { geo: this.geo, mat: this.mat };
  }

  release(): void {
    if (this.refs <= 0) return;
    this.refs--;
    if (this.refs > 0) return;
    this.geo?.dispose();
    this.mat?.dispose();
    this.geo = null;
    this.mat = null;
  }
}
