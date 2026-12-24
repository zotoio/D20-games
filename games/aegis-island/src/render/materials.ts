import * as THREE from "three";
import { makeSurface, microDetailTexture, noiseTexture, surfaceArray, surfaceTextures, type Surface, type SurfaceName, type SurfacePair } from "./textures.ts";

type Shader = Parameters<THREE.Material["onBeforeCompile"]>[0];

/** Uniforms every world material shares, so one write per frame relights and re-fogs everything. */
export const shared = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.3) },
  uSunColor: { value: new THREE.Color(1, 0.9, 0.75) },
  uFogSun: { value: new THREE.Color(1, 0.7, 0.45) },
  uSkyZenith: { value: new THREE.Color(0.08, 0.2, 0.46) },
  uSkyHorizon: { value: new THREE.Color(0.5, 0.62, 0.72) },
  uWind: { value: new THREE.Vector2(0.8, 0.45) },
  uNight: { value: 0 },
  uUnder: { value: 0 },
  uAlert: { value: 0 },
  /** 0 dry, 1 soaked. Zero underground. */
  uWet: { value: 0 },
  uRain: { value: 0 },
  /** Mains power in the Citadel. Falls to 0 once its relay is cut. */
  uPower: { value: 1 },
  /** Citadel centre and radius, so only its own lights go out. */
  uCity: { value: new THREE.Vector3() },
};

const FOG = /* glsl */ `
#ifdef USE_FOG
{
  vec3 fogRay = vWPos - cameraPosition;
  float fogD = length(fogRay);
  float fogH = exp(-max(0.0, max(vWPos.y, cameraPosition.y * 0.5)) * 0.011);
  float fogF = 1.0 - exp(-pow(fogD * fogDensity, 1.38) * mix(0.4, 1.0, fogH));
  float fogSunAmt = pow(max(dot(fogRay / max(fogD, 0.001), uSunDir), 0.0), 6.5) * (1.0 - uUnder);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, uFogSun, fogSunAmt * 0.85), clamp(fogF, 0.0, 1.0));
}
#endif`;

/**
 * Adds the shared uniforms, a world-position varying and sun-tinted height fog to any built-in
 * material, then runs a material-specific edit. Fog is applied before tone mapping so the direct
 * and post-processed render paths match.
 */
export function patch<T extends THREE.Material>(mat: T, key: string, edit?: (s: Shader) => void): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform vec2 uWind;\nvarying vec3 vWPos;")
      .replace(
        "#include <fog_vertex>",
        /* glsl */ `
        {
          vec4 wp4 = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp4 = instanceMatrix * wp4;
          #endif
          vWPos = (modelMatrix * wp4).xyz;
        }
        #ifdef USE_FOG
          vFogDepth = -mvPosition.z;
        #endif`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform float uTime; uniform vec2 uWind; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uFogSun;
        uniform vec3 uSkyZenith; uniform vec3 uSkyHorizon;
        uniform float uNight; uniform float uUnder; uniform float uAlert;
        uniform float uWet; uniform float uRain; uniform float uPower; uniform vec3 uCity;
        varying vec3 vWPos;
        float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float mains() { return mix(uPower, 1.0, smoothstep(uCity.z * 0.98, uCity.z * 1.04, distance(vWPos.xz, uCity.xy))); }`,
      )
      .replace("#include <fog_fragment>", "")
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>\n${FOG}`);
    edit?.(s);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

const TRI_VERT_PARS = /* glsl */ `
varying vec3 vTPos; varying vec3 vTNor; varying mat3 vT2V; varying vec3 vEdge; varying float vRnd;`;

