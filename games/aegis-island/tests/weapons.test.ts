import { describe, expect, it } from "vitest";
import { rifle } from "../src/render/models/weapons/rifle.ts";

describe("rifle ADS alignment", () => {
  it("keeps the day-1 ADS sight joint on the iron-sight ring", () => {
    expect(rifle.sight[1]).toBe(0.116);
  });
});

