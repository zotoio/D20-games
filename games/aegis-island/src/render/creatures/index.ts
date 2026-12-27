import * as THREE from "three";
import type { Pattern, Plan } from "../../content/species/index.ts";
import type { Genome } from "../../world/breeding.ts";
import { grow, type Carcass } from "./plans/index.ts";
import { patch, shared, type MaterialLibrary } from "../materials.ts";

const CAP = 24;
/** Built meshes kept ready. Past this, the ones unused for longest are thrown away. */
const KEEP = 48;
const PATTERNS: readonly Pattern[] = ["plain", "stripes", "spots", "bands", "saddle", "marbled"];
const GLOSS: Record<Plan, number> = { beast: 0.92, hopper: 0.42, strider: 0.72, crawler: 0.32, flyer: 0.7, fish: 0.16, serpent: 0.26, jelly: 0.12 };
/** Procedural micro-surface class: 0 = combed fur/hide, 1 = overlapping plumage/feathers, 2 = scales/wet skin, 3 = chitin/glossy shell. */
const COAT: Record<Plan, number> = { beast: 0, flyer: 1, strider: 1, fish: 2, serpent: 2, hopper: 2, crawler: 3, jelly: 3 };

const POSE = /* glsl */ `
attribute vec4 aHip; attribute vec4 aKnee; attribute vec4 aSway; attribute float aRole;
/* phase, stride, wing spread, head pitch */
attribute vec4 iAnim;
/* head turn, hit flash, own offset, glow */
attribute vec4 iMood;
uniform vec3 uNeck; uniform vec4 uWave;
vec3 turnX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
vec3 turnY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
vec3 turnZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z); }
void pose(inout vec3 p, inout vec3 n, float t) {
  float ph = (iAnim.x + aSway.x) * 6.28318;
  float st = iAnim.y;
  float air = iAnim.z;
  float side = aHip.x < 0.0 ? -1.0 : 1.0;
  if (aSway.w > 0.5 && aSway.w < 1.5) {
    float a = -aKnee.w * max(0.0, cos(ph)) * min(1.0, st * 1.4) * (1.0 - air);
    p = turnX(p - aKnee.xyz, a) + aKnee.xyz; n = turnX(n, a);
    a = mix(aHip.w * st * sin(ph), -1.25, air);
    p = turnX(p - aHip.xyz, a) + aHip.xyz; n = turnX(n, a);
  } else if (aSway.w > 1.5 && aSway.w < 2.5) {
    float a = side * aHip.w * st * sin(ph);
    float l = side * 0.3 * min(1.0, st * 1.5) * max(0.0, cos(ph));
    p = turnZ(turnY(p - aHip.xyz, a), l) + aHip.xyz; n = turnZ(turnY(n, a), l);
  } else if (aSway.w > 2.5 && aSway.w < 3.5) {
    float a = side * aKnee.w * (0.55 * sin(ph - 1.0) * st - 0.08) * air;
    p = turnZ(p - aKnee.xyz, a) + aKnee.xyz; n = turnZ(n, a);
    p -= aHip.xyz;
    p.x *= mix(0.62, 1.0, air);
    float f = 1.0 - air;
    p = turnX(p, 1.15 * f); n = turnX(n, 1.15 * f);
    p = turnY(p, -side * 1.38 * f); n = turnY(n, -side * 1.38 * f);
    a = side * (0.14 + 0.78 * sin(ph) * st) * air;
    p = turnZ(p, a) + aHip.xyz; n = turnZ(n, a);
  } else if (aSway.w > 3.5) {
    float k = sin(ph) * aHip.w;
    p.xz *= 1.0 + 0.16 * k * clamp(1.5 - p.y / max(aHip.y * 1.6, 0.01), 0.0, 1.0);
    p.y += aHip.y * 0.12 * k;
  }
  if (aSway.y > 0.001) {
    float a = iAnim.w * aSway.y;
    float y = iMood.x * aSway.y;
    p = turnY(turnX(p - uNeck, a), y) + uNeck; n = turnY(turnX(n, a), y);
  }
  if (aSway.z > 0.001) {
    float w = (iAnim.x * uWave.z + iMood.z) * 6.28318 + t * uWave.w - p.z * uWave.y;
    float amp = uWave.x * aSway.z * (0.45 + 0.55 * min(1.0, st + 0.2));
    if (aSway.w < 0.5 && uWave.w > 1.45 && uWave.w < 1.55) { w = iMood.z * 6.28318 + t * uWave.w + p.y * uWave.y; p.z += cos(w * 0.8) * amp; }
    p.x += sin(w) * amp;
    n.x += 0.0;
  }
  // Organic chest breathing, stride body bounce, and natural quadruped gait pitch/roll.
  if (aSway.w < 0.5) {
    float breath = sin(t * 2.1 + iMood.z * 19.0) * 0.024 * (1.0 - min(1.0, aSway.z + aSway.y * 0.7));
    p.xy *= 1.0 + breath;
    float strideW = min(1.0, st) * (1.0 - air);
    float bounce = (sin(iAnim.x * 12.56636) * 0.036 + abs(cos(iAnim.x * 6.28318)) * 0.018) * strideW;
    p.y += bounce * max(0.25, uNeck.y);
    float swayRoll = sin(iAnim.x * 6.28318) * 0.055 * strideW;
    p = turnZ(p, swayRoll);
    n = turnZ(n, swayRoll);
  }
}`;

