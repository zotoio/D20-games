import { AdaptiveGovernor } from "@demos/quality";
import type * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  appliedQualityFromGovernor,
  qualityValuesMoved,
} from "../src/app/quality-apply.ts";
import { MiniatureTiltShiftPass, syncTiltShiftToDrawingBuffer } from "../src/render/environment.ts";
import { composeHighlandCowBodyScale } from "../src/render/highland-cow.ts";

describe("Highland Fury P2 follow-ups", () => {
  it("multiplies idle and moo body scale by puffScale so Anger swell shows", () => {
    const idle = composeHighlandCowBodyScale({
      defScale: 1.1,
      puff: 1,
      fluffPuff: 0.08,
      fluffBouncePos: 0.04,
      steppedMoo: 0,
      mooWave: 0,
    });
    const idlePuff = composeHighlandCowBodyScale({
      defScale: 1.1,
      puff: 1.22,
      fluffPuff: 0.08,
      fluffBouncePos: 0.04,
      steppedMoo: 0,
      mooWave: 0,
    });
    expect(idlePuff.x / idle.x).toBeCloseTo(1.22);
    expect(idlePuff.y / idle.y).toBeCloseTo(1.22);
    expect(idlePuff.z / idle.z).toBeCloseTo(1.22);

    const moo = composeHighlandCowBodyScale({
      defScale: 1.1,
      puff: 1,
      fluffPuff: 0.08,
      fluffBouncePos: 0.04,
      steppedMoo: 0.4,
      mooWave: 0.05,
    });
    const mooPuff = composeHighlandCowBodyScale({
      defScale: 1.1,
      puff: 1.22,
      fluffPuff: 0.08,
      fluffBouncePos: 0.04,
      steppedMoo: 0.4,
      mooWave: 0.05,
    });
    expect(mooPuff.x / moo.x).toBeCloseTo(1.22);
    expect(mooPuff.y / moo.y).toBeCloseTo(1.22);
    expect(mooPuff.z / moo.z).toBeCloseTo(1.22);
  });

  it("applies the governor view on ramp frames where changed stays false", () => {
    const gov = new AdaptiveGovernor({
      preset: "ultra",
      override: "auto",
      basePixelRatio: 2,
      cooldownSec: 0,
      warmupSec: 0,
    });
    let applied = appliedQualityFromGovernor(gov.pixelRatio, gov.currentView);
    let sawRampApply = false;

    for (let i = 0; i < 90; i++) gov.step(1 / 60);
    for (let i = 0; i < 240; i++) {
      const frame = gov.step(0.028);
      const next = appliedQualityFromGovernor(frame.pixelRatio, frame.view);
      if (!frame.changed && qualityValuesMoved(applied, next)) {
        sawRampApply = true;
        applied = next;
      } else if (qualityValuesMoved(applied, next)) {
        applied = next;
      }
    }

    expect(gov.currentStep).toBeGreaterThanOrEqual(1);
    expect(sawRampApply).toBe(true);
    expect(qualityValuesMoved(applied, appliedQualityFromGovernor(gov.pixelRatio, gov.currentView))).toBe(
      false,
    );
  });

  it("resizes the tilt-shift target when pixel ratio changes", () => {
    const pass = new MiniatureTiltShiftPass(640, 360);
    expect(pass.targetWidth).toBe(640);
    expect(pass.targetHeight).toBe(360);

    let pixelRatio = 1;
    let sizeCalls = 0;
    const renderer = {
      getPixelRatio() {
        return pixelRatio;
      },
      setPixelRatio(value: number) {
        pixelRatio = value;
      },
      getSize(target: THREE.Vector2) {
        return target.set(640, 360);
      },
      setSize() {
        sizeCalls += 1;
      },
      getDrawingBufferSize(target: THREE.Vector2) {
        return target.set(Math.floor(640 * pixelRatio), Math.floor(360 * pixelRatio));
      },
    };

    const sized = syncTiltShiftToDrawingBuffer(renderer, pass, 2);
    expect(sized).toEqual({ width: 1280, height: 720 });
    expect(pass.targetWidth).toBe(1280);
    expect(pass.targetHeight).toBe(720);
    expect(sizeCalls).toBe(1);

    const again = syncTiltShiftToDrawingBuffer(renderer, pass, 2);
    expect(again).toEqual({ width: 1280, height: 720 });
    expect(sizeCalls).toBe(1);
  });
});
