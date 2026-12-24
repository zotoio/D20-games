import { describe, expect, it } from "vitest";
import { Emitter, idsOf, table } from "../src/index.ts";

describe("table", () => {
  it("gives every row its key as an id and keeps the order", () => {
    const t = table({ b: { n: 1 }, a: { n: 2 } });
    expect(t.b).toEqual({ id: "b", n: 1 });
    expect(idsOf(t)).toEqual(["b", "a"]);
  });
});

describe("emitter", () => {
  it("calls handlers in the order they subscribed", () => {
    const e = new Emitter<{ hit: number }>();
    const seen: string[] = [];
    e.on("hit", (n) => seen.push(`first ${n}`));
    e.on("hit", (n) => seen.push(`second ${n}`));
    e.emit("hit", 3);
    expect(seen).toEqual(["first 3", "second 3"]);
  });

  it("stops calling a handler that unsubscribed, even from inside an event", () => {
    const e = new Emitter<{ tick: undefined }>();
    let a = 0;
    let b = 0;
    const off = e.on("tick", () => {
      a++;
      off();
    });
    e.on("tick", () => b++);
    e.emit("tick", undefined);
    e.emit("tick", undefined);
    expect([a, b]).toEqual([1, 2]);
    e.clear();
    e.emit("tick", undefined);
    expect(b).toBe(2);
  });
});