const SKIN_PARS = /* glsl */ `
varying vec3 vRest; varying vec3 vRestN; varying float vRole; varying vec2 vMood;
uniform vec3 uHide; uniform vec3 uBelly; uniform vec3 uMark; uniform vec3 uHorn; uniform vec3 uGlowCol;
uniform vec4 uPat; uniform float uShine; uniform float uGloss; uniform float uCoat; uniform sampler2D tNoise;
float skinMark; float skinGrain; float eyeSpot; float shellSeam; vec3 coatBump; float coatSheen;
float hash2d(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 cell2(vec2 p) {
  vec2 i = floor(p), f = fract(p); float d = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); vec2 o = vec2(hash2d(i + g), hash2d(i + g + 17.3));
    float r = length(g + o - f); if (r < d) { d = r; id = hash2d(i + g + 5.1); }
  }
  return vec2(d, id);
}
// Overlapping fish/reptile scale or feather-barb imbricated tiling field: returns (height, edgeMask, centerId).
vec3 imbricate(vec2 p) {
  float row = floor(p.y);
  p.x += mod(row, 2.0) * 0.5;
  vec2 f = fract(p) - vec2(0.5, 0.35);
  float r = length(vec2(f.x * 1.15, f.y * 0.92));
  float ridge = smoothstep(0.62, 0.14, r);
  float edge = smoothstep(0.46, 0.62, r);
  return vec3(ridge, edge, hash2d(vec2(floor(p.x), row)));
}`;

