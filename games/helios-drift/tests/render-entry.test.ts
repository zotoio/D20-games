import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("loads the shared render entry point with native Node TypeScript stripping", () => {
  const entry = new URL("../../../packages/render/src/index.ts", import.meta.url).href;
  const script = `const m = await import(${JSON.stringify(entry)}); const s = new m.SharedContactShadow(0.42); console.log(s.opacity);`;
  const out = execFileSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", script], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  expect(out.trim()).toBe("0.42");
});