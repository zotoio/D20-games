import { lerp, smoothstep } from "@demos/core";
import type { Genome } from "../../../world/breeding.ts";
import { SIDES, face, horns, spine } from "../features.ts";
import { type Ring, MARK, type Rigging, add, ring, type Flesh } from "../flesh.ts";
import type { Shape } from "./plan.ts";

export function serpent(f: Flesh, g: Genome): Shape {
  const b = g.body;
  const { form } = g.species;
  const [G, L, h] = [b.girth, b.len, b.head];
  const front = -L * 0.42;
  const rings: Ring[] = [];
  const n = 13;
  const thick = (t: number) => Math.max(0.004, G * Math.min(1, t * 2.4) ** 0.8 * (1 - smoothstep(0.86, 1, t) * 0.3));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const r = thick(t);
    const z = lerp(L * 0.58, front, t);
    rings.push(ring([0, r * 0.94 + smoothstep(0.84, 1, t) * h * 1.5, z], r, r * 0.95));
  }
  const nk = rings[n]!.c;
  f.tube(rings, 11, { tail: (t) => (1 - smoothstep(0.86, 1, t)) * Math.min(1, 0.4 + (1 - t)), head: (t) => smoothstep(0.86, 1, t) }, 56);
  const hr: Rigging = { head: 1 };
  f.tube([ring(add(nk, [0, 0, h * 0.3]), G * 0.7), ring(add(nk, [0, h * 0.06, -h * 0.4]), h * 0.92, h * 0.6), ring(add(nk, [0, h * 0.02, -h * 1.1]), h * 0.76, h * 0.48), ring(add(nk, [0, -h * 0.06, -h * 1.2 - b.snout]), h * 0.42, h * 0.28), ring(add(nk, [0, -h * 0.08, -h * 1.36 - b.snout]), h * 0.1)], 11, hr, 15);
  face(f, add(nk, [0, h * 0.02, -h * 0.5]), h, g, hr, 0.7, 0.45);
  horns(f, add(nk, [0, -h * 0.25, -h * 0.1]), h, g, hr);
  if (form.hood) for (const s of SIDES) f.sheet(4, 6, (u, v) => [s * (G * 0.6 + Math.sin(v * Math.PI) * u * h * 1.5), nk[1] + h * 0.3 - v * h * 1.5 - u * h * 0.1, nk[2] + h * (0.1 + v * 1.4)], { head: 0.75, role: (u) => u });
  spine(f, g.spikes * 2, b.spike, (t) => {
    const k = lerp(0.84, 0.14, t);
    const r = thick(k);
    return { p: [0, r * 1.85, lerp(L * 0.58, front, k)], rig: { tail: Math.min(1, 0.4 + (1 - k)) } };
  }, MARK, 0.8);
  return { neck: [0, G, front + L * 0.12], wave: [Math.min(0.42, L * 0.095), 7.4 / L, 1, 0], height: nk[1] + h, radius: Math.max(0.34, L * 0.12), length: L };
}
