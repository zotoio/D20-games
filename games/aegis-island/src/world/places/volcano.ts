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
    b.add("metal", Math.cos(a) * 20.2, 8.2, Math.sin(a) * 20.2, 1.2, 4.8, 1.2, 0x7c8488, false, -a);
    b.add("hazard", Math.cos(a) * 18.9, -0.1, Math.sin(a) * 18.9, 2.7, 0.7, 1.65, 0xffffff, false, -a);
    b.add("glow", Math.cos(a) * 18.2, 0.5, Math.sin(a) * 18.2, 0.1, 8, 0.24, 0xffffff, false, -a);
    // Overhead thermal conduit ring segments joining Nexus pylons high above the deck.
    b.add("metal", Math.cos(a + 0.19) * 19.6, 9.6, Math.sin(a + 0.19) * 19.6, 0.55, 0.55, 7.6, 0x6b7276, false, -a - 0.19);
  }
  // Geothermal condenser towers & cooling stacks flanking the Nexus deck clear of roads.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.65;
    const gx = volcano.x + Math.cos(a) * 26;
    const gz = volcano.z + Math.sin(a) * 26;
    if (touchesRoad(world, gx, gz, 5)) continue;
    const gy = ground(gx, gz) - y;
    b.add("dark", Math.cos(a) * 26, gy - 2, Math.sin(a) * 26, 4.6, 11, 4.6, 0x32353a, true, -a);
    b.add("metal", Math.cos(a) * 26, gy + 9, Math.sin(a) * 26, 3.2, 6.5, 3.2, 0x7e8589, false, -a);
    b.add("hazard", Math.cos(a) * 26, gy + 8.3, Math.sin(a) * 26, 4.8, 0.8, 4.8, 0xffffff, false, -a);
    b.add("glow", Math.cos(a) * 26, gy + 15.6, Math.sin(a) * 26, 1.4, 0.45, 1.4, 0xffffff, false, -a);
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
    garrison(`slope-${i}`, p.x, p.z, p.y, 16, i === 1 ? ["mech", "drone"] : i === 0 ? ["stalker"] : ["drone", "stalker"]);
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

  // Slag Gate geothermal gantry straddling the volcanic approach road (pillars strictly clear of road).
  const gate = new BoxBuilder(world.boxes, s.p.x, s.p.z, yawToward(s.dx, s.dz), s.p.y);
  for (const side of [-1, 1]) {
    const gp = gate.at(side * 8.4, 0);
    if (touchesRoad(world, gp.x, gp.z, 2.5)) continue;
    const dy = ground(gp.x, gp.z) - s.p.y;
    gate.add("dark", side * 8.4, dy - 1.5, 0, 2.2, 9.8, 2.6, 0x34373c);
    gate.add("hazard", side * 8.4, dy + 0.1, 0, 2.35, 0.9, 2.75, 0xffffff, false);
    gate.add("glow", side * 7.25, dy + 1.4, 0, 0.14, 5.5, 0.22, 0xffffff, false);
  }
  gate.add("dark", 0, 6.9, 0, 19.2, 1.5, 2.2, 0x2f3237, false);
  gate.add("hazard", 0, 6.65, -1.16, 13.5, 0.55, 0.14, 0xffffff, false);
  gate.add("glow", 0, 6.8, 0, 12.5, 0.18, 2.35, 0xffffff, false);
}
