import { beforeAll, describe, expect, it } from "vitest";
import { CollisionWorld } from "../src/world/collision.ts";
import {
  PHYSICS_DT,
  PhysicsLoop,
  computeWheelLoads,
  createWheelSuspensionState,
  resolveCapsuleVsVehicle,
  stepCapsuleHorizontalAndGround,
  stepWheelSuspension,
  sweepBody,
  tyreSlipCurve,
  type WheelSuspensionParams,
} from "../src/world/physics.ts";
import { terrainHeight, terrainNormal } from "../src/world/sample.ts";
import { generateWorld } from "../src/world/worldgen.ts";

let col: CollisionWorld;
beforeAll(async () => {
  col = new CollisionWorld(await generateWorld(1883));
}, 60000);

const ROVER_SUSP: WheelSuspensionParams = {
  restLength: 0.44,
  maxCompression: 0.36,
  stiffness: 17 / 0.22,
  dampCompress: 14,
  dampRebound: 22,
  antiRoll: 28,
  gravity: 17,
};

function runSimAtFps(fps: number, durationSec: number) {
  const loop = new PhysicsLoop(PHYSICS_DT, 0.1);
  const st = createWheelSuspensionState();
  let x = 0;
  let y = 4;
  let z = 0;
  let vx = 18;
  let vy = 0;
  let vz = -12;
  const frameDt = 1 / fps;
  const frames = Math.round(durationSec * fps);
  let lastAlpha = 0;

  for (let i = 0; i < frames; i++) {
    lastAlpha = loop.advance(frameDt, (dt) => {
      // Simulate throttle, steering arc, aerodynamic drag, and 4-wheel suspension settling.
      vx += -vx * 0.45 * dt;
      vz += (-vz * 0.45 - 6) * dt;
      x += vx * dt;
      z += vz * dt;
      const g = Math.sin(x * 0.08) * 0.25 + Math.cos(z * 0.06) * 0.2;
      const out = stepWheelSuspension(ROVER_SUSP, st, y, vy, [g, g, g, g], 1.8, 0.98, dt);
      y = out.nextY;
      vy = out.nextVy;
    });
  }
  return { x, y, z, vx, vy, vz, stepsRun: loop.stepsRun, alpha: lastAlpha };
}