const SKIN_MAP = /* glsl */ `
{
  vec3 q = vRest * uPat.y;
  vec3 rn = normalize(vRestN);
  vec2 flank = vec2(q.z, q.y + abs(q.x) * 0.7);
  vec3 cloud = texture2D(tNoise, flank * 0.16).rgb;
  vec2 surfUV = vec2(vRest.z, vRest.y + abs(vRest.x) * 0.85) * uPat.w;
  skinGrain = texture2D(tNoise, surfUV * 0.8).g;
  float kind = uPat.x;
  float m = 0.0;
  if (kind > 0.5 && kind < 1.5) m = smoothstep(0.1, 0.42, sin(q.z * 7.0 + (cloud.r - 0.5) * 7.0 + q.y * 1.4));
  else if (kind < 2.5 && kind > 1.5) { vec2 c = cell2(flank * 2.3); m = smoothstep(0.42, 0.32, c.x + (cloud.g - 0.5) * 0.3) * step(0.28, c.y); }
  else if (kind < 3.5 && kind > 2.5) m = smoothstep(0.05, 0.3, sin(q.z * 3.3 + (cloud.r - 0.5) * 1.6));
  else if (kind < 4.5 && kind > 3.5) m = smoothstep(0.05, 0.4, rn.y + (cloud.r - 0.5) * 1.1);
  else if (kind > 4.5) m = smoothstep(0.47, 0.56, cloud.r * 0.65 + cloud.b * 0.35);
  m *= uPat.z;
  float under = smoothstep(-0.1, -0.75, rn.y + (cloud.g - 0.5) * 0.5);
  float role = vRole;
  vec3 col = mix(uHide, uBelly, under * 0.85);
  col = mix(col, uMark, m * (1.0 - under * 0.7));
  skinMark = m * (1.0 - under * 0.7);
  if (role <= 1.0) { col = mix(col, uMark, role); skinMark = max(skinMark, role * 0.8); }

  // Plan-specific high-detail procedural micro-surface (fur strands, layered plumage, iridescent scales, chitin scutes).
  coatBump = vec3(0.0);
  coatSheen = 0.0;
  if (uCoat < 0.5) {
    // Rich combed directional fur / velvet pelage strands with micro-tuft depth & darker grounded extremities.
    float strand = texture2D(tNoise, vec2(surfUV.x * 2.1, surfUV.y * 15.0)).r;
    float fineFur = texture2D(tNoise, vec2(surfUV.x * 5.2, surfUV.y * 28.0)).g;
    float tuft = texture2D(tNoise, vec2(surfUV.x * 0.7, surfUV.y * 3.8)).b;
    float fur = strand * 0.5 + fineFur * 0.3 + tuft * 0.2;
    // Soft organic darkening toward lower legs/feet and underbelly crevices for grounded realism.
    float lowerShade = smoothstep(0.0, 0.55, q.y);
    col *= (0.64 + fur * 0.62) * mix(0.68, 1.0, lowerShade);
    coatBump = vec3((strand - 0.5) * 0.85, (tuft - 0.5) * 0.92, (fineFur - 0.5) * 0.55);
    coatSheen = 0.08;
  } else if (uCoat < 1.5) {
    // Fine overlapping silky bird plumage vanes with delicate diagonal barbules & iridescent edge shimmer.
    vec3 fe = imbricate(vec2(surfUV.y * 6.5, surfUV.x * 4.2));
    float barb = texture2D(tNoise, vec2(surfUV.x * 2.5, surfUV.y * 14.0)).r;
    col *= (0.86 + fe.x * 0.22 + (barb - 0.5) * 0.16) * (1.0 - fe.y * 0.16);
    col += mix(uMark, vec3(0.18, 0.78, 0.62), 0.35) * fe.x * 0.1 * fe.z;
    coatBump = vec3((barb - 0.5) * 0.28, (fe.x - 0.5) * 0.42, (fe.y - 0.3) * 0.32);
    coatSheen = 0.58;
  } else if (uCoat < 2.5) {
    // Glossy overlapping fish / reptile diamond scales with wet specular relief.
    vec3 sc = imbricate(vec2(surfUV.y * 4.4, surfUV.x * 4.0));
    col *= (0.78 + sc.x * 0.38) * (1.0 - sc.y * 0.34);
    col += vec3(0.14, 0.36, 0.42) * sc.x * sc.z * 0.16;
    coatBump = vec3((sc.x - 0.5) * 0.5, (sc.y - 0.5) * 0.62, (sc.z - 0.5) * 0.3);
    coatSheen = 0.85;
  } else {
    // Armored chitinous carapace with fine pore dimples & lacquered glossy sheen.
    vec2 dimp = cell2(surfUV * 3.8);
    float pit = smoothstep(0.14, 0.45, dimp.x);
    col *= 0.82 + pit * 0.3 + skinGrain * 0.14;
    coatBump = vec3((pit - 0.5) * 0.4, (skinGrain - 0.5) * 0.35, (dimp.y - 0.5) * 0.28);
    coatSheen = 0.92;
  }

  eyeSpot = 0.0; shellSeam = 0.0;
  if (role > 1.5 && role < 2.5) {
    // Keratin horns, beaks, claws & hooves with concentric growth ridges.
    float ridge = 0.82 + 0.18 * sin(length(vRest) * 115.0);
    col = uHorn * (0.64 + 0.46 * skinGrain) * ridge;
    coatBump = vec3(0.0, (ridge - 0.9) * 1.4, 0.0);
    skinMark = 0.0;
  } else if (role > 2.5 && role < 3.5) {
    // Expressive glossy eyes: jet pupil, glowing golden/amber iris ring, bright wet cornea reflection.
    float pupil = smoothstep(0.54, 0.86, abs(rn.z));
    float ringIris = smoothstep(0.24, 0.62, abs(rn.z)) * (1.0 - pupil);
    vec3 irisCol = mix(vec3(0.86, 0.62, 0.18), uMark, 0.35);
    col = mix(vec3(0.04, 0.03, 0.03), irisCol, ringIris);
    col = mix(col, vec3(0.006, 0.006, 0.01), pupil);
    eyeSpot = 1.0; skinMark = 0.0; coatBump = vec3(0.0);
  } else if (role > 3.5 && role < 4.5) { col = uGlowCol * 0.55; skinMark = 2.0; }
  else if (role > 4.5 && role < 5.5) { col = mix(uHide, uMark, 0.32) * (0.72 + skinGrain * 0.48); }
  else if (role > 5.5) {
    // Embossed tortoise shell polygonal keratin scutes with concentric growth rings & dark recessed sutures.
    vec2 scuteUV = vec2(vRest.z, vRest.x) * uPat.w * 0.52;
    vec2 c = cell2(scuteUV);
    float dome = smoothstep(0.62, 0.06, c.x);
    float rings = 0.86 + 0.14 * sin(c.x * 46.0);
    shellSeam = smoothstep(0.46, 0.62, c.x);
    col = mix(uHide * 0.72, uMark * 1.15, 0.22 + 0.62 * dome * (0.5 + 0.5 * c.y)) * rings * (0.86 + skinGrain * 0.24);
    col *= 1.0 - shellSeam * 0.68;
    coatBump = vec3((dome - 0.5) * 0.75, (rings - 0.9) * 0.6, (shellSeam - 0.3) * 0.85);
    skinMark = shellSeam;
  }
  diffuseColor.rgb = col;
}`;

