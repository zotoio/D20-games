import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { BEAT, CUES, CUTS, FPS, STORY, SURGE, WAKING, beatAt, sectionAt, waking } from "../src/content/intro.ts";
import { VISTA } from "../src/content/title.ts";
import { Game } from "../src/game/game.ts";
import { drift, vistaState } from "../src/game/vista.ts";

describe("the opening film's cue sheet", () => {
  it("has no gaps and every cut on a beat", () => {
    let at = 0;
    for (const c of CUTS) {
      expect(c.at).toBe(at);
      expect(c.at).toBe(beatAt(c.beat));
      expect(c.frames).toBeGreaterThan(0);
      at += c.frames;
    }
    expect(CUES.black).toBe(at);
  });

  it("cuts on whole frames at 30 a second too", () => {
    for (const c of CUTS) expect(c.at % 2, c.id).toBe(0);
    for (const c of Object.values(CUES)) expect(c % 2).toBe(0);
  });

  it("starts every part on a bar", () => {
    for (const { section } of STORY) expect(sectionAt(section) % (BEAT * 4), section).toBe(0);
  });

  it("gathers speed through the surge and fills it exactly", () => {
    expect(SURGE.every((n, i) => i === 0 || n <= SURGE[i - 1]!)).toBe(true);
    const beats = STORY.at(-1)!.shots.reduce((n, s) => n + s.beats, 0);
    expect(beats).toBe(SURGE.length);
  });

  it("names every shot once and stays under a minute and a half", () => {
    expect(new Set(CUTS.map((c) => c.id)).size).toBe(CUTS.length);
    expect(CUES.end / FPS).toBeLessThan(90);
    expect([CUES.fade, CUES.black, CUES.title, CUES.eyes, CUES.end]).toEqual([...Object.values(CUES)].sort((a, b) => a - b));
  });

  it("opens the eyes smoothly, all the way, and before the music ends", () => {
    expect(waking(-1)).toEqual({ open: 0, blur: 1, menu: 0, done: false });
    let was = waking(0);
    for (let t = 0; t < 6; t += 1 / 60) {
      const now = waking(t);
      for (const k of ["open", "blur", "menu"] as const) {
        expect(now[k]).toBeGreaterThanOrEqual(0);
        expect(now[k]).toBeLessThanOrEqual(1);
        expect(Math.abs(now[k] - was[k])).toBeLessThan(0.05);
      }
      was = now;
    }
    expect(was).toEqual({ open: 1, blur: 0, menu: 1, done: true });
    expect(WAKING.blur.at(-1)![0]).toBeLessThan((CUES.end - CUES.eyes) / FPS);
  });
});

describe("the view from the title page", () => {
  it("goes round the world with the light where it was", () => {
    const g = new Game(vistaState(1977));
    const { radius } = g.place.planet!;
    const light = () => {
      const s = g.place.sun(g.state.time);
      return g.ship.pos.clone().normalize().dot(new Vector3(s.x, s.y, s.z));
    };
    drift(g, 0, { x: 0, y: 0 });
    const from = g.ship.pos.clone();
    const lit = light();
    for (let i = 0; i < 3600; i++) drift(g, 1 / 60, { x: 0, y: 0 });
    expect(g.ship.pos.distanceTo(from)).toBeGreaterThan(radius * 0.1);
    expect(light()).toBeCloseTo(lit, 5);
    expect(g.ship.pos.length()).toBeCloseTo(radius * (1 + VISTA.height), 0);
  });

  it("keeps the world in the window, to the right of the menu", () => {
    const g = new Game(vistaState(5));
    drift(g, 1, { x: 0, y: 0 });
    const world = g.ship.pos.clone().negate().normalize().applyQuaternion(g.ship.quat.clone().invert());
    expect(world.z).toBeLessThan(-0.8);
    expect(world.x).toBeGreaterThan(0.2);
  });
});
