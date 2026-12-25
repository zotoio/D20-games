import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../src");
const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /^(render|view)[\\/].*\.ts$/.test(f));

/** What each pow() in a file raises: everything up to the comma that is its own. */
function* bases(text: string): Generator<string> {
  for (const m of text.matchAll(/(?<![\w.])pow\((?!\))/g)) {
    let depth = 0;
    const from = m.index + m[0].length;
    for (let i = from; i < text.length; i++) {
      const c = text[i]!;
      if (c === "," && depth === 0) {
        yield text.slice(from, i).trim();
        break;
      }
      if (c === "(") depth++;
      else if (c === ")") depth--;
    }
  }
}

describe("shaders", () => {
  // Many graphics cards answer pow() of a negative number with NaN, and bloom spreads one such pixel over the whole
  // picture as a white flash. The software renderer in the browser run hides it.
  it("never raises a difference that could go below zero", () => {
    const all = files.flatMap((f) => [...bases(readFileSync(path.join(root, f), "utf8"))].map((base) => ({ f, base })));
    expect(all.length).toBeGreaterThan(10);
    expect(all.filter(({ base }) => /-/.test(base) && !/^(max|abs)\(/.test(base)).map(({ f, base }) => `${f}: ${base}`)).toEqual([]);
  });
});