interface Herd {
  mesh: THREE.InstancedMesh;
  material: THREE.MeshStandardMaterial;
  depth: THREE.MeshDepthMaterial | null;
  body: Carcass;
  anim: THREE.InstancedBufferAttribute;
  mood: THREE.InstancedBufferAttribute;
  n: number;
  idle: number;
}

export interface Pose {
  phase: number;
  stride: number;
  spread: number;
  pitch: number;
  turn: number;
  flash: number;
  offset: number;
  glow: number;
}

/** Draws every creature. Each variant is one instanced mesh, and all limb motion happens in the vertex shader. */
export class CreatureMeshes {
  readonly group = new THREE.Group();
  /** Multiplies glowing markings. */
  shine = 1;
  private readonly herds = new Map<string, Herd>();
  private readonly lib: MaterialLibrary;
  private readonly shadows: boolean;

  constructor(lib: MaterialLibrary, shadows: boolean) {
    this.lib = lib;
    this.shadows = shadows;
  }

  get built(): number {
    return this.herds.size;
  }

  body(g: Genome): Carcass {
    return this.herd(g).body;
  }

  private herd(g: Genome): Herd {
    // Strength and size settings change the genome without changing its key, so both are part of the cache name.
    const key = `${g.key}:${g.name}:${g.scale.toFixed(3)}`;
    let h = this.herds.get(key);
    if (h) return h;
    const body = grow(g);
    const uniforms = {
      uNeck: { value: new THREE.Vector3(...body.neck) },
      uWave: { value: new THREE.Vector4(...body.wave) },
      uHide: { value: new THREE.Color(g.hide) },
      uBelly: { value: new THREE.Color(g.belly) },
      uMark: { value: new THREE.Color(g.mark) },
      uHorn: { value: new THREE.Color(g.horn) },
      uGlowCol: { value: new THREE.Color(g.glow) },
      uPat: { value: new THREE.Vector4(PATTERNS.indexOf(g.pattern), (g.patternScale * 1.15) / Math.max(0.12, body.length * 0.5), g.patternStrength, 2.4 / Math.max(0.1, body.radius)) },
      uShine: { value: 0 },
      uGloss: { value: GLOSS[g.species.plan] },
      uCoat: { value: COAT[g.species.plan] },
      tNoise: { value: this.lib.noise },
    };
    const coat = COAT[g.species.plan];
    const material = patch(
      new THREE.MeshPhysicalMaterial({
        roughness: 1,
        metalness: coat >= 2 ? 0.08 : 0.0,
        clearcoat: coat >= 2 ? 0.68 : coat === 1 ? 0.14 : 0.0,
        clearcoatRoughness: coat >= 2 ? 0.16 : 0.48,
        sheen: coat === 0 ? 0.88 : coat === 1 ? 0.55 : 0.0,
        sheenRoughness: coat === 0 ? 0.84 : 0.52,
        sheenColor: new THREE.Color(g.hide).lerp(new THREE.Color(0xfff4e0), 0.22),
        envMapIntensity: coat >= 2 ? 1.35 : coat === 1 ? 0.72 : 0.4,
        side: THREE.DoubleSide,
        transparent: g.species.plan === "jelly",
        opacity: g.species.plan === "jelly" ? 0.82 : 1,
      }),
      `creature-${coat}`,
      (s) => {
        Object.assign(s.uniforms, uniforms);
        s.vertexShader = s.vertexShader
          .replace("#include <common>", `#include <common>\n${POSE}\nvarying vec3 vRest; varying vec3 vRestN; varying float vRole; varying vec2 vMood;`)
          .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normal;\nvec3 posed = position;\npose(posed, objectNormal, uTime);\nvRest = position; vRestN = normal; vRole = aRole; vMood = vec2(iMood.y, iMood.w);")
          .replace("#include <begin_vertex>", "vec3 transformed = posed;");
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", `#include <common>\n${SKIN_PARS}`)
          .replace("#include <map_fragment>", SKIN_MAP)
          .replace(
            "#include <roughnessmap_fragment>",
            `float roughnessFactor = clamp(uGloss + (skinGrain - 0.5) * 0.34, 0.06, 0.96);
             if (eyeSpot > 0.5) roughnessFactor = 0.04;
             else if (vRole > 5.5) roughnessFactor = 0.24 + shellSeam * 0.5;
             else if (vRole > 1.5 && vRole < 2.5) roughnessFactor = 0.38 + (skinGrain - 0.5) * 0.2;
             roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.48, uWet);`,
          )
          .replace(
            "#include <normal_fragment_maps>",
            `vec3 nTex = texture2D(tNoise, vec2(vRest.z, vRest.y + vRest.x) * uPat.w * 1.9).rgb - 0.5;
             normal = normalize(normal + (viewMatrix * vec4(nTex * 0.28 + coatBump * 0.65, 0.0)).xyz * (1.0 - eyeSpot));`,
          )
          .replace(
            "#include <emissivemap_fragment>",
            `totalEmissiveRadiance += uGlowCol * skinMark * uShine * vMood.y * mix(0.35, 1.65, max(uNight, uUnder)) * (0.8 + 0.2 * sin(uTime * 1.7 + vRest.z * 6.0));
             vec3 cView = normalize(cameraPosition - vWPos);
             vec3 wNorm = normalize(vRestN);
             float fres = pow(1.0 - clamp(abs(dot(wNorm, cView)), 0.0, 1.0), 3.2);
             float sss = fres * max(0.28, dot(uSunDir, -cView) * 0.5 + 0.5);
             totalEmissiveRadiance += uHide * uSunColor * sss * (vRole > 4.5 && vRole < 5.5 ? 0.42 : 0.16) * (1.0 - uUnder);
             // Iridescent plumage / wet scale / chitin rim sheen + crisp corneal eye catchlight.
             totalEmissiveRadiance += mix(uMark, uSkyHorizon, 0.45) * fres * coatSheen * 0.18 * (1.0 - uNight * 0.85) * (1.0 - uUnder);
             totalEmissiveRadiance += vec3(0.95, 0.97, 1.0) * eyeSpot * pow(max(0.0, dot(wNorm, normalize(uSunDir + cView))), 72.0) * 1.35;
             totalEmissiveRadiance += vec3(1.0, 0.72, 0.55) * vMood.x * 0.9;`,
          );
      },
    );
    material.userData.uShine = uniforms.uShine;
    material.userData.base = g.shine;
    const mesh = new THREE.InstancedMesh(body.geometry, material, CAP);
    const anim = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const mood = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    body.geometry.setAttribute("iAnim", anim);
    body.geometry.setAttribute("iMood", mood);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    let depth: THREE.MeshDepthMaterial | null = null;
    if (this.shadows && g.species.plan !== "jelly") {
      mesh.castShadow = true;
      depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
      depth.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, { uNeck: uniforms.uNeck, uWave: uniforms.uWave, uTime: shared.uTime });
        s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nuniform float uTime;\n${POSE}`).replace("#include <begin_vertex>", "vec3 transformed = position; vec3 dn = vec3(0.0, 1.0, 0.0); pose(transformed, dn, uTime);");
      };
      depth.customProgramCacheKey = () => "creature-depth";
      mesh.customDepthMaterial = depth;
    }
    this.group.add(mesh);
    h = { mesh, material, depth, body, anim, mood, n: 0, idle: 0 };
    this.herds.set(key, h);
    return h;
  }

  begin(): void {
    for (const h of this.herds.values()) h.n = 0;
  }

  draw(g: Genome, m: THREE.Matrix4, p: Pose): void {
    const h = this.herd(g);
    if (h.n >= CAP) return;
    h.mesh.setMatrixAt(h.n, m);
    h.anim.setXYZW(h.n, p.phase, p.stride, p.spread, p.pitch);
    h.mood.setXYZW(h.n, p.turn, p.flash, p.offset, p.glow);
    h.n++;
  }

  end(dt: number): void {
    for (const h of this.herds.values()) {
      h.mesh.count = h.n;
      h.mesh.visible = h.n > 0;
      h.idle = h.n ? 0 : h.idle + dt;
      (h.material.userData.uShine as { value: number }).value = (h.material.userData.base as number) * this.shine;
      if (!h.n) continue;
      h.mesh.instanceMatrix.needsUpdate = h.anim.needsUpdate = h.mood.needsUpdate = true;
    }
    if (this.herds.size <= KEEP) return;
    const spare = [...this.herds].filter(([, h]) => h.idle > 6).sort((a, b) => b[1].idle - a[1].idle);
    for (const [k, h] of spare.slice(0, this.herds.size - KEEP)) this.drop(k, h);
  }

  private drop(key: string, h: Herd): void {
    this.group.remove(h.mesh);
    h.mesh.geometry.dispose();
    h.mesh.dispose();
    h.material.dispose();
    h.depth?.dispose();
    this.herds.delete(key);
  }

  /** Photographs one variant for the field guide. Returns a canvas with a clear background. */
  portrait(renderer: THREE.WebGLRenderer, g: Genome, w: number, h: number, environment: THREE.Texture | null): HTMLCanvasElement {
    const solo = new CreatureMeshes(this.lib, false);
    solo.shine = 0.8;
    const b = solo.body(g);
    const fly = g.species.plan === "flyer";
    solo.begin();
    solo.draw(g, new THREE.Matrix4(), { phase: 0.13, stride: fly ? 0.3 : 0.55, spread: fly ? 1 : 0, pitch: 0, turn: 0.35, flash: 0, offset: 0.2, glow: 1 });
    solo.end(0);
    const scene = new THREE.Scene();
    const key = new THREE.DirectionalLight(0xffeedd, 3.2);
    key.position.set(-2, 3, -2.4);
    const rim = new THREE.DirectionalLight(0x9fd8e0, 2.2);
    rim.position.set(2.4, 1.2, 2);
    scene.add(solo.group, key, rim, new THREE.HemisphereLight(0xcfe0e4, 0x4a4238, 1.1));
    scene.environment = environment;
    scene.environmentIntensity = 0.35;
    const box = new THREE.Box3().setFromBufferAttribute(b.geometry.getAttribute("position") as THREE.BufferAttribute);
    const size = box.getSize(new THREE.Vector3());
    const mid = box.getCenter(new THREE.Vector3());
    const cam = new THREE.PerspectiveCamera(24, w / h, 0.05, 60);
    const wide = Math.max(size.y * 1.15, (Math.hypot(size.x * 0.8, size.z * 0.72) * h) / w);
    const d = wide / 2 / Math.tan((12 * Math.PI) / 180) + Math.max(size.x, size.z) * 0.3;
    cam.position.set(mid.x - d * 0.74, mid.y + d * 0.26, mid.z - d * 0.62);
    cam.lookAt(mid);
    const scale = 2;
    const target = new THREE.WebGLRenderTarget(w * scale, h * scale, { samples: 0 });
    target.texture.colorSpace = THREE.SRGBColorSpace;
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    const auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, cam);
    const px = new Uint8Array(w * h * scale * scale * 4);
    renderer.readRenderTargetPixels(target, 0, 0, w * scale, h * scale, px);
    renderer.setRenderTarget(null);
    renderer.setClearColor(color, alpha);
    renderer.shadowMap.autoUpdate = auto;
    const c = document.createElement("canvas");
    [c.width, c.height] = [w * scale, h * scale];
    const img = new ImageData(c.width, c.height);
    for (let y = 0; y < c.height; y++) img.data.set(px.subarray(y * c.width * 4, (y + 1) * c.width * 4), (c.height - 1 - y) * c.width * 4);
    c.getContext("2d")!.putImageData(img, 0, 0);
    target.dispose();
    key.dispose();
    rim.dispose();
    solo.dispose();
    return c;
  }

  dispose(): void {
    for (const [k, h] of [...this.herds]) this.drop(k, h);
  }
}
