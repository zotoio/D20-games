import { describe, expect, it } from "vitest";
import { GRUDGE } from "../src/content/betrayal.ts";
import { applyFriendlyHit, decayGrudge, freshGrudge } from "../src/game/grudge.ts";

describe("ally friendly-fire grudge", () => {
  it("warns on the first counted hit, threatens on the second, and turns hostile on the third", () => {
    let s = freshGrudge();
    let r = applyFriendlyHit(s, { now: 0, damage: 38, splash: false });
    expect(r.state.stage).toBe("warn");
    expect(r.escalated).toBe(true);
    s = r.state;
    r = applyFriendlyHit(s, { now: 1, damage: 38, splash: false });
    expect(r.state.stage).toBe("threat");
    s = r.state;
    r = applyFriendlyHit(s, { now: 2, damage: 38, splash: false });
    expect(r.state.stage).toBe("hostile");
    expect(r.state.hits).toBeGreaterThanOrEqual(GRUDGE.hostileHits);
    const held = decayGrudge(r.state, 1 / 60);
    expect(held.stage).toBe("hostile");
  });

  it("keeps a fresh warning after a single simulation frame of decay", () => {
    const warned = applyFriendlyHit(freshGrudge(), { now: 0, damage: 38, splash: false }).state;
    expect(decayGrudge(warned, 1 / 60).stage).toBe("warn");
  });

  it("counts a pellet volley as one hit", () => {
    let s = freshGrudge();
    s = applyFriendlyHit(s, { now: 0, damage: 8, splash: false }).state;
    const again = applyFriendlyHit(s, { now: 0.1, damage: 8, splash: false });
    expect(again.ignored).toBe("volley");
    expect(again.state.hits).toBe(1);
    expect(again.state.stage).toBe("warn");
  });

  it("does not treat automatic rifle fire inside the volley window as a heavy betrayal", () => {
    let s = freshGrudge();
    s = applyFriendlyHit(s, { now: 0, damage: 38, splash: false }).state;
    s = applyFriendlyHit(s, { now: 0.1, damage: 38, splash: false }).state;
    const third = applyFriendlyHit(s, { now: 0.2, damage: 38, splash: false });
    expect(third.ignored).toBe("volley");
    expect(third.state.hits).toBe(1);
    expect(third.state.stage).toBe("warn");
  });

  it("treats one 38-damage rifle hit, and a rifle headshot, as a warning", () => {
    expect(GRUDGE.heavyDamage).toBe(120);
    const body = applyFriendlyHit(freshGrudge(), { now: 0, damage: 38, splash: false });
    expect(body.state.stage).toBe("warn");
    const head = applyFriendlyHit(freshGrudge(), { now: 0, damage: 76, splash: false });
    expect(head.state.stage).toBe("warn");
    const tunedHead = applyFriendlyHit(freshGrudge(), { now: 0, damage: 38 * 1.45 * 2, splash: false });
    expect(tunedHead.state.stage).toBe("warn");
  });

  it("turns hostile on a single heavy hit", () => {
    const r = applyFriendlyHit(freshGrudge(), { now: 0, damage: GRUDGE.heavyDamage, splash: false });
    expect(r.state.stage).toBe("hostile");
    const rail = applyFriendlyHit(freshGrudge(), { now: 0, damage: 170, splash: false });
    expect(rail.state.stage).toBe("hostile");
  });

  it("ignores light splash and splash inside the grace window", () => {
    let s = freshGrudge();
    const light = applyFriendlyHit(s, { now: 0, damage: GRUDGE.splashIgnoreBelow, splash: true });
    expect(light.ignored).toBe("splash");
    expect(light.state.hits).toBe(0);
    s = applyFriendlyHit(s, { now: 1, damage: 20, splash: true }).state;
    expect(s.stage).toBe("warn");
    const grace = applyFriendlyHit(s, { now: 1.1, damage: 20, splash: true });
    expect(grace.ignored).toBe("grace");
    expect(grace.state.hits).toBe(1);
  });

  it("decays counted hits over time so spaced accidents cool off", () => {
    let s = applyFriendlyHit(freshGrudge(), { now: 0, damage: 38, splash: false }).state;
    s = applyFriendlyHit(s, { now: 1, damage: 38, splash: false }).state;
    expect(s.stage).toBe("threat");
    s = decayGrudge(s, 20);
    expect(s.hits).toBeLessThan(GRUDGE.threatHits);
    expect(s.stage).not.toBe("hostile");
    const cooled = decayGrudge(s, 40);
    expect(cooled.hits).toBe(0);
    expect(cooled.stage).toBe("calm");
  });

  it("does not decay a hostile betrayal", () => {
    let s = freshGrudge();
    s = applyFriendlyHit(s, { now: 0, damage: 38, splash: false }).state;
    s = applyFriendlyHit(s, { now: 1, damage: 38, splash: false }).state;
    s = applyFriendlyHit(s, { now: 2, damage: 38, splash: false }).state;
    const later = decayGrudge(s, 60);
    expect(later.stage).toBe("hostile");
  });
});
