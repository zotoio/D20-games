import * as THREE from "three";
import { SeededRng, clamp01, smoothstep } from "@demos/core";
import { siteFrame } from "../world/citygen.ts";
import { caveSample, roadDistance, terrainHeight, terrainNormal, touchesRoad } from "../world/sample.ts";
import { CELL, GRID, HALF, LAVA_LEVEL, SEA_LEVEL, type World } from "../world/types.ts";
import { Kit } from "./kit.ts";
import { patch } from "./materials.ts";
import type { ModelFactory } from "./models/index.ts";
import { PAL } from "./palette.ts";

export interface FumaroleSite {
  x: number;
  y: number;
  z: number;
}

interface Spot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  sx: number;
  sy: number;
  sz: number;
  pitch?: number;
  roll?: number;
  tint?: number;
}

/**
 * Ultra-dense instanced biome world dressing across all 4 biomes:
 * - AI City streets: glowing bollards, cantilevered light poles, holographic signage, street server racks,
 *   sidewalk exhaust vents, cargo crates, sloped jersey barriers & armored cable runs.
 * - Rainforest: fallen mossy logs, multi-frond understory shrubs & mossy stone clusters.
 * - Volcano: hexagonal basalt spire outcrops, glowing geothermal fumaroles & thermal pipe stanchions.
 * - Caves: wall-mounted AI data conduits, overhead containment truss arches & floor power cable trunks.
 *
 * Batched by archetype into ~18 InstancedMesh draw calls with per-biome zone culling and full GPU disposal.
 */
export class Dressing {
  readonly group = new THREE.Group();
  readonly fumaroles: FumaroleSite[] = [];
  readonly counts = { city: 0, forest: 0, volcano: 0, caves: 0, total: 0 };
  private readonly cityGroup = new THREE.Group();
  private readonly forestGroup = new THREE.Group();
  private readonly volcanoGroup = new THREE.Group();
  private readonly caveGroup = new THREE.Group();
  private readonly disposables: { dispose(): void }[] = [];
  private readonly world: World;

