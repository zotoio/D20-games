import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Tree } from "ez-tree-core";
import barkColor from "ez-tree-assets/bark/oak_color_1k.jpg";
import barkNormal from "ez-tree-assets/bark/oak_normal_1k.jpg";
import leafAsh from "ez-tree-assets/leaves/ash_color.png";
import leafOak from "ez-tree-assets/leaves/oak_color.png";
import { CELL, GRID, HALF, type Placement, type World } from "../world/types.ts";
import { patch, type MaterialLibrary } from "./materials.ts";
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

const WIND = /* glsl */ `
#include <begin_vertex>
{
  #ifdef USE_INSTANCING
    vec3 ip = instanceMatrix[3].xyz;
  #else
    vec3 ip = vec3(0.0);
  #endif
  float hgt = max(0.0, position.y);
  float gust = sin(uTime * 0.7 + ip.x * 0.021 + ip.z * 0.017) * 0.5 + 0.5;
  float sway = (sin(uTime * 1.3 + ip.x * 0.4) + 0.5 * sin(uTime * 2.9 + ip.z)) * (0.35 + gust);
  float k = hgt * hgt * SWAY;
  transformed.xz += uWind * sway * k;
  transformed += FLUTTER * vec3(sin(uTime * 4.1 + position.x * 3.0 + ip.x), sin(uTime * 3.3 + position.z * 2.7), cos(uTime * 3.7 + position.y * 2.3)) * (0.4 + gust);
}`;

function windMaterial(mat: THREE.MeshStandardMaterial, key: string, sway: number, flutter: number, leaf: boolean): THREE.MeshStandardMaterial {
  return patch(mat, `wind-${key}`, (s) => {
    s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", WIND.replace("SWAY", sway.toExponential(3)).replace("FLUTTER", flutter.toFixed(4)));
    if (leaf) {
      // Leaves glow when the sun is behind them; normals stay up-biased so canopies shade softly.
      s.fragmentShader = s.fragmentShader
        .replace("#include <normal_fragment_maps>", "normal = normalize(normal * 0.55 + (viewMatrix * vec4(0.0, 0.85, 0.0, 0.0)).xyz);")
        .replace(
          "#include <emissivemap_fragment>",
          `vec3 lv = normalize(cameraPosition - vWPos);
           float back = pow(max(dot(-lv, uSunDir), 0.0), 3.0);
           totalEmissiveRadiance += diffuseColor.rgb * uSunColor * vec3(0.9, 1.1, 0.35) * (0.1 + back * 0.85) * (1.0 - uUnder);`,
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
    if (o.branch.sections[l]) o.branch.sections[l] = Math.max(2, Math.round(o.branch.sections[l]! * (near ? 0.6 : 0.3)));
    if (o.branch.segments[l]) o.branch.segments[l] = Math.max(3, Math.round(o.branch.segments[l]! * (near ? 0.85 : 0.5)));
  }
  if (!near) {
    o.leaves.billboard = "single";
    o.leaves.count = Math.max(2, Math.round(o.leaves.count * 0.34));
    o.leaves.size *= 1.75;
  } else {
    o.leaves.count = Math.max(3, Math.round(o.leaves.count * 0.7));
    o.leaves.size *= 1.18;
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
  const trunk = new THREE.TubeGeometry(curve, near ? 9 : 4, 0.17, near ? 7 : 4, false);
  const pos = trunk.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const c = curve.getPoint(Math.min(1, Math.max(0, y / 8.2)));
    const flare = 1 + 1.1 * Math.exp(-y * 1.4) - y * 0.035;
    pos.setX(i, c.x + (pos.getX(i) - c.x) * flare);
    pos.setZ(i, c.z + (pos.getZ(i) - c.z) * flare);
  }
  trunk.computeVertexNormals();
  const uv = trunk.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.6, uv.getX(i) * 4);
  const fronds: THREE.BufferGeometry[] = [];
  const count = near ? 15 : 8;
  for (let i = 0; i < count; i++) {
    const f = new THREE.PlaneGeometry(near ? 1.25 : 1.9, 3.9, 2, near ? 6 : 3).translate(0, 1.95, 0);
    const p = f.attributes.position!;
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) / 3.9;
      const x = p.getX(k);
      const lift = 0.95 - (i % 3) * 0.42;
      p.setXYZ(k, x, Math.sin(t * 1.5) * lift * 1.3 - t * t * 2.3 - Math.abs(x) * 0.42, t * 3.4 * (1 - t * 0.12));
    }
    f.rotateY((i / count) * Math.PI * 2 + (i % 3) * 0.35);
    f.translate(1.75, 8.15, 0.12);
    f.computeVertexNormals();
    fronds.push(f);
  }
  return { branches: trunk, leaves: mergeGeometries(fronds) };
}

function fernGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const f = new THREE.PlaneGeometry(0.42, 1.15, 1, 4).translate(0, 0.575, 0);
    const p = f.attributes.position!;
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) / 1.15;
      p.setXYZ(k, p.getX(k), Math.sin(t * 2.0) * (0.42 + (i % 2) * 0.16) - t * t * 0.16, t * 0.95);
    }
    f.rotateY((i / 7) * Math.PI * 2 + (i % 2) * 0.3);
    parts.push(f);
  }
  return mergeGeometries(parts);
}

function grassGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.399;
    const r = 0.06 + 0.055 * i;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = 0.42 + ((i * 37) % 11) * 0.036;
    const w = 0.022;
    const dx = Math.cos(a * 1.7);
    const dz = Math.sin(a * 1.7);
    const b = pos.length / 3;
    const bend = 0.16 + 0.03 * (i % 4);
    pos.push(x - dx * w, 0, z - dz * w, x + dx * w, 0, z + dz * w);
    pos.push(x - dx * w * 0.75 - dz * bend * 0.35, h * 0.55, z - dz * w * 0.75 + dx * bend * 0.35, x + dx * w * 0.75 - dz * bend * 0.35, h * 0.55, z + dz * w * 0.75 + dx * bend * 0.35);
    pos.push(x - dz * bend, h, z + dx * bend);
    uv.push(0, 0, 1, 0, 0, 0.55, 1, 0.55, 0.5, 1);
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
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
    const s = 0.65 + rnd() * 0.75;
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
      .replace("#include <common>", `#include <common>\nuniform highp sampler2D tHeight; uniform sampler2D tSplatA; uniform sampler2D tSplatB; varying float vCover; varying float vTone;`)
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
        float cover = (${density}) * smoothstep(0.1, 1.1, rd) * smoothstep(1.0, 0.7, slope);
        float dist = length(wpos - cameraPosition.xz);
        float size = smoothstep(off.y * 0.75, off.y * 0.75 + 0.22, cover) * (1.0 - smoothstep(${(radius * 0.72).toFixed(1)}, ${(radius * 0.98).toFixed(1)}, dist));
        vCover = position.y; vTone = off.y;
        vec3 lp = mat3(instanceMatrix) * position * size * ${scale.toFixed(2)};
        float bendK = lp.y * lp.y;
        lp.xz += uWind * (sin(uTime * 1.7 + wpos.x * 0.35 + wpos.y * 0.21) + 0.6 * sin(uTime * 3.9 + wpos.x)) * bendK * 0.32;
        vec2 away = wpos - cameraPosition.xz;
        lp.xz += normalize(away + 0.001) * bendK * 0.5 * smoothstep(1.1, 0.2, dist);
        // The instance matrix is applied later, so cancel its translation and rotation here.
        vec3 target = vec3(wpos.x, gh - 0.03, wpos.y) + lp;
        vec3 transformed = inverse(mat3(instanceMatrix)) * (target - instanceMatrix[3].xyz);`,
      )
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = inverse(mat3(instanceMatrix)) * vec3(0.0, 1.0, 0.0);");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vCover; varying float vTone;")
      .replace("#include <color_fragment>", `diffuseColor.rgb *= mix(0.42, 1.12, clamp(vCover * 2.2, 0.0, 1.0)) * mix(vec3(0.82, 0.9, 0.7), vec3(1.2, 1.12, 0.8), vTone);`)
      .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);")
      .replace(
        "#include <emissivemap_fragment>",
        `vec3 lv = normalize(cameraPosition - vWPos);
         totalEmissiveRadiance += diffuseColor.rgb * uSunColor * pow(max(dot(-lv, uSunDir), 0.0), 4.0) * 0.7 * clamp(vCover * 2.0, 0.0, 1.0);`,
      );
  });
  return mesh;
}

export class Foliage {
  readonly group = new THREE.Group();
  private readonly archetypes: Archetype[] = [];
  private readonly byKind: Placement[][] = [[], [], [], [], []];
  private readonly covers: THREE.InstancedMesh[] = [];
  private readonly targets: THREE.WebGLRenderTarget[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly lastPos = new THREE.Vector3(1e9, 0, 0);
  private readonly lastDir = new THREE.Vector3();
  private readonly quality: FoliageQuality;
  private range = 1;

  private constructor(quality: FoliageQuality) {
    this.quality = quality;
  }

  static async create(world: World, tex: WorldTextures, lib: MaterialLibrary, renderer: THREE.WebGLRenderer, quality: FoliageQuality, maxAniso: number): Promise<Foliage> {
    const f = new Foliage(quality);
    const loader = new THREE.TextureLoader();
    const load = async (url: string, srgb: boolean) => {
      const t = await loader.loadAsync(url);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = maxAniso;
      f.textures.push(t);
      return t;
    };
    const [bark, barkN, ash, oak] = await Promise.all([load(barkColor, true), load(barkNormal, false), load(leafAsh, true), load(leafOak, true)]);
    const palmTex = frondTexture("palm");
    const fernTex = frondTexture("fern");
    f.textures.push(palmTex, fernTex);

    const barkMat = (key: string, tint: number) =>
      windMaterial(new THREE.MeshStandardMaterial({ map: bark, normalMap: barkN, normalScale: new THREE.Vector2(1.4, 1.4), color: tint, roughness: 0.86 }), `bark-${key}`, 0.00012, 0, false);
    const leafMat = (key: string, map: THREE.Texture, tint: number, cut: number) =>
      windMaterial(new THREE.MeshStandardMaterial({ map, color: tint, alphaTest: cut, side: THREE.DoubleSide, roughness: 0.62 }), `leaf-${key}`, 0.00012, 0.022, true);

    const kinds = [
      { near: ezTree("Ash Large", 29919, 23, "near", 1.15), mid: ezTree("Ash Large", 29919, 23, "mid", 1.15), bark: barkMat("a", 0x9a8d7c), leaf: leafMat("a", ash, 0xc9b878, 0.42) },
      { near: ezTree("Oak Medium", 4211, 13, "near", 1.1), mid: ezTree("Oak Medium", 4211, 13, "mid", 1.1), bark: barkMat("b", 0x87796a), leaf: leafMat("b", oak, 0xbfae6a, 0.42) },
      { near: palmGeometry(true), mid: palmGeometry(false), bark: barkMat("c", 0xb3a48c), leaf: leafMat("c", palmTex, 0xffffff, 0.4) },
      { near: ezTree("Bush 1", 77, 2.5, "near", 1.3), mid: ezTree("Bush 1", 77, 2.5, "mid", 1.4), bark: barkMat("d", 0x77695a), leaf: leafMat("d", ash, 0xc0b26a, 0.42) },
      { near: ezTree("Ash Medium", 9, 8.5, "near", 1), mid: ezTree("Ash Medium", 9, 8.5, "mid", 1), bark: barkMat("e", 0x2a2624), leaf: null },
    ];
    for (const t of world.trees) f.byKind[t.kind]!.push(t);
    const caps = [
      [170, 620],
      [260, 900],
      [90, 260],
      [160, 420],
      [40, 120],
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
      const grass = groundCover(grassGeometry(), quality.grass, 34, tex, new THREE.MeshStandardMaterial({ color: 0x55702c, roughness: 0.8, side: THREE.DoubleSide }), "grass", 1, "sa.r * (1.0 - sa.b) * 0.92 + sa.g * 0.12");
      const fern = groundCover(fernGeometry(), Math.round(quality.grass * 0.16), 46, tex, new THREE.MeshStandardMaterial({ map: fernTex, alphaTest: 0.4, color: 0xd8e6c0, roughness: 0.7, side: THREE.DoubleSide }), "fern", 1.05, "smoothstep(0.7, 1.0, sa.r) * (1.0 - sa.b) * 0.7");
      f.covers.push(grass, fern);
      f.group.add(grass, fern);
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
    const mat = patch(new THREE.MeshStandardMaterial({ map: target.texture, alphaTest: 0.32, roughness: 0.85, side: THREE.DoubleSide }), key, (s) => {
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
        .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += diffuseColor.rgb * uSunColor * 0.12;");
    });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  /** Scales how far trees stay detailed and how much ground cover is drawn. */
  tune(range: number, cover: number): void {
    this.range = range;
    this.lastPos.set(1e9, 0, 0);
    for (const c of this.covers) {
      c.count = Math.round((c.userData.total as number) * cover);
      c.visible = c.count > 0;
    }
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
      const nearR = this.quality.near * this.range * (kind === 3 ? 0.7 : 1);
      const midR = this.quality.mid * this.range * (kind === 3 ? 0.6 : 1);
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
