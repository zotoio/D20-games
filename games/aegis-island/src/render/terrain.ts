import * as THREE from "three";
import { CELL, GRID, HALF, LAVA_LEVEL, ROAD_BIAS, ROAD_SPAN, WORLD_SIZE, type World } from "../world/types.ts";
import { patch, shared, type MaterialLibrary } from "./materials.ts";
import { waterNormals } from "./textures.ts";

const CHUNK_QUADS = 64;
const CHUNKS = (GRID - 1) / CHUNK_QUADS;
const STEPS = [1, 2, 4, 8] as const;

interface Chunk {
  mesh: THREE.Mesh;
  lods: (THREE.BufferGeometry | undefined)[];
  cx: number;
  cz: number;
  ix: number;
  iz: number;
  lod: number;
}

/** GPU copies of the world grids, shared by terrain, grass and water. */
export class WorldTextures {
  readonly height: THREE.DataTexture;
  readonly normal: THREE.DataTexture;
  readonly splatA: THREE.DataTexture;
  readonly splatB: THREE.DataTexture;

  constructor(world: World) {
    const grid = (data: ArrayBufferView<ArrayBuffer>, format: THREE.PixelFormat, type: THREE.TextureDataType, filter: THREE.MagnificationTextureFilter) => {
      const t = new THREE.DataTexture(data as never, GRID, GRID, format, type);
      t.magFilter = filter;
      t.minFilter = filter;
      t.needsUpdate = true;
      return t;
    };
    this.height = grid(world.height as Float32Array<ArrayBuffer>, THREE.RedFormat, THREE.FloatType, THREE.NearestFilter);
    const n = new Uint8Array(GRID * GRID * 4);
    const h = world.height;
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const k = z * GRID + x;
        const dx = h[x > 0 ? k - 1 : k]! - h[x < GRID - 1 ? k + 1 : k]!;
        const dz = h[z > 0 ? k - GRID : k]! - h[z < GRID - 1 ? k + GRID : k]!;
        const inv = 1 / Math.hypot(dx, 2 * CELL, dz);
        n[k * 4] = (dx * inv * 0.5 + 0.5) * 255;
        n[k * 4 + 1] = (dz * inv * 0.5 + 0.5) * 255;
        // Cheap horizon occlusion: valleys and road cuts darken, crests stay open.
        const at = (ox: number, oz: number) => h[Math.min(GRID - 1, Math.max(0, z + oz)) * GRID + Math.min(GRID - 1, Math.max(0, x + ox))]!;
        const around = (at(-5, 0) + at(5, 0) + at(0, -5) + at(0, 5) + at(-3, -3) + at(3, 3) + at(3, -3) + at(-3, 3)) / 8;
        n[k * 4 + 2] = Math.max(0, Math.min(255, 215 - (around - h[k]!) * 26));
        n[k * 4 + 3] = 255;
      }
    }
    this.normal = grid(n, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter);
    this.splatA = grid(world.splatA as Uint8Array<ArrayBuffer>, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter);
    this.splatB = grid(world.splatB as Uint8Array<ArrayBuffer>, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter);
  }

  dispose(): void {
    this.height.dispose();
    this.normal.dispose();
    this.splatA.dispose();
    this.splatB.dispose();
  }
}

const TERRAIN_PARS = /* glsl */ `
uniform sampler2D tNormal; uniform sampler2D tSplatA; uniform sampler2D tSplatB; uniform sampler2D tNoise; uniform sampler2D tMicro;
uniform highp sampler2DArray tAlb; uniform highp sampler2DArray tDet;
uniform vec4 uMouth[2]; uniform vec4 uMouthDir[2];
vec4 terDet; vec3 terN; float terLava; float terGlow;
vec4 hexA(float layer, vec2 uv, vec2 dx, vec2 dy, float m) {
  // Rotated irrational-scale secondary tap breaks macro tiling without extra texture memory.
  mat2 rot = mat2(0.809, -0.588, 0.588, 0.809) * 0.371;
  vec4 a = textureGrad(tAlb, vec3(uv, layer), dx, dy);
  vec4 b = textureGrad(tAlb, vec3(rot * uv + vec2(0.317, 0.713), layer), rot * dx, rot * dy);
  return mix(a, b, m);
}`;

