import { begin, buy, win } from "@demos/campaign";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deadZone, type Dot, readHands } from "../src/app/gesture.ts";
import { bestLap, clearTour, keepLap, parseLaps, parseSettings, parseTour, readTour, writeSettings, writeTour } from "../src/app/storage.ts";
import { clampLevels, COMFORT, COMFORT_IDS, EFFECT_IDS, EFFECTS, startLevels } from "../src/content/effects.ts";
import { KEYS, PAD_BUTTONS } from "../src/content/keys.ts";
import { firstSettings } from "../src/content/settings.ts";
import { SHOP, UPGRADE_IDS } from "../src/content/shop.ts";
import { STAGES } from "../src/content/tour.ts";
import { clock, ordinal } from "../src/ui/dom.ts";

describe("comfort", () => {
  it("holds every slider under the preset's ceiling", () => {
    const wild = Object.fromEntries(EFFECT_IDS.map((id) => [id, 1e9]));
    for (const c of COMFORT_IDS) {
      const got = clampLevels(wild, c);
      for (const id of EFFECT_IDS) expect(got[id]).toBe(Math.min(EFFECTS[id].cap[c], EFFECTS[id].max));
    }
  });
  it("lets less through with each calmer preset", () => {
    for (const id of EFFECT_IDS) {
      const { cap, start } = EFFECTS[id];
      expect(cap.full).toBeGreaterThanOrEqual(cap.balanced);
      expect(cap.balanced).toBeGreaterThanOrEqual(cap.low);
      for (const c of COMFORT_IDS) expect(start[c]).toBeLessThanOrEqual(cap[c]);
    }
    expect(COMFORT.low).toMatchObject({ flash: 0, shake: 0 });
    expect(COMFORT.full.flash).toBeGreaterThan(COMFORT.balanced.flash);
  });
  it("turns rubbish into the starting value", () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, "1", null, undefined]) expect(clampLevels({ bloom: bad as number }, "balanced").bloom).toBe(startLevels("balanced").bloom);
    expect(clampLevels({ bloom: -5 }, "full").bloom).toBe(0);
  });
});

describe("storage", () => {
  const box = new Map<string, string>();
  const fake = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
  const lap = (time: number, seed = 1) => ({ version: 1 as const, circuit: "canyon", craft: "halcyon", seed, time, path: [0, 0, 0, 0, 5, 0, 0, 0] });
  afterEach(() => {
    box.clear();
    vi.unstubAllGlobals();
  });

  it("reads back what it wrote", () => {
    vi.stubGlobal("localStorage", fake);
    const s = { ...firstSettings("full"), craft: "morpho" as const };
    expect(writeSettings(s)).toBe(true);
    expect(parseSettings([...box.values()][0]!)).toEqual(s);
  });
  it("refuses anything it would not have written", () => {
    const good = firstSettings("balanced");
    for (const bad of [{ ...good, extra: 1 }, { ...good, circuit: "moon" }, { ...good, volume: 7 }, { ...good, levels: { ...good.levels, bloom: 99 } }, { ...good, levels: {} }, { ...good, seeds: { canyon: "x".repeat(99), mirage: "", astral: "" } }, null, [], 4]) expect(parseSettings(JSON.stringify(bad))).toBeNull();
    for (const text of ["", "{", "undefined"]) expect(parseSettings(text)).toBeNull();
  });
  it("puts stored levels back under the ceiling of the stored preset", () => {
    const s = firstSettings("low");
    expect(parseSettings(JSON.stringify({ ...s, levels: { ...s.levels, kaleidoscope: 1 } }))!.levels.kaleidoscope).toBe(EFFECTS.kaleidoscope.cap.low);
  });
  it("keeps only the best lap of each road", () => {
    vi.stubGlobal("localStorage", fake);
    expect(keepLap(lap(40))).toBe(true);
    expect(keepLap(lap(41))).toBe(false);
    expect(keepLap(lap(39))).toBe(true);
    expect(keepLap(lap(50, 2))).toBe(true);
    expect(bestLap("canyon", 1)?.time).toBe(39);
    expect(bestLap("canyon", 2)?.time).toBe(50);
    expect(bestLap("mirage", 1)).toBeNull();
    for (let i = 3; i < 40; i++) keepLap(lap(30, i));
    expect(parseLaps([...box.values()][0]!)).toHaveLength(12);
    expect(keepLap({ ...lap(1), path: [1, 2, 3] })).toBe(false);
  });
  it("keeps and checks tour progress, and refuses anything out of bounds", () => {
    vi.stubGlobal("localStorage", fake);
    let t = begin(42, UPGRADE_IDS);
    for (let i = 0; i < STAGES.length; i++) t = win(t, STAGES.length, { points: 500, bonus: 1 });
    t = buy(t, SHOP, "engine");
    expect(writeTour(t)).toBe(true);
    expect(readTour()).toEqual(t);
    for (const bad of [
      { ...t, version: 2 },
      { ...t, extra: 1 },
      { ...t, stage: STAGES.length },
      { ...t, points: -1 },
      { ...t, levels: { ...t.levels, engine: SHOP.engine.prices.length + 1 } },
      { ...t, levels: {} },
    ]) expect(parseTour(JSON.stringify(bad))).toBeNull();
    clearTour();
    expect(readTour()).toBeNull();
  });
  it("plays on without storage", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("off"); }, setItem: () => { throw new Error("full"); }, removeItem: () => { throw new Error("off"); } });
    expect(writeSettings(firstSettings("full"))).toBe(false);
    expect(writeTour(begin(1, UPGRADE_IDS))).toBe(false);
    expect(readTour()).toBeNull();
    expect(bestLap("canyon", 1)).toBeNull();
  });
});

