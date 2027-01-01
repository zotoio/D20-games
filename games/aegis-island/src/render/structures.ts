import * as THREE from "three";
import { Noise2D, clamp01, hash2, smoothstep } from "@demos/core";
import { caveSample, terrainHeight } from "../world/sample.ts";
import type { BoxMaterial, World } from "../world/types.ts";
import { cloneStaticGlb } from "@demos/render";
import { Kit } from "./kit.ts";
import { patch, triplanar, type MaterialLibrary } from "./materials.ts";
import { firstMesh, heroAssets } from "./models/heroes.ts";
import { PAL } from "./palette.ts";

/**
 * AAA recessed glazed sci-fi facade with view-ray 3D interior room parallax:
 * - Architectural mullions, deep spandrel slabs & recessed reveal shadows
 * - Parallax interior ceiling/floor/back-wall room depth as camera moves
 * - Strong grazing-angle Fresnel sky reflections + varied warm/cool illuminated offices
 */
const FACADE = /* glsl */ `
float facadeLit = 0.0; float facadeGlass = 0.0; vec3 facadeCol = vec3(0.0); vec3 facadeRefl = vec3(0.0);
{
  vec3 an = abs(normalize(vTNor));
  if (an.y < 0.5) {
    float hc = an.x > 0.5 ? vTPos.z : vTPos.x;
    vec2 cell = vec2(hc / 2.35, vTPos.y / 3.4);
    vec2 id = floor(cell); vec2 f = fract(cell);
    float aa = fwidth(cell.x) + fwidth(cell.y);
    float win = smoothstep(0.10 - aa, 0.10 + aa, f.x) * smoothstep(0.90 + aa, 0.90 - aa, f.x) * smoothstep(0.18 - aa, 0.18 + aa, f.y) * smoothstep(0.86 + aa, 0.86 - aa, f.y);
    float mullV = smoothstep(0.028 + aa, 0.028, abs(f.x - 0.5));
    float mullH = smoothstep(0.024 + aa, 0.024, abs(f.y - 0.58));
    float reveal = (1.0 - win) * smoothstep(0.19, 0.10, min(min(f.x, 1.0 - f.x), min(f.y - 0.08, 0.94 - f.y)));
    win *= (1.0 - mullV * 0.92) * (1.0 - mullH * 0.58);
    facadeGlass = win * smoothstep(1.5, 0.35, aa);
    float r = h21(id + floor(vRnd * 97.0));
    float band = h21(vec2(id.y, floor(vRnd * 31.0)));
    float on = step(0.62 - band * 0.38, r);
    // True 3D interior room parallax along the view ray inside each glazed bay!
    vec3 fView = normalize(cameraPosition - vWPos);
    vec3 wNor = normalize(vTNor);
    float viewH = an.x > 0.5 ? -fView.z : -fView.x;
    float viewN = max(0.28, abs(dot(wNor, fView)));
    vec2 pUv = clamp((f - 0.5) + vec2(viewH, -fView.y) * (0.42 / viewN), -0.5, 0.5) + 0.5;
    float ceilLight = smoothstep(0.72, 0.95, pUv.y) * smoothstep(0.18, 0.42, pUv.x) * smoothstep(0.82, 0.58, pUv.x);
    float floorDark = mix(0.32, 0.92, smoothstep(0.05, 0.78, pUv.y));
    float blinds = 0.76 + 0.24 * step(0.42, fract(f.y * 8.0 + r * 3.0));
    float roomDepth = (floorDark + ceilLight * 0.85) * blinds;
    facadeCol = mix(vec3(1.0, 0.76, 0.46), vec3(0.54, 0.86, 1.0), step(0.78, r));
    facadeCol = mix(facadeCol, vec3(1.0, 0.24, 0.12), step(0.95, h21(id * 1.7 + 3.0)));
    facadeLit = facadeGlass * on * (0.45 + 0.65 * h21(id + 5.0)) * roomDepth;
    // Grazing Fresnel reflection of live sky zenith/horizon + cloud sheen on architectural glass.
    float fFres = pow(1.0 - clamp(abs(dot(wNor, fView)), 0.0, 1.0), 2.8);
    vec3 reflRay = reflect(-fView, wNor);
    vec3 skyR = mix(uSkyHorizon, uSkyZenith, pow(clamp(reflRay.y, 0.0, 1.0), 0.65));
    facadeRefl = skyR * (0.24 + fFres * 1.05) * facadeGlass * (1.0 - uUnder);
    // Horizontal concrete spandrel panel band + recessed shadow reveal + deep tinted structural glazing.
    float spandrel = smoothstep(0.18, 0.02, f.y) * (1.0 - facadeGlass);
    diffuseColor.rgb *= (1.0 - reveal * 0.42) * (1.0 - spandrel * 0.24);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.032, 0.044) + facadeRefl * 0.42, facadeGlass);
  }
}`;

const HAZARD = /* glsl */ `
{
  float st = step(0.5, fract((vTPos.x + vTPos.y + vTPos.z) * 0.9));
  diffuseColor.rgb = mix(vec3(0.03), vec3(0.75, 0.38, 0.05), st) * (0.55 + 0.6 * triAlb.a);
}`;

function glowMaterial(color: number, strength: number, key: string, pulse: number, mains = false): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color });
  mat.color.multiplyScalar(strength);
  return patch(mat, `glow-${key}`, (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <map_fragment>",
      `float gl = 1.0 - ${pulse.toFixed(2)} * (0.5 + 0.5 * sin(uTime * 1.9 + vWPos.x * 0.11 + vWPos.y * 0.3 + vWPos.z * 0.09));
       diffuseColor.rgb *= gl * mix(0.62, 1.0, uNight + uUnder)${mains ? " * mains()" : ""};`,
    );
  });
}

