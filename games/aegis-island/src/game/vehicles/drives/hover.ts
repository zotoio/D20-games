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
    const k = 1 - Math.exp(-dt * 6);
    j.body!.rotation.z += (clamp(v.yawRate * v.forwardSpeed * 0.012, -0.5, 0.5) - j.body!.rotation.z) * k;
    j.body!.rotation.x += (clamp(-v.throttle * 0.07, -0.1, 0.1) - j.body!.rotation.x) * k;
    j.body!.position.y = v.driver ? Math.sin((performance.now() / 1000) * 2.2 + v.x) * 0.035 : -0.18;
    j.pads!.visible = !!v.driver;
  },
};