  constructor(world: World, models: ModelFactory, scale: number, shadows: boolean) {
    this.world = world;
    this.group.add(this.cityGroup, this.forestGroup, this.volcanoGroup, this.caveGroup);
    if (scale <= 0) return;

    const rng = new SeededRng(world.seed ^ 0x4ae615);

    const glowCity = patch(new THREE.MeshBasicMaterial({ color: PAL.human }), "dress-city-glow", (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        "#include <map_fragment>",
        "diffuseColor.rgb *= (2.4 + 0.55 * sin(uTime * 2.2 + vWPos.x * 0.25 + vWPos.z * 0.25)) * mains();",
      );
    });
    const glowAegis = patch(new THREE.MeshBasicMaterial({ color: PAL.aegis }), "dress-aegis-glow", (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        "#include <map_fragment>",
        "diffuseColor.rgb *= (2.8 + 0.75 * sin(uTime * 2.8 + vWPos.x * 0.17 + vWPos.y * 0.4));",
      );
    });
    const glowMagma = patch(new THREE.MeshBasicMaterial({ color: 0xff5a18 }), "dress-magma-glow", (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        "#include <map_fragment>",
        "diffuseColor.rgb *= 3.4 + 1.1 * sin(uTime * 2.4 + vWPos.x * 0.19 + vWPos.z * 0.19);",
      );
    });
    const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.04 });
    const leafMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.02, side: THREE.DoubleSide }), "dress-shrub", (s) => {
      s.vertexShader = s.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         vec3 dip = instanceMatrix[3].xyz;
         float dsway = sin(uTime * 1.9 + dip.x * 0.45 + dip.z * 0.31) * max(0.0, position.y) * 0.08;
         transformed.xz += uWind * dsway;`,
      );
    });
    this.disposables.push(glowCity, glowAegis, glowMagma, matte, leafMat);

    this.buildCity(rng.fork("city"), models.hard, glowCity, glowAegis, scale, shadows);
    this.buildForest(rng.fork("forest"), matte, leafMat, scale, shadows);
    this.buildVolcano(rng.fork("volcano"), models.hard, matte, glowMagma, scale, shadows);
    this.buildCaves(rng.fork("caves"), models.hard, glowCity, scale);
    this.counts.total = this.counts.city + this.counts.forest + this.counts.volcano + this.counts.caves;
  }

  private addLayer(parent: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], shadows: boolean): number {
    if (!spots.length) {
      geo.dispose();
      return 0;
    }
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    let hasTint = false;
    for (let i = 0; i < spots.length; i++) {
      const sp = spots[i]!;
      e.set(sp.pitch ?? 0, sp.yaw, sp.roll ?? 0, "YXZ");
      q.setFromEuler(e);
      m.compose(p.set(sp.x, sp.y, sp.z), q, s.set(sp.sx, sp.sy, sp.sz));
      mesh.setMatrixAt(i, m);
      if (sp.tint !== undefined) {
        hasTint = true;
        mesh.setColorAt(i, c.setHex(sp.tint));
      }
    }
    if (hasTint && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.computeBoundingSphere();
    parent.add(mesh);
    this.disposables.push(geo, mesh);
    return spots.length;
  }

  // ---- AI City Streets ---------------------------------------------------

  private buildCity(rng: SeededRng, hard: THREE.Material, glowCool: THREE.Material, glowAegis: THREE.Material, scale: number, shadows: boolean): void {
    const { city } = this.world;
    const frame = siteFrame(city.x, city.z, city.yaw);
    const reach = city.radius - 20;
    const BLOCK = 48;

    const bollards: Spot[] = [];
    const signs: Spot[] = [];
    const racks: Spot[] = [];
    const vents: Spot[] = [];
    const crates: Spot[] = [];
    const barriers: Spot[] = [];
    const cables: Spot[] = [];
    const poles: Spot[] = [];

    const ok = (x: number, z: number, margin = 2.4) => !touchesRoad(this.world, x, z, margin);

    // Dress sidewalk perimeters cleanly along every city block curb (18.2m from block center, outside 35.4m plinth).
    for (let bi = -3; bi <= 3; bi++) {
      for (let bj = -3; bj <= 3; bj++) {
        const bu = bi * BLOCK;
        const bv = bj * BLOCK;
        if (Math.hypot(bu, bv) > reach) continue;
        if (bi === 0 && bj === 0) continue;

        const sides: readonly [number, number, number, number, number][] = [
          [0, 18.2, 1, 0, 0],
          [0, -18.2, 1, 0, Math.PI],
          [18.2, 0, 0, 1, -Math.PI / 2],
          [-18.2, 0, 0, 1, Math.PI / 2],
        ];
        for (const [ou, ov, du, dv, localYaw] of sides) {
          const yaw = city.yaw + localYaw;
          // Illuminated tactical bollards at curb corners & mid-spans.
          for (const along of [-15.5, -9.5, 9.5, 15.5]) {
            if (!rng.chance(clamp01(0.75 * scale))) continue;
            const p = frame(bu + ou + du * along, bv + ov + dv * along);
            if (!ok(p.x, p.z, 2.1)) continue;
            bollards.push({ x: p.x, y: city.y, z: p.z, yaw, sx: 1, sy: 1, sz: 1 });
          }
          // Mid-sidewalk furniture: holographic signage, street server racks, vents, crates, jersey barriers, light poles.
          const slots = scale >= 1 ? [-12.5, -4.5, 4.5, 12.5] : [-8, 8];
          for (const along of slots) {
            if (!rng.chance(clamp01(0.68 * scale))) continue;
            const p = frame(bu + ou + du * along, bv + ov + dv * along);
            if (!ok(p.x, p.z, 2.6)) continue;
            const r = rng.next();
            if (r < 0.16) signs.push({ x: p.x, y: city.y, z: p.z, yaw: yaw + rng.range(-0.15, 0.15), sx: 1, sy: rng.range(0.9, 1.2), sz: 1 });
            else if (r < 0.34) racks.push({ x: p.x, y: city.y, z: p.z, yaw, sx: 1, sy: rng.range(0.9, 1.15), sz: 1 });
            else if (r < 0.5) vents.push({ x: p.x, y: city.y, z: p.z, yaw, sx: 1, sy: 1, sz: 1 });
            else if (r < 0.68) crates.push({ x: p.x, y: city.y, z: p.z, yaw: yaw + rng.range(-0.5, 0.5), sx: rng.range(0.85, 1.15), sy: rng.range(0.85, 1.15), sz: rng.range(0.85, 1.15) });
            else if (r < 0.84) barriers.push({ x: p.x, y: city.y, z: p.z, yaw: yaw + rng.range(-0.2, 0.2), sx: 1, sy: 1, sz: 1 });
            else poles.push({ x: p.x, y: city.y, z: p.z, yaw, sx: 1, sy: 1, sz: 1 });
          }
          // Ground armored cable conduits running along sidewalk seams.
          if (rng.chance(clamp01(0.55 * scale))) {
            const p = frame(bu + ou * 0.96, bv + ov * 0.96);
            if (ok(p.x, p.z, 1.8)) cables.push({ x: p.x, y: city.y + 0.02, z: p.z, yaw, sx: 1, sy: 1, sz: 1 });
          }
        }
      }
    }

    // Archetype 1: Sci-fi Bollard (body + glowing ring cap)
    const bolBody = new Kit()
      .box(0.32, 0.14, 0.32, 0x2a2e33, [0, 0.07, 0])
      .cyl(0.11, 0.13, 0.86, 0x3b4046, [0, 0.52, 0], [0, 0, 0], 8)
      .cyl(0.13, 0.13, 0.1, 0x5c646a, [0, 0.86, 0], [0, 0, 0], 8)
      .build();
    const bolGlow = new Kit().cyl(0.118, 0.118, 0.09, 0xffffff, [0, 0.95, 0], [0, 0, 0], 8).build();

    // Archetype 2: Holographic AEGIS Street Monolith Signage
    const signBody = new Kit()
      .box(0.95, 0.22, 0.55, 0x2a2d32, [0, 0.11, 0])
      .box(0.14, 3.2, 0.18, 0x383d44, [-0.46, 1.72, 0])
      .box(0.14, 3.2, 0.18, 0x383d44, [0.46, 1.72, 0])
      .box(1.06, 0.16, 0.22, 0x4b5158, [0, 3.36, 0])
      .box(0.8, 0.12, 0.14, 0x24282c, [0, 1.12, 0])
      .build();
    const signGlow = new Kit()
      .box(0.76, 1.85, 0.04, 0xffffff, [0, 2.22, 0])
      .box(0.76, 0.08, 0.08, 0xffffff, [0, 3.24, 0])
      .build();

    // Archetype 3: Street Server Rack / Substation Cabinet
    const rackBody = new Kit()
      .box(1.15, 0.16, 0.82, 0x25282c, [0, 0.08, 0])
      .box(1.04, 1.85, 0.72, 0x363b42, [0, 1.06, 0])
      .box(0.92, 0.42, 0.76, 0x202428, [0, 1.48, 0])
      .box(0.92, 0.42, 0.76, 0x202428, [0, 0.78, 0])
      .box(1.1, 0.12, 0.78, 0x4d545b, [0, 2.02, 0])
      .cyl(0.08, 0.08, 0.36, 0x626a70, [-0.34, 2.22, 0], [0, 0, 0], 6)
      .cyl(0.08, 0.08, 0.36, 0x626a70, [0.34, 2.22, 0], [0, 0, 0], 6)
      .build();
    const rackGlow = new Kit()
      .box(0.72, 0.05, 0.04, 0xffffff, [0, 1.84, 0.38])
      .box(0.06, 0.55, 0.04, 0xffffff, [-0.38, 1.12, 0.38])
      .build();

    // Archetype 4: Sidewalk Exhaust Vent Unit
    const ventBody = new Kit()
      .box(1.3, 0.2, 0.95, 0x3b4046, [0, 0.1, 0])
      .box(1.16, 0.78, 0.82, 0x525a60, [0, 0.56, 0])
      .box(1.24, 0.16, 0.92, 0x2d3136, [0, 0.98, 0.04], [0.16, 0, 0])
      .box(0.96, 0.07, 0.86, 0x1e2124, [0, 0.72, 0.04], [0.22, 0, 0])
      .box(0.96, 0.07, 0.86, 0x1e2124, [0, 0.54, 0.04], [0.22, 0, 0])
      .box(0.96, 0.07, 0.86, 0x1e2124, [0, 0.36, 0.04], [0.22, 0, 0])
      .build();

    // Archetype 5: Strapped Cargo Crate Cluster
    const crateBody = new Kit()
      .box(1.18, 0.86, 0.84, 0x626c68, [0, 0.43, 0])
      .box(1.24, 0.14, 0.9, 0x343a3c, [0, 0.08, 0])
      .box(1.24, 0.14, 0.9, 0x343a3c, [0, 0.82, 0])
      .box(0.14, 0.88, 0.88, 0x282c30, [-0.36, 0.44, 0])
      .box(0.14, 0.88, 0.88, 0x282c30, [0.36, 0.44, 0])
      .box(0.68, 0.54, 0.62, 0x86745d, [0.16, 1.14, -0.05], [0, 0.24, 0])
      .build();

    // Archetype 6: Tactical Sloped Jersey Barrier
    const barBody = new Kit()
      .box(2.5, 0.28, 0.72, 0x9b9890, [0, 0.14, 0])
      .box(2.46, 0.56, 0.48, 0xa8a49c, [0, 0.54, 0])
      .box(2.42, 0.24, 0.28, 0xb8b4ac, [0, 0.92, 0])
      .box(0.24, 0.14, 0.32, 0xd47d2a, [-0.85, 0.95, 0])
      .box(0.24, 0.14, 0.32, 0xd47d2a, [0.85, 0.95, 0])
      .build();

    // Archetype 7: Armored Sidewalk Cable Conduit Run
    const cableBody = new Kit()
      .cyl(0.08, 0.08, 7.6, 0x25282c, [0, 0.06, -0.08], [0, 0, Math.PI / 2], 6)
      .cyl(0.06, 0.06, 7.6, 0x3b4148, [0, 0.05, 0.08], [0, 0, Math.PI / 2], 6)
      .box(0.32, 0.14, 0.34, 0x525860, [-2.5, 0.07, 0])
      .box(0.32, 0.14, 0.34, 0x525860, [0, 0.07, 0])
      .box(0.32, 0.14, 0.34, 0x525860, [2.5, 0.07, 0])
      .build();

    // Archetype 8: Pedestrian Twin-Arm Light Pole
    const poleBody = new Kit()
      .cyl(0.14, 0.22, 0.55, 0x2b2f35, [0, 0.28, 0], [0, 0, 0], 8)
      .cyl(0.07, 0.1, 4.1, 0x383e45, [0, 2.55, 0], [0, 0, 0], 8)
      .box(1.5, 0.09, 0.16, 0x31363c, [0, 4.55, 0])
      .build();
    const poleGlow = new Kit()
      .box(0.42, 0.06, 0.14, 0xffffff, [-0.52, 4.48, 0])
      .box(0.42, 0.06, 0.14, 0xffffff, [0.52, 4.48, 0])
      .build();

    this.counts.city += this.addLayer(this.cityGroup, bolBody, hard, bollards, shadows);
    this.addLayer(this.cityGroup, bolGlow, glowCool, bollards, false);
    this.counts.city += this.addLayer(this.cityGroup, signBody, hard, signs, shadows);
    this.addLayer(this.cityGroup, signGlow, glowAegis, signs, false);
    this.counts.city += this.addLayer(this.cityGroup, rackBody, hard, racks, shadows);
    this.addLayer(this.cityGroup, rackGlow, glowCool, racks, false);
    this.counts.city += this.addLayer(this.cityGroup, ventBody, hard, vents, shadows);
    this.counts.city += this.addLayer(this.cityGroup, crateBody, hard, crates, shadows);
    this.counts.city += this.addLayer(this.cityGroup, barBody, hard, barriers, shadows);
    this.counts.city += this.addLayer(this.cityGroup, cableBody, hard, cables, false);
    this.counts.city += this.addLayer(this.cityGroup, poleBody, hard, poles, shadows);
    this.addLayer(this.cityGroup, poleGlow, glowCool, poles, false);
  }

  // ---- Rainforest Dense Understory ---------------------------------------

  private buildForest(rng: SeededRng, matte: THREE.Material, leafMat: THREE.Material, scale: number, shadows: boolean): void {
    const { height, splatA, splatB, forest } = this.world;
    const logs: Spot[] = [];
    const shrubs: Spot[] = [];
    const mossRocks: Spot[] = [];

    const shrubTints = [0x4c7830, 0x5c8934, 0x3b6729, 0x678f3a, 0x456f2e];
    const step = 6.2;
    const n = Math.floor((HALF * 2) / step);
    const keepClear = [
      ...this.world.mouths.map((m) => ({ x: m.x - m.dx * 6, z: m.z - m.dz * 6, r: 22 })),
      ...this.world.npcs.map((p) => ({ x: p.x, z: p.z, r: 6 })),
      ...this.world.vehicles.map((v) => ({ x: v.x, z: v.z, r: 7 })),
    ];
    const blocked = (x: number, z: number) => keepClear.some((k) => Math.abs(x - k.x) < k.r && Math.hypot(x - k.x, z - k.z) < k.r);

    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = -HALF + (i + rng.range(0.1, 0.9)) * step;
        const z = -HALF + (j + rng.range(0.1, 0.9)) * step;
        const k = Math.round((z + HALF) / CELL) * GRID + Math.round((x + HALF) / CELL);
        const h = height[k];
        if (h === undefined || h < SEA_LEVEL + 2.2) continue;
        const jungle = splatA[k * 4]! / 255;
        const conc = splatA[k * 4 + 3]! / 255;
        const lava = splatB[k * 4]! / 255;
        if (jungle < 0.42 || conc > 0.15 || lava > 0.05) continue;

        const fd = Math.hypot(x - forest.x, z - forest.z);
        const fw = 1 - smoothstep(230, 380, fd);
        const chance = (0.04 + fw * 0.24) * scale;
        if (!rng.chance(clamp01(chance))) continue;
        if (roadDistance(this.world, x, z) < 3.6 || blocked(x, z)) continue;
        const nr = terrainNormal(height, x, z);
        if (nr.y < 0.72) continue;

        const yaw = rng.range(0, Math.PI * 2);
        const roll = rng.next();
        if (roll < 0.68) {
          // Lush tropical multi-frond understory shrub.
          const s = rng.range(0.75, 1.55);
          shrubs.push({ x, y: h - 0.12, z, yaw, sx: s, sy: s * rng.range(0.8, 1.25), sz: s, tint: rng.pick(shrubTints) });
        } else if (roll < 0.84) {
          // Fallen mossy rainforest log nestled on the terrain slope.
          const s = rng.range(0.8, 1.55);
          logs.push({ x, y: h + 0.08, z, yaw, pitch: rng.range(-0.08, 0.08), roll: rng.range(-0.1, 0.1), sx: s, sy: s * 0.9, sz: s * rng.range(0.9, 1.45) });
        } else {
          // Clustered mossy jungle boulder cairn.
          const s = rng.range(0.65, 1.45);
          mossRocks.push({ x, y: h - 0.18, z, yaw, sx: s, sy: s * rng.range(0.7, 1.15), sz: s });
        }
      }
    }

    // Archetype: Fallen Mossy Log with broken limb stubs & moss patches
    const logGeo = new Kit()
      .cyl(0.24, 0.34, 4.4, 0x4b3a2b, [0, 0.22, 0], [0, 0, Math.PI / 2], 8)
      .cyl(0.16, 0.22, 1.4, 0x433325, [2.1, 0.26, 0.14], [0, 0.35, 1.25], 6)
      .cyl(0.08, 0.13, 0.95, 0x524030, [-0.9, 0.48, -0.1], [0.4, 0, -0.75], 6)
      .box(1.6, 0.14, 0.44, 0x3b6324, [0.2, 0.42, 0])
      .box(1.1, 0.12, 0.36, 0x48762c, [-1.1, 0.38, 0.05])
      .build();

    // Archetype: Broadleaf Tropical Understory Shrub (multi-frond rosette)
    const shrubKit = new Kit();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + (i % 2) * 0.22;
      const tier = i % 2;
      const len = tier === 0 ? 1.35 : 0.92;
      const tilt = tier === 0 ? 0.85 : 0.48;
      const col = tier === 0 ? 0xc2d6a6 : 0xe4f0c8;
      shrubKit.box(0.42, 0.04, len, col, [Math.sin(a) * len * 0.46, 0.22 + (1 - tier) * 0.26, Math.cos(a) * len * 0.46], [tilt, a, 0]);
    }
    shrubKit.cyl(0.14, 0.22, 0.34, 0x4f4432, [0, 0.16, 0], [0, 0, 0], 6);
    const shrubGeo = shrubKit.build();

    // Archetype: Mossy Jungle Stone Outcrop Cluster
    const rockGeo = new Kit()
      .add(new THREE.IcosahedronGeometry(0.75, 1), 0x4c5048, [0, 0.32, 0], [0.2, 0.4, 0.1], [1.2, 0.72, 1.0])
      .add(new THREE.IcosahedronGeometry(0.52, 1), 0x405434, [0.58, 0.22, 0.35], [0.5, 1.2, 0.3], [1.1, 0.68, 0.95])
      .add(new THREE.IcosahedronGeometry(0.44, 1), 0x3b6028, [-0.52, 0.18, -0.3], [0.1, 2.0, 0.4], [1.0, 0.6, 1.1])
      .build();

    this.counts.forest += this.addLayer(this.forestGroup, logGeo, matte, logs, shadows);
    this.counts.forest += this.addLayer(this.forestGroup, shrubGeo, leafMat, shrubs, false);
    this.counts.forest += this.addLayer(this.forestGroup, rockGeo, matte, mossRocks, shadows);
  }

  // ---- Volcanic Slopes: Basalt Spires, Fumaroles & Geothermal Pipes ------

  private buildVolcano(rng: SeededRng, hard: THREE.Material, matte: THREE.Material, glowMagma: THREE.Material, scale: number, shadows: boolean): void {
    const { volcano, height } = this.world;
    const spires: Spot[] = [];
    const fumaroles: Spot[] = [];
    const pipes: Spot[] = [];

    const count = Math.round(320 * scale);
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(volcano.rim + 8, volcano.base * 1.02);
      const x = volcano.x + Math.cos(a) * r;
      const z = volcano.z + Math.sin(a) * r;
      if (Math.abs(x) > HALF - 16 || Math.abs(z) > HALF - 16) continue;
      if (roadDistance(this.world, x, z) < 4.5) continue;
      const y = terrainHeight(height, x, z);
      if (y < SEA_LEVEL + 6) continue;
      const yaw = rng.range(0, Math.PI * 2);
      const roll = rng.next();

      if (roll < 0.66) {
        const s = rng.range(0.85, 2.2) * (1 + smoothstep(volcano.base, volcano.rim, r) * 0.7);
        spires.push({ x, y: y - 0.6, z, yaw, sx: s, sy: s * rng.range(0.85, 1.55), sz: s });
      } else if (roll < 0.88) {
        const s = rng.range(0.8, 1.45);
        fumaroles.push({ x, y: y - 0.25, z, yaw, sx: s, sy: s, sz: s });
        this.fumaroles.push({ x, y: y + 1.1 * s, z });
      } else {
        const s = rng.range(0.85, 1.3);
        pipes.push({ x, y: y - 0.2, z, yaw: -a, sx: s, sy: s, sz: s });
      }
    }

    // Ring of towering sculpted volcanic basalt spires crowning the caldera rim!
    const rimCount = Math.round(28 * Math.max(0.6, scale));
    for (let i = 0; i < rimCount; i++) {
      const a = (i / rimCount) * Math.PI * 2 + rng.range(-0.08, 0.08);
      const r = volcano.rim + rng.range(-2, 12);
      const x = volcano.x + Math.cos(a) * r;
      const z = volcano.z + Math.sin(a) * r;
      if (roadDistance(this.world, x, z) < 6) continue;
      const y = terrainHeight(height, x, z);
      if (y < LAVA_LEVEL + 4) continue;
      const s = rng.range(2.2, 4.2);
      spires.push({ x, y: y - 1.5, z, yaw: a + rng.range(-0.5, 0.5), sx: s, sy: s * rng.range(1.1, 1.8), sz: s });
    }

    // Archetype: Sculpted Hexagonal Basalt Spire Cluster
    const spireGeo = new Kit()
      .cyl(0.24, 0.72, 4.2, 0x2a292b, [0, 2.0, 0], [0.06, 0, -0.05], 6)
      .cyl(0.18, 0.52, 2.9, 0x323033, [0.58, 1.35, 0.3], [-0.14, 0.4, -0.18], 6)
      .cyl(0.16, 0.48, 2.5, 0x242326, [-0.54, 1.15, -0.22], [0.16, 0.8, 0.14], 6)
      .cyl(0.14, 0.38, 1.8, 0x383436, [0.18, 0.85, -0.52], [-0.22, 0.2, 0.12], 6)
      .build();

    // Archetype: Geothermal Fumarole Chimney + Glowing Magma Vent Core
    const fumBody = new Kit()
      .cyl(0.55, 1.05, 1.35, 0x2b2829, [0, 0.62, 0], [0, 0, 0], 7)
      .cyl(0.42, 0.62, 0.48, 0x3c3430, [0, 1.32, 0], [0, 0, 0], 7)
      .box(0.32, 0.7, 0.24, 0x222021, [0.65, 0.45, 0.2], [0, 0.4, -0.25])
      .box(0.28, 0.6, 0.22, 0x222021, [-0.62, 0.4, -0.2], [0, -0.5, 0.22])
      .build();
    const fumGlow = new Kit()
      .cyl(0.34, 0.22, 0.22, 0xffffff, [0, 1.48, 0], [0, 0, 0], 7)
      .box(0.08, 0.62, 0.55, 0xffffff, [0.42, 0.78, 0])
      .build();

    // Archetype: Geothermal Pressure Pipe Stanchion
    const pipeGeo = new Kit()
      .box(0.45, 2.1, 0.45, 0x363a40, [-1.4, 1.05, 0])
      .box(0.45, 2.1, 0.45, 0x363a40, [1.4, 1.05, 0])
      .cyl(0.24, 0.24, 4.4, 0x737b80, [0, 1.78, 0], [0, 0, Math.PI / 2], 8)
      .cyl(0.31, 0.31, 0.22, 0xb86a24, [-0.9, 1.78, 0], [0, 0, Math.PI / 2], 8)
      .cyl(0.31, 0.31, 0.22, 0xb86a24, [0.9, 1.78, 0], [0, 0, Math.PI / 2], 8)
      .build();

    this.counts.volcano += this.addLayer(this.volcanoGroup, spireGeo, matte, spires, shadows);
    this.counts.volcano += this.addLayer(this.volcanoGroup, fumBody, matte, fumaroles, shadows);
    this.addLayer(this.volcanoGroup, fumGlow, glowMagma, fumaroles, false);
    this.counts.volcano += this.addLayer(this.volcanoGroup, pipeGeo, hard, pipes, shadows);
  }

  // ---- Cave Interiors: Wall Conduits, Ceiling Arches & Power Trunks ------

  private buildCaves(rng: SeededRng, hard: THREE.Material, glowCool: THREE.Material, scale: number): void {
    const conduits: Spot[] = [];
    const arches: Spot[] = [];
    const cables: Spot[] = [];
    const cs = { sd: 0, floor: 0, ceil: 0 };

    // Wall-mounted AI data/power conduits hugging hall perimeters (clear of walk centerlines).
    const clearOfTunnels = (x: number, z: number) =>
      this.world.caveEdges.every((e) => {
        const na = this.world.caveNodes[e.a]!;
        const nb = this.world.caveNodes[e.b]!;
        const l = Math.hypot(nb.x - na.x, nb.z - na.z);
        const t = clamp01(((x - na.x) * (nb.x - na.x) + (z - na.z) * (nb.z - na.z)) / (l * l));
        return Math.hypot(x - na.x - (nb.x - na.x) * t, z - na.z - (nb.z - na.z) * t) > e.r + 1.4;
      });

    for (const node of this.world.caveNodes) {
      const n = Math.round(node.r * 0.9 * scale);
      for (let i = 0; i < n; i++) {
        const a = (i / Math.max(1, n)) * Math.PI * 2 + rng.range(-0.12, 0.12);
        const r = node.r * rng.range(0.84, 0.95);
        const x = node.x + Math.cos(a) * r;
        const z = node.z + Math.sin(a) * r;
        caveSample(this.world, x, z, cs);
        if (cs.sd > -0.6 || cs.sd < -3.2 || !clearOfTunnels(x, z)) continue;
        conduits.push({ x, y: cs.floor, z, yaw: -a + Math.PI / 2, sx: 1, sy: clamp01((cs.ceil - cs.floor) / 7) * 0.85 + 0.45, sz: 1 });
      }
    }

    // Overhead containment steel truss arches & floor-edge glowing fibre trunks along tunnels.
    for (const e of this.world.caveEdges) {
      const a = this.world.caveNodes[e.a]!;
      const b = this.world.caveNodes[e.b]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      const yaw = Math.atan2(dx, dz);
      const stride = scale >= 1 ? 11 : 16;
      for (let d = 10; d < len - 10; d += stride) {
        const x = a.x + dx * d;
        const z = a.z + dz * d;
        caveSample(this.world, x, z, cs);
        if (cs.sd > -3) continue;
        // Overhead truss sits flush against the ceiling high above player/vehicles!
        arches.push({ x, y: cs.ceil - 0.55, z, yaw, sx: e.r * 0.17, sy: 1, sz: 1 });
        for (const side of [-1, 1]) {
          const cx = x - dz * side * (e.r - 0.65);
          const cz = z + dx * side * (e.r - 0.65);
          caveSample(this.world, cx, cz, cs);
          if (cs.sd > -0.2 || cs.sd < -2.2) continue;
          cables.push({ x: cx, y: cs.floor + 0.04, z: cz, yaw, sx: 1, sy: 1, sz: 1 });
        }
      }
    }

    // Archetype: Wall-Mounted Cave AI Data Conduit Pillar
    const condBody = new Kit()
      .box(0.55, 0.24, 0.55, 0x2a2e34, [0, 0.12, 0])
      .box(0.38, 3.8, 0.34, 0x3b4148, [0, 2.02, 0])
      .box(0.46, 0.18, 0.42, 0x525a62, [0, 1.3, 0])
      .box(0.46, 0.18, 0.42, 0x525a62, [0, 2.8, 0])
      .build();
    const condGlow = new Kit().box(0.08, 3.2, 0.08, 0xffffff, [0, 2.02, -0.19]).build();

    // Archetype: Overhead Tunnel Steel Truss Rib
    const archBody = new Kit()
      .box(6.4, 0.28, 0.42, 0x32383e, [0, 0, 0])
      .box(1.9, 0.26, 0.38, 0x2c3238, [-3.6, -0.55, 0], [0, 0, 0.58])
      .box(1.9, 0.26, 0.38, 0x2c3238, [3.6, -0.55, 0], [0, 0, -0.58])
      .build();
    const archGlow = new Kit().box(2.4, 0.08, 0.12, 0xffffff, [0, -0.16, 0]).build();

    // Archetype: Glowing Floor-Edge Cave Power Trunk
    const cabBody = new Kit()
      .box(0.26, 0.12, 5.4, 0x262b30, [0, 0.06, 0])
      .box(0.34, 0.16, 0.28, 0x4b535b, [0, 0.08, -1.8])
      .box(0.34, 0.16, 0.28, 0x4b535b, [0, 0.08, 1.8])
      .build();
    const cabGlow = new Kit().box(0.08, 0.05, 5.2, 0xffffff, [0, 0.14, 0]).build();

    this.counts.caves += this.addLayer(this.caveGroup, condBody, hard, conduits, false);
    this.addLayer(this.caveGroup, condGlow, glowCool, conduits, false);
    this.counts.caves += this.addLayer(this.caveGroup, archBody, hard, arches, false);
    this.addLayer(this.caveGroup, archGlow, glowCool, arches, false);
    this.counts.caves += this.addLayer(this.caveGroup, cabBody, hard, cables, false);
    this.addLayer(this.caveGroup, cabGlow, glowCool, cables, false);
  }

  /** Biome-level LOD/zone visibility culling so out-of-zone dressing costs 0 draw calls. */
  update(cam: THREE.Vector3, under: number): void {
    const deep = under > 0.93;
    const { city, volcano, mouths } = this.world;
    this.cityGroup.visible = !deep && Math.hypot(cam.x - city.x, cam.z - city.z) < city.radius + 460;
    this.volcanoGroup.visible = !deep && Math.hypot(cam.x - volcano.x, cam.z - volcano.z) < volcano.base + 480;
    this.forestGroup.visible = !deep;
    this.caveGroup.visible = under > 0.02 || mouths.some((m) => Math.hypot(m.x - cam.x, m.z - cam.z) < 170);
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