/** Every static box on the island, one instanced draw per surface type, plus sculpted boulders. */
export class Structures {
  readonly group = new THREE.Group();
  readonly counts: { boxes: number; rocks: number };
  private rockGroup: THREE.Group;
  private readonly materials: THREE.Material[] = [];

  constructor(world: World, lib: MaterialLibrary) {
    this.counts = { boxes: world.boxes.length, rocks: world.rocks.length };
    const std = (env = 1.0) => new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, envMapIntensity: env });
    const concrete = lib.pair("concrete");
    const metal = lib.pair("metal");
    const mats: Record<BoxMaterial, THREE.Material> = {
      concrete: triplanar(std(), "concrete", { pair: concrete, tile: 0.16, antiTile: true, boxWear: 0.55, metal: "metalnessFactor = 0.0;" }),
      dark: triplanar(std(1.25), "dark", { pair: metal, tile: 0.3, boxWear: 1.15, bump: 0.78, rough: "roughnessFactor = clamp(roughnessFactor * 1.25 + 0.1, 0.0, 1.0);", metal: "metalnessFactor *= 0.62;" }),
      facade: triplanar(std(1.75), "facade", {
        pair: concrete,
        tile: 0.16,
        antiTile: true,
        boxWear: 0.34,
        color: FACADE,
        rough: "roughnessFactor = mix(roughnessFactor, 0.038 + 0.06 * triAlb.a, facadeGlass);",
        metal: "metalnessFactor = facadeGlass * 0.52;",
        emissive: "totalEmissiveRadiance += facadeCol * facadeLit * mix(0.32, 1.85, uNight) * mains() + facadeRefl * 0.24;",
      }),
      metal: triplanar(std(1.38), "metal", { pair: metal, tile: 0.34, boxWear: 0.85, rough: "roughnessFactor = clamp(roughnessFactor + 0.06, 0.0, 1.0);", metal: "metalnessFactor *= 0.72;" }),
      stone: triplanar(std(), "stone", { pair: lib.pair("stone"), tile: 0.22, antiTile: true, boxWear: 0.38, bump: 1.35, metal: "metalnessFactor = 0.0;" }),
      hazard: triplanar(std(), "hazard", { pair: metal, tile: 0.4, boxWear: 0.72, color: HAZARD, metal: "metalnessFactor = 0.12;" }),
      canvas: triplanar(std(), "canvas", { pair: lib.pair("sand"), tile: 0.9, bump: 0.35, boxWear: 0.2, color: "diffuseColor.rgb *= 1.5;", metal: "metalnessFactor = 0.0;" }),
      glow: glowMaterial(PAL.aegis, 3.6, "aegis", 0.35),
      glowWarm: glowMaterial(0xffb46a, 3.4, "warm", 0.06, true),
      glowCool: glowMaterial(PAL.human, 2.7, "cool", 0.15),
    };
    this.materials.push(...Object.values(mats));
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const groups = new Map<BoxMaterial, typeof world.boxes>();
    for (const b of world.boxes) {
      const list = groups.get(b.mat);
      if (list) list.push(b);
      else groups.set(b.mat, [b]);
    }
    for (const [name, boxes] of groups) {
      let activeBoxes = boxes;
      // Swap plain flat-shaded camp shipping containers, tent boxes & perimeter sandbag cubes for sculpted ComfyUI-textured hero GLBs!
      if (name === "metal") {
        const contHero = heroAssets().campContainer;
        if (contHero) {
          const keep: typeof boxes = [];
          for (const b of boxes) {
            // Camp 20ft ISO shipping container (6.1 x 2.6 x 2.44) -> ribbed corrugated steel container with doors, awning & HVAC!
            if (b.w >= 5.7 && b.w <= 6.5 && b.h >= 2.2 && b.h <= 3.0 && b.d >= 2.1 && b.d <= 2.8) {
              const g = cloneStaticGlb(contHero, { castShadow: true, receiveShadow: true, envMapIntensity: 0.92 });
              const cTint = new THREE.Color(b.tint);
              g.traverse((o) => {
                if (o instanceof THREE.Mesh) {
                  const ms = Array.isArray(o.material) ? o.material : [o.material];
                  for (const mm of ms) {
                    if (mm instanceof THREE.MeshStandardMaterial) {
                      mm.normalScale.set(0.32, 0.32);
                      if (mm.name.includes("Cont_Steel")) {
                        // Rich weathered military teal / desert tan / slate / rust oxide paint (never crushed black!).
                        mm.color.copy(cTint).lerp(new THREE.Color(0xffffff), 0.62);
                        mm.metalness = 0.28;
                        mm.roughness = 0.56;
                        mm.envMapIntensity = 0.78;
                      } else if (mm.name.includes("Cont_Dark")) {
                        mm.color.setHex(0x4a545e);
                        mm.metalness = 0.56;
                        mm.roughness = 0.48;
                      }
                    }
                  }
                }
              });
              g.position.set(b.x, b.y - 0.02, b.z);
              g.rotation.y = b.yaw;
              g.scale.set(1.0, 1.0, 1.0);
              this.group.add(g);
              continue;
            }
            keep.push(b);
          }
          activeBoxes = keep;
        }
      } else if (name === "dark") {
        const contHero = heroAssets().campContainer;
        if (contHero) {
          activeBoxes = boxes.filter((b) => !(b.w >= 6.0 && b.w <= 6.4 && b.d >= 2.3 && b.d <= 2.7 && b.h <= 0.18));
        }
      } else if (name === "canvas") {
        const shelterHero = heroAssets().campShelter;
        const sandbagHero = heroAssets().sandbagWall;
        if (shelterHero || sandbagHero) {
          const keep: typeof boxes = [];
          for (const b of boxes) {
            // Camp tent base (4.6 x 1.5 x 3.6) -> corrugated steel Quonset military bunker hut!
            if (shelterHero && b.w > 4.2 && b.d > 3.2 && b.h >= 1.2 && b.h <= 1.8) {
              const g = cloneStaticGlb(shelterHero, { castShadow: true, receiveShadow: true, envMapIntensity: 0.95 });
              g.traverse((o) => {
                if (o instanceof THREE.Mesh) {
                  const ms = Array.isArray(o.material) ? o.material : [o.material];
                  for (const mm of ms) if (mm instanceof THREE.MeshStandardMaterial) mm.normalScale.set(0.28, 0.28);
                }
              });
              g.position.set(b.x, b.y - 0.04, b.z);
              g.rotation.y = b.yaw + Math.PI / 2;
              g.scale.set(0.72, 0.72, 0.72);
              this.group.add(g);
              continue;
            }
            // Skip upper stacked roof-tier boxes of the same procedural tent footprint.
            if (shelterHero && b.w >= 3.8 && b.w <= 4.4 && b.d >= 1.1 && b.d <= 2.9 && b.h <= 0.7) {
              continue;
            }
            // Camp perimeter sandbag wall segment (3.1 x 0.95 x 0.95) -> sculpted 2K burlap sandbag revetment!
            if (sandbagHero && b.w >= 2.6 && b.w <= 3.6 && b.d >= 0.7 && b.d <= 1.3 && b.h >= 0.7 && b.h <= 1.2) {
              const g = cloneStaticGlb(sandbagHero, { castShadow: true, receiveShadow: true, envMapIntensity: 0.75 });
              g.traverse((o) => {
                if (o instanceof THREE.Mesh) {
                  const ms = Array.isArray(o.material) ? o.material : [o.material];
                  for (const mm of ms) if (mm instanceof THREE.MeshStandardMaterial) mm.normalScale.set(0.45, 0.45);
                }
              });
              g.position.set(b.x, b.y - 0.06, b.z);
              g.rotation.y = b.yaw;
              g.scale.set(1.06, 1.15, 1.15);
              this.group.add(g);
              continue;
            }
            keep.push(b);
          }
          activeBoxes = keep;
        }
      }
      if (!activeBoxes.length) continue;
      const mesh = new THREE.InstancedMesh(geo, mats[name], activeBoxes.length);
      const glow = name.startsWith("glow");
      activeBoxes.forEach((b, i) => {
        m.compose(new THREE.Vector3(b.x, b.y + b.h / 2, b.z), q.setFromAxisAngle(up, b.yaw), new THREE.Vector3(b.w, b.h, b.d));
        mesh.setMatrixAt(i, m);
        if (!glow) mesh.setColorAt(i, new THREE.Color(b.tint));
      });
      mesh.castShadow = !glow;
      mesh.receiveShadow = !glow;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }

    // Batched 3D architectural relief on Citadel & outpost buildings (roof cornices, floor ledges,
    // corner pilaster fins, rooftop penthouses/HVAC/comms masts, beacons, and ground-floor canopies).
    const darkTrim: { m: THREE.Matrix4; c: number }[] = [];
    const concreteTrim: { m: THREE.Matrix4; c: number }[] = [];
    const metalTrim: { m: THREE.Matrix4; c: number }[] = [];
    const beaconGlow: THREE.Matrix4[] = [];
    const warmGlow: THREE.Matrix4[] = [];
    const pushBox = (
      arr: { m: THREE.Matrix4; c: number }[],
      b: { x: number; y: number; z: number; yaw: number },
      lx: number,
      ly: number,
      lz: number,
      sx: number,
      sy: number,
      sz: number,
      c: number,
    ) => {
      const cy = Math.cos(b.yaw);
      const syw = Math.sin(b.yaw);
      const wx = b.x + lx * cy + lz * syw;
      const wz = b.z - lx * syw + lz * cy;
      arr.push({
        m: new THREE.Matrix4().compose(new THREE.Vector3(wx, b.y + ly, wz), new THREE.Quaternion().setFromAxisAngle(up, b.yaw), new THREE.Vector3(sx, sy, sz)),
        c,
      });
    };
    const pushGlow = (arr: THREE.Matrix4[], b: { x: number; y: number; z: number; yaw: number }, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number) => {
      const cy = Math.cos(b.yaw);
      const syw = Math.sin(b.yaw);
      arr.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(b.x + lx * cy + lz * syw, b.y + ly, b.z - lx * syw + lz * cy),
          new THREE.Quaternion().setFromAxisAngle(up, b.yaw),
          new THREE.Vector3(sx, sy, sz),
        ),
      );
    };

    const facadeBoxes = groups.get("facade") ?? [];
    for (let idx = 0; idx < facadeBoxes.length; idx++) {
      const b = facadeBoxes[idx]!;
      if (b.h < 5.5 || b.w < 4 || b.d < 4) continue;
      // 1) Overhanging architectural roof crown cornice + dark parapet cap
      pushBox(concreteTrim, b, 0, b.h + 0.28, 0, b.w + 0.72, 0.56, b.d + 0.72, 0x8c9298);
      pushBox(darkTrim, b, 0, b.h + 0.64, 0, b.w + 0.44, 0.2, b.d + 0.44, 0x3b424a);
      // 2) Proud corner structural pilaster piers catching dramatic sunlight/shadow relief
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          pushBox(concreteTrim, b, sx * (b.w * 0.5 + 0.04), b.h * 0.5, sz * (b.d * 0.5 + 0.04), 0.58, b.h + 0.1, 0.58, 0x7a8086);
        }
      }
      // 3) Protruding horizontal floor belt ledges every two stories
      for (let fy = 3.6; fy < b.h - 2.2; fy += 6.8) {
        pushBox(darkTrim, b, 0, fy, 0, b.w + 0.36, 0.28, b.d + 0.36, 0x454d56);
      }
      // 4) Ground-floor recessed storefront entrance canopy + warm street-level soffit strip
      if (b.w >= 6 && b.d >= 6) {
        const side = idx % 2 === 0 ? 1 : -1;
        const cz = side * (b.d * 0.5 + 0.85);
        pushBox(darkTrim, b, 0, 3.35, cz, Math.min(b.w * 0.58, 6.2), 0.24, 1.85, 0x343a42);
        pushGlow(warmGlow, b, 0, 3.18, cz * 0.96, Math.min(b.w * 0.48, 5.2), 0.08, 0.18);
      }
      // 5) Rooftop mechanical penthouse, dual HVAC chiller units, steel comms mast & glowing red beacon
      const pw = Math.min(b.w * 0.48, 6.5);
      const pd = Math.min(b.d * 0.48, 5.5);
      const ph = 1.8 + (idx % 3) * 0.65;
      pushBox(concreteTrim, b, -b.w * 0.12, b.h + 0.65 + ph * 0.5, -b.d * 0.1, pw, ph, pd, 0x727880);
      pushBox(metalTrim, b, b.w * 0.22, b.h + 1.15, b.d * 0.18, 1.4, 0.95, 1.2, 0x7e8790);
      pushBox(metalTrim, b, b.w * 0.22, b.h + 1.15, -b.d * 0.14, 1.1, 0.82, 1.0, 0x6b747d);
      if (b.h >= 12) {
        const mastH = 4.2 + (idx % 3) * 1.6;
        pushBox(metalTrim, b, -b.w * 0.12, b.h + 0.65 + ph + mastH * 0.5, -b.d * 0.1, 0.16, mastH, 0.16, 0x9aa4ae);
        pushGlow(beaconGlow, b, -b.w * 0.12, b.h + 0.65 + ph + mastH + 0.18, -b.d * 0.1, 0.34, 0.34, 0.34);
      }
    }

    const emitColored = (items: { m: THREE.Matrix4; c: number }[], mat: THREE.Material) => {
      if (!items.length) return;
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, i) => {
        im.setMatrixAt(i, it.m);
        im.setColorAt(i, new THREE.Color(it.c));
      });
      im.castShadow = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      this.group.add(im);
    };
    const emitGlow = (items: THREE.Matrix4[], mat: THREE.Material) => {
      if (!items.length) return;
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((mat4, i) => im.setMatrixAt(i, mat4));
      im.computeBoundingSphere();
      this.group.add(im);
    };
    emitColored(darkTrim, mats.dark);
    emitColored(concreteTrim, mats.concrete);
    emitColored(metalTrim, mats.metal);
    emitGlow(beaconGlow, mats.glow);
    emitGlow(warmGlow, mats.glowWarm);

    this.rockGroup = this.rocks(world, lib);
    this.group.add(this.rockGroup);
  }

  /** Swaps the sculpted icosahedron boulders for weathered TreeGen basalt kits. */
  replaceRocks(world: World, kits: { geometry: THREE.BufferGeometry; material: THREE.Material }[][]): void {
    const parts = kits.map((kit) => kit[0]).filter((part): part is { geometry: THREE.BufferGeometry; material: THREE.Material } => Boolean(part));
    if (!parts.length) return;
    this.rockGroup.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        o.geometry.dispose();
        o.dispose();
      }
    });
    this.group.remove(this.rockGroup);
    const group = new THREE.Group();
    const m = new THREE.Matrix4();
    for (let k = 0; k < parts.length; k++) {
      const part = parts[k]!;
      this.materials.push(part.material);
      const list = world.rocks.filter((_, i) => i % parts.length === k);
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      const column = k === 0;
      list.forEach((r, i) => {
        // Kits are height 1 and already carry their native width. Scale so columns stay taller than wide
        // and chunks stay blocky, with enough height to clear grass without matching the old boulder radius.
        const vary = 0.78 + hash2(i, k, 8) * 0.4;
        const height = Math.min(column ? 2.35 : 1.45, Math.max(0.55, r.s * (column ? 1.02 : 0.64) * vary));
        const girth = height * (column ? 0.96 + hash2(i, k, 9) * 0.08 : 1.02 + hash2(i, k, 9) * 0.1);
        const lean = column ? 0.05 : 0.14;
        // Scatter stores y below the rendered triangle. Seat the kit on that ground and bury only the base.
        const ground = terrainHeight(world.height, r.x, r.z);
        m.compose(
          new THREE.Vector3(r.x, ground - height * 0.12, r.z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler((hash2(i, k, 3) - 0.5) * lean, r.rot, (hash2(i, k, 4) - 0.5) * lean)),
          new THREE.Vector3(girth, height, girth),
        );
        mesh.setMatrixAt(i, m);
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    this.rockGroup = group;
    this.group.add(group);
  }

  /** Hides surface boulders while deep inside caves so they cost zero draw/vertex work underground. */
  setDeep(deep: boolean): void {
    this.rockGroup.visible = !deep;
  }

  private rocks(world: World, lib: MaterialLibrary): THREE.Group {
    const group = new THREE.Group();
    const noise = new Noise2D(99);
    const shapes = [0, 1, 2].map((v) => {
      const g = new THREE.IcosahedronGeometry(1, 2);
      const p = g.attributes.position!;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const n = noise.get(x * 1.1 + v * 9, z * 1.1 + y * 0.8) * 0.28 + noise.ridged(x * 1.7 + y, z * 1.7 + v * 5, 2) * 0.26;
        const flat = Math.min(1, 0.82 / Math.max(0.2, Math.abs(y * 0.9 + x * 0.3)));
        const k = (0.78 + n) * (0.85 + 0.15 * flat);
        p.setXYZ(i, x * k * 1.12, y * k * 0.78, z * k);
      }
      g.computeVertexNormals();
      return g;
    });
    const mats = [
      triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), "rock-basalt", { pair: lib.pair("basalt"), tile: 0.3, space: "world", antiTile: true, bump: 1.3 }),
      triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), "rock-moss", {
        pair: lib.pair("basalt"),
        tile: 0.3,
        space: "world",
        antiTile: true,
        bump: 1.3,
        color: "float mo = smoothstep(0.32, 0.84, normalize(vTNor).y + (triAlb.a - 0.5) * 0.82); diffuseColor.rgb = mix(diffuseColor.rgb * 1.7, vec3(0.095, 0.155, 0.045) * (0.6 + triAlb.a), mo * 0.84);",
      }),
    ];
    this.materials.push(...mats);
    const m = new THREE.Matrix4();
    for (const kind of [0, 1]) {
      for (let v = 0; v < 3; v++) {
        const list = world.rocks.filter((r, i) => r.kind === kind && i % 3 === v);
        if (!list.length) continue;
        const mesh = new THREE.InstancedMesh(shapes[v]!, mats[kind]!, list.length);
        list.forEach((r, i) => {
          m.compose(new THREE.Vector3(r.x, r.y, r.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(hash2(i, v, 3) * 0.5, r.rot, hash2(i, v, 4) * 0.4)), new THREE.Vector3(r.s, r.s, r.s));
          mesh.setMatrixAt(i, m);
        });
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
    }
    return group;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        o.geometry.dispose();
        o.dispose();
      }
    });
    for (const m of this.materials) m.dispose();
  }
}