const triVert = (space: "object" | "world") => /* glsl */ `
#include <begin_vertex>
{
  vec3 tScale = vec3(1.0);
  mat3 tRot = mat3(1.0);
  vec3 tOff = vec3(0.0);
  #ifdef USE_INSTANCING
    tScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    tRot = mat3(instanceMatrix[0].xyz / tScale.x, instanceMatrix[1].xyz / tScale.y, instanceMatrix[2].xyz / tScale.z);
    tOff = instanceMatrix[3].xyz;
  #endif
  vRnd = fract(sin(dot(tOff.xz, vec2(12.9898, 78.233))) * 43758.5453);
  ${
    space === "object"
      ? `vTPos = position * tScale + vRnd * 7.0; vTNor = normal; vT2V = normalMatrix * tRot;`
      : `vec4 tw4 = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           tw4 = instanceMatrix * tw4;
         #endif
         vTPos = (modelMatrix * tw4).xyz; vTNor = normalize(mat3(modelMatrix) * tRot * (normal / tScale)); vT2V = mat3(viewMatrix);`
  }
  vEdge = (0.5 - abs(position)) * tScale;
}`;

const TRI_FRAG_PARS = /* glsl */ `
varying vec3 vTPos; varying vec3 vTNor; varying mat3 vT2V; varying vec3 vEdge; varying float vRnd;
uniform sampler2D tAlb; uniform sampler2D tDet; uniform sampler2D tMicro; uniform float uTile; uniform float uBump;
vec4 triAlb; vec4 triDet; vec3 triN; float triMicroAO; float triMicroR;
void triSample() {
  vec3 n = normalize(vTNor);
  vec3 w = pow(abs(n), vec3(5.0));
  w /= (w.x + w.y + w.z);
  vec3 p = vTPos * uTile;
  vec4 ax = texture2D(tAlb, p.zy), ay = texture2D(tAlb, p.xz), az = texture2D(tAlb, p.xy);
  vec4 dx = texture2D(tDet, p.zy), dy = texture2D(tDet, p.xz), dz = texture2D(tDet, p.xy);
  triAlb = ax * w.x + ay * w.y + az * w.z;
  triDet = dx * w.x + dy * w.y + dz * w.z;
  vec3 g = vec3(0.0, dx.y - 0.5, dx.x - 0.5) * w.x + vec3(dy.x - 0.5, 0.0, dy.y - 0.5) * w.y + vec3(dz.x - 0.5, dz.y - 0.5, 0.0) * w.z;
  // Close-range high-frequency micro-normal, micro-roughness, and cavity AO.
  float mFade = 1.0 - smoothstep(4.0, 55.0, length(vWPos - cameraPosition));
  vec3 mp = p * 5.8;
  vec4 mx = texture2D(tMicro, mp.zy), my = texture2D(tMicro, mp.xz), mz = texture2D(tMicro, mp.xy);
  vec4 micro = mx * w.x + my * w.y + mz * w.z;
  vec3 mg = vec3(0.0, mx.y - 0.5, mx.x - 0.5) * w.x + vec3(my.x - 0.5, 0.0, my.y - 0.5) * w.y + vec3(mz.x - 0.5, mz.y - 0.5, 0.0) * w.z;
  triN = normalize(n + (g * 2.0 + mg * 0.72 * mFade) * uBump);
  triMicroAO = mix(1.0, 0.86 + 0.2 * micro.a, mFade);
  triMicroR = (micro.b - 0.5) * 0.16 * mFade;
}`;

interface TriOptions {
  pair: SurfacePair;
  tile: number;
  bump?: number;
  space?: "object" | "world";
  /** Darkens creases and brightens worn edges on unit-box instances. */
  boxWear?: number;
  color?: string;
  rough?: string;
  metal?: string;
  emissive?: string;
  pars?: string;
  extra?: (s: Shader) => void;
}

