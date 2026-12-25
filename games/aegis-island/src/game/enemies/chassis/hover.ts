import type * as THREE from "three";
import { clamp, damp, wrapAngle } from "@demos/core";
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
    const e = this.e;
    const j = e.rig.joints;
    const b = j.body!;
    const down = e.state === "stunned";
    const flinchX = -e.flinch * 0.34;
    const flinchZ = e.flinch * e.flinchDir * 0.38;
    b.rotation.x = damp(b.rotation.x, clamp(-fwd * 0.048, -0.42, 0.42) + aimPitch * 0.6 + flinchX, 8, dt);
    b.rotation.z = damp(b.rotation.z, clamp(-side * 0.058, -0.52, 0.52) + flinchZ + (down ? Math.sin(e.stateTime * 20) * 0.2 : 0), 8, dt);
    const spin = down ? 5 : 44;
    for (let i = 0; i < 4; i++) j[`rotor${i}`]!.rotation.y += dt * spin * (i % 2 ? 1 : -1);
    // Gimballed optic turret & volumetric ground-sweeping scan cone.
    const gimbal = j.eyeGimbal;
    const cone = j.scanCone as THREE.Mesh | undefined;
    if (gimbal) {
      const hostile = e.state === "chase" || e.state === "combat" || e.state === "windup" || e.state === "strike";
      let gYaw = Math.sin(e.stateTime * 1.15 + e.seed) * 0.58;
      let gPitch = -0.32 + Math.sin(e.stateTime * 0.7 + e.seed) * 0.1;
      if (hostile && e.target) {
        gYaw = clamp(wrapAngle(Math.atan2(-(e.target.x - e.x), -(e.target.z - e.z)) - e.yaw), -0.65, 0.65);
        gPitch = clamp(aimPitch * 0.55 - 0.08, -0.55, 0.35);
      }
      gimbal.rotation.y = damp(gimbal.rotation.y, down ? 0 : gYaw, 8, dt);
      gimbal.rotation.x = damp(gimbal.rotation.x, down ? -0.45 : gPitch, 8, dt);
      if (cone) {
        cone.visible = !down;
        const m = e.stage.models;
        cone.material = hostile ? m.scanAlert : m.scanCalm;
        const pulse = e.state === "windup" ? 1.18 + Math.sin(e.stateTime * 24) * 0.12 : 1;
        cone.scale.set(pulse, 1, pulse);
      }
    }
  }
}
