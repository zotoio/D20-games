/** Plain vectors, so world code runs without Three.js. A THREE.Vector3 fits wherever a V3 is asked for. */
export interface V3 {
  x: number;
  y: number;
  z: number;
}

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const add = (a: V3, b: V3, k = 1): V3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const len = (a: V3): number => Math.hypot(a.x, a.y, a.z);
export const dist = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const norm = (a: V3): V3 => scale(a, 1 / (len(a) || 1));
export const mix = (a: V3, b: V3, t: number): V3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

/** Two directions along the ground at a point whose up is `n`. */
export function tangents(n: V3): { east: V3; north: V3 } {
  const east = norm(Math.abs(n.y) > 0.99 ? cross({ x: 1, y: 0, z: 0 }, n) : cross({ x: 0, y: 1, z: 0 }, n));
  return { east, north: cross(n, east) };
}

/** Latitude and longitude in degrees. */
export function latLon(lat: number, lon: number): V3 {
  const a = (lat * Math.PI) / 180;
  const b = (lon * Math.PI) / 180;
  return { x: Math.cos(a) * Math.cos(b), y: Math.sin(a), z: Math.cos(a) * Math.sin(b) };
}
export const toLatLon = (d: V3): { lat: number; lon: number } => ({ lat: (Math.asin(Math.max(-1, Math.min(1, d.y))) * 180) / Math.PI, lon: (Math.atan2(d.z, d.x) * 180) / Math.PI });

/** The direction `metres` along the ground from `d` on a ball of `radius`. */
export function offset(d: V3, east: number, north: number, radius: number): V3 {
  const t = tangents(d);
  return norm(add(add(d, t.east, east / radius), t.north, north / radius));
}
