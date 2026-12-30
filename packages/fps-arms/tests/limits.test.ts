import { describe, expect, it } from "vitest";
import { ARM_SCALE, CENTER_CLEAR_MIN, clampCurl, FINGER_CURL_MAX, HIP_COVERAGE_MAX, HIP_COVERAGE_MIN, VIEWMODEL_FOV, viewmodelFov } from "../src/index.ts";

describe("fps-arms limits", () => {
  it("clamps finger curls to anatomical maxima", () => {
    expect(clampCurl(-12, FINGER_CURL_MAX.proximal)).toBe(0);
    expect(clampCurl(140, FINGER_CURL_MAX.proximal)).toBe(90);
    expect(clampCurl(64, FINGER_CURL_MAX.proximal)).toBe(64);
  });

  it("keeps landscape viewmodel FOV in the 55-60 band", () => {
    expect(VIEWMODEL_FOV).toBeGreaterThanOrEqual(55);
    expect(VIEWMODEL_FOV).toBeLessThanOrEqual(60);
    expect(viewmodelFov(16 / 9)).toBe(VIEWMODEL_FOV);
    expect(viewmodelFov(390 / 844)).toBeGreaterThan(VIEWMODEL_FOV);
  });

  it("keeps the shared arms near human scale", () => {
    expect(ARM_SCALE).toBeGreaterThanOrEqual(1);
    expect(ARM_SCALE).toBeLessThanOrEqual(1.2);
  });

  it("keeps the hip viewmodel subtle and the centre clear", () => {
    expect(HIP_COVERAGE_MIN).toBe(10);
    expect(HIP_COVERAGE_MAX).toBe(18);
    expect(CENTER_CLEAR_MIN).toBe(70);
  });
});
