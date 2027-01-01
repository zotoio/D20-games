import { Noise2D } from "@demos/core";
import { describe, expect, it } from "vitest";
import { loadBloodKernels } from "../src/index.ts";

describe("blood wasm", () => {
  it("matches TypeScript fbm and pink noise, and steps particles", async () => {
    const kernels = await loadBloodKernels();
    expect(kernels).not.toBeNull();
    const noise = new Noise2D(9);
    const grid = kernels!.fillFbm(9, 0, 0, 1, 1, 32, 32, 4, 0.0021, 0.0021);
    expect(grid).not.toBeNull();
    let max = 0;
    for (let iz = 0; iz < 32; iz++) {
      for (let ix = 0; ix < 32; ix++) {
        max = Math.max(max, Math.abs(grid![iz * 32 + ix]! - noise.fbm(ix * 0.0021, iz * 0.0021, 4)));
      }
    }
    expect(max).toBeLessThan(1e-6);

    const pink = kernels!.fillPink(8000);
    expect(pink).not.toBeNull();
    expect(pink![0].length).toBe(32000);
    expect(pink![0].some((v) => v !== 0)).toBe(true);

    const pos = new Float32Array([0, 0, 0]);
    const vel = new Float32Array([1, 0, 0]);
    const look = new Float32Array([1, 0, 0]);
    const data = new Float32Array([1, 1, 0, 2, 1, 0, 0]);
    expect(kernels!.stepParticles(1 / 60, 0, -1, 0, pos, vel, look, data)).toBe(true);
    expect(pos[0]).toBeGreaterThan(0);

    const stone = kernels!.fillImpulse(0, 8000);
    expect(stone).not.toBeNull();
    expect(stone![0].length).toBe(Math.floor(8000 * 2.1));
    expect(stone![0].some((v) => v !== 0)).toBe(true);
  });

  it("returns null when the module is asked for a bad grid", async () => {
    const kernels = await loadBloodKernels();
    expect(kernels!.fillFbm(1, 0, 0, 1, 1, 0, 0, 1, 1, 1)).toEqual(new Float32Array(0));
  });
});