/** Cave interior: surface nets over the analytic cave field, crystals, stalactites, and perimeter stalagmites. */
export class CaveMesh {
  readonly group = new THREE.Group();
  readonly counts = { crystals: 0, stalactites: 0, stalagmites: 0 };
  private readonly disposables: { dispose(): void }[] = [];

  constructor(world: World, lib: MaterialLibrary) {
    const shell = this.shell(world, lib);
    const crys = this.crystals(world);
    const tites = this.stalactites(world, lib);
    const mites = this.stalagmites(world, lib);
    this.counts.crystals = world.crystals.length;
    this.counts.stalactites = tites.count;
    this.counts.stalagmites = mites.count;
    this.group.add(shell, crys, tites, mites);
  }

  private shell(world: World, lib: MaterialLibrary): THREE.Mesh {
    const C = 1.5;
    const nodes = world.caveNodes;
    const x0 = Math.min(...nodes.map((n) => n.x - n.r)) - 9;
    const x1 = Math.max(...nodes.map((n) => n.x + n.r)) + 9;
    const z0 = Math.min(...nodes.map((n) => n.z - n.r)) - 9;
    const z1 = Math.max(...nodes.map((n) => n.z + n.r)) + 9;
    const y0 = Math.min(...nodes.map((n) => n.floor)) - 3;
    const y1 = Math.max(...nodes.map((n) => n.floor + n.height)) + 5;
    const nx = Math.ceil((x1 - x0) / C) + 1;
    const ny = Math.ceil((y1 - y0) / C) + 1;
    const nz = Math.ceil((z1 - z0) / C) + 1;
    const field = new Float32Array(nx * ny * nz);
    const noise = new Noise2D(world.seed ^ 0x55aa);
    const cs = { sd: 0, floor: 0, ceil: 0 };
    for (let k = 0; k < nz; k++) {
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * C;
        const z = z0 + k * C;
        caveSample(world, x, z, cs);
        const rough = this.mouthDistance(world, x, z);
        for (let j = 0; j < ny; j++) {
          const id = (k * ny + j) * nx + i;
          if (cs.sd > 4) {
            field[id] = Math.min(cs.sd, 9);
            continue;
          }
          const y = y0 + j * C;
          const v = Math.max(0, (y - cs.floor) / Math.max(1, cs.ceil - cs.floor));
          const n = noise.fbm(x * 0.11 + y * 0.09, z * 0.11 - y * 0.07, 3) * 1.5 + noise.get(x * 0.35 + y * 0.3, z * 0.35) * 0.35;
          // The rock relaxes to the bare tunnel shape at each mouth so it meets the steel portal cleanly.
          const wall = cs.sd + (1.9 * v * v * v + n) * rough;
          field[id] = Math.max(wall, cs.floor - y, y - cs.ceil + n * 0.8 * rough);
        }
      }
    }

