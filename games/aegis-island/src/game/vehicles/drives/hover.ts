import type * as THREE from "three";
import { clamp, clamp01, damp, lerp } from "@demos/core";
import { SEA_LEVEL } from "../../../world/types.ts";
import { GRAVITY, type Drive } from "./types.ts";

export const hover: Drive = {
  floats: true,
  parks: false,
  sag: 0.5,
  reach: 0.4,

  support(v, x, z, y) {
    const c = v.stage.collision;
    const g = c.groundAt(x, z, y, 1.15);
    const inCave = c.inCave(x, g + 0.5, z);
    v.overWater = !inCave && g < SEA_LEVEL;
    return (inCave ? g : Math.max(g, SEA_LEVEL)) + v.def.ride;
  },

  grip: () => 1,
  bite: (fwd, top) => lerp(1, 0.62, clamp01(Math.abs(fwd) / top)) * (fwd < -1 ? -1 : 1),

  settle(v, floor, dt) {
    const gap = floor - v.y;
    if (gap > -0.7) v.vy = damp(v.vy, gap * 9, 9, dt) + GRAVITY * dt * clamp01(1 + gap);
    v.y = Math.max(floor - 0.45, v.y + v.vy * dt);
    v.grounded = gap > -1.1;
  },

  wade() {},

  pose(v, dt) {
    const j = v.rig.joints;
    const t = performance.now() / 1000;
    const k = 1 - Math.exp(-dt * 6);
    j.body!.rotation.z += (clamp(v.yawRate * v.forwardSpeed * 0.013, -0.52, 0.52) - j.body!.rotation.z) * k;
    j.body!.rotation.x += (clamp(-v.throttle * 0.075 - (v.boosting ? 0.045 : 0), -0.14, 0.12) - j.body!.rotation.x) * k;
    j.body!.position.y = v.driver ? Math.sin(t * 2.4 + v.x) * 0.038 : -0.18;
    j.pads!.visible = !!v.driver;
    const glow = v.stage.models.glow;
    const active = !!v.driver;
    const plumeScale = v.boosting ? 1.45 + Math.sin(t * 48) * 0.22 : active ? 0.55 + clamp01(Math.abs(v.throttle)) * 0.5 + Math.sin(t * 32) * 0.08 : 0;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const nac = j[`thruster${i}`];
      if (nac) {
        nac.rotation.x = damp(nac.rotation.x, clamp(v.throttle * 0.26 + (v.boosting ? 0.16 : 0), -0.35, 0.42), 10, dt);
        nac.rotation.y = damp(nac.rotation.y, clamp(-v.steer * 0.28 + side * (v.braking ? 0.22 : 0), -0.35, 0.35), 10, dt);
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
