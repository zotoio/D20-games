import * as THREE from "three";
import type { BiomeDef } from "../content/biomes/index.ts";
import { buildChunk, chunkIndex, chunkKey, chunkSpan, GRID, type ChunkRef } from "../world/chunk.ts";
import { faceDir } from "../world/cube.ts";
import type { Planet } from "../world/planet.ts";
import { AIR, AIR_UNIFORMS, shared } from "./air.ts";
import type { Library } from "./materials.ts";

/** What the scanner lays over the ground. */
export const scanUniforms = {
  uScanMap: { value: null as THREE.Texture | null },
  /** 0 hidden, 1 full. */
  uScanOn: { value: 0 },
  /** Straight down from the ship, and how far the sweep has got, in metres along the ground. */
  uScanAt: { value: new THREE.Vector3(0, 1, 0) },
  uScanReach: { value: 0 },
};
/** Shared by the cloud deck and the shadows it drops. */
export const cloudUniforms = {
  uCloud: { value: new THREE.Vector4(0, 3000, 0, 0) },
  uCloudColor: { value: new THREE.Color(1, 1, 1) },
};

export const CLOUD_NOISE = /* glsl */ `
uniform sampler2D tNoise; uniform vec4 uCloud; uniform vec3 uCloudColor;
vec4 around(vec3 d, float k) {
  vec3 w = pow(abs(d), vec3(4.0));
  w /= w.x + w.y + w.z;
  vec3 p = d * k;
  return texture2D(tNoise, p.zy) * w.x + texture2D(tNoise, p.xz + 0.37) * w.y + texture2D(tNoise, p.xy + 0.71) * w.z;
}
float cover(vec3 d, float detail) {
  float a = uTime * 0.00038;
  float shear = d.y * 0.38;
  float ang = a + shear * 0.25;
  vec3 q = vec3(d.x * cos(ang) - d.z * sin(ang), d.y, d.x * sin(ang) + d.z * cos(ang));
  // Synoptic curl warp breaks uniform mottling into natural weather fronts and cyclone wisps.
  vec4 curl = around(q + vec3(0.19, -0.13, 0.27), 1.45);
  vec3 qw = normalize(q + (curl.rgb - 0.5) * vec3(0.32, 0.16, 0.32));
  float broad = around(qw, 1.55).r;
  float mid = around(qw * 1.04 + vec3(0.0, 0.12, 0.0), 4.6).g;
  float fine = detail > 0.0 ? around(qw, 19.0).g : 0.5;
  float wisps = detail > 0.0 ? around(q, 11.5).b : 0.5;
  float n = broad * 0.48 + mid * 0.31 + mix(0.5, fine * 0.65 + wisps * 0.35, detail) * 0.26;
  float edge = 1.04 - uCloud.x * 0.66;
  return smoothstep(edge, edge + 0.24, n + 0.08);
}`;

