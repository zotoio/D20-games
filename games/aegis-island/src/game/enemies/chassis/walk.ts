import { damp } from "@demos/core";
import type { Enemy } from "../enemy.ts";

/** Gravity and footing for anything with legs. `ledge` is how far up it can put a foot. */
export function walk(e: Enemy, dt: number, ledge: number): void {
  e.vy -= 18 * dt;
  e.y += e.vy * dt;
  const g = e.stage.collision.groundAt(e.x, e.z, e.y + 0.2, ledge);
  if (e.y > g + (e.vy <= 0 && e.leap <= 0 ? 0.5 : 0)) return;
  e.y = e.leap > 0 ? g : damp(e.y, g, 18, dt);
  if (e.y < g) e.y = g;
  e.vy = 0;
}
