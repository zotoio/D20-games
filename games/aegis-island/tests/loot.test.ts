import { expect, it } from "vitest";
import { rollCrate } from "../src/game/props.ts";
import { generateWorld } from "../src/world/worldgen.ts";

it("rolls the same loot for the same seed and crate", async () => {
  const w = await generateWorld(7);
  const all = w.crates.map((c) => rollCrate(7, c));
  expect(w.crates.map((c) => rollCrate(7, c))).toEqual(all);
  expect(w.crates.map((c) => rollCrate(8, c))).not.toEqual(all);
  for (const l of all) expect(l.length).toBeGreaterThan(0);
}, 60000);
