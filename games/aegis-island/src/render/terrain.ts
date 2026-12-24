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
uniform sampler2D tNormal; uniform sampler2D tSplatA; uniform sampler2D tSplatB; uniform sampler2D tNoise;
uniform highp sampler2DArray tAlb; uniform highp sampler2DArray tDet;
uniform vec4 uMouth[2]; uniform vec4 uMouthDir[2];
vec4 terDet; vec3 terN; float terLava; float terGlow;
vec4 hexA(float layer, vec2 uv, vec2 dx, vec2 dy, float m) {
  // Two rotated scales hide the repeat without extra texture memory.
  vec4 a = textureGrad(tAlb, vec3(uv, layer), dx, dy);
  vec4 b = textureGrad(tAlb, vec3(uv.yx * 0.37 + 0.31, layer), dx.yx * 0.37, dy.yx * 0.37);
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
  diffuseColor.rgb = alb.rgb * mix(0.72, 1.28, big.r) * mix(0.88, 1.12, mid.b) * nm.b * 1.12;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.98, 0.6), sa.r * big.b * 0.6);

  // Wet sand and seabed.
  float wet = smoothstep(1.5, 0.1, vWPos.y + (mid.r - 0.5) * 0.7);
  diffuseColor.rgb *= mix(1.0, 0.5, wet);
  det.b = mix(det.b, 0.22, wet * 0.75);

  // Road paint and the AEGIS guide strips set into the shoulders.
  float edge = smoothstep(0.09, 0.03, abs(sd + 0.55)) * paved;
  float seg = step(0.32, fract((p.x + p.y) * 0.11));
  terGlow = edge * seg;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03), edge);
  diffuseColor.rgb *= 1.0 - 0.3 * paved * smoothstep(0.55, 0.75, mid.g);
  det.b = mix(det.b, 0.32, paved * smoothstep(0.62, 0.72, big.g + mid.r * 0.2) * 0.8);

  // Rain darkens the ground, then pools in the flat hollows.
  float flat1 = smoothstep(0.972, 0.996, gn.y);
  float dip = big.g * 0.55 + mid.r * 0.35 + (0.5 - alb.a) * 0.3;
  float pool = uWet * flat1 * smoothstep(0.66 - uWet * 0.2, 0.74 - uWet * 0.2, dip + paved * 0.06) * (1.0 - wet);
  float soak = uWet * (1.0 - wet) * (1.0 - sb.r);
  diffuseColor.rgb *= mix(1.0, 0.66, soak);
  det.b = mix(det.b, det.b * 0.62, soak);
  pool *= 1.0 - smoothstep(0.1, 0.4, sb.r);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3(0.004, 0.006, 0.006), pool);
  det.b = mix(det.b, 0.045, pool);
  det.xy = mix(det.xy, vec2(0.5), pool);
  if (pool > 0.05 && uRain > 0.02 && dist < 30.0) {
    vec2 rp = p * 2.6; vec2 rc = floor(rp);
    float phase = h21(rc); float beat = uTime * 1.6 + phase * 7.0;
    vec2 off = rp - rc - 0.5 - (vec2(h21(rc + floor(beat)), h21(rc.yx + floor(beat) + 3.0)) - 0.5) * 0.5;
    float rd = length(off); float rt = fract(beat);
    float ring = sin((rd - rt * 0.5) * 46.0) * smoothstep(0.09, 0.0, abs(rd - rt * 0.45)) * (1.0 - rt);
    det.xy += off / max(rd, 0.02) * ring * 0.22 * min(1.0, uRain) * pool * (1.0 - dist / 30.0);
  }

  terLava = sb.r * (1.0 - road);
  float crust = texture2D(tNoise, p * 0.052 + vec2(uTime * 0.004, uTime * 0.0026)).g * 0.62 + texture2D(tNoise, p * 0.19 - uTime * 0.003).b * 0.38;
  terLava *= smoothstep(0.66, 0.34, crust + (0.5 - terLava) * 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), min(1.0, sb.r * 1.6) * (1.0 - road));

  float nf = 1.0 / (1.0 + dist * 0.012);
  terN = normalize(mix(gn, vec3(0.0, 1.0, 0.0), pool * 0.8) + vec3(det.x - 0.5, 0.0, det.y - 0.5) * 2.0 * nf);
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
          `totalEmissiveRadiance += mix(vec3(1.0, 0.1, 0.012), vec3(1.0, 0.42, 0.08), terLava) * terLava * 5.2;
           totalEmissiveRadiance += vec3(1.0, 0.3, 0.16) * terGlow * mix(0.5, 2.2, uNight) * mains();`,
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

