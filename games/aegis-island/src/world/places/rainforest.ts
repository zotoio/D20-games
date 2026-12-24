import { BoxBuilder } from "../citygen.ts";
import { touchesRoad } from "../sample.ts";
import { type Placer, yawToward } from "./placer.ts";

/** Drowned Terraces, Heron Lookout and the forest trail. */
export function rainforest({ world, rng, sites, ground, crate, garrison, terminal, landmark }: Placer): void {
  const { ruins, angles } = sites;
  const y = ground(ruins.x, ruins.z);
  const yaw = -angles.forest;
  const b = new BoxBuilder(world.boxes, ruins.x, ruins.z, yaw, y);
  const moss = [0x8b9378, 0x9b9c86, 0x7a8468];
  // Terraces step down the side that faces the trail so the top is always reachable on foot.
  const pyr = 26;
  const tier = 1.9;
  for (let i = 0; i < 4; i++) {
    const size = 21 - i * 4.4;
    b.add("stone", pyr, -3, 0, size, tier * (i + 1) + 3, size, moss[i % 3]);
  }
  const rise = tier * 4;
  const topY = y + rise;
  const steps = Math.ceil(rise / 0.42);
  for (let i = 0; i < steps; i++) {
    const top = ((i + 1) / steps) * rise;
    const u = pyr - 13.8 + i * ((13.8 - 3.8) / steps);
    b.add("stone", u, -1, 0, 1.1, top + 1, 4.2, 0xa8a792);
  }
  const p = b.at(pyr, 0);
  world.relays.push({ id: "rainforest", x: p.x, y: topY, z: p.z, yaw });
  world.lights.push({ x: p.x, y: topY + 4, z: p.z, color: 0xff5a36, intensity: 130, range: 28 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rng.range(-0.1, 0.1);
    const r = rng.range(17, 23);
    const u = pyr + Math.cos(a) * r;
    const v = Math.sin(a) * r;
    if (u < 12 && Math.abs(v) < 5) continue;
    const q = b.at(u, v);
    const h = rng.chance(0.5) ? rng.range(5, 7.5) : rng.range(1.2, 3);
    if (touchesRoad(world, q.x, q.z, 1.4)) continue;
    const off = ground(q.x, q.z) - y;
    b.add("stone", u, off - 1, v, 1.5, h + 1, 1.5, rng.pick(moss), true, a);
    if (h > 5) b.add("stone", u, off + h, v, 2.1, 0.6, 2.1, rng.pick(moss), false, a);
  }
  for (let i = 0; i < 9; i++) {
    const u = rng.range(-18, 8);
    const v = rng.range(8, 24) * (rng.chance(0.5) ? 1 : -1);
    const q = b.at(u, v);
    if (touchesRoad(world, q.x, q.z, 3)) continue;
    b.add("stone", u, ground(q.x, q.z) - y - 0.8, v, rng.range(3, 7), rng.range(1.8, 3.2), 1.1, rng.pick(moss), true, rng.range(0, 3));
  }
  garrison("ruins", p.x, p.z, y, 24, ["mech", "stalker", "stalker", "drone"]);
  const m = b.at(-13, 5);
  world.npcs.push({ id: "moss", x: m.x, y: ground(m.x, m.z), z: m.z, yaw: yawToward(ruins.x - m.x, ruins.z - m.z) });
  const t = b.at(pyr - 3, 14);
  terminal("log-canopy", t.x, t.z, ground(t.x, t.z), yaw);
  for (const [u, v, tier] of [[pyr + 14, 4, 2], [pyr, -15, 2], [-4, -12, 1]] as const) {
    const q = b.at(u, v);
    crate(q.x, q.z, tier);
  }
  landmark("ruins", "Drowned Terraces", "rainforest", ruins.x, ruins.z, 80);
  const { lookout } = sites;
  landmark("lookout", "Heron Lookout", "rainforest", lookout.x, lookout.z, 45);
  crate(lookout.x + 6, lookout.z, 2);
  world.vehicles.push({ id: "skiff-lookout", kind: "skiff", x: lookout.x, z: lookout.z, yaw: rng.range(0, 6) });
  terminal("log-lookout", lookout.x - 5, lookout.z + 3, ground(lookout.x - 5, lookout.z + 3), 0.8);
  const trail = world.roads.find((r) => r.id === "forest-trail")!.points;
  const mid = trail[Math.floor(trail.length * 0.5)]!;
  garrison("forest-patrol", mid.x, mid.z, mid.y, 30, ["stalker", "drone"]);
  world.vehicles.push({ id: "rover-forest", kind: "rover", x: trail[4]!.x, z: trail[4]!.z, yaw: 1 });
}
