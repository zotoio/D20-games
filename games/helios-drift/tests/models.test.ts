import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SHIPS, SHIP_IDS } from "../src/content/ships/index.ts";
import { Kit } from "../src/render/kit.ts";
import { shellOf } from "../src/render/models/ships/index.ts";

/** Points on a triangle no more than `step` apart. */
function* samples(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, step: number): Generator<THREE.Vector3> {
  const n = Math.min(60, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / step));
  const p = new THREE.Vector3();
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) yield p.set(0, 0, 0).addScaledVector(a, i / n).addScaledVector(b, j / n).addScaledVector(c, (n - i - j) / n);
}

describe("ship exteriors", () => {
  it.each(SHIP_IDS)("%s keeps its outside out of its rooms", (id) => {
    const def = SHIPS[id];
    const hull = new Kit();
    shellOf(id)(hull, new Kit(), def);
    const pos = hull.build().attributes.position!;
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const found = new Set<string>();
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      for (const p of samples(a, b, c, 0.3)) {
        for (const [name, r] of Object.entries(def.interior.rooms)) {
          const m = 0.3;
          if (p.x > r.x[0] + m && p.x < r.x[1] - m && p.z > r.z[0] + m && p.z < r.z[1] - m && p.y > r.y + m && p.y < r.y + r.h - m) found.add(`${name} at ${p.toArray().map((v) => v.toFixed(1)).join(" ")}`);
        }
      }
    }
    expect([...found].slice(0, 40)).toEqual([]);
  });
});
