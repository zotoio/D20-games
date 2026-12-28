import { describe, expect, it } from "vitest";
import {
  BipedGait,
  ChassisSpring,
  CINEMATIC_GRADE_GLSL,
  SharedContactShadow,
  nanSafeBloomHighPass,
  Spring1D,
  WeaponMotionSpring,
} from "../src/index.ts";

describe("@demos/render springs", () => {
  it("converges smoothly and stays bounded under large frame spikes", () => {
    const s = new Spring1D(0);
    for (let i = 0; i < 120; i++) s.step(1, 1 / 60, 14, 0.78);
    expect(s.value).toBeCloseTo(1, 2);
    // Huge dt spike is clamped internally and stays finite.
    s.step(0, 5.0, 14, 0.78);
    expect(Number.isFinite(s.value)).toBe(true);
    expect(Math.abs(s.value)).toBeLessThan(2);
  });

  it("produces opposite pelvic and thoracic counter-rotation during walking", () => {
    const gait = new BipedGait(0);
    let maxHipYaw = 0;
    let oppositeSign = false;
    for (let i = 0; i < 90; i++) {
      const st = gait.update({ dt: 1 / 60, fwd: 3.6, side: 0, turnRate: 0.4, crouch: false, air: false, seated: false, idle: false });
      maxHipYaw = Math.max(maxHipYaw, Math.abs(st.hipYaw));
      if (Math.abs(st.hipYaw) > 0.03 && Math.sign(st.hipYaw) === -Math.sign(st.torsoYaw)) oppositeSign = true;
    }
    expect(maxHipYaw).toBeGreaterThan(0.05);
    expect(oppositeSign).toBe(true);
  });

  it("absorbs recoil impulse and settles back to rest for first-person weapons", () => {
    const w = new WeaponMotionSpring();
    w.impulse(0.6, 0.5, 0.2);
    const kicked = w.step({ dt: 1 / 60, lookX: 0, lookY: 0, aim: 0, speed: 0, grounded: true, vy: 0, sprinting: false });
    expect(kicked.posZ).toBeGreaterThan(0.01);
    let last = kicked;
    for (let i = 0; i < 120; i++) {
      last = w.step({ dt: 1 / 60, lookX: 0, lookY: 0, aim: 0, speed: 0, grounded: true, vy: 0, sprinting: false });
    }
    expect(Math.abs(last.posZ)).toBeLessThan(0.002);
  });

  it("rolls and pitches vehicle chassis proportionally to cornering and acceleration", () => {
    const c = new ChassisSpring();
    let pose = { heave: 0, pitch: 0, roll: 0 };
    for (let i = 0; i < 40; i++) pose = c.step({ dt: 1 / 60, speed: 12, steer: 0.6, accel: 8, grounded: true });
    expect(pose.roll).toBeGreaterThan(0.05);
    expect(pose.pitch).toBeGreaterThan(0.02);
  });
});

describe("@demos/render shaders", () => {
  it("guards bloom high-pass against NaNs and exports cinematic grading helpers", () => {
    const glsl = nanSafeBloomHighPass(64, 1000);
    expect(glsl).toContain("lessThan(abs(c), vec3(1000.0))");
    expect(glsl).toContain("clamp(c, 0.0, 64.0)");
    expect(CINEMATIC_GRADE_GLSL).toContain("applyClarity");
    expect(CINEMATIC_GRADE_GLSL).toContain("cinematicToneBalance");
  });
});

describe("@demos/render SharedContactShadow", () => {
  it("retains GPU resources across simultaneous users and disposes only on the last release", () => {
    const pool = new SharedContactShadow(0.42);
    expect(pool.refCount).toBe(0);

    const a = pool.retain();
    const b = pool.retain();
    expect(pool.refCount).toBe(2);
    expect(a.geo).toBe(b.geo);
    expect(a.mat).toBe(b.mat);
    expect(a.geo.uuid).toBeTruthy();
    expect(a.mat.uuid).toBeTruthy();

    const geoUuid = a.geo.uuid;
    const matUuid = a.mat.uuid;
    pool.release();
    expect(pool.refCount).toBe(1);
    expect(b.geo.uuid).toBe(geoUuid);
    expect(b.mat.uuid).toBe(matUuid);

    pool.release();
    expect(pool.refCount).toBe(0);

    // Extra releases are no-ops — safe when dispose is called twice.
    pool.release();
    expect(pool.refCount).toBe(0);

    const c = pool.retain();
    expect(pool.refCount).toBe(1);
    expect(c.geo.uuid).not.toBe(geoUuid);
    expect(c.mat.uuid).not.toBe(matUuid);
    pool.release();
    expect(pool.refCount).toBe(0);
  });
});
