import { lerp } from "@demos/core";
import { terrainHeight, terrainNormal } from "../world/sample.ts";
import { HALF, SEA_LEVEL } from "../world/types.ts";
import type { P3 } from "./combat.ts";
import type { Game } from "./game.ts";

/** Finds dry, open, reachable ground in a ring around a point. */
export function openGround(g: Game, c: { x: number; z: number }, near: number, far: number): P3 | null {
  const w = g.stage.world;
  for (let i = 0; i < 24; i++) {
    const a = Math.random() * 6.28;
    const r = lerp(near, far, Math.random());
    const x = c.x + Math.cos(a) * r;
    const z = c.z + Math.sin(a) * r;
    if (Math.abs(x) > HALF - 60 || Math.abs(z) > HALF - 60) continue;
    const y = terrainHeight(w.height, x, z);
    if (y < SEA_LEVEL + 0.6 || terrainNormal(w.height, x, z).y < 0.82) continue;
    const v = w.volcano;
    if (Math.hypot(x - v.x, z - v.z) < v.rim + 6 || g.player.lavaAt(x, z) > 0.2) continue;
    if (g.stage.collision.groundAt(x, z, y + 1, 1.5) > y + 1) continue;
    return { x, y, z };
  }
  return null;
}
