import { CACHES } from "../../content/caches.ts";
import { BoxBuilder } from "../citygen.ts";
import type { Placer } from "./placer.ts";

/** Weapon caches. Draws no random numbers, so existing islands keep their layout. */
export function caches({ world, sites, ground }: Placer): void {
  const ring = world.roads[0]!.points;
  const { angles, lookout } = sites;
  const beside = (pts: readonly { x: number; z: number }[], k: number, off: number, along: number) => {
    const p = pts[k]!;
    const q = pts[k + 1]!;
    const yaw = Math.atan2(q.x - p.x, q.z - p.z);
    const at = new BoxBuilder([], p.x, p.z, yaw, 0).at(off, along);
    return { ...at, yaw };
  };

  const k = ((Math.round((((angles.city + angles.camp) / 2) / (Math.PI * 2)) * 480) % 480) + 480) % 480;
  const campSide = Math.hypot(ring[(k + 10) % 480]!.x - sites.camp.x, ring[(k + 10) % 480]!.z - sites.camp.z) < Math.hypot(ring[(k + 470) % 480]!.x - sites.camp.x, ring[(k + 470) % 480]!.z - sites.camp.z) ? 1 : -1;
  const gate = world.roads.find((r) => r.id === "city-gate")!.points;
  const spots: Record<string, { x: number; z: number; yaw: number }> = {
    "cache-hmg": beside(ring, k, -8.5, campSide * 13),
    "cache-scatter": beside(gate, Math.max(0, gate.length - 4), 9, 0),
    "cache-flame": { x: lookout.x + 3, z: lookout.z - 7, yaw: 0.6 },
  };

  for (const def of CACHES) {
    const s = spots[def.id];
    if (!s) continue;
    const y = ground(s.x, s.z);
    world.caches.push({ id: def.id, weapon: def.weapon, x: s.x, y, z: s.z, yaw: s.yaw });
    // Local -u is away from the road for the first cache; the lamp stands behind the case either way.
    const back = def.id === "cache-scatter" ? 1 : -1;
    const b = new BoxBuilder(world.boxes, s.x, s.z, s.yaw, y);
    b.add("dark", back * 1.1, -0.6, 0.9, 0.12, 3.6, 0.12, 0x3a3e44);
    b.add("dark", back * 1.1, 3.0, 0.9, 0.34, 0.08, 0.34, 0x3a3e44, false);
    b.add("glowWarm", back * 1.1, 2.72, 0.9, 0.22, 0.28, 0.22, 0xffffff, false);
    const lamp = b.at(back * 0.8, 0.7);
    world.lights.push({ x: lamp.x, y: y + 2.7, z: lamp.z, color: def.beacon, intensity: 26, range: 14 });
    if (def.wreck) {
      b.add("concrete", back * 2.2, -0.8, -0.6, 0.7, 1.9, 3.6, 0x9b9993, true, 0.25);
      b.add("concrete", back * 1.2, -0.8, -3.0, 2.4, 1.5, 0.7, 0xa5a39c, true, -0.5);
      b.add("hazard", back * 1.8, 0.5, -0.5, 0.08, 0.3, 2.6, 0xffffff, false, 0.25);
      b.add("concrete", back * 1.6, -0.5, 2.2, 1.2, 0.9, 0.8, 0x8f8f8b, true, 0.7);
    }
  }
}