    // Surface nets: one vertex per sign-changing cell, one quad per sign-changing edge.
    const index = new Int32Array(nx * ny * nz).fill(-1);
    const pos: number[] = [];
    const sky: number[] = [];
    const at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
    const skyAt = (x: number, z: number) => {
      let s = 0;
      for (const m of world.mouths) {
        const a = (x - m.x) * m.dx + (z - m.z) * m.dz;
        const l = Math.abs(-(x - m.x) * m.dz + (z - m.z) * m.dx);
        if (l < 9) s = Math.max(s, 1 - smoothstep(0, 22, a));
      }
      return s;
    };
    for (let k = 0; k < nz - 1; k++) {
      for (let j = 0; j < ny - 1; j++) {
        for (let i = 0; i < nx - 1; i++) {
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let c = 0;
          for (let e = 0; e < 12; e++) {
            const [ax, ay, az, bx, by, bz] = EDGES[e]!;
            const fa = field[at(i + ax, j + ay, k + az)]!;
            const fb = field[at(i + bx, j + by, k + bz)]!;
            if (fa < 0 === fb < 0) continue;
            const t = fa / (fa - fb);
            sx += ax + (bx - ax) * t;
            sy += ay + (by - ay) * t;
            sz += az + (bz - az) * t;
            c++;
          }
          if (!c) continue;
          index[at(i, j, k)] = pos.length / 3;
          const x = x0 + (i + sx / c) * C;
          const z = z0 + (k + sz / c) * C;
          pos.push(x, y0 + (j + sy / c) * C, z);
          sky.push(skyAt(x, z));
        }
      }
    }
    const idx: number[] = [];
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      const x = pos[a * 3]!;
      const z = pos[a * 3 + 2]!;
      for (const m of world.mouths) {
        const s = (x - m.x) * m.dx + (z - m.z) * m.dz;
        if (s < 0.4 && s > -9 && Math.abs(-(x - m.x) * m.dz + (z - m.z) * m.dx) < 14) return;
      }
      if (flip) idx.push(a, c, b, a, d, c);
      else idx.push(a, b, c, a, c, d);
    };
    for (let k = 1; k < nz - 1; k++) {
      for (let j = 1; j < ny - 1; j++) {
        for (let i = 1; i < nx - 1; i++) {
          const f = field[at(i, j, k)]! < 0;
          if (f !== field[at(i + 1, j, k)]! < 0) quad(index[at(i, j - 1, k - 1)]!, index[at(i, j, k - 1)]!, index[at(i, j, k)]!, index[at(i, j - 1, k)]!, f);
          if (f !== field[at(i, j + 1, k)]! < 0) quad(index[at(i - 1, j, k - 1)]!, index[at(i - 1, j, k)]!, index[at(i, j, k)]!, index[at(i, j, k - 1)]!, f);
          if (f !== field[at(i, j, k + 1)]! < 0) quad(index[at(i - 1, j - 1, k)]!, index[at(i, j - 1, k)]!, index[at(i, j, k)]!, index[at(i - 1, j, k)]!, f);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aSky", new THREE.Float32BufferAttribute(sky, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mat = triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide }), "cave", {
      pair: lib.pair("cave_rock"),
      tile: 0.28,
      space: "world",
      antiTile: true,
      bump: 1.85,
      pars: "varying float vSky; uniform sampler2D tNoise;",
      color: /* glsl */ `
        vec3 cn = normalize(vTNor);
        // Isotropic rock strata (fixes the old 10.6:1 horizontal UV smearing on vertical cave walls).
        float strata = texture2D(tNoise, vec2(vWPos.y * 0.042, length(vWPos.xz) * 0.038 + vWPos.x * 0.016)).g;
        float floorPool = smoothstep(0.68, 0.96, cn.y) * smoothstep(0.46, 0.68, texture2D(tNoise, vWPos.xz * 0.045).r);
        float dampBand = smoothstep(0.32, 0.7, texture2D(tNoise, vWPos.xz * 0.018).r) * (0.45 + 0.55 * abs(cn.y));
        // Crisp volcanic cavern slate & damp basalt with glossy groundwater seepage pools.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.145, 0.18) * (0.7 + 0.55 * strata), 0.36);
        diffuseColor.rgb *= mix(vec3(0.96, 1.12, 1.32), vec3(1.48, 1.28, 1.1), smoothstep(0.36, 0.68, strata));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.36 + vec3(0.012, 0.045, 0.055), floorPool);
        // Subtle organic bioluminescent moss & damp mineral seepage nestled strictly in rock crevices (no floating rings!).
        float crevice = smoothstep(0.56, 0.24, triAlb.a);
        float dampWall = (1.0 - smoothstep(0.55, 0.92, abs(cn.y))) * smoothstep(0.35, 0.72, strata);
        float mossPatch = smoothstep(0.46, 0.78, texture2D(tNoise, vWPos.xz * 0.036 + vec2(vWPos.y * 0.024, -vWPos.y * 0.018)).g);
        float bioMoss = crevice * (0.45 * dampWall + 0.35 * (1.0 - floorPool)) * mossPatch * smoothstep(0.15, 0.85, 1.0 - vSky);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.24, 0.22), bioMoss * 0.65);`,
      rough: "roughnessFactor = mix(mix(roughnessFactor * 0.72, 0.14, clamp(smoothstep(0.52, 0.72, strata) * 0.55 + dampBand * 0.38, 0.0, 1.0)), 0.032, floorPool);",
      emissive: "totalEmissiveRadiance += vec3(0.05, 0.68, 0.62) * bioMoss * (0.85 + 0.18 * sin(uTime * 1.1 + vWPos.x * 0.15 + vWPos.z * 0.12)) * 0.32;",
      extra: (s) => {
        s.uniforms.tNoise = { value: lib.noise };
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aSky; varying float vSky;").replace("#include <fog_vertex>", "#include <fog_vertex>");
        s.vertexShader = s.vertexShader.replace("vEdge = (0.5", "vSky = aSky;\n  vEdge = (0.5");
        maskSun(s, "vSky");
      },
    });
    this.disposables.push(g, mat);
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  /** 0 at a cave mouth, 1 from eight metres in. */
  private mouthDistance(world: World, x: number, z: number): number {
    let k = 1;
    for (const m of world.mouths) {
      const a = (x - m.x) * m.dx + (z - m.z) * m.dz;
      const l = Math.abs(-(x - m.x) * m.dz + (z - m.z) * m.dx);
      if (l < 12) k = Math.min(k, smoothstep(1.5, 8, a));
    }
    return k;
  }

  private crystals(world: World): THREE.InstancedMesh {
    const hero = firstMesh(heroAssets().crystal);
    let geo: THREE.BufferGeometry;
    let mat: THREE.MeshPhysicalMaterial;
    if (hero) {
      geo = hero.geometry;
      mat = patch(
        new THREE.MeshPhysicalMaterial({
          map: hero.material.map ?? null,
          roughness: 0.14,
          metalness: 0.15,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          envMapIntensity: 2.3,
        }),
        "crystal-hero",
        (s) => {
          s.fragmentShader = s.fragmentShader.replace(
            "#include <emissivemap_fragment>",
            `float ndv = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
             float fr = pow(1.0 - ndv, 2.2);
             float crystalMask = smoothstep(0.18, 0.42, vWPos.y - floor(vWPos.y) + 0.25) * 0.45 + 0.55;
             totalEmissiveRadiance += diffuseColor.rgb * (0.34 + fr * 2.2) * crystalMask * (0.88 + 0.14 * sin(uTime * 1.15 + vWPos.x * 0.3)) * 1.38;`,
          );
        },
      );
    } else {
      // Multi-tier 11-prism quartz crystal cluster with faceted tips (fallback).
      const kit = new Kit();
      for (let i = 0; i < 11; i++) {
        const a = i * 2.39996;
        const h = i === 0 ? 2.6 : i < 5 ? 1.15 + ((i * 53) % 10) * 0.13 : 0.48 + ((i * 37) % 7) * 0.09;
        const r = i === 0 ? 0.32 : i < 5 ? 0.15 + (i % 3) * 0.045 : 0.09 + (i % 2) * 0.035;
        const tilt = i === 0 ? 0.05 : i < 5 ? 0.36 + (i % 3) * 0.14 : 0.62 + (i % 3) * 0.16;
        const g = new THREE.CylinderGeometry(r * 0.8, r, h, 6).translate(0, h / 2, 0);
        const tip = new THREE.ConeGeometry(r * 0.8, r * 2.1, 6).translate(0, h + r * 1.05, 0);
        const rot: [number, number, number] = [Math.sin(a) * tilt, a, -Math.cos(a) * tilt];
        const rad = i === 0 ? 0 : i < 5 ? 0.28 : 0.44;
        const p: [number, number, number] = [Math.cos(a) * rad, -0.18, Math.sin(a) * rad];
        kit.add(g, 0xffffff, p, rot).add(tip, 0xffffff, p, rot);
      }
      geo = kit.build();
      mat = patch(new THREE.MeshPhysicalMaterial({ roughness: 0.06, metalness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 2.2 }), "crystal", (s) => {
        s.fragmentShader = s.fragmentShader.replace(
          "#include <emissivemap_fragment>",
          `float ndv = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
           float fr = pow(1.0 - ndv, 2.2);
           float core = pow(ndv, 3.0) * 0.65;
           totalEmissiveRadiance += diffuseColor.rgb * (0.28 + core + fr * 3.1) * (0.85 + 0.15 * sin(uTime * 1.1 + vWPos.x * 0.3)) * 1.9;`,
        );
      });
    }
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, world.crystals.length));
    const m = new THREE.Matrix4();
    const up = new THREE.Vector3(0, 1, 0);
    // Hero crystal cluster is normalized ~1m tall; boost 2.4x so cavern formations dominate like crystalline cathedrals!
    const boost = hero ? 2.45 : 1.35;
    world.crystals.forEach((c, i) => {
      const sy = c.s * boost * (0.88 + (i % 3) * 0.14);
      const sxz = c.s * boost * (0.9 + ((i + 1) % 3) * 0.12);
      m.compose(new THREE.Vector3(c.x, c.y - (hero ? 0.22 : 0.08), c.z), new THREE.Quaternion().setFromAxisAngle(up, c.rot), new THREE.Vector3(sxz, sy, sxz));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, new THREE.Color(hero ? (c.kind ? 0xe0b6ff : 0x7efbff) : c.kind ? PAL.violet : 0x35e6f0));
    });
    mesh.computeBoundingSphere();
    if (!hero) this.disposables.push(geo);
    this.disposables.push(mat, mesh);
    return mesh;
  }

  private stalactites(world: World, lib: MaterialLibrary): THREE.InstancedMesh {
    const geo = new THREE.ConeGeometry(0.48, 3.6, 8, 5).rotateX(Math.PI);
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.35 * (hash2(Math.round(p.getX(i) * 40), Math.round(p.getY(i) * 40), 3 + Math.round(p.getZ(i) * 40)) - 0.5);
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    const spots: THREE.Matrix4[] = [];
    const cs = { sd: 0, floor: 0, ceil: 0 };
    world.caveNodes.forEach((n, ni) => {
      for (let i = 0; i < n.r * 3.6; i++) {
        const a = hash2(i, ni, 7) * Math.PI * 2;
        const r = n.r * Math.sqrt(hash2(i, ni, 8)) * 0.96;
        const x = n.x + Math.cos(a) * r;
        const z = n.z + Math.sin(a) * r;
        caveSample(world, x, z, cs);
        if (cs.sd > -1.6) continue;
        const s = 0.45 + hash2(i, ni, 9) * 1.25;
        spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, cs.ceil - s * 0.65, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a), new THREE.Vector3(s, s * (0.8 + hash2(i, ni, 10)), s)));
      }
    });
    // Also line tunnel ceilings with hanging stalactites!
    world.caveEdges.forEach((e, ei) => {
      const a = world.caveNodes[e.a]!;
      const b = world.caveNodes[e.b]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      for (let d = 9; d < len - 9; d += 6.5) {
        for (const side of [-1, 1]) {
          const x = a.x + ((b.x - a.x) * d) / len + ((-(b.z - a.z)) / len) * side * (e.r * 0.52);
          const z = a.z + ((b.z - a.z) * d) / len + ((b.x - a.x) / len) * side * (e.r * 0.52);
          caveSample(world, x, z, cs);
          if (cs.sd > -1.8) continue;
          const s = 0.35 + hash2(Math.round(d), ei * 3 + side, 17) * 0.7;
          spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, cs.ceil - s * 0.45, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), d), new THREE.Vector3(s, s * 0.9, s)));
        }
      }
    });
    const mat = triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), "stalactite", { pair: lib.pair("cave_rock"), tile: 0.3, space: "world", antiTile: true, color: "diffuseColor.rgb *= vec3(1.5, 1.4, 1.35);", extra: (s) => maskSun(s, "0.0") });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
    spots.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.computeBoundingSphere();
    this.disposables.push(geo, mat, mesh);
    return mesh;
  }

  /** Floor-rising stalagmites placed strictly along cavern walls so central walk/drive paths remain clear. */
  private stalagmites(world: World, lib: MaterialLibrary): THREE.InstancedMesh {
    const geo = new THREE.ConeGeometry(0.56, 3.1, 8, 5).translate(0, 1.35, 0);
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.34 * (hash2(Math.round(p.getX(i) * 40), Math.round(p.getY(i) * 40), 19 + Math.round(p.getZ(i) * 40)) - 0.5);
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    const spots: THREE.Matrix4[] = [];
    const cs = { sd: 0, floor: 0, ceil: 0 };
    const clearOfTunnels = (x: number, z: number) =>
      world.caveEdges.every((e) => {
        const na = world.caveNodes[e.a]!;
        const nb = world.caveNodes[e.b]!;
        const l = Math.hypot(nb.x - na.x, nb.z - na.z);
        const t = clamp01(((x - na.x) * (nb.x - na.x) + (z - na.z) * (nb.z - na.z)) / (l * l));
        return Math.hypot(x - na.x - (nb.x - na.x) * t, z - na.z - (nb.z - na.z) * t) > e.r + 1.2;
      });
    world.caveNodes.forEach((n, ni) => {
      for (let i = 0; i < n.r * 3.0; i++) {
        const a = hash2(i, ni, 31) * Math.PI * 2;
        const r = n.r * (0.76 + hash2(i, ni, 32) * 0.2);
        const x = n.x + Math.cos(a) * r;
        const z = n.z + Math.sin(a) * r;
        caveSample(world, x, z, cs);
        if (cs.sd > -0.6 || cs.sd < -3.6 || !clearOfTunnels(x, z)) continue;
        const s = 0.45 + hash2(i, ni, 33) * 1.1;
        spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, cs.floor - 0.15, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a), new THREE.Vector3(s, s * (0.75 + hash2(i, ni, 34) * 0.85), s)));
      }
    });
    const mat = triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), "stalagmite", { pair: lib.pair("cave_rock"), tile: 0.3, space: "world", antiTile: true, color: "diffuseColor.rgb *= vec3(1.4, 1.38, 1.44);", extra: (s) => maskSun(s, "0.0") });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
    spots.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.computeBoundingSphere();
    this.disposables.push(geo, mat, mesh);
    return mesh;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

/** Removes sun and sky light where rock would block it. Shadow maps cannot reach down there. */
function maskSun(s: { fragmentShader: string }, mask: string): void {
  s.fragmentShader = s.fragmentShader
    .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replace("getSunLightInfo( sunLight, directLight );", `getSunLightInfo( sunLight, directLight ); directLight.color *= ${mask};`))
    .replace("#include <lights_fragment_end>", `irradiance *= mix(0.3, 1.0, max(${mask}, uUnder));\n#include <lights_fragment_end>`);
}

const EDGES: readonly (readonly [number, number, number, number, number, number])[] = [
  [0, 0, 0, 1, 0, 0],
  [0, 1, 0, 1, 1, 0],
  [0, 0, 1, 1, 0, 1],
  [0, 1, 1, 1, 1, 1],
  [0, 0, 0, 0, 1, 0],
  [1, 0, 0, 1, 1, 0],
  [0, 0, 1, 0, 1, 1],
  [1, 0, 1, 1, 1, 1],
  [0, 0, 0, 0, 0, 1],
  [1, 0, 0, 1, 0, 1],
  [0, 1, 0, 0, 1, 1],
  [1, 1, 0, 1, 1, 1],
];