const TERRAIN_MAP = /* glsl */ `
{
  for (int i = 0; i < 2; i++) {
    vec2 rel = vWPos.xz - uMouth[i].xz;
    float s = dot(rel, uMouthDir[i].xy);
    float l = abs(-rel.x * uMouthDir[i].y + rel.y * uMouthDir[i].x);
    float up = vWPos.y - uMouth[i].y;
    if (s > -2.6 && s < 16.0 && l < 5.6 && up > 0.12 && up < 9.0) discard;
  }
  vec2 guv = (vWPos.xz + ${HALF.toFixed(1)}) / ${CELL.toFixed(1)};
  vec2 gt = (guv + 0.5) / ${GRID.toFixed(1)};
  vec4 nm = texture2D(tNormal, gt);
  vec3 gn = vec3(nm.r * 2.0 - 1.0, 0.0, nm.g * 2.0 - 1.0);
  gn.y = sqrt(max(0.05, 1.0 - dot(gn.xz, gn.xz)));
  vec4 sa = texture2D(tSplatA, gt);
  vec4 sb = texture2D(tSplatB, gt);
  vec2 p = vWPos.xz;
  vec3 big = texture2D(tNoise, p * 0.0043).rgb;
  vec3 mid = texture2D(tNoise, p * 0.031).rgb;
  float dist = length(vWPos - cameraPosition);
  float far = clamp(0.25 + dist * 0.006 + (big.g - 0.5) * 1.4, 0.0, 1.0);

  float sd = sb.b * ${ROAD_SPAN.toFixed(1)} - ${ROAD_BIAS.toFixed(1)} + (mid.g - 0.5) * mix(1.7, 0.12, sb.a);
  float road = 1.0 - smoothstep(-0.35, 0.35, sd);
  float paved = road * step(0.5, sb.a);
  float dirt = road * (1.0 - step(0.5, sb.a));
  float steep = smoothstep(0.86, 0.68, gn.y + (mid.r - 0.5) * 0.22);

  float w[6];
  w[0] = sa.r; w[1] = sa.g; w[2] = max(sa.b, steep * (1.0 - sa.a)); w[3] = sa.a; w[4] = 0.0; w[5] = sb.g;
  float keep = 1.0 - w[2] * 0.92;
  w[0] *= keep; w[1] *= keep; w[5] *= keep;
  w[1] += dirt * 1.4; w[0] *= 1.0 - dirt * 0.7;
  for (int i = 0; i < 6; i++) w[i] *= 1.0 - paved;
  w[4] = paved;

  vec2 dx = dFdx(p), dy = dFdy(p);
  vec4 alb = vec4(0.0); vec4 det = vec4(0.0); float tot = 0.0;
  float tiles[6];
  tiles[0] = 0.27; tiles[1] = 0.2; tiles[2] = 0.13; tiles[3] = 0.17; tiles[4] = 0.24; tiles[5] = 0.22;
  for (int i = 0; i < 6; i++) {
    if (w[i] < 0.015) continue;
    float k = tiles[i];
    float layer = float(i);
    vec4 a; vec4 d;
    if (i == 2) {
      // Cliffs project from the side so basalt never smears down a slope.
      vec3 bw = pow(abs(gn) + 0.001, vec3(3.0)); bw /= bw.x + bw.y + bw.z;
      vec3 q = vWPos * k; vec3 qx = dFdx(vWPos) * k, qy = dFdy(vWPos) * k;
      a = textureGrad(tAlb, vec3(q.zy, layer), qx.zy, qy.zy) * bw.x + textureGrad(tAlb, vec3(q.xz, layer), qx.xz, qy.xz) * bw.y + textureGrad(tAlb, vec3(q.xy, layer), qx.xy, qy.xy) * bw.z;
      d = textureGrad(tDet, vec3(q.zy, layer), qx.zy, qy.zy) * bw.x + textureGrad(tDet, vec3(q.xz, layer), qx.xz, qy.xz) * bw.y + textureGrad(tDet, vec3(q.xy, layer), qx.xy, qy.xy) * bw.z;
      vec4 a2 = textureGrad(tAlb, vec3(q.zy * 0.23, layer), qx.zy * 0.23, qy.zy * 0.23) * (bw.x + bw.z) + textureGrad(tAlb, vec3(q.xz * 0.23, layer), qx.xz * 0.23, qy.xz * 0.23) * bw.y;
      a = mix(a, a2, 0.45);
    } else {
      a = hexA(layer, p * k, dx * k, dy * k, far);
      d = textureGrad(tDet, vec3(p * k, layer), dx * k, dy * k);
    }
    float bw2 = w[i] * (0.25 + a.a * 1.5);
    bw2 *= bw2;
    alb += a * bw2; det += d * bw2; tot += bw2;
  }
  alb /= max(tot, 1e-4); det /= max(tot, 1e-4);

  // Close-range micro-detail normal, roughness breakup, micro-AO & drifting cloud shadows.
  float mFade = 1.0 - smoothstep(3.0, 48.0, dist);
  vec4 mic = texture2D(tMicro, p * 1.45);
  float cShadowNoise = texture2D(tNoise, p * 0.0024 + uWind * uTime * 0.0018).r * 0.68
                     + texture2D(tNoise, p * 0.0068 - uWind * uTime * 0.0026 + 0.31).g * 0.32;
  float cloudShadow = 1.0 - smoothstep(0.56, 0.82, cShadowNoise) * 0.26 * (1.0 - uNight) * (1.0 - uUnder);
  diffuseColor.rgb = alb.rgb * mix(0.68, 1.32, big.r) * mix(0.86, 1.14, mid.b) * nm.b * 1.12 * mix(1.0, 0.85 + 0.22 * mic.a, mFade) * cloudShadow;
  // Richer meadow hue diversity: sunlit olive-gold flats, cool emerald hollows, darker volcanic basalt, warm golden sand.
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 1.02, 0.54), sa.r * big.b * 0.68);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.05, 0.72), sa.r * smoothstep(0.55, 0.88, big.r) * 0.42);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.76, 0.69, 0.56), sa.g * 0.68);
  diffuseColor.rgb *= mix(1.0, 0.62, clamp(w[2] + sb.g * 0.7, 0.0, 1.0));
  det.b = clamp(det.b + (mic.b - 0.5) * 0.14 * mFade, 0.05, 1.0);
  det.b = mix(det.b, max(det.b, 0.84), sa.g * (1.0 - road));

  // Wet sand and seabed.
  float wet = smoothstep(1.5, 0.1, vWPos.y + (mid.r - 0.5) * 0.7);
  diffuseColor.rgb *= mix(1.0, 0.48, wet);
  det.b = mix(det.b, 0.18, wet * 0.78);

  // Road paint, damp city street reflection sheen & the AEGIS guide strips set into the shoulders.
  float edge = smoothstep(0.09, 0.03, abs(sd + 0.55)) * paved;
  float seg = step(0.32, fract((p.x + p.y) * 0.11));
  terGlow = edge * seg;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03), edge);
  diffuseColor.rgb *= 1.0 - 0.34 * paved * smoothstep(0.5, 0.72, mid.g);
  det.b = mix(det.b, 0.16, paved * smoothstep(0.45, 0.68, big.g + mid.r * 0.25) * 0.88);

  // Rain darkens the ground, then pools in the flat hollows.
  float flat1 = smoothstep(0.972, 0.996, gn.y);
  float dip = big.g * 0.55 + mid.r * 0.35 + (0.5 - alb.a) * 0.3;
  float pool = uWet * flat1 * smoothstep(0.66 - uWet * 0.2, 0.74 - uWet * 0.2, dip + paved * 0.06) * (1.0 - wet);
  float soak = uWet * (1.0 - wet) * (1.0 - sb.r);
  diffuseColor.rgb *= mix(1.0, 0.65, soak);
  det.b = mix(det.b, det.b * 0.58, soak);
  pool *= 1.0 - smoothstep(0.1, 0.4, sb.r);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.44 + vec3(0.004, 0.006, 0.006), pool);
  det.b = mix(det.b, 0.04, pool);
  det.xy = mix(det.xy, vec2(0.5), pool);
  if (pool > 0.05 && uRain > 0.02 && dist < 32.0) {
    vec2 rp = p * 2.6; vec2 rc = floor(rp);
    float phase = h21(rc); float beat = uTime * 1.6 + phase * 7.0;
    vec2 off = rp - rc - 0.5 - (vec2(h21(rc + floor(beat)), h21(rc.yx + floor(beat) + 3.0)) - 0.5) * 0.5;
    float rd = length(off); float rt = fract(beat);
    float ring = sin((rd - rt * 0.5) * 46.0) * smoothstep(0.09, 0.0, abs(rd - rt * 0.45)) * (1.0 - rt);
    det.xy += off / max(rd, 0.02) * ring * 0.24 * min(1.0, uRain) * pool * (1.0 - dist / 32.0);
  }

  // Smooth flowing volcanic caldera lava channels down outer gullies (no speckled red dots or inner-cliff flood).
  terLava = sb.r * (1.0 - road);
  float vAng = atan(vWPos.z, vWPos.x);
  float vWarp = texture2D(tNoise, p * 0.0085).r * 1.9 + texture2D(tNoise, p * 0.021).g * 0.55;
  float gully = smoothstep(0.79, 0.96, sin(vAng * 5.0 + vWarp));
  float outerFlank = smoothstep(0.14, 0.42, 1.0 - gn.y) * smoothstep(105.0, 145.0, length(vWPos.xz));
  float coneChute = smoothstep(42.0, 96.0, vWPos.y) * gully * outerFlank * smoothstep(0.28, 0.62, w[2] + sb.g);
  terLava = max(terLava, coneChute * 0.90);
  float crust = texture2D(tNoise, p * 0.044 + vec2(uTime * 0.004, uTime * 0.002)).g * 0.65 + texture2D(tNoise, p * 0.105 - uTime * 0.003).b * 0.35;
  terLava *= smoothstep(0.56, 0.20, crust + (0.55 - terLava) * 0.22);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.010, 0.010), min(1.0, max(sb.r, coneChute * 0.85) * 2.2) * (1.0 - road));

  float nf = 1.0 / (1.0 + dist * 0.011);
  vec2 nPerturb = (det.xy - 0.5) * 2.0 * nf + (mic.xy - 0.5) * 0.72 * mFade * (1.0 - pool);
  terN = normalize(mix(gn, vec3(0.0, 1.0, 0.0), pool * 0.82) + vec3(nPerturb.x, 0.0, nPerturb.y));
  terDet = det;
}`;

