import * as THREE from "three";
import { loadPackedPbrSurface, pbrTierDir, publicAssetUrl, type PbrTier } from "@demos/render";
import { isLandSurface, landTextureSize, loadPackedKtx2Surface } from "./ktx2-surface.ts";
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
  float fogH = exp(-max(0.0, max(vWPos.y, cameraPosition.y * 0.5)) * 0.0085);
  float fogF = 1.0 - exp(-pow(fogD * fogDensity * 1.18, 1.28) * mix(0.38, 1.0, fogH));
  float fogSunAmt = pow(max(dot(fogRay / max(fogD, 0.001), uSunDir), 0.0), 5.2) * (1.0 - uUnder);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, uFogSun, fogSunAmt * 0.92), clamp(fogF, 0.0, 1.0));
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
uniform sampler2D tAlb; uniform sampler2D tDet; uniform sampler2D tMicro; uniform float uTile; uniform float uBump; uniform float uAntiTile;
vec4 triAlb; vec4 triDet; vec3 triN; float triMicroAO; float triMicroR;
vec2 triRot(vec2 uv) { return vec2(uv.x * 0.809 - uv.y * 0.588, uv.x * 0.588 + uv.y * 0.809) * 0.371 + vec2(0.317, 0.713); }
void triSample() {
  vec3 n = normalize(vTNor);
  vec3 w = pow(abs(n), vec3(5.0));
  w /= (w.x + w.y + w.z);
  vec3 p = vTPos * uTile;
  vec4 ax = texture2D(tAlb, p.zy), ay = texture2D(tAlb, p.xz), az = texture2D(tAlb, p.xy);
  vec4 dx = texture2D(tDet, p.zy), dy = texture2D(tDet, p.xz), dz = texture2D(tDet, p.xy);
  if (uAntiTile > 0.5) {
    float macro = 0.5 + 0.5 * sin(vWPos.x * 0.11 + vWPos.z * 0.09 + vWPos.y * 0.13);
    float m = 0.32 + 0.32 * macro;
    ax = mix(ax, texture2D(tAlb, triRot(p.zy)), m);
    ay = mix(ay, texture2D(tAlb, triRot(p.xz)), m);
    az = mix(az, texture2D(tAlb, triRot(p.xy)), m);
    dx = mix(dx, texture2D(tDet, triRot(p.zy)), m * 0.75);
    dy = mix(dy, texture2D(tDet, triRot(p.xz)), m * 0.75);
    dz = mix(dz, texture2D(tDet, triRot(p.xy)), m * 0.75);
  }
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
  /** Blend a rotated irrational-scale second tap to break up tiling on cliffs, caves, and walls. */
  antiTile?: boolean;
  /** Darkens creases and brightens worn edges on unit-box instances. */
  boxWear?: number;
  color?: string;
  rough?: string;
  metal?: string;
  emissive?: string;
  pars?: string;
  extra?: (s: Shader) => void;
}

