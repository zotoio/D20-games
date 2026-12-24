import { clamp, clamp01, lerp } from "@demos/core";
import { BIOMES, BIOME_IDS } from "../../content/biomes.ts";
import { CELL, GRID, HALF, LAVA_LEVEL, SEA_LEVEL, WORLD_SIZE, type World } from "../../world/types.ts";

/** Paints the island from its real heightfield: hillshade, contours, biomes, roads, lava and buildings. */
export function paintIsland(world: World): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d")!;
  const img = g.createImageData(1024, 1024);
  const h = world.height;
  for (let y = 0; y < 1024; y++) {
    for (let x = 0; x < 1024; x++) {
      const i = y * GRID + x;
      const e = h[i]!;
      const o = (y * 1024 + x) * 4;
      let r: number;
      let gg: number;
      let b: number;
      if (e < SEA_LEVEL) {
        const d = clamp01(-e / 26);
        r = lerp(38, 12, d);
        gg = lerp(76, 27, d);
        b = lerp(82, 36, d);
      } else {
        const t = BIOMES[BIOME_IDS[world.biome[i]!]!].map;
        const dx = (h[i + 1]! - e) / CELL;
        const dz = (h[i + GRID]! - e) / CELL;
        const shade = clamp(0.82 + (dx + dz) * 0.62, 0.32, 1.5);
        const lift = 0.8 + clamp01(e / 190) * 0.42;
        [r, gg, b] = [t[0] * shade * lift, t[1] * shade * lift, t[2] * shade * lift];
        if (Math.floor(e / 14) !== Math.floor(h[i + 1]! / 14) || Math.floor(e / 14) !== Math.floor(h[i + GRID]! / 14)) {
          r *= 0.83;
          gg *= 0.83;
          b *= 0.83;
        }
        const lava = world.splatB[i * 4]! / 255;
        const lake = e < LAVA_LEVEL && Math.hypot(x * CELL - HALF - world.volcano.x, y * CELL - HALF - world.volcano.z) < world.volcano.rim;
        const k = lake ? 1 : lava * 0.9;
        r = lerp(r, 255, k);
        gg = lerp(gg, 104, k);
        b = lerp(b, 48, k);
      }
      img.data[o] = r;
      img.data[o + 1] = gg;
      img.data[o + 2] = b;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const s = 1024 / WORLD_SIZE;
  g.setTransform(s, 0, 0, s, 512, 512);
  g.lineJoin = g.lineCap = "round";
  for (const pass of [0, 1]) for (const r of world.roads) {
    g.beginPath();
    r.points.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
    if (r.id.includes("ring")) g.closePath();
    g.lineWidth = r.halfWidth * 2 + (pass ? 0 : 5);
    g.strokeStyle = pass ? (r.paved ? "#c9c5b6" : "#a08f6c") : "rgba(16,20,22,0.6)";
    g.stroke();
  }
  for (const b of world.boxes) {
    if (!b.solid || b.w < 5 || b.d < 5 || b.h < 3) continue;
    g.save();
    g.translate(b.x, b.z);
    g.rotate(-b.yaw);
    g.fillStyle = "rgba(24,29,32,0.85)";
    g.fillRect(-b.w / 2, -b.d / 2, b.w, b.d);
    g.strokeStyle = "rgba(236,231,218,0.28)";
    g.lineWidth = 1.2;
    g.strokeRect(-b.w / 2, -b.d / 2, b.w, b.d);
    g.restore();
  }
  // Tunnels are underground, so they are drawn as a dashed survey line.
  g.setLineDash([7, 7]);
  g.strokeStyle = "rgba(143,245,238,0.55)";
  for (const e of world.caveEdges) {
    const a = world.caveNodes[e.a]!;
    const b = world.caveNodes[e.b]!;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(a.x, a.z);
    g.lineTo(b.x, b.z);
    g.stroke();
  }
  return c;
}
