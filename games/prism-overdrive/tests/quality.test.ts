import { readFileSync } from "node:fs";
import { AdaptiveGovernor, classifyDevice } from "@demos/quality";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createPrismQuality } from "../src/app/quality.ts";
import { CIRCUIT_IDS, CIRCUITS } from "../src/content/circuits.ts";
import { Shared } from "../src/render/kit.ts";
import { Reflections } from "../src/render/sky.ts";
import { prismFar, prismLite } from "../src/render/tune.ts";

describe("Prism Overdrive quality", () => {
  it("starts a 4090 desktop on Ultra and a phone override on Mobile pace", () => {
    expect(
      classifyDevice({
        coarsePointer: false,
        maxTouchPoints: 0,
        hasTouchStart: false,
        viewportWidth: 3840,
        viewportHeight: 2160,
        devicePixelRatio: 1,
        hardwareConcurrency: 16,
        deviceMemoryGb: 16,
        gpuRenderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4090)",
      }).recommendedPreset,
    ).toBe("ultra");
    const phone = createPrismQuality("Adreno (TM) 740", "mobile");
    expect(phone.preset).toBe("mobile");
    expect(phone.fpsPolicy).toBe("pace");
    expect(phone.targetFps).toBe(60);
    expect(prismLite("mobile")).toBe(true);
    expect(prismFar("mobile", 1)).toBeLessThan(prismFar("ultra", 1));
  });

  it("updates reflection size and refresh interval when the live tier changes", () => {
    const reflections = new Reflections(
      {} as THREE.WebGLRenderer,
      new Shared(CIRCUITS[CIRCUIT_IDS[0]!]),
      new THREE.Scene(),
      true,
    );
    try {
      expect(prismLite("low")).toBe(true);
      expect(prismLite("ultra")).toBe(false);
      expect(reflections.bakeSize).toBe(64);
      expect(reflections.refreshInterval).toBe(3.2);
      reflections.setLite(prismLite("ultra"));
      expect(reflections.bakeSize).toBe(128);
      expect(reflections.refreshInterval).toBe(0.9);
      reflections.setLite(prismLite("mobile"));
      expect(reflections.bakeSize).toBe(64);
      expect(reflections.refreshInterval).toBe(3.2);
      expect(readFileSync(new URL("../src/render/stage.ts", import.meta.url), "utf8")).toContain(
        "this.reflections?.setLite(prismLite(preset))",
      );
    } finally {
      reflections.dispose();
    }
  });

  it("drops governor steps under load and ignores them for a manual Ultra override", () => {
    const gov = new AdaptiveGovernor({ preset: "high", override: "auto", basePixelRatio: 1, warmupSec: 0, cooldownSec: 0 });
    for (let i = 0; i < 180; i++) gov.step(0.03);
    expect(gov.currentStep).toBeGreaterThan(0);
    const locked = new AdaptiveGovernor({ preset: "ultra", override: "ultra", basePixelRatio: 1, warmupSec: 0 });
    for (let i = 0; i < 180; i++) locked.step(0.03);
    expect(locked.currentStep).toBe(0);
  });
});
