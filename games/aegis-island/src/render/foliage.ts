import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { loadGlb, loadPbrCutoutTexture, publicAssetUrl } from "@demos/render";
import { Tree } from "ez-tree-core";
import barkColor from "ez-tree-assets/bark/oak_color_1k.jpg";
import barkNormal from "ez-tree-assets/bark/oak_normal_1k.jpg";
import leafAsh from "ez-tree-assets/leaves/ash_color.png";
import leafOak from "ez-tree-assets/leaves/oak_color.png";
import { CELL, GRID, HALF, type Placement, type World } from "../world/types.ts";
import { patch } from "./materials.ts";
import type { WorldTextures } from "./terrain.ts";
import { frondTexture } from "./textures.ts";

interface Archetype {
  near: Part[];
  mid: Part[];
  impostor: THREE.InstancedMesh | null;
  height: number;
  width: number;
  capNear: number;
  capMid: number;
}

interface Part {
  mesh: THREE.InstancedMesh;
}

export interface FoliageQuality {
  near: number;
  mid: number;
  far: number;
  grass: number;
  shadows: boolean;
}

/**
 * Multi-layer canopy wind sway:
 * 1) Travelling island-scale gust wave
 * 2) Trunk bend proportional to height^2 along live wind vector
 * 3) Radial outer-branch independent bob & twist
 * 4) High-frequency leaf/frond edge flutter boosted by wind speed
 */
const WIND = /* glsl */ `
#include <begin_vertex>
{
  #ifdef USE_INSTANCING
    vec3 ip = instanceMatrix[3].xyz;
  #else
    vec3 ip = vec3(0.0);
  #endif
  float hgt = max(0.0, position.y);
  float rad = length(position.xz);
  float windAmp = 0.55 + length(uWind) * 0.85;
  float gust = sin(uTime * 0.62 + ip.x * 0.018 + ip.z * 0.015) * 0.5 + 0.5;
  float sway = (sin(uTime * 1.25 + ip.x * 0.37 + ip.z * 0.19) + 0.48 * sin(uTime * 2.75 + ip.z * 0.53)) * (0.35 + gust);
  float k = hgt * hgt * SWAY;
  transformed.xz += uWind * sway * k;
  // Secondary branch bobbing on outer crown tips.
  float branchWave = sin(uTime * 2.3 + ip.x * 0.7 + position.x * 1.4 + position.z * 1.2);
  transformed.y += branchWave * rad * hgt * SWAY * 0.85 * windAmp;
  // High-frequency foliage flutter.
  transformed += FLUTTER * windAmp * vec3(
    sin(uTime * 4.3 + position.x * 3.1 + ip.x),
    sin(uTime * 3.5 + position.z * 2.9 + ip.z) * 0.7,
    cos(uTime * 3.9 + position.y * 2.4 + ip.x * 0.5)
  ) * (0.4 + gust * 0.8);
}`;

function windMaterial(mat: THREE.MeshStandardMaterial, key: string, sway: number, flutter: number, leaf: boolean): THREE.MeshStandardMaterial {
  return patch(mat, `wind-${key}`, (s) => {
    s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", WIND.replaceAll("SWAY", sway.toExponential(3)).replace("FLUTTER", flutter.toFixed(4)));
    if (leaf) {
      // Leaves glow softly with subsurface sun translucency when backlit; up-biased normals keep crowns lush.
      s.fragmentShader = s.fragmentShader
        .replace("#include <normal_fragment_maps>", "normal = normalize(normal * 0.52 + (viewMatrix * vec4(0.0, 0.88, 0.0, 0.0)).xyz);")
        .replace(
          "#include <emissivemap_fragment>",
          `vec3 lv = normalize(cameraPosition - vWPos);
           float back = pow(max(dot(-lv, uSunDir), 0.0), 3.0);
           totalEmissiveRadiance += diffuseColor.rgb * uSunColor * vec3(0.88, 1.08, 0.34) * (0.04 + back * 0.28) * (1.0 - uUnder);`,
        );
    }
  });
}