describe("physics determinism and stability", () => {
  it("produces identical simulation state across 30 / 60 / 144 Hz render rates", () => {
    // 5 seconds is exact integer number of 120 Hz ticks (600 steps) and exact integer frames at 30/60/144 Hz.
    const r30 = runSimAtFps(30, 5);
    const r60 = runSimAtFps(60, 5);
    const r144 = runSimAtFps(144, 5);

    expect(r30.stepsRun).toBe(600);
    expect(r60.stepsRun).toBe(600);
    expect(r144.stepsRun).toBe(600);

    for (const [a, b] of [
      [r30, r60],
      [r60, r144],
    ] as const) {
      expect(a.x).toBeCloseTo(b.x, 9);
      expect(a.y).toBeCloseTo(b.y, 9);
      expect(a.z).toBeCloseTo(b.z, 9);
      expect(a.vx).toBeCloseTo(b.vx, 9);
      expect(a.vy).toBeCloseTo(b.vy, 9);
      expect(a.vz).toBeCloseTo(b.vz, 9);
    }
  });

  it("prevents tunnelling into a razor-thin wall at max vehicle speed and lag spikes", () => {
    // Thin wall 0.14 m thick centered at z = 800.
    const wallX = 820;
    const wallZ = 800;
    col.addBox(wallX, -2, wallZ, 24, 6, 0.14, 0);

    // Boosted skiff speed: 47 m/s across a 1/120 s step (0.39 m) and even a 0.05 s lag spike (2.35 m!).
    for (const [speed, dt, radius] of [
      [47, PHYSICS_DT, 1.5],
      [34, PHYSICS_DT, 1.5],
      [47, 0.05, 1.5],
      [47, 0.05, 0.38],
    ] as const) {
      // Start clearly in front of the wall and travel past its center to guarantee crossing without CCD.
      const startZ = wallZ + radius + 0.2;
      const moveZ = -Math.max(speed * dt * 2, radius * 2 + 1.2);
      const res = sweepBody(col, wallX, 0, startZ, 0, moveZ, radius, 1.8, 0.5);
      // Must hit and stop on the +Z side of the wall — never tunnel to z < wallZ.
      expect(res.hit).toBe(true);
      expect(res.z).toBeGreaterThan(wallZ + 0.07 + radius - 0.05);
      expect(res.nz).toBeGreaterThan(0.5);
    }
  });

  it("settles vehicle suspension without jitter after a 6 m drop", () => {
    const st = createWheelSuspensionState();
    let y = 6;
    let vy = 0;
    let maxPostLandVy = 0;
    let minPostLandY = Infinity;
    let maxPostLandY = -Infinity;

    for (let i = 0; i < 120 * 4; i++) {
      const out = stepWheelSuspension(ROVER_SUSP, st, y, vy, [0, 0, 0, 0], 1.8, 0.98, PHYSICS_DT);
      y = out.nextY;
      vy = out.nextVy;
      // Measure window 2.0s–4.0s after drop.
      if (i >= 120 * 2) {
        maxPostLandVy = Math.max(maxPostLandVy, Math.abs(vy));
        minPostLandY = Math.min(minPostLandY, y);
        maxPostLandY = Math.max(maxPostLandY, y);
      }
    }

    expect(Math.abs(vy)).toBeLessThan(0.01);
    expect(maxPostLandVy).toBeLessThan(0.05);
    expect(maxPostLandY - minPostLandY).toBeLessThan(0.01);
    expect(Math.abs(y)).toBeLessThan(0.02);
  });

  it("models monotonic weight transfer and bounded tyre slip curve", () => {
    const rest = computeWheelLoads(0, 0, 0.72, 3.6, 1.96, 17);
    const brake = computeWheelLoads(-12, 0, 0.72, 3.6, 1.96, 17);
    const accel = computeWheelLoads(12, 0, 0.72, 3.6, 1.96, 17);
    expect(rest[0] + rest[1] + rest[2] + rest[3]).toBeCloseTo(1, 6);
    expect(brake[0] + brake[1]).toBeGreaterThan(rest[0] + rest[1]);
    expect(accel[2] + accel[3]).toBeGreaterThan(rest[2] + rest[3]);

    expect(tyreSlipCurve(0)).toBe(0);
    expect(tyreSlipCurve(0.22, 0.22)).toBeCloseTo(1, 5);
    expect(Math.abs(tyreSlipCurve(-0.9, 0.22))).toBeLessThanOrEqual(1);
    expect(tyreSlipCurve(0.6, 0.22)).toBeLessThan(tyreSlipCurve(0.22, 0.22));
  });

  it("climbs steps up to maxStepHeight, holds gentle slopes with vy=0, and blocks steep slopes", () => {
    const params = {
      radius: 0.38,
      height: 1.8,
      maxStepHeight: 0.55,
      maxSlopeCos: Math.cos((48 * Math.PI) / 180),
      groundSnap: 0.42,
      onStructure: true,
    };

    // Build a 0.38 m step platform at x=750, z=750 (well clear of island geometry).
    const px = 750;
    const pz = 750;
    const baseY = col.groundAt(px, pz + 3, 100, 1);
    col.addBox(px, baseY, pz, 6, 0.38, 3, 0);

    let x = px;
    let y = baseY;
    let z = pz + 3;
    let vx = 0;
    let vy = 0;
    let vz = -4;
    let grounded = true;

    for (let i = 0; i < 120; i++) {
      const r = stepCapsuleHorizontalAndGround(col, x, y, z, vx, vy, vz, grounded, false, PHYSICS_DT, params);
      x = r.x;
      y = r.y;
      z = r.z;
      vx = r.vx;
      vy = r.vy;
      vz = r.vz;
      grounded = r.grounded;
    }

    // Player climbed smoothly onto the 0.38 m box and rests with vy === 0.
    expect(y).toBeGreaterThanOrEqual(baseY + 0.35);
    expect(grounded).toBe(true);
    expect(vy).toBe(0);

    // Test real steep slope (>48°) vs gentle slope (<20°) directly on the island heightfield.
    let steepPt: { x: number; z: number; nx: number; nz: number } | null = null;
    let gentlePt: { x: number; z: number } | null = null;
    for (let gx = -500; gx <= 500 && (!steepPt || !gentlePt); gx += 12) {
      for (let gz = -500; gz <= 500 && (!steepPt || !gentlePt); gz += 12) {
        const h = terrainHeight(col.world.height, gx, gz);
        if (h < 10 || col.inCave(gx, h + 1, gz)) continue;
        const n = terrainNormal(col.world.height, gx, gz);
        if (!steepPt && n.y < 0.58 && n.y > 0.2) {
          steepPt = { x: gx, z: gz, nx: n.x, nz: n.z };
        }
        if (!gentlePt && n.y > 0.94 && n.y < 0.985) {
          gentlePt = { x: gx, z: gz };
        }
      }
    }

    expect(gentlePt).not.toBeNull();
    if (gentlePt) {
      const gp = { ...params, onStructure: false };
      const gy = terrainHeight(col.world.height, gentlePt.x, gentlePt.z);
      let gx = gentlePt.x;
      let gz = gentlePt.z;
      let yNow = gy;
      let vyNow = 0;
      for (let i = 0; i < 120; i++) {
        const r = stepCapsuleHorizontalAndGround(col, gx, yNow, gz, 0, vyNow, 0, true, false, PHYSICS_DT, gp);
        gx = r.x;
        yNow = r.y;
        gz = r.z;
        vyNow = r.vy;
      }
      // Zero sliding on gentle slopes and exact vy = 0 at rest!
      expect(Math.hypot(gx - gentlePt.x, gz - gentlePt.z)).toBeLessThan(1e-4);
      expect(vyNow).toBe(0);
    }

    expect(steepPt).not.toBeNull();
    if (steepPt) {
      const sp = { ...params, onStructure: false };
      const sy = terrainHeight(col.world.height, steepPt.x, steepPt.z);
      const hLen = Math.hypot(steepPt.nx, steepPt.nz);
      // Push directly uphill into the cliff face.
      const pushX = (-steepPt.nx / hLen) * 5;
      const pushZ = (-steepPt.nz / hLen) * 5;
      const r = stepCapsuleHorizontalAndGround(col, steepPt.x, sy, steepPt.z, pushX, 0, pushZ, true, false, PHYSICS_DT, sp);
      expect(r.onSteepSlope).toBe(true);
      // Uphill penetration must be cancelled out.
      const uphillMoved = (r.x - steepPt.x) * (-steepPt.nx / hLen) + (r.z - steepPt.z) * (-steepPt.nz / hLen);
      expect(uphillMoved).toBeLessThanOrEqual(0.002);
    }
  });

  it("pushes an on-foot character capsule cleanly out of a moving vehicle hull", () => {
    const body = { x: 0.2, y: 0, z: 1.5, vx: 0, vy: 0, vz: 0 };
    const pushed = resolveCapsuleVsVehicle(body, 0.38, 1.8, {
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      vx: 0,
      vz: 14,
      halfW: 1.2,
      halfL: 2.2,
      height: 2.1,
    });
    expect(pushed).toBe(true);
    expect(body.z).toBeGreaterThanOrEqual(2.2 + 0.38 - 1e-4);
    expect(body.vz).toBeGreaterThan(10);
  });
});