export class Terrain {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshStandardMaterial;
  private readonly chunks: Chunk[] = [];
  private readonly world: World;
  private readonly arrays: { albedo: THREE.DataArrayTexture; detail: THREE.DataArrayTexture };
  private readonly indices: THREE.BufferAttribute[] = [];

  constructor(world: World, tex: WorldTextures, lib: MaterialLibrary) {
    this.world = world;
    this.arrays = lib.array(["jungle", "sand", "basalt", "concrete", "asphalt", "ash"]);
    this.material = patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), "terrain", (s) => {
      s.uniforms.tNormal = { value: tex.normal };
      s.uniforms.tSplatA = { value: tex.splatA };
      s.uniforms.tSplatB = { value: tex.splatB };
      s.uniforms.tNoise = { value: lib.noise };
      s.uniforms.tMicro = { value: lib.micro };
      s.uniforms.tAlb = { value: this.arrays.albedo };
      s.uniforms.tDet = { value: this.arrays.detail };
      s.uniforms.uMouth = { value: world.mouths.map((m) => new THREE.Vector4(m.x, m.floor, m.z, 0)) };
      s.uniforms.uMouthDir = { value: world.mouths.map((m) => new THREE.Vector4(m.dx, m.dz, 0, 0)) };
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>\n${TERRAIN_PARS}`)
        .replace("#include <map_fragment>", TERRAIN_MAP)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = terDet.b;")
        .replace("#include <normal_fragment_maps>", "normal = normalize(mat3(viewMatrix) * terN);")
        .replace(
          "#include <emissivemap_fragment>",
          `float lavaPulse = 0.88 + 0.18 * sin(uTime * 1.4 + vWPos.x * 0.25 + vWPos.z * 0.19);
           vec3 lavaCol = mix(vec3(0.88, 0.08, 0.004), vec3(1.0, 0.48, 0.06), smoothstep(0.18, 0.86, terLava));
           totalEmissiveRadiance += lavaCol * pow(max(0.0, terLava), 1.45) * 2.1 * lavaPulse;
           totalEmissiveRadiance += vec3(1.0, 0.3, 0.16) * terGlow * mix(0.55, 2.4, uNight) * mains();
           // Grazing sky-reflection sheen (SSR approximation) on wet asphalt city streets.
           float ssrWet = clamp((1.0 - terDet.b) * 1.15 - 0.55, 0.0, 1.0) * (1.0 - uUnder);
           if (ssrWet > 0.01) {
             vec3 sv = normalize(cameraPosition - vWPos);
             vec3 sr = reflect(-sv, terN);
             float sfr = pow(1.0 - clamp(dot(sv, terN), 0.0, 1.0), 3.2);
             totalEmissiveRadiance += mix(uSkyHorizon, uSkyZenith, pow(clamp(sr.y, 0.0, 1.0), 0.6)) * ssrWet * sfr * 0.72;
           }`,
        );
    });

    for (const step of STEPS) this.indices.push(chunkIndex(CHUNK_QUADS / step));
    for (let j = 0; j < CHUNKS; j++) {
      for (let i = 0; i < CHUNKS; i++) {
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        const size = CHUNK_QUADS * CELL;
        const chunk: Chunk = { mesh, lods: [], cx: (i + 0.5) * size - HALF, cz: (j + 0.5) * size - HALF, ix: i * CHUNK_QUADS, iz: j * CHUNK_QUADS, lod: -1 };
        this.chunks.push(chunk);
        this.group.add(mesh);
        this.setLod(chunk, STEPS.length - 1);
      }
    }
  }

  private setLod(chunk: Chunk, lod: number): void {
    if (chunk.lod === lod) return;
    chunk.lod = lod;
    chunk.mesh.geometry = chunk.lods[lod] ??= this.build(chunk, lod);
  }

  private build(chunk: Chunk, lod: number): THREE.BufferGeometry {
    const step = STEPS[lod]!;
    const n = CHUNK_QUADS / step;
    const side = n + 1;
    const pos = new Float32Array((side * side + side * 4) * 3);
    let o = 0;
    let lo = 1e9;
    let hi = -1e9;
    const put = (gx: number, gz: number, drop: number) => {
      const y = this.world.height[gz * GRID + gx]!;
      pos[o++] = gx * CELL - HALF;
      pos[o++] = y - drop;
      pos[o++] = gz * CELL - HALF;
      lo = Math.min(lo, y - drop);
      hi = Math.max(hi, y);
    };
    for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) put(chunk.ix + x * step, chunk.iz + z * step, 0);
    const skirt = 1.2 + step * 1.4;
    for (let x = 0; x <= n; x++) put(chunk.ix + x * step, chunk.iz, skirt);
    for (let x = 0; x <= n; x++) put(chunk.ix + x * step, chunk.iz + CHUNK_QUADS, skirt);
    for (let z = 0; z <= n; z++) put(chunk.ix, chunk.iz + z * step, skirt);
    for (let z = 0; z <= n; z++) put(chunk.ix + CHUNK_QUADS, chunk.iz + z * step, skirt);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const nrm = new Int8Array((pos.length / 3) * 4);
    for (let i = 0; i < nrm.length; i += 4) nrm[i + 1] = 127;
    g.setAttribute("normal", new THREE.BufferAttribute(nrm, 4, true));
    g.setIndex(this.indices[lod]!);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(chunk.cx, (lo + hi) / 2, chunk.cz), Math.hypot(CHUNK_QUADS * CELL * 0.71, (hi - lo) / 2));
    return g;
  }

  update(cam: THREE.Vector3, detail: number): void {
    for (const c of this.chunks) {
      const d = Math.max(Math.abs(cam.x - c.cx), Math.abs(cam.z - c.cz)) - 64;
      const r = 60 * detail;
      this.setLod(c, d < r ? 0 : d < r * 3 ? 1 : d < r * 7 ? 2 : 3);
    }
  }

  dispose(): void {
    for (const c of this.chunks) for (const g of c.lods) g?.dispose();
    this.material.dispose();
    this.arrays.albedo.dispose();
    this.arrays.detail.dispose();
  }
}

function chunkIndex(n: number): THREE.BufferAttribute {
  const side = n + 1;
  const idx: number[] = [];
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const a = z * side + x;
      idx.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
    }
  }
  const base = side * side;
  const strip = (edge: (i: number) => number, skirt: number, flip: boolean) => {
    for (let i = 0; i < n; i++) {
      const a = edge(i);
      const b = edge(i + 1);
      const c = skirt + i;
      const d = skirt + i + 1;
      if (flip) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  };
  strip((i) => i, base, false);
  strip((i) => n * side + i, base + side, true);
  strip((i) => i * side, base + side * 2, true);
  strip((i) => i * side + n, base + side * 3, false);
  return new THREE.BufferAttribute(new Uint16Array(idx), 1);
}

/**
 * AAA Ocean: three animated normal wave bands (swell, chop, capillary ripples), Schlick Fresnel
 * sky reflections, crisp dancing sun/moon glints, Beer-Lambert depth tint, shallow caustics,
 * and lacy surging shoreline foam.
 */
export function createOcean(tex: WorldTextures): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const normals = waterNormals(512);
  const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0.08, envMapIntensity: 1.55, transparent: true }), "ocean", (s) => {
    s.uniforms.tWater = { value: normals };
    s.uniforms.tHeight = { value: tex.height };
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform sampler2D tWater; uniform highp sampler2D tHeight; vec3 seaN; float seaFoam; vec3 seaRefl; float seaGlint;`)
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        vec2 g = (vWPos.xz + ${HALF.toFixed(1)}) / ${CELL.toFixed(1)};
        float bed = -31.0;
        if (g.x > 0.0 && g.y > 0.0 && g.x < ${(GRID - 1).toFixed(1)} && g.y < ${(GRID - 1).toFixed(1)}) {
          ivec2 i = ivec2(g); vec2 f = fract(g);
          bed = mix(mix(texelFetch(tHeight, i, 0).r, texelFetch(tHeight, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(tHeight, i + ivec2(0, 1), 0).r, texelFetch(tHeight, i + ivec2(1, 1), 0).r, f.x), f.y);
        }
        float depth = max(0.0, vWPos.y - bed);
        float wd = length(vWPos - cameraPosition);
        vec3 viewW = normalize(cameraPosition - vWPos);
        float chop = clamp(length(uWind) * 0.95, 0.45, 2.3);
        vec2 wDrift = uWind * uTime * 0.014;
        // Three wave scales: broad ocean swell, medium wind chop, fine capillary ripples.
        vec4 n1 = texture2D(tWater, vWPos.xz * 0.042 + wDrift * 0.95 + uTime * vec2(0.011, 0.007));
        vec4 n2 = texture2D(tWater, vWPos.zx * 0.013 - wDrift * 0.45 - uTime * vec2(0.0055, 0.004));
        vec4 n3 = texture2D(tWater, vWPos.xz * 0.145 + vec2(-uTime * 0.024, uTime * 0.019));
        float capFade = 1.0 - smoothstep(14.0, 140.0, wd);
        vec2 nn = ((n1.xy - 0.5) * 0.52 + (n2.xy - 0.5) * 0.78 + (n3.xy - 0.5) * 0.36 * capFade) * mix(0.58, 1.08, chop);
        seaN = normalize(vec3(nn.x, 1.0 + wd * 0.0011, nn.y));

        // Schlick Fresnel sky reflection + sun specular sparkle.
        float ndv = clamp(dot(seaN, viewW), 0.0, 1.0);
        float fresnel = 0.025 + 0.975 * pow(1.0 - ndv, 4.6);
        vec3 reflDir = reflect(-viewW, seaN);
        vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, pow(clamp(reflDir.y, 0.0, 1.0), 0.65));
        seaRefl = skyRefl * fresnel * (1.0 - uUnder);
        vec3 halfV = normalize(uSunDir + viewW);
        float ndh = max(dot(seaN, halfV), 0.0);
        seaGlint = (pow(ndh, 420.0) * 3.4 + pow(ndh, 52.0) * 0.32) * (1.0 - uUnder);

