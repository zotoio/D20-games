import type { EnemyKind } from "../../content/enemies.ts";
import { BoxBuilder } from "../citygen.ts";
import type { Placer } from "./placer.ts";

/** Citadel District: patrols, crates and the people around its edge. The buildings come from citygen.ts. */
export function city({ world, rng, ground, crate, canister, garrison, terminal, landmark }: Placer): void {
  const { city } = world;
  const b = new BoxBuilder([], city.x, city.z, city.yaw, city.y);
  landmark("city", "Citadel District", "city", city.x, city.z, 150, city.y);
  const plaza = b.at(0, 48);
  garrison("city-plaza", plaza.x, plaza.z, city.y, 26, ["mech", "drone", "drone", "stalker"]);
  const spots: [number, number, 1 | 2 | 3][] = [[-24, 0, 1], [24, -48, 2], [-72, 72, 1], [72, 24, 2], [24, 100, 2], [-100, -24, 1], [48, -104, 2], [-48, 28, 1]];
  for (const [u, v, tier] of spots) {
    const p = b.at(u + rng.range(-3, 3), v + rng.range(-3, 3));
    crate(p.x, p.z, tier, city.y);
    if (rng.chance(0.75)) {
      const q = b.at(u + 4.5, v + 2);
      canister(q.x, q.z, city.y);
      const q2 = b.at(u + 5.4, v + 2.5);
      canister(q2.x, q2.z, city.y);
    }
  }
  const patrols: [string, number, number, EnemyKind[]][] = [
    ["city-north", 72, -72, ["drone", "drone"]],
    ["city-south", -72, 72, ["stalker", "drone"]],
    ["city-gate", -120, 24, ["mech", "drone"]],
  ];
  for (const [id, u, v, units] of patrols) {
    const p = b.at(u, v);
    garrison(id, p.x, p.z, city.y, 24, units);
  }
  const t1 = b.at(10, 31);
  terminal("log-citadel", t1.x, t1.z, city.y, city.yaw + Math.PI);
  const t2 = b.at(-88, 29.6);
  terminal("log-transit", t2.x, t2.z, city.y, city.yaw + Math.PI);
  const plaque = b.at(-160, 28);
  terminal("log-plaque", plaque.x, plaque.z, ground(plaque.x, plaque.z), city.yaw);
  const r = b.at(-168, 34);
  const ry = ground(r.x, r.z);
  world.npcs.push({ id: "rourke", x: r.x, y: ry, z: r.z, yaw: city.yaw + Math.PI / 2 });
  const cover = new BoxBuilder(world.boxes, r.x, r.z, city.yaw, ry);
  cover.add("concrete", 2.6, -0.4, 0, 0.8, 1.6, 4.5, 0xb9b6ae);
  cover.add("metal", -2.4, -0.3, 3, 1.7, 1.6, 1.7, 0x3f6f6b, true, 0.4);
  const v1 = b.at(-72, 24);
  world.vehicles.push({ id: "rover-city", kind: "rover", x: v1.x, z: v1.z, yaw: city.yaw + Math.PI / 2 });
  const v2 = b.at(72, -24);
  world.vehicles.push({ id: "skiff-city", kind: "skiff", x: v2.x, z: v2.z, yaw: city.yaw });
}
