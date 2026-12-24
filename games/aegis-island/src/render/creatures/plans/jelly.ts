import { lerp } from "@demos/core";
import type { Genome } from "../../../world/breeding.ts";
import { type V3, MARK, GLOW, BELL, ring, type Flesh } from "../flesh.ts";
import type { Shape } from "./plan.ts";

export function jelly(f: Flesh, g: Genome): Shape {
  const b = g.body;
  const [R, H] = [b.girth, b.len * 0.5];
  const outline: [number, number][] = [[0.01, 1], [0.42, 0.94], [0.76, 0.72], [0.96, 0.4], [1, 0.12], [0.9, 0], [0.74, 0.1], [0.5, 0.36], [0.01, 0.5]];
  f.sheet(20, 16, (u, v) => {
    const q = v * (outline.length - 1);
    const i = Math.min(outline.length - 2, Math.floor(q));
    const [r, y] = [0, 1].map((k) => lerp(outline[i]![k]!, outline[i + 1]![k]!, q - i)) as [number, number];
    return [Math.cos(-u * 6.28319) * R * r, y * H, Math.sin(-u * 6.28319) * R * r];
  }, { mode: BELL, hip: [0, H * 0.6, 0], swing: 1, role: (_u, v) => (v > 0.42 && v < 0.62 ? MARK : 0) });
  f.blob([0, H * 0.62, 0], [R * 0.34, H * 0.22, R * 0.34], { mode: BELL, hip: [0, H * 0.6, 0], swing: 0.6, role: GLOW }, 9, 6);
  for (let i = 0; i < g.spikes + 2; i++) {
    const a = (i / (g.spikes + 2)) * 6.2832;
    const inner = i % 3 === 0;
    const r = R * (inner ? 0.3 : 0.84);
    const len = b.tail * (inner ? 1 : 0.7 + ((i * 29) % 10) / 24);
    const c = (t: number): V3 => [Math.cos(a) * r * (1 - t * 0.25), H * (inner ? 0.4 : 0.06) - t * len, Math.sin(a) * r * (1 - t * 0.25)];
    f.tube([ring(c(0), inner ? 0.022 : 0.009), ring(c(0.5), inner ? 0.03 : 0.006), ring(c(1), 0.002)], 5, { tail: (t) => t, role: inner ? 0.6 : GLOW }, 12);
  }
  return { neck: [0, H, 0], wave: [b.tail * 0.13, 7 / b.tail, 0, 1.5], height: H, radius: R * 1.1, length: R * 2 };
}
