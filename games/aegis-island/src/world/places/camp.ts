import { BoxBuilder } from "../citygen.ts";
import { touchesRoad } from "../sample.ts";
import { type Placer, yawToward } from "./placer.ts";

/** Landfall Camp: where the player comes ashore. */
export function camp({ world, sites, ground, crate, terminal, landmark }: Placer): void {
  const { camp, angles } = sites;
  const yaw = -angles.camp;
  const y = ground(camp.x, camp.z);
  const b = new BoxBuilder(world.boxes, camp.x, camp.z, yaw, y);
  const container = (u: number, v: number, turn: number, tint: number, up = 0) => {
    b.add("metal", u, up, v, 6.1, 2.6, 2.44, tint, true, turn);
    b.add("dark", u, up + 2.6, v, 6.2, 0.12, 2.5, 0x33363c, false, turn);
    b.add("dark", u, up - 0.02, v, 6.2, 0.14, 2.5, 0x33363c, false, turn);
  };
  container(-9, -13, 0.12, 0x3f6f6b);
  container(-2.4, -13.6, -0.05, 0x8c7a66);
  container(-6, -13.2, 0.04, 0x5b6a68, 2.72);
  container(13, -4, Math.PI / 2 - 0.1, 0x3f6f6b);
  container(12.4, 6, Math.PI / 2 + 0.16, 0x9a5b3c);
  const open = (u: number, v: number, r: number) => {
    const p = b.at(u, v);
    return !touchesRoad(world, p.x, p.z, r);
  };
  const tents = ([[3, 12, 0.2], [-6, 13, -0.15], [12, 14, -0.3], [-14, 11, 0.4], [-16, -4, 1.4]] as const).filter(([u, v]) => open(u, v, 3)).slice(0, 2);
  for (const [u, v, t] of tents) {
    b.add("canvas", u, 0, v, 4.6, 1.5, 3.6, 0x7d8168, true, t);
    b.add("canvas", u, 1.5, v, 4.2, 0.5, 2.6, 0x6e735c, false, t);
    b.add("canvas", u, 2, v, 4, 0.4, 1.3, 0x646952, false, t);
  }
  b.add("metal", 4.6, 0, -5.4, 2.6, 0.95, 1.1, 0x6f7a78, true, 0.3);
  b.add("dark", 4.6, 0.95, -5.4, 0.8, 0.5, 0.3, 0x26282b, false, 0.3);
  b.add("glowCool", 4.55, 1.02, -5.23, 0.66, 0.36, 0.04, 0xffffff, false, 0.3);
  b.add("dark", 8, 0, 14, 0.4, 13, 0.4, 0x33363c);
  b.add("glowCool", 8, 13, 14, 0.4, 0.4, 0.4, 0xffffff, false);
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (0.62 + i * 0.125);
    if (!open(Math.cos(a) * 17, Math.sin(a) * 17, 1.6)) continue;
    b.add("canvas", Math.cos(a) * 17, -0.1, Math.sin(a) * 17, 3.1, 0.95, 0.95, 0x9a8f74, true, -a + Math.PI / 2);
  }
  const fire = b.at(-1, 2);
  world.lights.push({ x: fire.x, y: y + 1, z: fire.z, color: 0xff9a4a, intensity: 40, range: 20, flame: true });
  b.add("dark", -1, -0.25, 2, 1.0, 0.32, 1.0, 0x1b1917, false, 0.5);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    b.add("stone", -1 + Math.cos(a) * 0.68, -0.12, 2 + Math.sin(a) * 0.68, 0.36, 0.3 + (i % 3) * 0.05, 0.28, 0x8c877c, false, a * 1.7);
  }
  for (let i = 0; i < 3; i++) b.add("canvas", -1, 0.05 + i * 0.09, 2, 0.95, 0.12, 0.13, 0x3a2a1e, false, i * 1.05 + 0.2);
  const s = b.at(6, 3);
  world.spawn = { x: s.x, y, z: s.z, yaw: yawToward(-Math.cos(angles.camp), -Math.sin(angles.camp)) };
  const ines = b.at(2.4, -3.4);
  world.npcs.push({ id: "okafor", x: ines.x, y, z: ines.z, yaw: yawToward(s.x - ines.x, s.z - ines.z) });
  const t = b.at(-3.5, -9.4);
  terminal("log-landfall", t.x, t.z, y, yaw + Math.PI);
  const bunk = b.at(-11.5, 8.2);
  terminal("log-bunk", bunk.x, bunk.z, y, yaw);
  const c1 = b.at(9.4, -8);
  crate(c1.x, c1.z, 1);
  const c2 = b.at(8.6, 9.8);
  crate(c2.x, c2.z, 1);
  const rv = b.at(-15, 5);
  world.vehicles.push({ id: "rover-camp", kind: "rover", x: rv.x, z: rv.z, yaw: world.spawn.yaw });
  const sk = b.at(24, 0);
  world.vehicles.push({ id: "skiff-camp", kind: "skiff", x: sk.x, z: sk.z, yaw: world.spawn.yaw + Math.PI / 2 });
  landmark("camp", "Landfall Camp", "coast", camp.x, camp.z, 55);
}
