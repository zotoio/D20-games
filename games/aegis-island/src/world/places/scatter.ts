import { hash2, smoothstep } from "@demos/core";
import { roadDistance, terrainNormal } from "../sample.ts";
import { CELL, GRID, HALF } from "../types.ts";
import type { Placer } from "./placer.ts";

/** Trees and rocks, kept clear of everything placed before them. Runs last. */
export function scatter({ world, rng, sites }: Placer): void {
  const { height, splatA, splatB, forest, volcano, highland } = world;
  const keepClear = [
    { x: sites.camp.x, z: sites.camp.z, r: 32 },
    { x: sites.lookout.x, z: sites.lookout.z, r: 12 },
    ...world.npcs.map((n) => ({ x: n.x, z: n.z, r: 6 })),
    ...world.vehicles.map((v) => ({ x: v.x, z: v.z, r: 7 })),
    ...world.crates.map((c) => ({ x: c.x, z: c.z, r: 3 })),
    ...world.terminals.map((t) => ({ x: t.x, z: t.z, r: 3 })),
    ...world.mouths.map((m) => ({ x: m.x - m.dx * 6, z: m.z - m.dz * 6, r: 24 })),
    ...world.garrisons.filter((g) => g.id.startsWith("checkpoint")).map((g) => ({ x: g.x, z: g.z, r: 20 })),
  ];
  const blocked = (x: number, z: number) => keepClear.some((k) => Math.abs(x - k.x) < k.r && Math.hypot(x - k.x, z - k.z) < k.r);
  const ruinX = sites.ruins.x + Math.cos(sites.angles.forest) * 26;
  const ruinZ = sites.ruins.z + Math.sin(sites.angles.forest) * 26;

  const spacing = 7.2;
  const n = Math.floor((HALF * 2) / spacing);
  const salt = rng.int(1, 1 << 30);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -HALF + (i + 0.15 + 0.7 * hash2(i, j, salt)) * spacing;
      const z = -HALF + (j + 0.15 + 0.7 * hash2(i, j, salt + 1)) * spacing;
      const k = Math.round((z + HALF) / CELL) * GRID + Math.round((x + HALF) / CELL);
      const h = height[k];
      if (h === undefined || h < 2.4) continue;
      const roll = hash2(i, j, salt + 2);
      const pick = hash2(i, j, salt + 3);
      const size = hash2(i, j, salt + 4);
      const rot = hash2(i, j, salt + 5) * Math.PI * 2;
      const jungle = splatA[k * 4]! / 255;
      const sand = splatA[k * 4 + 1]! / 255;
      const rock = splatA[k * 4 + 2]! / 255;
      const conc = splatA[k * 4 + 3]! / 255;
      const lava = splatB[k * 4]! / 255;
      const ash = splatB[k * 4 + 1]! / 255;
      if (conc > 0.3 || lava > 0.1) continue;
      const fd = Math.hypot(x - forest.x, z - forest.z);
      const fw = 1 - smoothstep(210, 335, fd);
      const rd = roadDistance(world, x, z);

      if (sand > 0.35 && h > 2.8 && h < 6.6) {
        if (roll < 0.2 && rd > 3 && !blocked(x, z)) world.trees.push({ x, y: h - 0.2, z, s: 0.8 + size * 0.55, rot, kind: 2 });
        else if (roll > 0.965 && !blocked(x, z)) world.rocks.push({ x, y: h - 0.3, z, s: 0.5 + size * 1.6, rot, kind: 1 });
        continue;
      }
      const density = jungle * (0.075 + 0.8 * fw) * (1 - rock * 0.8);
      if (roll < density && rd > 2.2 + size * 1.5) {
        const nr = terrainNormal(height, x, z);
        if (nr.y < 0.72 || blocked(x, z) || Math.hypot(x - ruinX, z - ruinZ) < 24) continue;
        const kind = fw > 0.25 ? (pick < 0.3 ? 0 : pick < 0.72 ? 1 : pick < 0.82 ? 2 : 3) : pick < 0.12 ? 0 : pick < 0.5 ? 1 : 3;
        world.trees.push({ x, y: h - 0.35, z, s: 0.75 + size * 0.5, rot, kind });
        continue;
      }
      const inHigh = Math.hypot(x - highland.x, z - highland.z) < 170;
      const vr = Math.hypot(x - volcano.x, z - volcano.z);
      const rocky = 0.006 + ash * 0.055 + rock * 0.05 + (inHigh ? 0.05 : 0);
      if (roll > 1 - rocky && rd > 1.5 && vr > 100 && !blocked(x, z)) {
        world.rocks.push({ x, y: h - 0.35 - size * 0.3, z, s: 0.6 + size * size * (ash > 0.4 || inHigh ? 3.6 : 2), rot, kind: ash > 0.4 ? 0 : 1 });
      } else if (ash > 0.5 && roll < 0.022 && vr > 230 && rd > 3) {
        world.trees.push({ x, y: h - 0.3, z, s: 0.8 + size * 0.5, rot, kind: 4 });
      }
    }
  }
}
