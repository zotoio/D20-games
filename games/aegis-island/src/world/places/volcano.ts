import { BoxBuilder } from "../citygen.ts";
import { touchesRoad } from "../sample.ts";
import { LAVA_LEVEL } from "../types.ts";
import { type Placer, yawToward } from "./placer.ts";

/** The Nexus in the crater, and the road up to it. */
export function volcano({ world, sites, ground, crate, canister, garrison, terminal, landmark }: Placer): void {
  const { volcano } = world;
  const y = sites.topY;
  const b = new BoxBuilder(world.boxes, volcano.x, volcano.z, 0, y);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    if (touchesRoad(world, volcano.x + Math.cos(a) * 19, volcano.z + Math.sin(a) * 19, 2)) continue;
    b.add("dark", Math.cos(a) * 19, -2, Math.sin(a) * 19, 2.6, 12, 1.5, 0x3d4147, true, -a);
    b.add("glow", Math.cos(a) * 18.2, 0.5, Math.sin(a) * 18.2, 0.1, 8, 0.24, 0xffffff, false, -a);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    if (touchesRoad(world, volcano.x + Math.cos(a) * 12, volcano.z + Math.sin(a) * 12, 2.5)) continue;
    b.add("concrete", Math.cos(a) * 12, -0.2, Math.sin(a) * 12, 0.9, 1.4, 3.6, 0x8f8f8b, true, -a);
  }
  b.add("dark", 0, -0.2, 0, 9, 0.6, 9, 0x4a4e54);
  world.relays.push({ id: "nexus", x: volcano.x, y: y + 0.4, z: volcano.z, yaw: 0 });
  world.lights.push({ x: volcano.x, y: y + 8, z: volcano.z, color: 0xff4b2b, intensity: 300, range: 46 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    world.lights.push({ x: volcano.x + Math.cos(a) * 52, y: LAVA_LEVEL + 5, z: volcano.z + Math.sin(a) * 52, color: 0xff6a24, intensity: 520, range: 70 });
  }
  garrison("nexus", volcano.x, volcano.z, y, 17, ["mech", "mech", "drone", "drone", "stalker"]);
  landmark("nexus", "AEGIS Nexus", "volcano", volcano.x, volcano.z, 60, y);
  const road = world.roads.find((r) => r.id === "volcano-road")!.points;
  const place = (f: number) => {
    const i = Math.floor(road.length * f);
    const p = road[i]!;
    const q = road[i + 1]!;
    const l = Math.hypot(q.x - p.x, q.z - p.z);
    return { p, dx: (q.x - p.x) / l, dz: (q.z - p.z) / l };
  };
  for (const [i, f] of [0.3, 0.55, 0.8].entries()) {
    const { p, dx, dz } = place(f);
    garrison(`slope-${i}`, p.x, p.z, p.y, 16, i === 1 ? ["mech", "drone"] : ["drone", "stalker"]);
    crate(p.x - dz * 5.5, p.z + dx * 5.5, 2);
    canister(p.x + dz * 5.2, p.z - dx * 5.2);
  }
  const s = place(0.09);
  const sx = s.p.x - s.dz * 7;
  const sz = s.p.z + s.dx * 7;
  world.npcs.push({ id: "sable", x: sx, y: ground(sx, sz), z: sz, yaw: yawToward(s.dz, -s.dx) });
  terminal("log-ash", sx + s.dx * 5, sz + s.dz * 5, ground(sx + s.dx * 5, sz + s.dz * 5), 1);
  world.vehicles.push({ id: "rover-volcano", kind: "rover", x: s.p.x + s.dx * 14, z: s.p.z + s.dz * 14, yaw: yawToward(s.dx, s.dz) });
  landmark("slag-gate", "Slag Gate", "volcano", s.p.x, s.p.z, 40);
}