/** EZ-Tree archetype reduced to a triangle budget, scaled so `height` is in metres. */
function ezTree(preset: string, seed: number, height: number, detail: "near" | "mid", leafScale: number): { branches: THREE.BufferGeometry; leaves: THREE.BufferGeometry } {
  const tree = new Tree();
  tree.loadPreset(preset);
  const o = tree.options;
  o.seed = seed;
  o.bark.textured = false;
  const near = detail === "near";
  for (const l of [0, 1, 2, 3]) {
    if (o.branch.sections[l]) o.branch.sections[l] = Math.max(2, Math.round(o.branch.sections[l]! * (near ? 0.5 : 0.28)));
    if (o.branch.segments[l]) o.branch.segments[l] = Math.max(3, Math.round(o.branch.segments[l]! * (near ? 0.7 : 0.45)));
  }
  if (!near) {
    o.leaves.billboard = "single";
    o.leaves.count = Math.max(2, Math.round(o.leaves.count * 0.42));
    o.leaves.size *= 1.85;
  } else {
    o.leaves.count = Math.max(3, Math.round(o.leaves.count * 0.72));
    o.leaves.size *= 1.44;
  }
  o.leaves.size *= leafScale;
  tree.generate();
  const branches = tree.branchesMesh.geometry;
  const leaves = tree.leavesMesh.geometry;
  leaves.computeBoundingBox();
  const k = height / leaves.boundingBox!.max.y;
  branches.scale(k, k, k);
  leaves.scale(k, k, k);
  for (const g of [branches, leaves]) for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
  return { branches, leaves };
}

function palmGeometry(near: boolean): { branches: THREE.BufferGeometry; leaves: THREE.BufferGeometry } {
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.25, 2.6, 0.05), new THREE.Vector3(0.85, 5.4, 0.1), new THREE.Vector3(1.75, 8.2, 0.12)]);
  const trunk = new THREE.TubeGeometry(curve, near ? 10 : 4, 0.17, near ? 8 : 4, false);
  const pos = trunk.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const c = curve.getPoint(Math.min(1, Math.max(0, y / 8.2)));
    const flare = 1 + 1.15 * Math.exp(-y * 1.4) - y * 0.035;
    pos.setX(i, c.x + (pos.getX(i) - c.x) * flare);
    pos.setZ(i, c.z + (pos.getZ(i) - c.z) * flare);
  }
  trunk.computeVertexNormals();
  const uv = trunk.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.6, uv.getX(i) * 4);
  const trunkParts: THREE.BufferGeometry[] = [trunk];
  if (near) {
    // Cluster of coconuts tucked right beneath the palm crown.
    for (let c = 0; c < 5; c++) {
      const a = (c / 5) * Math.PI * 2 + 0.4;
      const nut = new THREE.SphereGeometry(0.14, 7, 6);
      nut.scale(0.88, 1.12, 0.88);
      nut.translate(1.75 + Math.cos(a) * 0.24, 7.82 - (c % 2) * 0.1, 0.12 + Math.sin(a) * 0.24);
      trunkParts.push(nut);
    }
  }
  const fronds: THREE.BufferGeometry[] = [];
  const count = near ? 19 : 8;
  for (let i = 0; i < count; i++) {
    const f = new THREE.PlaneGeometry(near ? 1.35 : 1.9, 4.15, 2, near ? 6 : 3).translate(0, 2.075, 0);
    const p = f.attributes.position!;
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) / 4.15;
      const x = p.getX(k);
      const lift = 0.96 - (i % 3) * 0.4;
      p.setXYZ(k, x, Math.sin(t * 1.5) * lift * 1.35 - t * t * 2.35 - Math.abs(x) * 0.44, t * 3.55 * (1 - t * 0.12));
    }
    f.rotateY((i / count) * Math.PI * 2 + (i % 3) * 0.35);
    f.translate(1.75, 8.15, 0.12);
    f.computeVertexNormals();
    fronds.push(f);
  }
  return { branches: trunkParts.length > 1 ? mergeGeometries(trunkParts) : trunk, leaves: mergeGeometries(fronds) };
}

function fernGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const f = new THREE.PlaneGeometry(0.46, 1.24, 1, 4).translate(0, 0.62, 0);
    const p = f.attributes.position!;
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) / 1.24;
      p.setXYZ(k, p.getX(k), Math.sin(t * 2.0) * (0.45 + (i % 2) * 0.18) - t * t * 0.18, t * 1.02);
    }
    f.rotateY((i / 9) * Math.PI * 2 + (i % 2) * 0.28);
    parts.push(f);
  }
  return mergeGeometries(parts);
}

function grassGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  // 11 arching multi-segment meadow blades with varied height, width, lean and graceful tip droop.
  for (let i = 0; i < 11; i++) {
    const a = i * 2.39996;
    const r = 0.04 + 0.052 * i;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = 0.34 + ((i * 43 + 7) % 13) * 0.038;
    const w = 0.022 + (i % 3) * 0.005;
    const dx = Math.cos(a * 1.63);
    const dz = Math.sin(a * 1.63);
    const b = pos.length / 3;
    const bend = 0.22 + 0.05 * (i % 4);
    const droop = 0.04 + 0.03 * (i % 3);
    pos.push(x - dx * w, 0, z - dz * w, x + dx * w, 0, z + dz * w);
    pos.push(
      x - dx * w * 0.82 - dz * bend * 0.22, h * 0.38, z - dz * w * 0.82 + dx * bend * 0.22,
      x + dx * w * 0.82 - dz * bend * 0.22, h * 0.38, z + dz * w * 0.82 + dx * bend * 0.22,
    );
    pos.push(
      x - dx * w * 0.45 - dz * bend * 0.65, h * 0.76, z - dz * w * 0.45 + dx * bend * 0.65,
      x + dx * w * 0.45 - dz * bend * 0.65, h * 0.76, z + dz * w * 0.45 + dx * bend * 0.65,
    );
    pos.push(x - dz * bend * 1.15, h - droop, z + dx * bend * 1.15);
    uv.push(0, 0, 1, 0, 0, 0.38, 1, 0.38, 0, 0.76, 1, 0.76, 0.5, 1);
    idx.push(
      b, b + 1, b + 2, b + 1, b + 3, b + 2,
      b + 2, b + 3, b + 4, b + 3, b + 5, b + 4,
      b + 4, b + 5, b + 6,
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

/** Stemmed tropical wildflower & coastal blossom clusters (vertex-colored foliage + vibrant petals). */
function flowerGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const palettes = [
    [0.95, 0.72, 0.14], // warm tropical marigold
    [0.92, 0.36, 0.24], // coastal hibiscus coral
    [0.94, 0.82, 0.36], // golden buttercup
  ] as const;
  for (let i = 0; i < 4; i++) {
    const a = i * 2.39996 + 0.5;
    const r = 0.06 + (i % 2) * 0.07;
    const sx = Math.cos(a) * r;
    const sz = Math.sin(a) * r;
    const h = 0.24 + (i % 3) * 0.08;
    const leanX = Math.cos(a) * 0.06;
    const leanZ = Math.sin(a) * 0.06;
    // Green stem blade
    const sb = pos.length / 3;
    const sw = 0.01;
    const px = -Math.sin(a) * sw;
    const pz = Math.cos(a) * sw;
    pos.push(sx - px, 0, sz - pz, sx + px, 0, sz + pz, sx + leanX, h, sz + leanZ);
    col.push(0.18, 0.34, 0.11, 0.18, 0.34, 0.11, 0.34, 0.56, 0.18);
    idx.push(sb, sb + 1, sb + 2);
    // Delicate natural wildflower blossom tucked into the grass tips
    const pal = palettes[i % palettes.length]!;
    const cx = sx + leanX;
    const cy = h + 0.008;
    const cz = sz + leanZ;
    const center = pos.length / 3;
    pos.push(cx, cy + 0.006, cz);
    col.push(0.88, 0.62, 0.12);
    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * Math.PI * 2 + i * 0.7;
      const pa2 = pa + 0.42;
      const pr = 0.026 + (i % 2) * 0.008;
      const pb = pos.length / 3;
      pos.push(
        cx + Math.cos(pa) * pr, cy + 0.01, cz + Math.sin(pa) * pr,
        cx + Math.cos(pa2) * pr * 0.92, cy + 0.006, cz + Math.sin(pa2) * pr * 0.92,
      );
      col.push(pal[0], pal[1], pal[2], pal[0] * 0.85, pal[1] * 0.85, pal[2] * 0.85);
      idx.push(center, pb, pb + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

/**
 * Ground cover that lives entirely on the GPU: a fixed set of instances wraps around the camera
 * and reads terrain height and splat weights in the vertex shader. No CPU work per frame.
 */
function groundCover(geo: THREE.BufferGeometry, count: number, radius: number, tex: WorldTextures, mat: THREE.MeshStandardMaterial, key: string, scale: number, density: string): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const side = Math.floor(Math.sqrt(count));
  const span = radius * 2;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Cells are shuffled by a stride that shares no factor with the total, so drawing fewer thins the field evenly.
  const total = side * side;
  const stride = side % 7919 ? 7919 : 7907;
  for (let i = 0; i < total; i++) {
    const s = 0.65 + rnd() * 0.78;
    q.setFromAxisAngle(up, rnd() * Math.PI * 2);
    m.compose(new THREE.Vector3((((i % side) + rnd()) / side) * span, rnd(), ((Math.floor(i / side) + rnd()) / side) * span), q, new THREE.Vector3(s, s, s));
    mesh.setMatrixAt((i * stride) % total, m);
  }
  mesh.count = total;
  mesh.userData.total = total;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  patch(mat, `cover-${key}`, (s) => {
    s.uniforms.tHeight = { value: tex.height };
    s.uniforms.tSplatA = { value: tex.splatA };
    s.uniforms.tSplatB = { value: tex.splatB };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nuniform highp sampler2D tHeight; uniform sampler2D tSplatA; uniform sampler2D tSplatB; varying float vCover; varying float vTone; varying float vPatch; varying float vDry;`)
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `
        vec3 off = instanceMatrix[3].xyz;
        vec2 base = off.xz;
        vec2 wpos = base + floor((cameraPosition.xz - base) / ${span.toFixed(1)} + 0.5) * ${span.toFixed(1)};
        vec2 g = clamp((wpos + ${HALF.toFixed(1)}) / ${CELL.toFixed(1)}, 0.0, ${(GRID - 1.01).toFixed(2)});
        ivec2 gi = ivec2(g); vec2 gf = fract(g);
        float h00 = texelFetch(tHeight, gi, 0).r, h10 = texelFetch(tHeight, gi + ivec2(1, 0), 0).r;
        float h01 = texelFetch(tHeight, gi + ivec2(0, 1), 0).r, h11 = texelFetch(tHeight, gi + ivec2(1, 1), 0).r;
        float gh = gf.x + gf.y <= 1.0 ? h00 + gf.x * (h10 - h00) + gf.y * (h01 - h00) : h11 + (1.0 - gf.x) * (h01 - h11) + (1.0 - gf.y) * (h10 - h11);
        vec2 gt = (g + 0.5) / ${GRID.toFixed(1)};
        vec4 sa = texture2D(tSplatA, gt); vec4 sb = texture2D(tSplatB, gt);
        float rd = sb.b * 32.0 - 8.0;
        float slope = length(vec2(h10 - h00, h01 - h00)) * 0.5;
        // Organic macro meadow patches so grass has varied height, density and wildflower clearings.
        float pWave = 0.5 + 0.28 * sin(wpos.x * 0.085 + cos(wpos.y * 0.072) * 2.1) + 0.22 * cos(wpos.y * 0.115 - sin(wpos.x * 0.064) * 1.9);
        float cover = (${density}) * smoothstep(0.1, 1.1, rd) * smoothstep(1.0, 0.7, slope) * (1.0 - smoothstep(0.05, 0.25, sb.r));
        float dist = length(wpos - cameraPosition.xz);
        float heightVar = mix(0.66, 1.38, clamp(pWave * 0.75 + off.y * 0.35, 0.0, 1.0));
        float size = smoothstep(off.y * 0.75, off.y * 0.75 + 0.22, cover) * (1.0 - smoothstep(${(radius * 0.72).toFixed(1)}, ${(radius * 0.98).toFixed(1)}, dist)) * heightVar;
        vCover = position.y; vTone = off.y; vPatch = pWave; vDry = clamp(sa.g * 1.35 + smoothstep(0.58, 0.92, pWave) * 0.45, 0.0, 1.0);
        vec3 lp = mat3(instanceMatrix) * position * size * ${scale.toFixed(2)};
        float bendK = lp.y * lp.y;
        float gust = 0.65 + 0.55 * sin(uTime * 0.8 + wpos.x * 0.055 + wpos.y * 0.042);
        lp.xz += uWind * gust * (sin(uTime * 1.7 + wpos.x * 0.35 + wpos.y * 0.21) + 0.6 * sin(uTime * 3.9 + wpos.x)) * bendK * 0.4;
        vec2 away = wpos - cameraPosition.xz;
        lp.xz += normalize(away + 0.001) * bendK * 0.5 * smoothstep(1.1, 0.2, dist);
        // The instance matrix is applied later, so cancel its translation and rotation here.
        vec3 target = vec3(wpos.x, gh - 0.03, wpos.y) + lp;
        vec3 transformed = inverse(mat3(instanceMatrix)) * (target - instanceMatrix[3].xyz);`,
      )
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = inverse(mat3(instanceMatrix)) * vec3(0.0, 1.0, 0.0);");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vCover; varying float vTone; varying float vPatch; varying float vDry;")
      .replace(
        "#include <color_fragment>",
        `float rootAO = mix(0.24, 1.12, smoothstep(0.0, 0.52, vCover));
         vec3 meadowTint = mix(vec3(0.32, 0.62, 0.24), vec3(0.96, 0.88, 0.42), clamp(vPatch * 0.65 + vTone * 0.45, 0.0, 1.0));
         meadowTint = mix(meadowTint, vec3(1.12, 0.94, 0.48), vDry * 0.52 * smoothstep(0.18, 0.62, vCover));
         // Drifting cloud shadow dappling across sunlit meadows.
         float cs = 0.5 + 0.5 * sin(vWPos.x * 0.022 + uTime * 0.14 + sin(vWPos.z * 0.019 - uTime * 0.1) * 1.4);
         float cShade = 1.0 - smoothstep(0.62, 0.92, cs) * 0.22 * (1.0 - uNight);
         diffuseColor.rgb *= rootAO * meadowTint * cShade;`,
      )
      .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);")
      .replace(
        "#include <emissivemap_fragment>",
        `vec3 lv = normalize(cameraPosition - vWPos);
         totalEmissiveRadiance += diffuseColor.rgb * uSunColor * pow(max(dot(-lv, uSunDir), 0.0), 3.2) * 0.86 * clamp(vCover * 2.1, 0.0, 1.0);`,
      );
  });
  return mesh;
}

export class Foliage {
  readonly group = new THREE.Group();
  readonly counts = { trees: 0, covers: 0 };
  private readonly archetypes: Archetype[] = [];
  private readonly byKind: Placement[][] = [[], [], [], [], []];
  private readonly covers: THREE.InstancedMesh[] = [];
  private readonly targets: THREE.WebGLRenderTarget[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly lastPos = new THREE.Vector3(1e9, 0, 0);
  private readonly lastDir = new THREE.Vector3();
  private quality: FoliageQuality;
  private range = 1;

  private constructor(quality: FoliageQuality) {
    this.quality = quality;
  }

  static async create(world: World, tex: WorldTextures, renderer: THREE.WebGLRenderer, quality: FoliageQuality, maxAniso: number): Promise<Foliage> {
    const f = new Foliage(quality);
    f.counts.trees = world.trees.length;
    const loader = new THREE.TextureLoader();
    const load = async (url: string, srgb: boolean) => {
      const t = await loader.loadAsync(url);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = maxAniso;
      f.textures.push(t);
      return t;
    };
    const [bark, barkN, ash, oak, palmGlb, palmCut, fernCut, grassCut, monsteraCut] = await Promise.all([
      load(barkColor, true),
      load(barkNormal, false),
      load(leafAsh, true),
      load(leafOak, true),
      loadGlb(publicAssetUrl("assets/models/palm-hero.glb")).catch(() => null),
      loadPbrCutoutTexture(publicAssetUrl("assets/textures/palm_frond.webp"), maxAniso).catch(() => null),
      loadPbrCutoutTexture(publicAssetUrl("assets/textures/fern_frond.webp"), maxAniso).catch(() => null),
      loadPbrCutoutTexture(publicAssetUrl("assets/textures/grass_tuft.webp"), maxAniso).catch(() => null),
      loadPbrCutoutTexture(publicAssetUrl("assets/textures/monstera_leaf.webp"), maxAniso).catch(() => null),
    ]);
    const palmTex = palmCut ?? frondTexture("palm");
    const fernTex = fernCut ?? frondTexture("fern");
    if (!palmCut) f.textures.push(palmTex);
    if (!fernCut) f.textures.push(fernTex);

    const barkMat = (key: string, tint: number) =>
      windMaterial(new THREE.MeshStandardMaterial({ map: bark, normalMap: barkN, normalScale: new THREE.Vector2(1.45, 1.45), color: tint, roughness: 0.86 }), `bark-${key}`, 0.00014, 0, false);
    const leafMat = (key: string, map: THREE.Texture, tint: number, cut: number) =>
      windMaterial(new THREE.MeshStandardMaterial({ map, color: tint, alphaTest: cut, side: THREE.DoubleSide, roughness: 0.6 }), `leaf-${key}`, 0.00014, 0.028, true);

    // Use sculpted Blender coconut palm GLB (ring-scarred curved trunk, coconuts, 22 arched 3D pinnate fronds) when available.
    let palmNear = palmGeometry(true);
    let palmMid = palmGeometry(false);
    let palmBarkMat = barkMat("c", 0xf2e4cc);
    let palmLeafMat = leafMat("c", palmTex, 0xf2f8dc, 0.4);
    if (palmGlb) {
      let trunkMesh: THREE.Mesh | null = null;
      let leafMesh: THREE.Mesh | null = null;
      palmGlb.scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          if (o.name.includes("PalmTrunk")) trunkMesh = o;
          else if (o.name.includes("PalmLeaves")) leafMesh = o;
        }
      });
      if (trunkMesh && leafMesh) {
        const tm = trunkMesh as THREE.Mesh;
        const lm = leafMesh as THREE.Mesh;
        const tGeo = tm.geometry.clone();
        const lGeo = lm.geometry.clone();
        const tMatSrc = tm.material as THREE.MeshStandardMaterial;
        const lMatSrc = lm.material as THREE.MeshStandardMaterial;
        for (const t of [tMatSrc.map, tMatSrc.normalMap, lMatSrc.map, lMatSrc.normalMap]) {
          if (t) t.anisotropy = maxAniso;
        }
        palmNear = { branches: tGeo, leaves: lGeo };
        palmMid = { branches: tGeo.clone(), leaves: lGeo.clone() };
        palmBarkMat = windMaterial(
          new THREE.MeshStandardMaterial({
            map: tMatSrc.map ?? bark,
            normalMap: tMatSrc.normalMap ?? barkN,
            normalScale: new THREE.Vector2(1.35, 1.35),
            roughnessMap: tMatSrc.roughnessMap ?? null,
            color: 0xffffff,
            roughness: 0.88,
          }),
          "bark-palm-glb",
          0.00018,
          0,
          false,
        );
        palmLeafMat = windMaterial(
          new THREE.MeshStandardMaterial({
            map: lMatSrc.map ?? palmTex,
            normalMap: lMatSrc.normalMap ?? null,
            normalScale: new THREE.Vector2(1.15, 1.15),
            roughnessMap: lMatSrc.roughnessMap ?? null,
            color: 0xf4fae0,
            side: THREE.DoubleSide,
            roughness: 0.54,
          }),
          "leaf-palm-glb",
          0.00018,
          0.032,
          true,
        );
      }
    }

    const kinds = [
      { near: ezTree("Ash Large", 29919, 23, "near", 1.24), mid: ezTree("Ash Large", 29919, 23, "mid", 1.26), bark: barkMat("a", 0xc4b5a0), leaf: leafMat("a", ash, 0x86af56, 0.4) },
      { near: ezTree("Oak Medium", 4211, 13, "near", 1.22), mid: ezTree("Oak Medium", 4211, 13, "mid", 1.24), bark: barkMat("b", 0xb2a28e), leaf: leafMat("b", oak, 0x769f4b, 0.4) },
      { near: palmNear, mid: palmMid, bark: palmBarkMat, leaf: palmLeafMat },
      { near: ezTree("Bush 1", 77, 2.6, "near", 1.38), mid: ezTree("Bush 1", 77, 2.6, "mid", 1.48), bark: barkMat("d", 0x9b8b78), leaf: leafMat("d", ash, 0x80a850, 0.4) },
      { near: ezTree("Ash Medium", 9, 8.5, "near", 1), mid: ezTree("Ash Medium", 9, 8.5, "mid", 1), bark: barkMat("e", 0x3b3532), leaf: null },
    ];
    for (const t of world.trees) f.byKind[t.kind]!.push(t);
    // Expanded LOD instance budgets for ultra-dense multi-tier rainforest views.
    const caps = [
      [340, 1200],
      [520, 1800],
      [200, 620],
      [420, 1200],
      [90, 260],
    ] as const;
    kinds.forEach((k, i) => {
      const box = new THREE.Box3().setFromBufferAttribute((k.leaf ? k.near.leaves : k.near.branches).attributes.position as THREE.BufferAttribute);
      const height = box.max.y * 1.02;
      const width = Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z) * 2.04;
      const make = (g: { branches: THREE.BufferGeometry; leaves: THREE.BufferGeometry }, cap: number, near: boolean): Part[] => {
        const parts: Part[] = [];
        for (const [geo, mat] of [[g.branches, k.bark], [g.leaves, k.leaf]] as const) {
          if (!mat) {
            geo.dispose();
            continue;
          }
          const mesh = new THREE.InstancedMesh(geo, mat, cap);
          mesh.count = 0;
          mesh.frustumCulled = false;
          mesh.castShadow = near && quality.shadows;
          mesh.receiveShadow = true;
          f.group.add(mesh);
          parts.push({ mesh });
        }
        return parts;
      };
      const near = make(k.near, caps[i]![0], true);
      const mid = make(k.mid, caps[i]![1], false);
      const impostor = i === 3 ? null : f.bakeImpostor(renderer, near, width, height, f.byKind[i]!.length, `imp-${i}`);
      f.archetypes.push({ near, mid, impostor, height, width, capNear: caps[i]![0], capMid: caps[i]![1] });
    });

    if (quality.grass > 0) {
      // Crossed double-card botanical billboard clump helper for ComfyUI alpha-cutout flora.
      const crossedClump = (w: number, h: number, cards = 2): THREE.BufferGeometry => {
        const list: THREE.BufferGeometry[] = [];
        for (let i = 0; i < cards; i++) {
          const p = new THREE.PlaneGeometry(w, h).translate(0, h * 0.48, 0);
          p.rotateY((i / cards) * Math.PI);
          list.push(p);
        }
        return mergeGeometries(list);
      };
      // Primary lush continuous arching 3D grass meadow (fills ground cover seamlessly with wind, height & species tints).
      const grass = groundCover(
        grassGeometry(),
        quality.grass,
        54,
        tex,
        new THREE.MeshStandardMaterial({ color: 0x628a36, roughness: 0.72, side: THREE.DoubleSide }),
        "grass",
        1.22,
        "sa.r * (1.0 - sa.b) * 1.15 + sa.g * 0.14",
      );
      const fern = groundCover(fernGeometry(), Math.round(quality.grass * 0.26), 58, tex, new THREE.MeshStandardMaterial({ map: fernTex, alphaTest: 0.44, color: 0x9cd06e, roughness: 0.68, side: THREE.DoubleSide }), "fern", 1.24, "smoothstep(0.52, 0.96, sa.r) * (1.0 - sa.b) * 0.85");
      const flowers = groundCover(flowerGeometry(), Math.round(quality.grass * 0.06), 36, tex, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide }), "flowers", 1.0, "smoothstep(0.56, 0.88, pWave) * smoothstep(0.32, 0.9, sa.r) * (1.0 - sa.b) * 0.85");
      f.covers.push(grass, fern, flowers);
      f.counts.covers = (grass.userData.total as number) + (fern.userData.total as number) + (flowers.userData.total as number);
      f.group.add(grass, fern, flowers);
      // Clustered ComfyUI grass_tuft.webp accents nested naturally INSIDE the continuous meadow (never bare-sand grid).
      if (grassCut) {
        const tufts = groundCover(
          crossedClump(0.72, 0.54, 2),
          Math.round(quality.grass * 0.09),
          44,
          tex,
          new THREE.MeshStandardMaterial({ map: grassCut, alphaTest: 0.42, color: 0xbfd892, roughness: 0.78, side: THREE.DoubleSide }),
          "grass-tuft-accent",
          1.0,
          "smoothstep(0.58, 0.94, sa.r) * (1.0 - sa.b) * smoothstep(0.50, 0.90, pWave) * 0.72",
        );
        f.covers.push(tufts);
        f.counts.covers += tufts.userData.total as number;
        f.group.add(tufts);
      }
      if (monsteraCut) {
        const monstera = groundCover(
          crossedClump(1.06, 0.98, 2),
          Math.round(quality.grass * 0.032),
          62,
          tex,
          new THREE.MeshStandardMaterial({ map: monsteraCut, alphaTest: 0.38, color: 0xcbe8ba, roughness: 0.52, side: THREE.DoubleSide }),
          "monstera",
          0.95,
          "smoothstep(0.68, 0.98, sa.r) * (1.0 - sa.b) * smoothstep(0.55, 0.85, pWave) * 0.78",
        );
        f.covers.push(monstera);
        f.counts.covers += monstera.userData.total as number;
        f.group.add(monstera);
      }
    }
    return f;
  }

  /** Renders the archetype once, unlit, and uses the capture for every distant copy. */
  private bakeImpostor(renderer: THREE.WebGLRenderer, parts: Part[], width: number, height: number, count: number, key: string): THREE.InstancedMesh {
    const target = new THREE.WebGLRenderTarget(256, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    this.targets.push(target);
    const scene = new THREE.Scene();
    const temp: THREE.Material[] = [];
    for (const p of parts) {
      const src = p.mesh.material as THREE.MeshStandardMaterial;
      const m = new THREE.MeshBasicMaterial({ map: src.map, color: src.color, alphaTest: src.alphaTest, side: THREE.DoubleSide });
      temp.push(m);
      scene.add(new THREE.Mesh(p.mesh.geometry, m));
    }
    const cam = new THREE.OrthographicCamera(-width / 2, width / 2, height, 0, 0.1, 200);
    cam.position.set(0, 0, 100);
    const prev = renderer.getRenderTarget();
    const prevColor = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    const tone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x1c2a12, 0);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(prev);
    renderer.setClearColor(prevColor, prevAlpha);
    renderer.toneMapping = tone;
    for (const m of temp) m.dispose();

    const geo = new THREE.PlaneGeometry(width, height).translate(0, height / 2, 0);
    const mat = patch(new THREE.MeshStandardMaterial({ map: target.texture, alphaTest: 0.3, roughness: 0.84, side: THREE.DoubleSide }), key, (s) => {
      s.vertexShader = s.vertexShader.replace(
        "#include <begin_vertex>",
        /* glsl */ `
        vec3 ip = instanceMatrix[3].xyz;
        vec3 toCam = normalize(vec3(cameraPosition.x - ip.x, 0.0001, cameraPosition.z - ip.z));
        vec3 sideV = vec3(toCam.z, 0.0, -toCam.x);
        vec3 transformed = sideV * position.x + vec3(0.0, position.y, 0.0);`,
      );
      s.fragmentShader = s.fragmentShader
        .replace("#include <map_fragment>", "#include <map_fragment>\n diffuseColor.rgb /= max(diffuseColor.a, 0.35);")
        .replace("#include <normal_fragment_maps>", `normal = normalize(vec3((vMapUv.x - 0.5) * 1.5, 0.25, 0.75) + (viewMatrix * vec4(0.0, 0.8, 0.0, 0.0)).xyz);`)
        .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += diffuseColor.rgb * uSunColor * 0.14;");
    });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  /** Switches near/mid/far tree distances after Auto demotes the runtime preset. */
  setQuality(quality: FoliageQuality): void {
    this.quality = quality;
    this.lastPos.set(1e9, 0, 0);
  }

  /** Scales how far trees stay detailed and how much ground cover is drawn. */
  tune(range: number, cover: number): void {
    this.range = range;
    this.lastPos.set(1e9, 0, 0);
    let total = 0;
    for (const c of this.covers) {
      c.count = Math.round((c.userData.total as number) * cover);
      c.visible = c.count > 0;
      total += c.count;
    }
    this.counts.covers = total;
  }

  /** Re-sorts instances into near, mid and billboard sets when the view has moved enough. */
  update(cam: THREE.Camera, underground: boolean): void {
    this.group.visible = !underground;
    if (underground) return;
    const dir = cam.getWorldDirection(new THREE.Vector3());
    if (this.lastPos.distanceToSquared(cam.position) < 9 && this.lastDir.dot(dir) > 0.985) return;
    this.lastPos.copy(cam.position);
    this.lastDir.copy(dir);
    const flat = Math.hypot(dir.x, dir.z) || 1;
    const fx = dir.x / flat;
    const fz = dir.z / flat;
    const wide = Math.abs(dir.y) > 0.6 ? -1 : 0.42;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    this.archetypes.forEach((a, kind) => {
      let n = 0;
      let c = 0;
      let f = 0;
      const nearR = this.quality.near * this.range * (kind === 3 ? 0.72 : 1);
      const midR = this.quality.mid * this.range * (kind === 3 ? 0.62 : 1);
      for (const t of this.byKind[kind]!) {
        const dx = t.x - cam.position.x;
        const dz = t.z - cam.position.z;
        const d = Math.hypot(dx, dz);
        if (d > this.quality.far * this.range) continue;
        if (d > 34 && (dx * fx + dz * fz) / d < wide) continue;
        let part: THREE.InstancedMesh[] | null = null;
        let slot = 0;
        if (d < nearR && n < a.capNear) {
          part = a.near.map((x) => x.mesh);
          slot = n++;
        } else if (d < midR && c < a.capMid) {
          part = a.mid.map((x) => x.mesh);
          slot = c++;
        } else if (a.impostor) {
          part = [a.impostor];
          slot = f++;
        }
        if (!part) continue;
        m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.rot), s.setScalar(t.s));
        for (const mesh of part) mesh.setMatrixAt(slot, m);
      }
      const commit = (mesh: THREE.InstancedMesh, count: number) => {
        mesh.count = count;
        mesh.visible = count > 0;
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, count * 16);
        mesh.instanceMatrix.needsUpdate = true;
      };
      for (const x of a.near) commit(x.mesh, n);
      for (const x of a.mid) commit(x.mesh, c);
      if (a.impostor) commit(a.impostor, f);
    });
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
        o.dispose();
      }
    });
    for (const t of this.targets) t.dispose();
    for (const t of this.textures) t.dispose();
  }
}