export function triplanar<T extends THREE.MeshStandardMaterial>(mat: T, key: string, o: TriOptions): T {
  return patch(mat, `tri-${key}`, (s) => {
    s.uniforms.tAlb = { value: o.pair.albedo };
    s.uniforms.tDet = { value: o.pair.detail };
    s.uniforms.tMicro = { value: o.pair.micro };
    s.uniforms.uTile = { value: o.tile };
    s.uniforms.uBump = { value: o.bump ?? 1 };
    s.uniforms.uAntiTile = { value: o.antiTile ? 1.0 : 0.0 };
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

  /**
   * Loads land maps from compressed KTX2 (`ktx2/1024` on High/Ultra, `512` on Medium, `256` on
   * Low/Mobile) and the remaining world maps from WebP. Land maps have no WebP duplicate.
   * Falls back cleanly to procedural maps on any individual fetch failure (e.g. offline unit tests).
   */
  async preload(
    tier: PbrTier,
    names: readonly SurfaceName[],
    onProgress?: (fraction: number) => Promise<void>,
    renderer?: THREE.WebGLRenderer,
  ): Promise<number> {
    const dir = pbrTierDir(tier);
    const target = this.size;
    const landSize = landTextureSize(target);
    let done = 0;
    let loaded = 0;
    await Promise.all(
      names.map(async (name) => {
        try {
          if (isLandSurface(name)) {
            if (!renderer) return;
            const base = `assets/textures/ktx2/${landSize}/${name}`;
            const surface = await loadPackedKtx2Surface(
              publicAssetUrl(`${base}_albedo.ktx2`),
              publicAssetUrl(`${base}_detail.ktx2`),
              publicAssetUrl(`${base}_mh.ktx2`),
              landSize,
              renderer,
            );
            this.raw.set(name, surface);
            loaded++;
            return;
          }
          const base = `assets/textures/${dir}/${name}`;
          const surface = await loadPackedPbrSurface(
            publicAssetUrl(`${base}_albedo.webp`),
            publicAssetUrl(`${base}_detail.webp`),
            publicAssetUrl(`${base}_mh.webp`),
            target,
          );
          this.raw.set(name, surface);
          loaded++;
        } catch {
          // Keep procedural fallback when offline or in unit tests.
        } finally {
          done++;
          if (onProgress) await onProgress(done / names.length);
        }
      }),
    );
    return loaded;
  }

  surface(name: SurfaceName): Surface {
    let s = this.raw.get(name);
    if (!s) {
      s = makeSurface(name, isLandSurface(name) ? landTextureSize(this.size) : this.size);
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

  /** Day-1 first-person gun metal from 9ac504a4. Later world hardSurface stays on the current titanium set. */
  day1GunSurface(name: string, tile: number, params: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    return triplanar(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...params }), `hard-${name}`, {
      pair: this.pair("metal"),
      tile,
      bump: 0.8,
      color: "diffuseColor.rgb *= 1.35;",
      metal: "float lum = dot(vColor.rgb, vec3(0.33)); metalnessFactor *= smoothstep(0.03, 0.4, lum) * 0.8;",
      rough: "roughnessFactor = clamp(roughnessFactor * 1.15 + 0.06, 0.08, 1.0);",
    });
  }

  /** Brushed aerospace titanium / industrial alloy for robots, heavy frames and props. */
  hardSurface(name: string, tile: number, params: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    return triplanar(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: 1.4, ...params }), `hard-${name}`, {
      pair: this.pair("titanium"),
      tile,
      bump: 0.44,
      color: "diffuseColor.rgb *= 1.32;",
      // Preserve metallic luster even on dark gunmetal/slate housings while keeping matte grime darker.
      metal: "float lum = dot(vColor.rgb, vec3(0.33)); metalnessFactor *= mix(0.68, 0.98, smoothstep(0.04, 0.42, lum));",
      rough: "roughnessFactor = clamp(roughnessFactor * 0.88 + 0.06, 0.12, 0.88);",
    });
  }

  /** Precision CNC-machined anodized weapon steel / gunmetal with authentic dark-metal reflections. */
  gunSurface(name: string, tile: number, params: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial {
    return triplanar(
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 0.18, clearcoatRoughness: 0.3, envMapIntensity: 1.7, ...params }),
      `gun-${name}`,
      {
        pair: this.pair("gunmetal"),
        tile,
        bump: 0.34,
        color: "diffuseColor.rgb *= 1.38;",
        metal: "metalnessFactor = clamp(metalnessFactor * 0.94, 0.58, 0.98);",
        rough: "roughnessFactor = clamp(roughnessFactor * 0.86 + 0.04, 0.08, 0.72);",
      },
    );
  }

  /** Polished / satin brushed stainless steel & chrome for barrels, bolts, hydraulic pistons, shocks and exhausts. */
  chromeSurface(name: string, tile: number, params: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial {
    return triplanar(
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.48, metalness: 1, clearcoat: 0.45, clearcoatRoughness: 0.1, envMapIntensity: 2.15, ...params }),
      `chrome-${name}`,
      {
        pair: this.pair("gunmetal"),
        tile,
        bump: 0.35,
        color: "diffuseColor.rgb *= 1.36;",
        metal: "metalnessFactor = clamp(0.88 + triDet.a * 0.12, 0.86, 1.0);",
        rough: "roughnessFactor = clamp(triDet.b * 0.45 + 0.04, 0.05, 0.32);",
      },
    );
  }

  /** Automotive / marine metallic clearcoat paint for vehicle bodies, skiff hulls and glossy robot cowlings. */
  paintSurface(name: string, tile: number, params: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial {
    return triplanar(
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.62, clearcoat: 0.88, clearcoatRoughness: 0.09, ior: 1.52, envMapIntensity: 1.32, ...params }),
      `paint-${name}`,
      {
        pair: this.pair("titanium"),
        tile,
        bump: 0.38,
        color: "diffuseColor.rgb *= 1.18;",
        metal: "float lum = dot(vColor.rgb, vec3(0.33)); metalnessFactor = clamp(mix(0.32, 0.62, smoothstep(0.05, 0.55, lum)) * triDet.a, 0.22, 0.72);",
        rough: "roughnessFactor = clamp(triDet.b * 0.72 + 0.08, 0.14, 0.62);",
      },
    );
  }

  /** Satin-anodized composite / ceramic ballistic armor plates for humanoids & tactical units. */
  armorSurface(name: string, tile: number, params: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial {
    return triplanar(
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.62, clearcoat: 0.46, clearcoatRoughness: 0.22, envMapIntensity: 1.52, ...params }),
      `armor-${name}`,
      {
        pair: this.pair("titanium"),
        tile,
        bump: 0.75,
        color: "diffuseColor.rgb *= 1.32;",
        metal: "metalnessFactor = clamp(triDet.a * 0.58, 0.22, 0.72);",
        rough: "roughnessFactor = clamp(triDet.b * 0.82 + 0.08, 0.16, 0.68);",
      },
    );
  }

  /** 2x2 diagonal twill carbon-fiber composite under satin resin for stocks, chassis, dash trim and armor accents. */
  carbonSurface(name: string, tile: number, params: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial {
    return triplanar(
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.5, clearcoat: 0.68, clearcoatRoughness: 0.18, envMapIntensity: 1.48, ...params }),
      `carbon-${name}`,
      {
        pair: this.pair("carbon"),
        tile,
        bump: 0.28,
        color: "diffuseColor.rgb *= 1.55;",
        metal: "metalnessFactor = clamp(triDet.a * 0.9, 0.1, 0.35);",
        rough: "roughnessFactor = clamp(triDet.b * 0.85 + 0.08, 0.14, 0.58);",
      },
    );
  }

  /** Ballistic Cordura / ripstop kevlar weave for suits, gloves, sleeves and tactical pouches. */
  fabricSurface(name: string, tile: number, params: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial {
    return triplanar(
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 0.05, sheen: 0.38, sheenRoughness: 0.74, sheenColor: new THREE.Color(0xcbd5dc), envMapIntensity: 0.72, ...params }),
      `fabric-${name}`,
      {
        pair: this.pair("fabric"),
        tile,
        bump: 0.95,
        color: "diffuseColor.rgb *= 1.35;",
        metal: "metalnessFactor = 0.02;",
        rough: "roughnessFactor = clamp(triDet.b * 0.95 + 0.06, 0.68, 0.98);",
      },
    );
  }

  /** Stippled vulcanized tire rubber / non-slip grip polymer. */
  rubberSurface(name: string, tile: number, params: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    return triplanar(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0.05, envMapIntensity: 0.55, ...params }), `rubber-${name}`, {
      pair: this.pair("rubber"),
      tile,
      bump: 1.05,
      color: "diffuseColor.rgb *= 1.65;",
      metal: "metalnessFactor = 0.02;",
      rough: "roughnessFactor = clamp(triDet.b * 0.96 + 0.06, 0.68, 0.98);",
    });
  }

  /** Fine-grained automotive/marine Nappa cockpit & bolster leather with warm satin sheen. */
  leatherSurface(name: string, tile: number, params: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial {
    return triplanar(
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.02, sheen: 0.28, sheenRoughness: 0.56, clearcoat: 0.12, clearcoatRoughness: 0.42, envMapIntensity: 0.85, ...params }),
      `leather-${name}`,
      {
        pair: this.pair("leather"),
        tile,
        bump: 0.22,
        color: "diffuseColor.rgb *= 1.42;",
        metal: "metalnessFactor = 0.02;",
        rough: "roughnessFactor = clamp(triDet.b * 0.86 + 0.14, 0.42, 0.78);",
      },
    );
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
