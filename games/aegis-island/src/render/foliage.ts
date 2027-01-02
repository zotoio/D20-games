import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { loadPbrCutoutTexture, publicAssetUrl } from "@demos/render";
import { FIRE_CELL } from "../world/fire.ts";
import { CELL, GRID, HALF, type Placement, type World } from "../world/types.ts";
import { loadTreeKit, type KitPart } from "./treegen-kit.ts";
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
  /** Where the fronds meet the trunk, for trees whose trunk leans. */
  hub?: readonly [number, number, number];
}

interface Part {
  mesh: THREE.InstancedMesh;
  leaf: boolean;
}

export interface FoliageQuality {
  near: number;
  mid: number;
  far: number;
  grass: number;
  shadows: boolean;
  mobile?: boolean;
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

/** Top of the trunk in the palm kit, scaled to 9.2 m. */
const PALM_HUB = [0.63, 6.1, 0.14] as const;

/** A charred palm (dark instance tint) loses the frond ribs that share its trunk mesh. */
const SHED_FRONDS = `{
  #ifdef USE_INSTANCING_COLOR
    float shed = 1.0 - smoothstep(0.35, 0.6, instanceColor.r);
    vec3 hub = vec3(${PALM_HUB.map((v) => v.toFixed(2)).join(", ")});
    vec3 off = position - hub;
    float far = smoothstep(0.3, 0.7, length(off)) * smoothstep(-2.6, -2.0, off.y) * smoothstep(0.25, 0.5, length(off.xz) + max(off.y, 0.0));
    transformed = mix(transformed, hub + off * 0.1, shed * far);
  #endif
}`;

function windMaterial(mat: THREE.MeshStandardMaterial, key: string, sway: number, flutter: number, leaf: boolean, shed = ""): THREE.MeshStandardMaterial {
  return patch(mat, `wind-${key}`, (s) => {
    s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", WIND.replaceAll("SWAY", sway.toExponential(3)).replace("FLUTTER", flutter.toFixed(4)) + shed);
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

/** One texel per fire cell: how far the grass there has burnt down. */
const SCORCH_RES = Math.round((HALF * 2) / FIRE_CELL);
const scorchMap = { value: null as THREE.DataTexture | null };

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
    s.uniforms.tScorch = scorchMap;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nuniform highp sampler2D tHeight; uniform sampler2D tSplatA; uniform sampler2D tSplatB; uniform sampler2D tScorch; varying float vScorch; varying float vCover; varying float vTone; varying float vPatch; varying float vDry;`)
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
        vScorch = texture2D(tScorch, (wpos + ${HALF.toFixed(1)}) / ${(HALF * 2).toFixed(1)}).r;
        size *= 1.0 - vScorch * 0.8;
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
      .replace("#include <common>", "#include <common>\nvarying float vScorch; varying float vCover; varying float vTone; varying float vPatch; varying float vDry;")
      .replace(
        "#include <color_fragment>",
        `float rootAO = mix(0.24, 1.12, smoothstep(0.0, 0.52, vCover));
         vec3 meadowTint = mix(vec3(0.34, 0.48, 0.20), vec3(0.78, 0.70, 0.38), clamp(vPatch * 0.65 + vTone * 0.45, 0.0, 1.0));
         meadowTint = mix(meadowTint, vec3(0.92, 0.80, 0.42), vDry * 0.52 * smoothstep(0.18, 0.62, vCover));
         // Drifting cloud shadow dappling across sunlit meadows.
         float cs = 0.5 + 0.5 * sin(vWPos.x * 0.022 + uTime * 0.14 + sin(vWPos.z * 0.019 - uTime * 0.1) * 1.4);
         float cShade = 1.0 - smoothstep(0.62, 0.92, cs) * 0.22 * (1.0 - uNight);
         diffuseColor.rgb *= rootAO * meadowTint * cShade * (1.0 - vScorch * 0.9);`,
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
  /** Trees the wildfire has charred. `fall` runs from 0 standing to 1 on the ground. */
  private readonly burnt = new Map<Placement, { char: number; fall: number }>();
  private dirty = false;
  private scorchTex: THREE.DataTexture | null = null;
  private readonly lean = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3(1, 0, 0);
  private readonly liveTint = new THREE.Color(1, 1, 1);
  private readonly charTint = new THREE.Color();

  private constructor(quality: FoliageQuality) {
    this.quality = quality;
  }

  static async create(world: World, tex: WorldTextures, renderer: THREE.WebGLRenderer, quality: FoliageQuality, maxAniso: number): Promise<Foliage> {
    const f = new Foliage(quality);
    if (quality.grass > 0) {
      f.scorchTex = new THREE.DataTexture(new Uint8Array(SCORCH_RES * SCORCH_RES), SCORCH_RES, SCORCH_RES, THREE.RedFormat);
      f.scorchTex.magFilter = f.scorchTex.minFilter = THREE.LinearFilter;
      f.scorchTex.needsUpdate = true;
      f.textures.push(f.scorchTex);
      scorchMap.value = f.scorchTex;
    }
    f.counts.trees = world.trees.length;
    const [fernCut, grassCut, monsteraCut] = await Promise.all([
      loadPbrCutoutTexture(publicAssetUrl("assets/textures/fern_frond.webp"), maxAniso).catch(() => null),
      loadPbrCutoutTexture(publicAssetUrl("assets/textures/grass_tuft.webp"), maxAniso).catch(() => null),
      loadPbrCutoutTexture(publicAssetUrl("assets/textures/monstera_leaf.webp"), maxAniso).catch(() => null),
    ]);
    const fernTex = fernCut ?? frondTexture("fern");
    if (!fernCut) f.textures.push(fernTex);

    const tier = quality.mobile ? "mobile" : "game";
    const kits = await Promise.all([
      loadTreeKit("kapok", tier, 23, maxAniso),
      loadTreeKit("kapok", tier, 13, maxAniso),
      loadTreeKit("palm", tier, 9.2, maxAniso),
      loadTreeKit("hibiscus", tier, 2.6, maxAniso),
      loadTreeKit("kapok", tier, 8.5, maxAniso),
    ]);
    const windKit = (parts: KitPart[], key: string, palm: boolean): KitPart[] =>
      parts.map((part, index) => ({
        ...part,
        material: windMaterial(part.material, `${key}-${index}`, part.leaf ? 0.00018 : 0.00014, part.leaf ? 0.03 : 0, part.leaf, palm && !part.leaf ? SHED_FRONDS : ""),
      }));
    const kinds = kits.map((kit, i) => ({ near: windKit(kit.near, `near-${i}`, i === 2), mid: windKit(kit.mid, `mid-${i}`, i === 2) }));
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
      const box = new THREE.Box3();
      for (const part of k.near) {
        part.geometry.computeBoundingBox();
        box.union(part.geometry.boundingBox!);
      }
      const height = box.max.y * 1.02;
      const width = Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z) * 2.04;
      const make = (kitParts: KitPart[], cap: number, near: boolean): Part[] => {
        const parts: Part[] = [];
        for (const part of kitParts) {
          const mesh = new THREE.InstancedMesh(part.geometry, part.material, cap);
          mesh.count = 0;
          mesh.frustumCulled = false;
          mesh.castShadow = near && quality.shadows;
          mesh.receiveShadow = true;
          mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
          f.group.add(mesh);
          if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
          const crown = (part.geometry.boundingBox?.min.y ?? 0) > height * 0.28;
          parts.push({ mesh, leaf: part.leaf || crown });
        }
        return parts;
      };
      const near = make(k.near, caps[i]![0], true);
      const mid = make(k.mid, caps[i]![1], false);
      const impostor = i === 3 ? null : f.bakeImpostor(renderer, near, width, height, f.byKind[i]!.length, `imp-${i}`);
      f.archetypes.push({ near, mid, impostor, height, width, capNear: caps[i]![0], capMid: caps[i]![1], ...(i === 2 ? { hub: PALM_HUB } : {}) });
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
        new THREE.MeshStandardMaterial({ color: 0x5a7430, roughness: 0.86, side: THREE.DoubleSide }),
        "grass",
        1.22,
        "sa.r * (1.0 - sa.b) * 1.15 + sa.g * 0.14",
      );
      const fern = groundCover(fernGeometry(), Math.round(quality.grass * 0.26), 58, tex, new THREE.MeshStandardMaterial({ map: fernTex, alphaTest: 0.44, color: 0x6a8a3c, roughness: 0.84, side: THREE.DoubleSide }), "fern", 1.24, "smoothstep(0.52, 0.96, sa.r) * (1.0 - sa.b) * 0.85");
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
          new THREE.MeshStandardMaterial({ map: grassCut, alphaTest: 0.42, color: 0x8aa85a, roughness: 0.86, side: THREE.DoubleSide }),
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
          new THREE.MeshStandardMaterial({ map: monsteraCut, alphaTest: 0.38, color: 0x8eae62, roughness: 0.78, side: THREE.DoubleSide }),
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
      const bake: THREE.MeshBasicMaterialParameters = { color: src.color, alphaTest: src.alphaTest, side: THREE.DoubleSide, vertexColors: src.vertexColors };
      if (src.map) bake.map = src.map;
      const m = new THREE.MeshBasicMaterial(bake);
      temp.push(m);
      scene.add(new THREE.Mesh(p.mesh.geometry, m));
    }
    const cam = new THREE.OrthographicCamera(-width / 2, width / 2, height, 0, 0.1, 200);
    cam.position.set(0, 0, 100);
    const prev = renderer.getRenderTarget();
    const prevColor = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    const tone = renderer.toneMapping;
    const output = renderer.outputColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setClearColor(0x1c2a12, 0);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(prev);
    renderer.setClearColor(prevColor, prevAlpha);
    renderer.toneMapping = tone;
    renderer.outputColorSpace = output;
    target.texture.colorSpace = THREE.NoColorSpace;
    for (const m of temp) m.dispose();

    const geo = new THREE.PlaneGeometry(width, height).translate(0, height / 2, 0);
    const mat = patch(new THREE.MeshStandardMaterial({ map: target.texture, alphaTest: 0.3, roughness: 0.84, metalness: 0, envMapIntensity: 0.55, side: THREE.DoubleSide }), key, (s) => {
      s.vertexShader = s.vertexShader.replace(
        "#include <begin_vertex>",
        /* glsl */ `
        vec3 ip = instanceMatrix[3].xyz;
        vec3 toCam = normalize(vec3(cameraPosition.x - ip.x, 0.0001, cameraPosition.z - ip.z));
        vec3 sideV = vec3(toCam.z, 0.0, -toCam.x);
        vec3 transformed = sideV * position.x + vec3(0.0, position.y, 0.0);`,
      );
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
           diffuseColor.rgb /= max(diffuseColor.a, 0.35);
           diffuseColor.rgb *= 1.0 - 0.22 * uWet;
           diffuseColor.rgb *= mix(1.0, 0.28, uNight);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `vec3 nWorld = normalize(vec3((vMapUv.x - 0.5) * 0.85, 0.55, 0.0) + vec3(cameraPosition.x - vWPos.x, 0.35, cameraPosition.z - vWPos.z));
           normal = normalize((viewMatrix * vec4(nWorld, 0.0)).xyz);`,
        )
        .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += diffuseColor.rgb * uSunColor * 0.10 * (1.0 - uNight);");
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

  /** Marks a tree as burning, then charred. Leaves and fronds go first; trunks can topple. */
  scorch(t: Placement, char: number, fall: number): void {
    const b = this.burnt.get(t);
    if (b && Math.abs(b.char - char) < 0.06 && Math.abs(b.fall - fall) < 0.04 && (fall < 1 || b.fall === 1) && (char < 1 || b.char === 1)) return;
    this.burnt.set(t, { char, fall });
    this.dirty = true;
  }

  /** Burns down the ground cover in one fire cell. */
  scorchGround(ix: number, iz: number, k: number): void {
    const tex = this.scorchTex;
    const i = ix + SCORCH_RES / 2;
    const j = iz + SCORCH_RES / 2;
    if (!tex || i < 0 || j < 0 || i >= SCORCH_RES || j >= SCORCH_RES) return;
    (tex.image.data as Uint8Array)[j * SCORCH_RES + i] = Math.round(k * 255);
    tex.needsUpdate = true;
  }

  /** Forgets every burn, for a new run on the same island. */
  clearScorch(): void {
    if (this.burnt.size) {
      this.dirty = true;
      for (const a of this.archetypes) for (const { mesh } of [...a.near, ...a.mid]) if (mesh.instanceColor) {
        (mesh.instanceColor.array as Float32Array).fill(1);
        mesh.instanceColor.needsUpdate = true;
      }
    }
    this.burnt.clear();
    if (this.scorchTex) {
      (this.scorchTex.image.data as Uint8Array).fill(0);
      this.scorchTex.needsUpdate = true;
    }
  }

  /** Height and crown radius of a tree in metres, and where its crown sits on the trunk. */
  treeSize(t: Placement): { h: number; r: number; cx: number; cy: number; cz: number } {
    const a = this.archetypes[t.kind];
    const h = (a?.height ?? 8) * t.s;
    const [hx, hy, hz] = a?.hub ?? [0, (a?.height ?? 8) * 0.62, 0];
    const c = Math.cos(t.rot), s = Math.sin(t.rot);
    return { h, r: ((a?.width ?? 4) / 2) * t.s, cx: t.x + (hx * c + hz * s) * t.s, cy: t.y + hy * t.s, cz: t.z + (hz * c - hx * s) * t.s };
  }

  /** Re-sorts instances into near, mid and billboard sets when the view has moved enough. */
  update(cam: THREE.Camera, underground: boolean): void {
    this.group.visible = !underground;
    if (underground) return;
    const dir = cam.getWorldDirection(new THREE.Vector3());
    if (!this.dirty && this.lastPos.distanceToSquared(cam.position) < 9 && this.lastDir.dot(dir) > 0.985) return;
    this.dirty = false;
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
        let part: Part[] | null = null;
        let impostor: THREE.InstancedMesh | null = null;
        let slot = 0;
        if (d < nearR && n < a.capNear) {
          part = a.near;
          slot = n++;
        } else if (d < midR && c < a.capMid) {
          part = a.mid;
          slot = c++;
        } else if (a.impostor) {
          impostor = a.impostor;
          slot = f++;
        }
        if (!part && !impostor) continue;
        const burn = this.burnt.size ? this.burnt.get(t) : undefined;
        q.setFromAxisAngle(up, t.rot);
        if (burn && burn.fall > 0) q.multiply(this.lean.setFromAxisAngle(this.axis, burn.fall * burn.fall * 1.4));
        m.compose(p.set(t.x, t.y, t.z), q, s.setScalar(t.s));
        if (impostor) {
          if (burn && burn.char > 0.6) m.makeScale(0, 0, 0);
          impostor.setMatrixAt(slot, m);
        }
        if (part) {
          if (burn) this.charTint.setRGB(1 - burn.char * 0.9, 1 - burn.char * 0.93, 1 - burn.char * 0.94);
          for (const piece of part) piece.mesh.setColorAt(slot, burn ? this.charTint : this.liveTint);
          for (const piece of part) if (!piece.leaf || !burn || burn.char < 0.65) piece.mesh.setMatrixAt(slot, m);
          if (burn && burn.char >= 0.65) {
            m.makeScale(0, 0, 0);
            for (const piece of part) if (piece.leaf) piece.mesh.setMatrixAt(slot, m);
          }
        }
      }
      const commit = (mesh: THREE.InstancedMesh, count: number) => {
        mesh.count = count;
        mesh.visible = count > 0;
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, count * 16);
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor && this.burnt.size) {
          mesh.instanceColor.clearUpdateRanges();
          mesh.instanceColor.needsUpdate = true;
        }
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
