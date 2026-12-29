import { describe, expect, it } from "vitest";
import { AUDIO_EPSILON, AudioClock, clampAudioTime } from "../src/audio/schedule.ts";
import {
  computeTempoBpm,
  isBarBoundary,
  resolveLayers,
  sfxToMusicDb,
  STINGER_DURATION_SEC,
  TECHNO_BPM_MAX,
  TECHNO_BPM_MIN,
} from "../src/audio/techno.ts";

describe("audio start-time clamp", () => {
  it("advances back-to-back triggers that land in the same frame", () => {
    const now = 4.2;
    const first = clampAudioTime(Number.NEGATIVE_INFINITY, now, now);
    const second = clampAudioTime(first, now, now);
    const third = clampAudioTime(second, now - 0.01, now);
    expect(first).toBe(now);
    expect(second).toBeCloseTo(now + AUDIO_EPSILON, 6);
    expect(third).toBeGreaterThan(second);
    expect(second).toBeGreaterThan(first);
  });

  it("keeps each instrument strictly increasing across same-frame retriggers", () => {
    const clock = new AudioClock();
    const lead = {};
    const glass = {};
    const now = 1.5;
    const times = [
      clock.schedule(lead, now, now),
      clock.schedule(lead, now, now),
      clock.schedule(lead, now, now),
      clock.schedule(glass, now, now),
      clock.schedule(glass, now, now),
    ];
    expect(times[1]).toBeGreaterThan(times[0]!);
    expect(times[2]).toBeGreaterThan(times[1]!);
    expect(times[4]).toBeGreaterThan(times[3]!);
    expect(times[3]).toBe(now);
  });
});

describe("adaptive techno engine", () => {
  it("scales tempo cleanly between 124 and 136 BPM with drive", () => {
    const calm = computeTempoBpm({ activeFaces: 1, pressure: 0, focus: "dawn", intensity: 0, chapter: 1, lines: 0, speed: 1 });
    const mid = computeTempoBpm({ activeFaces: 3, pressure: 0.45, focus: "tide", intensity: 0.5, chapter: 3, lines: 10, speed: 1.8 });
    const peak = computeTempoBpm({ activeFaces: 6, pressure: 1, focus: "void", intensity: 1, chapter: 6, lines: 30, speed: 3.5 });
    expect(calm).toBe(TECHNO_BPM_MIN);
    expect(mid).toBeGreaterThan(calm);
    expect(mid).toBeLessThan(peak);
    expect(peak).toBe(TECHNO_BPM_MAX);
  });

  it("commits layer transitions only on bar boundaries", () => {
    expect(isBarBoundary(0)).toBe(true);
    expect(isBarBoundary(16)).toBe(true);
    expect(isBarBoundary(32)).toBe(true);
    for (const s of [1, 3, 4, 7, 8, 12, 15, 17]) {
      expect(isBarBoundary(s)).toBe(false);
    }
  });

  it("progressively unlocks hats, bass, stabs, and acid lead", () => {
    const bar0 = resolveLayers({ activeFaces: 1, pressure: 0, focus: "dawn", intensity: 0, chapter: 1, lines: 0, barIndex: 0 });
    expect(bar0).toEqual({ padAndKick: true, hats: false, bass: false, stabs: false, acid: false });

    const bar1 = resolveLayers({ activeFaces: 1, pressure: 0, focus: "dawn", intensity: 0, chapter: 1, lines: 0, barIndex: 1 });
    expect(bar1.hats).toBe(true);
    expect(bar1.bass).toBe(false);

    const ch2 = resolveLayers({ activeFaces: 2, pressure: 0.2, focus: "tide", intensity: 0.25, chapter: 2, lines: 4, barIndex: 2 });
    expect(ch2.hats).toBe(true);
    expect(ch2.bass).toBe(true);

    const ch3 = resolveLayers({ activeFaces: 3, pressure: 0.55, focus: "ember", intensity: 0.5, chapter: 3, lines: 8, barIndex: 4 });
    expect(ch3.stabs).toBe(true);

    const peak = resolveLayers({ activeFaces: 5, pressure: 0.85, focus: "dusk", intensity: 0.9, chapter: 5, lines: 18, barIndex: 8 });
    expect(peak).toEqual({ padAndKick: true, hats: true, bass: true, stabs: true, acid: true });
  });

  it("mixes SFX ~6 dB under music and keeps game-over stinger under 1.5 s", () => {
    expect(sfxToMusicDb()).toBeCloseTo(-6.02, 1);
    expect(STINGER_DURATION_SEC).toBeGreaterThan(0.5);
    expect(STINGER_DURATION_SEC).toBeLessThan(1.5);
  });
});