        // Surging shoreline foam + shallow seabed sunlight caustics + deep whitecaps.
        float surge = sin(depth * 2.9 - uTime * 1.15 + n2.b * 5.2) * 0.5 + 0.5;
        float shoreBand = smoothstep(1.65, 0.0, depth + n1.b * 0.65 - surge * 0.55);
        float lipFoam = smoothstep(0.32, 0.0, depth) * 0.85;
        float whitecap = smoothstep(0.92 - max(0.0, chop - 1.0) * 0.28, 1.0, n1.b * n2.b * 1.78) * 0.38;
        seaFoam = clamp((shoreBand * (0.42 + n3.b * 1.1) + lipFoam + whitecap) * (0.4 + n1.b * 1.1), 0.0, 1.0);

        // Beer-Lambert depth absorption + animated shallow caustics.
        vec3 shallow = vec3(0.048, 0.275, 0.265);
        vec3 deepCol = vec3(0.004, 0.032, 0.062);
        vec3 waterCol = mix(shallow, deepCol, 1.0 - exp(-depth * 0.165));
        float caust = pow(clamp(n1.b * n3.b * 2.3, 0.0, 1.0), 2.4) * exp(-depth * 0.42) * (1.0 - uNight * 0.85);
        waterCol += vec3(0.14, 0.38, 0.36) * caust * 0.55;
        waterCol = mix(waterCol, skyRefl * 0.88, fresnel * 0.72);
        diffuseColor.rgb = mix(waterCol, vec3(0.84, 0.9, 0.91), seaFoam);
        diffuseColor.a = clamp(0.46 + depth * 0.22 + fresnel * 0.42 + seaFoam, 0.0, 0.992) * smoothstep(0.0, 0.1, depth);`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness + min(1.0, uRain) * 0.16, 0.78, seaFoam);")
      .replace("#include <normal_fragment_maps>", "normal = normalize(mat3(viewMatrix) * seaN);")
      .replace(
        "#include <emissivemap_fragment>",
        "totalEmissiveRadiance += uSunColor * seaGlint * (1.0 - seaFoam * 0.85) + seaRefl * 0.18 * (1.0 - seaFoam);",
      );
  });
  const geo = new THREE.PlaneGeometry(WORLD_SIZE * 5, WORLD_SIZE * 5, 1, 1).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  mesh.renderOrder = 1;
  mat.addEventListener("dispose", () => normals.dispose());
  return mesh;
}

/**
 * Caldera magma lake: dark cooling fractured basalt crust plates with normal-perturbed edges,
 * flowing thermal convection glow, bubbling incandescent fissures, and rim cooling.
 */
export function createLavaLake(world: World, lib: MaterialLibrary): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const lavaPair = lib.pair("lava_crust");
  const mat = patch(new THREE.MeshStandardMaterial({ color: 0x0b0908, roughness: 0.76, metalness: 0.08 }), "lava-lake", (s) => {
    s.uniforms.tNoise = { value: lib.noise };
    s.uniforms.tLavaAlb = { value: lavaPair.albedo };
    s.uniforms.tLavaDet = { value: lavaPair.detail };
    s.uniforms.uCaldera = { value: new THREE.Vector3(world.volcano.x, world.volcano.z, world.volcano.rim - 4) };
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D tNoise; uniform sampler2D tLavaAlb; uniform sampler2D tLavaDet;\nuniform vec3 uCaldera;\nfloat lavaHeat; vec3 lavaN;")
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        vec2 lp = vWPos.xz * 0.0155;
        vec2 warp = texture2D(tNoise, lp * 0.58 + uTime * vec2(0.0038, -0.0026)).rg - 0.5;
        float a = texture2D(tNoise, lp + warp * 0.62 + uTime * vec2(0.0048, -0.0032)).g;
        float aX = texture2D(tNoise, lp + vec2(0.012, 0.0) + warp * 0.62 + uTime * vec2(0.0048, -0.0032)).g;
        float aZ = texture2D(tNoise, lp + vec2(0.0, 0.012) + warp * 0.62 + uTime * vec2(0.0048, -0.0032)).g;
        float b = texture2D(tNoise, lp * 2.85 - warp * 0.85 - uTime * vec2(0.0065, 0.0042)).b;
        float fine = texture2D(tNoise, lp * 7.2 + uTime * 0.004).r;
        vec2 luv = vWPos.xz * 0.075 + warp * 0.25 + uTime * vec2(0.0032, -0.0022);
        vec4 lcAlb = texture2D(tLavaAlb, luv);
        vec4 lcDet = texture2D(tLavaDet, luv);
        // Cooling dark obsidian-basalt crust plates (~86% coverage) broken by razor-sharp crimson-to-amber molten fissures.
        float seam = smoothstep(0.84, 0.992, 1.0 - abs(a * 2.0 - 1.0) * 3.8);
        float crack2 = smoothstep(0.88, 0.994, 1.0 - abs(b * 2.0 - 1.0) * 4.4);
        float rimDist = distance(vWPos.xz, uCaldera.xy) / max(uCaldera.z, 1.0);
        float rimCool = 1.0 - smoothstep(0.72, 1.0, rimDist) * 0.78;
        float bubble = pow(smoothstep(0.86, 0.985, fine * b * 1.38), 3.4) * 0.34;
        float heat = clamp(max(seam * 1.05, crack2 * 0.74) + bubble, 0.0, 1.15);
        heat *= rimCool * (0.92 + 0.08 * sin(uTime * 0.95 + a * 12.0));
        lavaHeat = clamp(heat, 0.0, 1.15);
        // Photorealistic cooled pahoehoe lava crust plates with sharp Sobel normals between glowing fissures.
        float crust = 1.0 - smoothstep(0.06, 0.32, lavaHeat);
        vec3 crustCol = lcAlb.rgb * (0.38 + 0.52 * fine);
        diffuseColor.rgb = mix(vec3(0.012, 0.003, 0.002), crustCol, crust);
        lavaN = normalize(vec3((a - aX) * 16.0 * crust + (lcDet.x - 0.5) * 2.6 * crust, 1.0, (a - aZ) * 16.0 * crust + (lcDet.y - 0.5) * 2.6 * crust));`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(0.28, 0.62, 1.0 - smoothstep(0.1, 0.42, lavaHeat));")
      .replace("#include <normal_fragment_maps>", "normal = normalize(mat3(viewMatrix) * lavaN);")
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `
        vec3 deepRed = vec3(0.55, 0.012, 0.001);
        vec3 brightOrange = vec3(0.95, 0.19, 0.008);
        vec3 coreGold = vec3(1.0, 0.58, 0.10);
        vec3 magmaCol = mix(deepRed, brightOrange, smoothstep(0.16, 0.68, lavaHeat));
        magmaCol = mix(magmaCol, coreGold, smoothstep(0.76, 1.08, lavaHeat));
        totalEmissiveRadiance += magmaCol * pow(max(0.0, lavaHeat - 0.08), 1.9) * 1.25;`,
      );
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(world.volcano.rim - 4, 72).rotateX(-Math.PI / 2), mat);
  mesh.position.set(world.volcano.x, LAVA_LEVEL, world.volcano.z);
  return mesh;
}

export { shared };