function groundMaterial(lib: Library, biome: BiomeDef): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.96 });
  const lava = biome.sea?.kind === "lava";
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, scanUniforms, cloudUniforms, {
      tA: { value: lib.surfaces[biome.ground.detail] },
      tB: { value: lib.surfaces.rock },
      tNoise: { value: lib.noise },
      uGlowColor: { value: new THREE.Color(biome.glow.color).multiplyScalar(biome.glow.strength) },
      uLava: { value: lava ? 1 : 0 },
      uIce: { value: biome.ground.detail === "ice" ? 1 : 0 },
      uSea: { value: biome.sea?.level ?? -1e6 },
    });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aux; attribute vec3 tex;\nvarying vec3 vAux; varying vec3 vTex; varying vec3 vWN; varying vec3 vWPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAux = aux; vTex = tex; vWN = normal; vWPos = (modelMatrix * vec4(position, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        ${AIR_UNIFORMS}
        varying vec3 vAux; varying vec3 vTex; varying vec3 vWN; varying vec3 vWPos;
        uniform sampler2D tA; uniform sampler2D tB; uniform vec3 uGlowColor; uniform float uLava; uniform float uIce; uniform float uSea;
        uniform sampler2D uScanMap; uniform float uScanOn; uniform vec3 uScanAt; uniform float uScanReach;
        ${AIR}
        ${CLOUD_NOISE}
        vec3 gN; float gShade; float gRough; float gWet; float gGlint; float gLavaMask;
        vec3 weights(vec3 n) { vec3 w = pow(abs(n), vec3(5.0)); return w / (w.x + w.y + w.z); }
        void tri(sampler2D t, vec3 p, vec3 w, float amount, inout vec3 g, inout float shade, inout float rough) {
          vec4 a = texture2D(t, p.zy), b = texture2D(t, p.xz), c = texture2D(t, p.xy);
          g += amount * (vec3(0.0, a.y - 0.5, a.x - 0.5) * w.x + vec3(b.x - 0.5, 0.0, b.y - 0.5) * w.y + vec3(c.x - 0.5, c.y - 0.5, 0.0) * w.z);
          vec4 m = a * w.x + b * w.y + c * w.z;
          shade *= mix(1.0, m.b * 2.0, amount);
          rough += (m.a - 0.68) * amount * 0.62;
        }
        void ground() {
          vec3 n = normalize(vWN);
          vec3 up = normalize(vWPos);
          vec3 w = weights(n);
          float d = distance(vWPos, cameraPosition);
          float near = 1.0 - smoothstep(26.0, 175.0, d);
          float mid = 1.0 - smoothstep(450.0, 3400.0, d);
          float far = 1.0 - smoothstep(6500.0, 28000.0, d);
          float steep = smoothstep(0.05, 0.23, 1.0 - dot(n, up));
          float elev = length(vWPos) - uR;
          // Domain warp & macro variation eliminate visible texture tiling across broad plains.
          vec3 mp = vWPos * 0.0055;
          vec4 mac = texture2D(tNoise, mp.zy) * w.x + texture2D(tNoise, mp.xz + 0.29) * w.y + texture2D(tNoise, mp.xy + 0.61) * w.z;
          vec3 mp2 = vWPos * 0.00085;
          vec4 macFar = texture2D(tNoise, mp2.zy) * w.x + texture2D(tNoise, mp2.xz + 0.17) * w.y + texture2D(tNoise, mp2.xy + 0.43) * w.z;
          vec3 warp = (mac.rgb - 0.5) * 2.8 + (macFar.gbr - 0.5) * 9.0;
          vec3 wt = vTex + warp;
          vec3 g = vec3(0.0);
          gShade = mix(0.84, 1.15, mac.r * 0.6 + macFar.g * 0.4);
          gRough = clamp(vAux.z + (mac.g - 0.5) * 0.16, 0.08, 1.0);
          float orbital = smoothstep(500.0, 4500.0, d);
          if (uLava > 0.5) {
            // Planet-scale domain-warped fbm breaks up coarse orbital polygon edges into organic volcanic calderas.
            vec3 sp = up * 7.5;
            vec4 sw = texture2D(tNoise, sp.zy) * w.x + texture2D(tNoise, sp.xz + 0.31) * w.y + texture2D(tNoise, sp.xy + 0.67) * w.z;
            vec3 sp2 = up * 19.0 + (sw.rgb - 0.5) * 0.65;
            vec4 sw2 = texture2D(tNoise, sp2.zy) * w.x + texture2D(tNoise, sp2.xz + 0.19) * w.y + texture2D(tNoise, sp2.xy + 0.53) * w.z;
            float shoreNoise = (sw.r - 0.5) * 0.62 + (sw2.g - 0.5) * 0.42 + (mac.g - 0.5) * 0.24 * (1.0 - orbital);
            gLavaMask = smoothstep(mix(0.34, 0.46, orbital), mix(0.68, 0.92, orbital), vAux.y + shoreNoise * mix(0.55, 1.0, orbital));
          } else {
            gLavaMask = 0.0;
          }
          float dryLand = uLava > 0.5 ? (1.0 - gLavaMask * 0.85) : step(vAux.y, 0.5);
          if (dryLand > 0.02) {
            if (near > 0.0) tri(tA, wt * 0.24, w, near * dryLand, g, gShade, gRough);
            if (mid > 0.0) {
              if (steep < 1.0) tri(tA, (vTex + warp * 1.4) * 0.032, w, mid * (1.0 - steep) * 0.78 * dryLand, g, gShade, gRough);
              if (steep > 0.0) tri(tB, (vTex + warp * 0.8) * 0.058, w, mid * steep * dryLand, g, gShade, gRough);
            }
            if (far > 0.0) tri(tB, vTex * 0.0042, w, far * 0.58 * dryLand, g, gShade, gRough);
            // High-altitude orbital geological relief: mountain chains, crater rings & tectonic rifts catching terminator light!
            if (orbital > 0.01 && uAirSteps >= 10.0) {
              vec3 ow = pow(abs(up), vec3(4.0));
              ow /= ow.x + ow.y + ow.z;
              vec3 u1 = up * 5.2;
              vec4 o1 = texture2D(tNoise, u1.zy) * ow.x + texture2D(tNoise, u1.xz + 0.31) * ow.y + texture2D(tNoise, u1.xy + 0.67) * ow.z;
              vec3 u2 = up * 16.5 + (o1.rgb - 0.5) * 0.75;
              vec4 o2 = texture2D(tNoise, u2.zy) * ow.x + texture2D(tNoise, u2.xz + 0.19) * ow.y + texture2D(tNoise, u2.xy + 0.53) * ow.z;
              vec3 u3 = up * 42.0 - (o2.gbr - 0.5) * 0.45;
              vec4 o3 = texture2D(tNoise, u3.zy) * ow.x + texture2D(tNoise, u3.xz + 0.41) * ow.y + texture2D(tNoise, u3.xy + 0.79) * ow.z;
              float ridge = 1.0 - abs(o2.r * 2.0 - 1.0);
              float crater = smoothstep(0.68, 0.94, o3.g) - smoothstep(0.94, 1.0, o3.g) * 0.75;
              float geoH = ridge * ridge * 0.55 + o1.g * 0.30 + crater * 0.25;
              gShade *= mix(1.0, 0.78 + geoH * 0.52, orbital * 0.72 * dryLand);
              gRough = clamp(gRough + (0.5 - ridge) * 0.16 * orbital, 0.12, 0.98);
              // Tangential finite-difference normal perturbation gives razor-sharp orbital ridges along the terminator!
              vec3 t1 = normalize(abs(up.y) < 0.9 ? cross(up, vec3(0.0, 1.0, 0.0)) : cross(up, vec3(1.0, 0.0, 0.0)));
              vec3 t2 = cross(up, t1);
              vec3 du1 = (up + t1 * 0.008) * 16.5 + (o1.rgb - 0.5) * 0.75;
              vec3 du2 = (up + t2 * 0.008) * 16.5 + (o1.rgb - 0.5) * 0.75;
              float rX = 1.0 - abs((texture2D(tNoise, du1.zy).r * ow.x + texture2D(tNoise, du1.xz + 0.19).r * ow.y + texture2D(tNoise, du1.xy + 0.53).r * ow.z) * 2.0 - 1.0);
              float rY = 1.0 - abs((texture2D(tNoise, du2.zy).r * ow.x + texture2D(tNoise, du2.xz + 0.19).r * ow.y + texture2D(tNoise, du2.xy + 0.53).r * ow.z) * 2.0 - 1.0);
              g += (t1 * (ridge - rX) + t2 * (ridge - rY)) * 1.45 * orbital * dryLand;
            }
            // Geological elevation strata add realistic banding along cliffs and canyon walls.
            if (steep > 0.03 && mid > 0.01) {
              float stH = elev * 0.16 + mac.r * 2.2 + macFar.b * 4.0;
              float band = sin(stH * 6.28318) * 0.5 + 0.5;
              float shelf = smoothstep(0.18, 0.82, band);
              gShade *= mix(1.0, 0.84 + 0.28 * shelf, steep * mid * 0.85 * dryLand);
              gRough = clamp(gRough + (0.5 - shelf) * 0.14 * steep * mid, 0.08, 1.0);
              g += up * (cos(stH * 6.28318) * 0.18 * steep * mid * dryLand);
            }
          }
          gN = normalize(n + g * 2.05);
          gWet = smoothstep(6.0, 0.4, elev - uSea) * (1.0 - uLava);
          // Micro-facet ice glitter on sunlit glacial slopes.
          gGlint = 0.0;
          if (uIce > 0.5 && near > 0.02 && vAux.y < 0.5) {
            vec2 sp = (vTex.xz * w.y + vTex.zy * w.x + vTex.xy * w.z) * 1.35;
            float spark = texture2D(tNoise, sp).a * texture2D(tNoise, sp * 2.7 + 0.41).g;
            vec3 viewD = normalize(cameraPosition - vWPos);
            vec3 halfV = normalize(viewD + uSun);
            float ndh = max(dot(gN, halfV), 0.0);
            gGlint = smoothstep(0.46, 0.68, spark) * pow(ndh, 14.0) * near;
          }
        }`,
      )
      .replace("#include <map_fragment>", "ground();")
      .replace(
        "#include <color_fragment>",
        /* glsl */ `
        vec3 baseCol = vColor.rgb;
        if (uLava > 0.5) baseCol = mix(baseCol, max(baseCol, vec3(0.095, 0.06, 0.048)), smoothstep(0.02, 0.6, vAux.y) * (1.0 - gLavaMask));
        diffuseColor.rgb *= baseCol * gShade * mix(1.0, 0.48, gWet);
        float clouded = 0.0;
        if (uCloud.x > 0.0) {
          // The shadow lies where the sun's ray from here meets the deck.
          vec3 hit = normalize(vWPos + uSun * uCloud.y / max(dot(normalize(vWPos), uSun), 0.12));
          clouded = cover(hit, 0.0) * smoothstep(-0.02, 0.2, dot(normalize(vWPos), uSun));
        }`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(mix(gRough, 0.22, gWet * 0.78), 0.05, 1.0);")
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        if (vAux.y > 0.5 && uLava < 0.5) {
          vec3 w = weights(normalize(vWN));
          float t = uTime * 0.022;
          vec2 q = vTex.xz * w.y + vTex.zy * w.x + vTex.xy * w.z;
          vec4 a = texture2D(tNoise, q * 0.028 + vec2(t, t * 0.6));
          vec4 b = texture2D(tNoise, q.yx * 0.088 - vec2(t * 1.3, t * 0.9));
          vec4 c = texture2D(tNoise, q * 0.21 + vec2(-t * 0.7, t * 1.5));
          gN = normalize(normalize(vWN) + (vec3(a.g, b.g, a.b) - 0.5) * 0.20 + (vec3(c.r, c.g, c.b) - 0.5) * 0.08);
          roughnessFactor = 0.055;
        }
        normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `
        {
          vec3 w = weights(normalize(vWN));
          vec2 q = vTex.xz * w.y + vTex.zy * w.x + vTex.xy * w.z;
          float pulse = 0.84 + 0.16 * sin(uTime * 0.9 + q.x * 0.05);
          vec4 n1 = texture2D(tNoise, q * 0.015625 + vec2(uTime * 0.0012, 0.0));
          vec4 n2 = texture2D(tNoise, q * 0.0625 - vec2(0.0, uTime * 0.0025));
          if (gLavaMask > 0.01 && uLava > 0.5) {
            // From further off the small pattern would show its repeats, so a coarser one takes over.
            vec3 b = vWPos * 0.0011;
            float away = smoothstep(140.0, 1100.0, distance(vWPos, cameraPosition));
            vec4 wide = texture2D(tNoise, b.zy) * w.x + texture2D(tNoise, b.xz + 0.23) * w.y + texture2D(tNoise, b.xy + 0.51) * w.z;
            vec4 wider = texture2D(tNoise, b.zy * 0.21) * w.x + texture2D(tNoise, b.xz * 0.21 + 0.37) * w.y + texture2D(tNoise, b.xy * 0.21 + 0.71) * w.z;
            n1 = mix(n1, wide, away * 0.92);
            n2 = mix(n2, vec4(wider.rg, wide.ba) * 1.12, away * 0.92);
            n2.g = mix(n2.g, wider.g + 0.12, 0.45);
            // Crust drifts on the melt and fractures into bright molten fissures near the core.
            float crust = smoothstep(0.06, 0.36, n1.a) * smoothstep(0.28, 0.56, n2.g * 0.58 + n1.r * 0.45);
            crust = mix(1.0, crust, smoothstep(0.05, 0.78, gLavaMask));
            vec3 hot = mix(vec3(1.0, 0.14, 0.015), vec3(1.0, 0.68, 0.20), smoothstep(0.34, 0.0, n1.a) * n2.r);
            totalEmissiveRadiance += hot * mix(3.1, 0.02, crust) * pulse * gLavaMask;
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.018), vec3(0.036, 0.03, 0.027), crust), gLavaMask);
            roughnessFactor = mix(roughnessFactor, 0.92, gLavaMask);
          } else if (vAux.x > 0.01) {
            float veins = smoothstep(0.32, 0.02, n2.a) + 0.35 * smoothstep(0.48, 0.76, n1.g);
            totalEmissiveRadiance += uGlowColor * vAux.x * vAux.x * mix(veins, 0.62, smoothstep(300.0, 2500.0, distance(vWPos, cameraPosition))) * pulse;
          }
          if (uIce > 0.5 && vAux.y < 0.5) {
            vec3 up = normalize(vWPos);
            float sunH = smoothstep(-0.04, 0.32, dot(up, uSun));
            vec3 sssTint = mix(vColor.rgb, vec3(0.46, 0.76, 0.94), 0.45);
            totalEmissiveRadiance += sssTint * uSunColor * 0.042 * sunH;
          }
        }`,
      )
      .replace(
        "#include <lights_fragment_end>",
        /* glsl */ `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= 1.0 - clouded * 0.75;
        reflectedLight.directSpecular *= 1.0 - clouded * 0.95;
        reflectedLight.indirectSpecular *= mix(0.68, 1.0, smoothstep(0.7, 1.15, gShade));
        if (gGlint > 0.001) {
          reflectedLight.directSpecular += uSunColor * gGlint * 1.45 * (1.0 - clouded);
        }
        if ((vAux.y > 0.5 || gWet > 0.08 || uIce > 0.5) && uLava < 0.5) {
          float wFres = pow(max(1.0 - max(dot(geometryNormal, geometryViewDir), 0.0), 0.0), 3.6);
          float sheen = vAux.y > 0.5 ? 1.0 : max(gWet * 0.65, uIce * (1.0 - roughnessFactor) * 0.55);
          vec3 skyRefl = mix(vec3(0.06, 0.12, 0.18), uSunColor * 0.42, smoothstep(-0.1, 0.55, dot(normalize(vWPos), uSun)));
          reflectedLight.indirectSpecular += skyRefl * wFres * sheen;
        }`,
      )
      .replace("#include <fog_fragment>", "")
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `#include <opaque_fragment>
        {
          vec3 r = vWPos - cameraPosition;
          float d = length(r);
          vec3 through;
          vec3 l = airlight(cameraPosition, r / d, d, int(min(uAirSteps, 8.0)), through);
          gl_FragColor.rgb = gl_FragColor.rgb * through + l;
          if (uScanOn > 0.0) {
            vec3 up = normalize(vWPos);
            float along = acos(clamp(dot(up, uScanAt), -1.0, 1.0)) * uR;
            float seen = smoothstep(uScanReach, uScanReach * 0.97, along);
            float front = smoothstep(uScanReach * 0.93, uScanReach, along) * seen;
            float h = length(vWPos) - uR;
            float every = d > 9000.0 ? 200.0 : d > 2500.0 ? 80.0 : 20.0;
            float c = abs(fract(h / every - 0.5) - 0.5) / max(fwidth(h / every), 1e-5);
            float contour = 1.0 - smoothstep(0.6, 1.6, c);
            vec2 ll = vec2(atan(up.z, up.x), asin(clamp(up.y, -1.0, 1.0))) * 57.29578;
            float cell = d > 9000.0 ? 10.0 : 2.0;
            vec2 gr = abs(fract(ll / cell - 0.5) - 0.5) / max(fwidth(ll / cell), vec2(1e-5));
            float grid = 1.0 - smoothstep(0.4, 1.4, min(gr.x, gr.y));
            vec4 heat = texture2D(uScanMap, vec2(ll.x / 360.0 + 0.5, ll.y / 180.0 + 0.5));
            vec3 line = vec3(0.95, 0.52, 0.12);
            vec3 col = line * (contour * 0.5 + grid * 0.4);
            col += vec3(0.27, 0.62, 0.1) * heat.r * (0.32 + contour * 0.7);
            col += vec3(0.46, 0.2, 0.8) * heat.g * (0.3 + contour * 0.7);
            col += vec3(0.05, 0.12, 0.2) * heat.b * 0.8;
            col += line * front * 2.0;
            float k = uScanOn * seen;
            gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.3 + col * 1.4, k);
          }
        }`,
      );
  };
  mat.customProgramCacheKey = () => "ground";
  return mat;
}

interface Node extends ChunkRef {
  key: string;
  dir: THREE.Vector3;
  kids: Node[] | null;
}

/** A world drawn as squares that split as they are approached. */
export class Terrain {
  readonly group = new THREE.Group();
  private readonly planet: Planet;
  private readonly mat: THREE.MeshStandardMaterial;
  private readonly index = new THREE.BufferAttribute(chunkIndex(), 1);
  private readonly roots: Node[] = [];
  private readonly live = new Map<string, { mesh: THREE.Mesh; used: number }>();
  private readonly maxLevel: number;
  private readonly wanted: { node: Node; far: number }[] = [];
  private tick = 0;
  split: number;

  constructor(planet: Planet, lib: Library, split: number) {
    this.planet = planet;
    this.split = split;
    this.mat = groundMaterial(lib, planet.biome);
    this.maxLevel = Math.ceil(Math.log2(chunkSpan(planet.radius, 0) / (GRID * 3.2)));
    for (let face = 0; face < 6; face++) this.roots.push(this.node({ face, level: 0, i: 0, j: 0 }));
    for (const r of this.roots) this.build(r);
  }

  private node(c: ChunkRef): Node {
    const n = 2 ** c.level;
    const d = faceDir(c.face, ((c.i + 0.5) / n) * 2 - 1, ((c.j + 0.5) / n) * 2 - 1, { x: 0, y: 0, z: 0 });
    return { ...c, key: chunkKey(c), dir: new THREE.Vector3(d.x, d.y, d.z), kids: null };
  }

  private kids(n: Node): Node[] {
    n.kids ??= [0, 1, 2, 3].map((k) => this.node({ face: n.face, level: n.level + 1, i: n.i * 2 + (k & 1), j: n.j * 2 + (k >> 1) }));
    return n.kids;
  }

  private build(n: Node): void {
    const d = buildChunk(this.planet, n);
    const g = new THREE.BufferGeometry();
    const set = (name: string, a: Float32Array) => g.setAttribute(name, new THREE.BufferAttribute(a, 3));
    set("position", d.position);
    set("normal", d.normal);
    set("color", d.color);
    set("aux", d.aux);
    set("tex", d.tex);
    g.setIndex(this.index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), d.radius);
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.position.set(...d.origin);
    mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    this.live.set(n.key, { mesh, used: this.tick });
  }

  /** Picks what to show from here, then spends up to `ms` meshing what is missing. */
  update(eye: THREE.Vector3, ms: number): void {
    this.tick++;
    this.wanted.length = 0;
    for (const v of this.live.values()) v.mesh.visible = false;
    const R = this.planet.radius;
    const r = eye.length();
    // Past the horizon, plus what a tall mountain would still show over it.
    const horizon = Math.acos(Math.min(1, R / Math.max(r, R + 2))) + Math.acos(R / (R + 1500));
    const at = eye.clone().divideScalar(r);
    const visit = (n: Node) => {
      const span = chunkSpan(R, n.level);
      const angle = Math.acos(Math.min(1, Math.max(-1, n.dir.dot(at))));
      if (n.level > 1 && angle > horizon + (span / R) * 0.8) return;
      const ground = Math.max(0, angle - (span / R) * 0.62) * R;
      const far = Math.hypot(ground, Math.max(0, r - R - 700));
      if (n.level < this.maxLevel && far < span * this.split) {
        const kids = this.kids(n);
        let ready = true;
        for (const k of kids) {
          const have = this.live.get(k.key);
          if (have) have.used = this.tick;
          else {
            ready = false;
            this.wanted.push({ node: k, far: far + k.level });
          }
        }
        if (ready) {
          for (const k of kids) visit(k);
          return;
        }
      }
      const v = this.live.get(n.key)!;
      v.used = this.tick;
      v.mesh.visible = true;
    };
    for (const n of this.roots) visit(n);
    this.wanted.sort((a, b) => a.node.level - b.node.level || a.far - b.far);
    const until = performance.now() + ms;
    for (const w of this.wanted) {
      this.build(w.node);
      if (performance.now() > until) break;
    }
    if (this.tick % 40 === 0 && this.live.size > 700) this.trim();
  }

  /** True when nothing closer is waiting to be meshed. */
  get settled(): boolean {
    return this.wanted.length === 0;
  }
  get count(): number {
    return this.live.size;
  }

  private trim(): void {
    for (const [key, v] of this.live) {
      if (key.split("/")[1] === "0" || this.tick - v.used < 300) continue;
      v.mesh.geometry.setIndex(null);
      v.mesh.geometry.dispose();
      this.group.remove(v.mesh);
      this.live.delete(key);
    }
  }

  dispose(): void {
    for (const v of this.live.values()) v.mesh.geometry.dispose();
    this.live.clear();
    this.mat.dispose();
  }
}

/** The cloud deck, seen from both sides. */
export function cloudDeck(lib: Library, radius: number, biome: BiomeDef, lite = false): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const c = biome.clouds!;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...shared, ...cloudUniforms, tNoise: { value: lib.noise } },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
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
      ${CLOUD_NOISE}
      void main() {
        #include <logdepthbuf_fragment>
        vec3 d = normalize(vW);
        vec3 ray = vW - cameraPosition;
        float far = length(ray);
        ray /= far;
        float a = cover(d, 1.0);
        if (a < 0.004) discard;
        // Two directional samples towards the sun give volumetric cumulus relief and crisp shadowed bellies.
        float toward1 = cover(normalize(d + uSun * 0.0085), 0.0);
        float toward2 = cover(normalize(d + uSun * 0.024), 0.0);
        float toward = toward1 * 0.62 + toward2 * 0.38;
        float c = dot(d, uSun);
        vec3 sun = sunThrough(uCloud.y, c) * uSunColor;
        bool under = length(cameraPosition) < length(vW);
        float body = mix(1.22, under ? 0.30 : 0.44, smoothstep(0.06, 0.88, toward));
        float rim = pow(max(dot(ray, uSun), 0.0), 8.0) * smoothstep(0.95, 0.12, a) * 2.3;
        float dusk = smoothstep(-0.16, 0.08, c) * smoothstep(0.42, 0.04, c);
        vec3 tint = mix(uCloudColor * 1.08, uCloudColor * vec3(1.28, 0.84, 0.62), dusk * 0.72);
        vec3 col = tint * (sun * (body * 1.05 * smoothstep(-0.12, 0.32, c + 0.10) + rim) + 0.065 * smoothstep(-0.28, 0.22, c));
        vec3 through;
        vec3 l = airlight(cameraPosition, ray, far, int(min(uAirSteps, 6.0)), through);
        float near = smoothstep(60.0, 900.0, far);
        gl_FragColor = vec4(col * through + l, a * 0.96 * near);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius + c.height, lite ? 64 : 160, lite ? 40 : 100), mat);
  m.renderOrder = 6;
  return m;
}