export function triplanar(mat: THREE.MeshStandardMaterial, key: string, o: TriOptions): THREE.MeshStandardMaterial {
  return patch(mat, `tri-${key}`, (s) => {
    s.uniforms.tAlb = { value: o.pair.albedo };
    s.uniforms.tDet = { value: o.pair.detail };
    s.uniforms.tMicro = { value: o.pair.micro };
    s.uniforms.uTile = { value: o.tile };
    s.uniforms.uBump = { value: o.bump ?? 1 };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${TRI_VERT_PARS}`)
      .replace("#include <begin_vertex>", triVert(o.space ?? "object"));
    const wear = o.boxWear
      ? /* glsl */ `
      {
        vec3 an = abs(normalize(vTNor));
        vec3 e = vEdge + an * 10.0;
        float edge = min(e.x, min(e.y, e.z));
        float wearN = triAlb.a;
        float w1 = smoothstep(0.11 + 0.12 * wearN, 0.0, edge);
        diffuseColor.rgb *= mix(1.0, 1.0 + ${o.boxWear.toFixed(2)}, w1 * wearN);
        // Subtle corner/base ambient occlusion so architectural volumes feel grounded.
        diffuseColor.rgb *= 1.0 - 0.42 * smoothstep(1.9, 0.0, vEdge.y) * step(an.y, 0.5) * step(position_sign(), 0.0);
        diffuseColor.rgb *= 1.0 - 0.14 * smoothstep(0.45, 0.0, edge) * (1.0 - wearN);
      }`
      : "";
    s.fragmentShader = s.fragmentShader
      .replace("varying vec3 vWPos;", `varying vec3 vWPos;\n${TRI_FRAG_PARS}\nvarying float vLow;\nfloat position_sign() { return vLow; }\n${o.pars ?? ""}`)
      .replace("#include <map_fragment>", `triSample();\ndiffuseColor.rgb *= triAlb.rgb * triMicroAO;\n${wear}\n${o.color ?? ""}\ndiffuseColor.rgb *= 1.0 - 0.28 * uWet;`)
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor = clamp(roughness * triDet.b + triMicroR, 0.04, 1.0);\n${o.rough ?? ""}\nroughnessFactor = mix(roughnessFactor, roughnessFactor * 0.36 + 0.025, uWet);`)
      .replace("#include <metalnessmap_fragment>", `float metalnessFactor = metalness * triDet.a;\n${o.metal ?? ""}`)
      .replace("#include <normal_fragment_maps>", "normal = normalize(vT2V * triN);\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif")
      .replace("#include <emissivemap_fragment>", o.emissive ?? "");
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vLow;")
      .replace("vEdge = (0.5", "vLow = position.y;\n  vEdge = (0.5");
    o.extra?.(s);
  });
}

export class MaterialLibrary {
  private readonly raw = new Map<SurfaceName, Surface>();
  private readonly pairs = new Map<SurfaceName, SurfacePair>();
  readonly noise = noiseTexture();
  readonly micro: THREE.DataTexture;
  readonly disposables: { dispose(): void }[] = [];
  readonly size: number;
  readonly aniso: number;

  constructor(size: number, aniso: number) {
    this.size = size;
    this.aniso = aniso;
    this.micro = microDetailTexture(256, aniso);
  }

  surface(name: SurfaceName): Surface {
    let s = this.raw.get(name);
    if (!s) {
      s = makeSurface(name, this.size);
      this.raw.set(name, s);
    }
    return s;
  }

  pair(name: SurfaceName): SurfacePair {
    let p = this.pairs.get(name);
    if (!p) {
      p = surfaceTextures(this.surface(name), this.aniso, this.micro);
      this.pairs.set(name, p);
    }
    return p;
  }

  array(names: SurfaceName[]) {
    return surfaceArray(names.map((n) => this.surface(n)), this.aniso);
  }

  /** Painted or bare metal for props, vehicles, machines and characters. Colour comes from vertex colours. */
  hardSurface(name: string, tile: number, params: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    return triplanar(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...params }), `hard-${name}`, {
      pair: this.pair("metal"),
      tile,
      bump: 0.9,
      color: "diffuseColor.rgb *= 1.36;",
      // Dark paint reads as matte polymer/composite, light paint as CNC anodized alloy.
      metal: "float lum = dot(vColor.rgb, vec3(0.33)); metalnessFactor *= smoothstep(0.03, 0.36, lum) * 0.88;",
      rough: "roughnessFactor = clamp(roughnessFactor * 1.06 + 0.05, 0.06, 1.0);",
    });
  }

  dispose(): void {
    for (const p of this.pairs.values()) {
      p.albedo.dispose();
      p.detail.dispose();
    }
    this.micro.dispose();
    this.noise.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
