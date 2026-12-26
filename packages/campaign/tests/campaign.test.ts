import { describe, expect, it } from "vitest";
import { begin, buy, earn, leaveShop, MOST, offer, priceOf, win } from "../src/index.ts";

const IDS = ["engine", "mind"] as const;
const DEFS = { engine: { prices: [{ points: 100, bonus: 0 }, { points: 250, bonus: 0 }] }, mind: { prices: [{ points: 50, bonus: 1 }] } };
const none = { points: 0, bonus: 0 };
const fresh = () => begin(5, IDS);

describe("a campaign", () => {
  it("goes through the stages of a phase without a shop between them", () => {
    const one = win(fresh(), 3, { points: 10, bonus: 0 });
    const two = win(one, 3, { points: 10, bonus: 1 });
    expect([one, two].map((c) => [c.phase, c.stage, c.shop])).toEqual([[0, 1, false], [0, 2, false]]);
    expect(two).toMatchObject({ points: 20, bonus: 1 });
  });
  it("opens the shop on the way to the next phase", () => {
    const c = win({ ...fresh(), stage: 2 }, 3, none);
    expect(c).toMatchObject({ phase: 1, stage: 0, shop: true });
    expect(leaveShop(c)).toMatchObject({ phase: 1, stage: 0, shop: false });
  });
  it("never changes the state it was given", () => {
    const c = Object.freeze({ ...fresh(), levels: Object.freeze({ engine: 0, mind: 0 }), shop: true, points: 100 });
    expect(buy(c, DEFS, "engine")).not.toBe(c);
    expect(c.points).toBe(100);
  });
  it("keeps the purse within reason", () => {
    expect(earn(fresh(), { points: 1e12, bonus: Number.NaN })).toMatchObject({ points: MOST, bonus: 0 });
    expect(earn(fresh(), { points: -50, bonus: 0.9 })).toMatchObject({ points: 0, bonus: 0 });
  });
});

describe("the shop", () => {
  const open = (points: number, bonus = 0) => ({ ...fresh(), shop: true, points, bonus });
  it("takes the price and gives the level, up to the last", () => {
    let c = open(400);
    c = buy(c, DEFS, "engine");
    expect(c).toMatchObject({ points: 300, levels: { engine: 1, mind: 0 } });
    c = buy(c, DEFS, "engine");
    expect(c).toMatchObject({ points: 50, levels: { engine: 2, mind: 0 } });
    expect(offer(c, DEFS, "engine")).toBe("full");
    expect(priceOf(DEFS.engine, 2)).toBeNull();
    expect(buy(c, DEFS, "engine")).toBe(c);
  });
  it("wants both kinds of money where the price does", () => {
    expect(offer(open(500, 0), DEFS, "mind")).toBe("poor");
    expect(buy(open(500, 0), DEFS, "mind").levels.mind).toBe(0);
    expect(buy(open(500, 1), DEFS, "mind")).toMatchObject({ points: 450, bonus: 0, levels: { mind: 1 } });
  });
  it("sells nothing while it is shut", () => {
    const c = { ...open(500), shop: false };
    expect(buy(c, DEFS, "engine")).toBe(c);
  });
});
