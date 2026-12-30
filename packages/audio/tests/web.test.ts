import { describe, expect, it, vi } from "vitest";
import { audioWhen, createGameAudioContext, LookaheadScheduler } from "../src/web.ts";

describe("LookaheadScheduler", () => {
  it("fills a window ahead of the audio clock", () => {
    const clock = { currentTime: 1 };
    const ticks: Array<[number, number]> = [];
    const scheduler = new LookaheadScheduler(clock, (now, horizon) => ticks.push([now, horizon]), 0.12, 25);
    scheduler.pump();
    expect(ticks).toEqual([[1, 1.12]]);
    clock.currentTime = 1.05;
    scheduler.pump();
    expect(ticks[1]).toEqual([1.05, 1.17]);
  });

  it("starts and stops its timer", () => {
    vi.useFakeTimers();
    const clock = { currentTime: 0 };
    let pumps = 0;
    const scheduler = new LookaheadScheduler(clock, () => {
      pumps += 1;
    });
    scheduler.start();
    expect(scheduler.running).toBe(true);
    expect(pumps).toBe(1);
    vi.advanceTimersByTime(50);
    expect(pumps).toBeGreaterThanOrEqual(3);
    scheduler.stop();
    expect(scheduler.running).toBe(false);
    vi.useRealTimers();
  });
});

describe("audioWhen", () => {
  it("never schedules in the past", () => {
    expect(audioWhen({ currentTime: 4 }, 0.02)).toBeCloseTo(4.02);
  });
});

describe("createGameAudioContext", () => {
  it("reads AudioContext from window when the test stubs window only", () => {
    const constructed: unknown[] = [];
    class FakeContext {
      constructor(options?: unknown) {
        constructed.push(options);
      }
    }
    const originalWindow = globalThis.window;
    const originalCtor = globalThis.AudioContext;
    Object.defineProperty(globalThis, "AudioContext", { value: undefined, configurable: true });
    Object.defineProperty(globalThis, "window", {
      value: { AudioContext: FakeContext },
      configurable: true,
      writable: true,
    });
    try {
      createGameAudioContext();
      expect(constructed).toEqual([{ latencyHint: "playback" }]);
    } finally {
      Object.defineProperty(globalThis, "AudioContext", { value: originalCtor, configurable: true });
      Object.defineProperty(globalThis, "window", { value: originalWindow, configurable: true, writable: true });
    }
  });
});
