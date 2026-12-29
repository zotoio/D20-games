import { describe, expect, it } from "vitest";
import { AUDIO_EPSILON, AudioClock, clampAudioTime } from "../src/audio/schedule.ts";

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
