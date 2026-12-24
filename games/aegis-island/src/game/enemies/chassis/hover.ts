import { clamp, damp } from "@demos/core";
import { SEA_LEVEL } from "../../../world/types.ts";
import type { Enemy } from "../enemy.ts";
import type { Chassis } from "./types.ts";

export class Hover implements Chassis {
  readonly lift = 3;
  readonly probe = 0.3;
  readonly flies = true;
  private altitude = 3;
  private readonly e: Enemy;

  constructor(e: Enemy) {
    this.e = e;
  }

  move(dt: number): void {
    const e = this.e;
    const c = e.stage.collision;
    const g = Math.max(c.groundAt(e.x, e.z, e.y + 0.5, 2), c.inCave(e.x, e.y, e.z) ? -99 : SEA_LEVEL);
    const t = e.target;
    const down = e.state === "stunned";
    const want = down ? g + 0.35 : g + (e.state === "patrol" ? 3 : clamp(2.6 + Math.sin(e.seed + e.wander) * 1.6 + (t && e.dist(t) > 20 ? 1.5 : 0), 2, 6));
    this.altitude = damp(this.altitude, want, down ? 3 : 1.6, dt);
    e.vy = (this.altitude - e.y) * 3;
    e.y += e.vy * dt + Math.sin(e.stateTime * 2.3 + e.seed) * 0.006;
    const up = c.raycast(e.x, e.y, e.z, 0, 1, 0, 1.3);
    if (up) e.y -= 1.3 - up.t;
    e.y = Math.max(e.y, g + 0.3);
  }

  pose(dt: number, fwd: number, side: number, aimPitch: number): void {
    const j = this.e.rig.joints;
    const b = j.body!;
    const down = this.e.state === "stunned";
    b.rotation.x = damp(b.rotation.x, clamp(-fwd * 0.045, -0.4, 0.4) + aimPitch * 0.6, 7, dt);
    b.rotation.z = damp(b.rotation.z, clamp(-side * 0.055, -0.5, 0.5) + (down ? Math.sin(this.e.stateTime * 20) * 0.2 : 0), 7, dt);
    const spin = down ? 5 : 42;
    for (let i = 0; i < 4; i++) j[`rotor${i}`]!.rotation.y += dt * spin * (i % 2 ? 1 : -1);
  }
}
