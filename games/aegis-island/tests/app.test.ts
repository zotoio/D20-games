import { describe, expect, it } from "vitest";
import { Pacer } from "../src/app/pacer.ts";

describe("pacer", () => {
  const run = (p: Pacer, fps: number, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / fps) p.step(1 / fps, 60);
  };

  it("lowers the resolution when frames run long, but not past sixty percent", () => {
    const p = new Pacer();
    run(p, 20, 3);
    expect(p.scale).toBeCloseTo(0.9);
    run(p, 20, 60);
    expect(p.scale).toBeCloseTo(0.6);
  });

  it("raises it again once there is time to spare", () => {
    const p = new Pacer();
    run(p, 20, 60);
    run(p, 120, 200);
    expect(p.scale).toBeCloseTo(1);
  });
});
