import { BoxBuilder } from "../citygen.ts";
import type { Placer } from "./placer.ts";

/** Gates on the ring road. */
export function checkpoints({ world, rng, sites, ground, crate, canister, garrison, terminal, landmark }: Placer): void {
  const ring = world.roads[0]!.points;
  const { angles } = sites;
  const gaps = [(angles.city + angles.camp) / 2, (angles.camp + angles.caves) / 2, angles.caves + 1.05, angles.city - 1.15];
  gaps.forEach((a, i) => {
    const k = ((Math.round((a / (Math.PI * 2)) * 480) % 480) + 480) % 480;
    const p = ring[k]!;
    const q = ring[(k + 1) % 480]!;
    const l = Math.hypot(q.x - p.x, q.z - p.z);
    const yaw = Math.atan2(q.x - p.x, q.z - p.z);
    const b = new BoxBuilder(world.boxes, p.x, p.z, yaw, p.y);
    // Local v follows the road; the gate leaves a chicane wide enough for the rover.
    b.add("concrete", -3.4, -0.3, -9, 4.4, 1.3, 0.8, 0xb9b6ae);
    b.add("concrete", 3.4, -0.3, 9, 4.4, 1.3, 0.8, 0xb9b6ae);
    for (const s of [-1, 1]) {
      b.add("concrete", s * 7, -1.5, 0, 1.6, 9, 1.6, 0xa5a39c);
      b.add("glow", s * 6.1, 0.4, 0, 0.1, 6, 0.2, 0xffffff, false);
    }
    b.add("dark", 0, 7.2, 0, 15.6, 1.1, 1.2, 0x3a3e44, false);
    b.add("hazard", 0, 7.4, -0.68, 7, 0.7, 0.12, 0xffffff, false);
    const g = b.at(12, 3);
    const off = ground(g.x, g.z) - p.y;
    b.add("concrete", 12, off - 2, 3, 6.4, 5, 5.2, 0x9b9993);
    b.add("dark", 12, off + 3, 3, 7, 0.5, 5.8, 0x3d4147, false);
    const u1 = b.at(9.5, -5);
    crate(u1.x, u1.z, i % 2 ? 2 : 1);
    const u2 = b.at(-9, 4);
    canister(u2.x, u2.z);
    const u3 = b.at(-9.8, 4.7);
    canister(u3.x, u3.z);
    const lp = b.at(0, 0);
    world.lights.push({ x: lp.x, y: p.y + 6.4, z: lp.z, color: 0xff7a55, intensity: 90, range: 24 });
    garrison(`checkpoint-${i}`, p.x, p.z, p.y, 20, i % 2 ? ["mech", "drone"] : ["drone", "drone", "stalker"]);
    landmark(`checkpoint-${i}`, `Checkpoint ${["Alder", "Brine", "Cinder", "Dune"][i]}`, i === 2 ? "volcano" : "coast", p.x, p.z, 38);
    if (i === 0 || i === 3) terminal(`log-gate-${i}`, b.at(8.6, 7).x, b.at(8.6, 7).z, ground(b.at(8.6, 7).x, b.at(8.6, 7).z), yaw);
    if (i === 2) world.vehicles.push({ id: "skiff-ring", kind: "skiff", x: p.x + ((q.x - p.x) / l) * 22, z: p.z + ((q.z - p.z) / l) * 22, yaw });
  });
}
