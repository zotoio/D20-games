import { describe, expect, it } from "vitest";
import { parseSettings } from "../src/app/storage.ts";
import { DEFAULTS } from "../src/content/settings.ts";

describe("stored settings", () => {
  it("come back as they were written", () => {
    const s = { ...DEFAULTS, fov: 90, quality: "high" as const, hints: false };
    expect(parseSettings(JSON.stringify(s))).toEqual(s);
  });
  it("fill in rows added since they were written", () => {
    expect(parseSettings(JSON.stringify({ fov: 80 }))).toEqual({ ...DEFAULTS, fov: 80 });
  });
  it("are refused when anything in them is wrong", () => {
    for (const bad of ["", "null", "[]", '{"fov":500}', '{"quality":"ultra"}', '{"hints":1}', '{"extra":1}', '{"__proto__x":{}}']) expect(parseSettings(bad)).toBeNull();
  });
});
