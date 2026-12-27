import { describe, expect, it } from "vitest";
import { TOOL_CATALOG } from "../src/content/tools.ts";

describe("@demos/showcase-ui", () => {
  it("ships the shared OSS tool catalog", () => {
    expect(Object.keys(TOOL_CATALOG).length).toBeGreaterThan(40);
  });
});