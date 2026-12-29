import type * as THREE from "three";
import { clamp, clamp01, damp, lerp } from "@demos/core";
import { SEA_LEVEL } from "../../../world/types.ts";
import { GRAVITY, type Drive } from "./types.ts";

export const hover: Drive = {
  floats: true,
  parks: false,
  sag: 0.45,
  reach: 0.45,

  support(v, x, z, y) {
    const c = v.stage.collision;
    const g = c.groundAt(x, z, y, 1.15);
    const inCave = c.inCave(x, g + 0.5, z);
    v.overWater = !inCave && g < SEA_LEVEL;
    return (inCave ? g : Math.max(g, SEA_LEVEL)) + v.def.ride;
  },

  grip: () => 1,
  bite: (fwd, top) => lerp(1, 0.62, clamp01(Math.abs(fwd) / top)) * (fwd < -1 ? -1 : 1),

  settle(v, wheelGroundY, dt) {
    const avgFloor = (wheelGroundY[0] + wheelGroundY[1] + wheelGroundY[2] + wheelGroundY[3]) * 0.25;
    const gap = avgFloor - v.y;
    const frontY = (wheelGroundY[0] + wheelGroundY[1]) * 0.5;
    const rearY = (wheelGroundY[2] + wheelGroundY[3]) * 0.5;
    const leftY = (wheelGroundY[0] + wheelGroundY[2]) * 0.5;
    const rightY = (wheelGroundY[1] + wheelGroundY[3]) * 0.5;
    v.pitchTarget = Math.atan2(frontY - rearY, Math.max(0.5, v.def.half * 2));
    v.rollTarget = Math.atan2(rightY - leftY, 1.96);

    // Critically damped repulsor air-cushion spring: equilibrium at gap=0 (exact ride height, zero floatiness).
    if (gap > -0.95) {
      const cushion = Math.max(0, GRAVITY + gap * 64 - v.vy * 14.5);
      const springAccel = cushion - GRAVITY;
      v.vy = clamp(v.vy + springAccel * dt, -24, 14);
    } else {
      v.vy = clamp(v.vy - GRAVITY * dt, -30, 14);
    }
    const minY = avgFloor - 0.36;
    v.y += v.vy * dt;
    if (v.y < minY) {
      v.y = minY;
      v.vy = Math.max(0, v.vy);
    }
    v.grounded = gap > -1.1;
    // Settle tiny micro-oscillations cleanly at rest.
    if (v.grounded && Math.abs(gap) < 0.03 && Math.abs(v.vy) < 0.08) {
      v.y = avgFloor;
      v.vy = 0;
    }
    // Step thruster nacelle angles in the fixed 120 Hz simulation loop (not pose).
    v.thrusterPitch = damp(v.thrusterPitch, clamp(v.throttle * 0.26 + (v.boosting ? 0.16 : 0), -0.35, 0.42), 10, dt);
    v.thrusterYaw[0] = damp(v.thrusterYaw[0], clamp(-v.steer * 0.28 - (v.braking ? 0.22 : 0), -0.35, 0.35), 10, dt);
    v.thrusterYaw[1] = damp(v.thrusterYaw[1], clamp(-v.steer * 0.28 + (v.braking ? 0.22 : 0), -0.35, 0.35), 10, dt);
  },

  wade() {},

  pose(v, _dt) {
    const j = v.rig.joints;
    const t = v.simTime;
    j.body!.rotation.z = v.bodyRoll;
    j.body!.rotation.x = v.bodyPitch;
    j.body!.position.y = v.driver ? Math.sin(t * 2.4 + v.x) * 0.035 + v.bodyHeave : -0.18;
    j.pads!.visible = !!v.driver;
    const glow = v.stage.models.glow;
    const active = !!v.driver;
    const plumeScale = v.boosting
      ? 1.45 + Math.sin(t * 48) * 0.22
      : active
        ? 0.55 + clamp01(Math.abs(v.throttle)) * 0.5 + Math.sin(t * 32) * 0.08
        : 0;
    for (let i = 0; i < 2; i++) {
      const nac = j[`thruster${i}`];
      if (nac) {
        nac.rotation.x = v.thrusterPitch;
        nac.rotation.y = v.thrusterYaw[i]!;
      }
      const pl = j[`plume${i}`];
      if (pl) {
        pl.visible = active && plumeScale > 0.05;
        if (pl.visible) pl.scale.set(v.boosting ? 1.25 : 0.9, v.boosting ? 1.25 : 0.9, plumeScale);
      }
      const rg = j[`ring${i}`];
      if (rg) (rg as THREE.Mesh).material = v.boosting ? glow.boost : active ? glow.human : glow.off;
    }
    if (j.stickL) {
      j.stickL.rotation.x = clamp(-v.throttle * 0.24, -0.26, 0.26);
      j.stickL.rotation.z = clamp(-v.steer * 0.22, -0.24, 0.24);
    }
    if (j.stickR) {
      j.stickR.rotation.x = clamp(-v.throttle * 0.24, -0.26, 0.26);
      j.stickR.rotation.z = clamp(-v.steer * 0.22, -0.24, 0.24);
    }
  },
};
