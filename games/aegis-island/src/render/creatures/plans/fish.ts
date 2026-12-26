import { lerp, smoothstep } from "@demos/core";
import type { Genome } from "../../../world/breeding.ts";
import { SIDES } from "../features.ts";
import { EYE, ring, type Flesh } from "../flesh.ts";
import type { Shape } from "./plan.ts";

export function fish(f: Flesh, g: Genome): Shape {
  const b = g.body;
  const [G, L] = [b.girth, b.len];
  const tail = (z: number) => smoothstep(-L * 0.2, L * 0.72, z);
  const w = (t: number) => tail(lerp(L * 0.5, -L * 0.5, t));
  f.tube([ring([0, 0, L * 0.5], G * 0.08, G * 0.2), ring([0, 0, L * 0.3], G * 0.26, G * 0.52), ring([0, 0, 0], G * 0.52, G * 1.12), ring([0, 0, -L * 0.24], G * 0.54, G * 1.02), ring([0, -G * 0.06, -L * 0.42], G * 0.36, G * 0.54), ring([0, -G * 0.1, -L * 0.52], G * 0.1, G * 0.14)], 16, { tail: w }, 30);
  for (const s of SIDES) {
    f.blob([s * G * 0.38, G * 0.16, -L * 0.36], [b.eye, b.eye, b.eye], { role: EYE }, 10, 6);
    f.sheet(2, 3, (u, v) => [s * (G * 0.42 + u * G * 0.9), -G * 0.25 - u * G * 0.5, -L * 0.14 + v * G * (0.5 + u * 0.7)], { tail: 0.1, role: () => 0.8 });
    f.sheet(4, 4, (u, v) => [0, s * (G * 0.1 + u * b.tail * 0.8) * (0.5 + v * 0.5), L * 0.46 + v * b.tail * (0.45 + u * 0.75)], { tail: 1, role: (u, v) => Math.max(u, v) });
  }
  f.sheet(6, 3, (u, v) => {
    const z = lerp(-L * 0.18, L * 0.34, u);
    return [0, G * lerp(1, 0.44, u) * 0.96 + v * b.spike * Math.sin(0.5 + u * 2.4), z + v * b.spike * 0.5];
  }, { tail: 0.4, role: (_u, v) => 0.4 + v * 0.6 });
  return { neck: [0, 0, -L * 0.2], wave: [L * 0.2, 6 / L, 1, 0], height: G * 2, radius: Math.max(G * 1.4, L * 0.35), length: L + b.tail };
}
