import { describe, expect, it } from "vitest";
import { RIFLE_ADS_Y, rifle } from "../src/render/models/weapons/rifle.ts";

describe("rifle ADS alignment", () => {
  it("keeps the ADS sight joint on the holographic reticle Y", () => {
    expect(rifle.sight[1]).toBe(RIFLE_ADS_Y);
    expect(RIFLE_ADS_Y).toBe(0.105);
  });
});
