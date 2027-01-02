import type { Placer } from "./placer.ts";

/** Weapon caches. Placed after checkpoints so crate numbers stay put. */
export function caches({ world, sites, ground }: Placer): void {
  const ring = world.roads[0]!.points;
  const { angles, lookout } = sites;
  const gate = (angles.city + angles.camp) / 2;
  const k = ((Math.round((gate / (Math.PI * 2)) * 480) % 480) + 480) % 480;
  const p = ring[k]!;
  world.caches.push({ id: "cache-hmg", weapon: "hmg", x: p.x + 8.4, y: ground(p.x + 8.4, p.z - 4.2), z: p.z - 4.2, yaw: 0.4 });
  world.lights.push({ x: p.x + 8.4, y: ground(p.x + 8.4, p.z - 4.2) + 2.4, z: p.z - 4.2, color: 0xf0c35a, intensity: 55, range: 18 });

  const city = world.city;
  const gx = city.x - Math.sin(city.yaw) * 128;
  const gz = city.z - Math.cos(city.yaw) * 128;
  world.caches.push({ id: "cache-scatter", weapon: "scatter", x: gx, y: ground(gx, gz), z: gz, yaw: city.yaw });
  world.lights.push({ x: gx, y: ground(gx, gz) + 2.2, z: gz, color: 0xf0c35a, intensity: 40, range: 14 });

  world.caches.push({ id: "cache-flame", weapon: "flame", x: lookout.x + 4.5, y: ground(lookout.x + 4.5, lookout.z - 3), z: lookout.z - 3, yaw: 1.1 });
  world.lights.push({ x: lookout.x + 4.5, y: ground(lookout.x + 4.5, lookout.z - 3) + 2.2, z: lookout.z - 3, color: 0xf0c35a, intensity: 42, range: 16 });
}