/** Ocean with depth-tinted colour, shoreline foam and two scrolling normal layers. */
export function createOcean(tex: WorldTextures): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const normals = waterNormals();
  const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.09, metalness: 0, transparent: true }), "ocean", (s) => {
    s.uniforms.tWater = { value: normals };
    s.uniforms.tHeight = { value: tex.height };
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform sampler2D tWater; uniform highp sampler2D tHeight; vec3 seaN; float seaFoam;`)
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
        vec4 n1 = texture2D(tWater, vWPos.xz * 0.043 + uTime * vec2(0.012, 0.008));
        vec4 n2 = texture2D(tWater, vWPos.zx * 0.0117 - uTime * vec2(0.006, 0.0043));
        float wd = length(vWPos - cameraPosition);
        float chop = clamp(length(uWind) * 0.9, 0.4, 2.2);
        vec2 nn = ((n1.xy - 0.5) * 0.55 + (n2.xy - 0.5) * 0.75) * mix(0.6, 1.0, chop);
        seaN = normalize(vec3(nn.x, 1.0 + wd * 0.0012, nn.y));
        float surge = sin(depth * 2.6 - uTime * 0.9 + n2.b * 5.0) * 0.5 + 0.5;
        seaFoam = smoothstep(1.35, 0.0, depth + n1.b * 0.7 - surge * 0.45) + smoothstep(0.93 - max(0.0, chop - 1.0) * 0.26, 1.0, n1.b * n2.b * 1.75) * 0.35;
        seaFoam = clamp(seaFoam * (0.35 + n1.b * 1.2), 0.0, 1.0);
        diffuseColor.rgb = mix(vec3(0.045, 0.24, 0.235), vec3(0.004, 0.035, 0.062), 1.0 - exp(-depth * 0.17));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.86, 0.86), seaFoam);
        diffuseColor.a = clamp(0.42 + depth * 0.2 + seaFoam, 0.0, 0.985) * smoothstep(0.0, 0.12, depth);`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness + min(1.0, uRain) * 0.16, 0.8, seaFoam);")
      .replace("#include <normal_fragment_maps>", "normal = normalize(mat3(viewMatrix) * seaN);");
  });
  const geo = new THREE.PlaneGeometry(WORLD_SIZE * 5, WORLD_SIZE * 5, 1, 1).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  mesh.renderOrder = 1;
  mat.addEventListener("dispose", () => normals.dispose());
  return mesh;
}

/** Caldera lake: slow convection plates with incandescent seams. */
export function createLavaLake(world: World, lib: MaterialLibrary): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const mat = patch(new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 0.7 }), "lava-lake", (s) => {
    s.uniforms.tNoise = { value: lib.noise };
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D tNoise;").replace(
      "#include <emissivemap_fragment>",
      /* glsl */ `
      vec2 lp = vWPos.xz * 0.017;
      vec2 warp = texture2D(tNoise, lp * 0.6 + uTime * 0.0035).rg - 0.5;
      float a = texture2D(tNoise, lp + warp * 0.55 + uTime * vec2(0.0045, -0.003)).g;
      float b = texture2D(tNoise, lp * 2.7 - warp * 0.8 - uTime * 0.006).b;
      float seam = 1.0 - abs(a * 2.0 - 1.0) * 2.6;
      float heat = clamp(seam, 0.0, 1.0) * 0.85 + smoothstep(0.55, 0.8, b) * 0.4 + 0.1;
      heat *= 0.9 + 0.1 * sin(uTime * 0.7 + a * 9.0);
      totalEmissiveRadiance += mix(vec3(0.55, 0.03, 0.002), vec3(1.0, 0.46, 0.09), heat) * heat * 6.5;`,
    );
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(world.volcano.rim - 4, 64).rotateX(-Math.PI / 2), mat);
  mesh.position.set(world.volcano.x, LAVA_LEVEL, world.volcano.z);
  return mesh;
}

export { shared };