describe("hands", () => {
  /** An open hand, fingers along `tilt` from upright. Positive leans to the player's right, which is left in the camera's picture. */
  const hand = (tilt: number, { x = 0.5, y = 0.7, pinch = 1, fist = false } = {}): Dot[] => {
    const up = (along: number, aside: number): Dot => ({ x: x - Math.sin(tilt) * along + Math.cos(tilt) * aside, y: y - Math.cos(tilt) * along - Math.sin(tilt) * aside });
    const dots = Array.from({ length: 21 }, () => up(0, 0));
    dots[9] = up(0.2, 0);
    for (const [tip, aside] of [[8, 0.05], [12, 0], [16, -0.05], [20, -0.1]] as const) {
      dots[tip - 2] = up(0.27, aside);
      dots[tip] = up(fist ? 0.14 : 0.4, aside);
    }
    dots[4] = { x: dots[8]!.x + 0.2 * pinch, y: dots[8]!.y };
    return dots;
  };
  const free = { pinch: false };

  it("steers the way the hand leans, with a still middle", () => {
    expect(readHands([hand(0)], 1, free)!.steer).toBe(0);
    expect(readHands([hand(0.07)], 1, free)!.steer).toBe(0);
    expect(readHands([hand(0.4)], 1, free)!.steer).toBeGreaterThan(0.3);
    expect(readHands([hand(-0.4)], 1, free)!.steer).toBeLessThan(-0.3);
    expect(readHands([hand(1.5)], 1, free)!.steer).toBe(1);
  });
  it("reads two hands as a wheel, in either order", () => {
    // In the picture the player's right hand is on the left. Lower means a turn to the right.
    const pair = [hand(0, { x: 0.2, y: 0.8 }), hand(0, { x: 0.8, y: 0.5 })];
    expect(readHands(pair, 1, free)!.steer).toBeGreaterThan(0.3);
    expect(readHands([...pair].reverse(), 1, free)!.steer).toBeCloseTo(readHands(pair, 1, free)!.steer, 9);
  });
  it("starts a pinch later than it lets one go", () => {
    expect(readHands([hand(0, { pinch: 0.2 })], 1, free)!.pinch).toBe(true);
    expect(readHands([hand(0, { pinch: 0.38 })], 1, free)!.pinch).toBe(false);
    expect(readHands([hand(0, { pinch: 0.38 })], 1, { pinch: true })!.pinch).toBe(true);
    expect(readHands([hand(0, { pinch: 0.6 })], 1, { pinch: true })!.pinch).toBe(false);
  });
  it("tells a fist from a pinch", () => {
    expect(readHands([hand(0, { fist: true, pinch: 0.1 })], 1, free)).toMatchObject({ fist: true, pinch: false });
  });
  it("sees nothing in an empty or broken picture", () => {
    expect(readHands([], 1, free)).toBeNull();
    expect(readHands([[{ x: Number.NaN, y: 0 }]], 1, free)).toBeNull();
  });
  it("cuts the middle out of a stick without a jump at its edge", () => {
    expect([0, 0.12, -0.12, 1, -1, Number.NaN].map((v) => deadZone(v, 0.12))).toEqual([0, 0, 0, 1, -1, 0]);
    expect(deadZone(0.13, 0.12)).toBeLessThan(0.02);
  });
});

describe("small things", () => {
  it("gives no key two uses", () => {
    const codes = Object.values(KEYS).flatMap((k) => k.codes);
    expect(new Set(codes).size).toBe(codes.length);
    expect(new Set(PAD_BUTTONS.map(([i]) => i)).size).toBe(PAD_BUTTONS.length);
  });
  it("writes times and places as people do", () => {
    expect([0, 59.999, 61.5, null].map(clock)).toEqual(["0:00.00", "0:59.99", "1:01.50", "-:--.--"]);
    expect([1, 2, 3, 4, 11, 12, 13, 21].map(ordinal)).toEqual(["st", "nd", "rd", "th", "th", "th", "th", "st"]);
  });
});
