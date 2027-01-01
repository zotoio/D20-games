import { describe, expect, it } from "vitest";
import { ACTIONS } from "../src/content/keys.ts";
import { SETTING_IDS, TABS, defOf, type Settings } from "../src/content/settings/index.ts";
import { PRESETS } from "../src/content/settings/presets.ts";
import { applyPreset, bindKey, defaultSettings, effective, matchPreset, mergeSettings, parseSettings, resetTab } from "../src/game/settings.ts";

const values = (s: Settings) => s as unknown as Record<string, unknown>;

describe("settings", () => {
  it("has a valid default and a label for every entry, on every page", () => {
    const d = defaultSettings();
    expect(SETTING_IDS.length).toBeGreaterThan(150);
    for (const id of SETTING_IDS) {
      const def = defOf(id);
      expect(def.label.length, id).toBeGreaterThan(1);
      if (def.kind === "range") {
        expect(def.def, id).toBeGreaterThanOrEqual(def.min);
        expect(def.def, id).toBeLessThanOrEqual(def.max);
        const steps = (def.def - def.min) / def.step;
        expect(Math.abs(steps - Math.round(steps)), `${id} default sits on a step`).toBeLessThan(1e-6);
        expect(def.show(def.def), id).toBeTruthy();
      } else if (def.kind === "choice") expect(def.options.map((o) => o[0]), id).toContain(def.def);
    }
    for (const [tab] of TABS) if (tab !== "keys") expect(SETTING_IDS.filter((id) => defOf(id).tab === tab).length, tab).toBeGreaterThan(5);
    expect(mergeSettings(JSON.parse(JSON.stringify(d)))).toEqual({ settings: d, kept: SETTING_IDS.length + ACTIONS.length });
  });

  it("keeps good values and drops bad ones one at a time", () => {
    const { settings } = mergeSettings({ fov: 90, master: 7, weather: "hail", quality: "high", shadows: "yes", dayLength: Number.NaN, junk: 1, __proto__: { godMode: true } });
    const d = defaultSettings();
    expect(settings).toEqual({ ...d, fov: 90, quality: "high" });
    for (const bad of [null, [], "x", 4]) expect(mergeSettings(bad)).toEqual({ settings: d, kept: 0 });
  });

  it("carries over settings from the first release", () => {
    const { settings } = mergeSettings({ quality: "low", renderScale: 0.8, shadows: false, sensitivity: 1.5, fov: 95, master: 0.5, sfx: 0.4, music: 0, shake: false });
    expect(settings).toMatchObject({ quality: "low", renderScale: 0.8, shadows: false, sensitivity: 1.5, fov: 95, music: 0, cameraShake: 0, headBob: 0 });
  });

  it("refuses files that are too large, broken or unrelated", () => {
    expect(parseSettings("x".repeat(40_000)).ok).toBe(false);
    expect(parseSettings("{nope").ok).toBe(false);
    expect(parseSettings('{"hello":1}').ok).toBe(false);
    expect(parseSettings('{"fov":100}')).toMatchObject({ ok: true, kept: 1 });
  });

  it("moves a key instead of binding it twice, and always leaves a way to pause", () => {
    const a = bindKey(defaultSettings(), "jump", 0, "KeyE");
    expect(a.lost).toBe("interact");
    expect(a.settings.keys.jump[0]).toBe("KeyE");
    expect(a.settings.keys.interact).not.toContain("KeyE");
    let s = bindKey(defaultSettings(), "map", 0, "Escape").settings;
    s = bindKey(s, "pause", 1, null).settings;
    expect(s.keys.pause.some(Boolean)).toBe(true);
    const keys = { ...defaultSettings().keys, jump: ["KeyW", null], map: ["F5", null], lights: ["javascript:alert(1)", null] };
    const m = mergeSettings({ keys }).settings.keys;
    const used = ACTIONS.flatMap((k) => m[k].filter(Boolean));
    expect(new Set(used).size).toBe(used.length);
    expect(m.map[0]).toBe("KeyM");
    expect(m.lights[0]).toBe("KeyL");
  });

  it("applies presets within range and recognises them", () => {
    for (const p of PRESETS) {
      const s = applyPreset(defaultSettings(), p);
      expect(matchPreset(s, p.tab), p.id).toBe(p.id);
      expect(mergeSettings(s).settings, p.id).toEqual(s);
      for (const id of SETTING_IDS) if (defOf(id).tab !== p.tab) expect(values(s)[id]).toBe(defOf(id).def);
      expect(resetTab(s, p.tab)).toEqual(defaultSettings());
    }
  });

  it("turns gore on by default and keeps a saved off value", () => {
    expect(defaultSettings().gore).toBe(true);
    expect(mergeSettings({ gore: false }).settings.gore).toBe(false);
  });

  it("holds difficulty and weather at their defaults in a shared room only", () => {
    const mine: Settings = { ...defaultSettings(), godMode: true, weather: "storm", slowMotion: 0.5, fov: 100, creatures: 2 };
    expect(effective(mine, false)).toBe(mine);
    expect(effective(mine, true)).toMatchObject({ godMode: false, weather: "dynamic", slowMotion: 1, fov: 100, creatures: 2 });
  });
});
