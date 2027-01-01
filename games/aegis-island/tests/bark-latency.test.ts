import { describe, expect, it } from "vitest";
import { BARK_LATENCY_MS, BARK_SEVERITY, BarkGate } from "../src/game/barks.ts";

describe("ally bark latency and pre-emption", () => {
  it("starts a bark on the same instant as its trigger, inside the 150 ms budget", () => {
    const gate = new BarkGate();
    const triggeredAt = 4.2;
    expect(gate.offer(BARK_SEVERITY.warning, triggeredAt, 2.1)).toBe("play");
    expect(gate.current?.at).toBe(triggeredAt);
    expect(gate.latencyMs(triggeredAt)).toBe(0);
    expect(gate.latencyMs(triggeredAt)).toBeLessThanOrEqual(BARK_LATENCY_MS);
  });

  it("lets a higher-severity bark pre-empt a lower line and drops the stale lower one", () => {
    const gate = new BarkGate();
    expect(gate.offer(BARK_SEVERITY.warning, 1, 2.4)).toBe("play");
    gate.queued.push({ severity: BARK_SEVERITY.pain, at: 1.05, duration: 1.2 });
    expect(gate.offer(BARK_SEVERITY.threat, 1.1, 2.4)).toBe("play");
    expect(gate.current?.severity).toBe(BARK_SEVERITY.threat);
    expect(gate.current?.at).toBe(1.1);
    expect(gate.queued).toEqual([]);
    expect(gate.latencyMs(1.1)).toBeLessThanOrEqual(BARK_LATENCY_MS);
  });

  it("does not let a lower bark interrupt a harder line that is still speaking", () => {
    const gate = new BarkGate();
    expect(gate.offer(BARK_SEVERITY.turn, 2, 2.4)).toBe("play");
    expect(gate.offer(BARK_SEVERITY.shock, 2.2, 1.8)).toBe("drop");
    expect(gate.current?.severity).toBe(BARK_SEVERITY.turn);
  });
});
