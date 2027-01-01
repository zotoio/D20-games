import { describe, expect, it } from "vitest";
import { BARK_LATENCY_MS, BARK_SEVERITY, BarkArbiter, BarkGate, WITNESS_DELAY_S } from "../src/game/barks.ts";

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

describe("global bark arbiter", () => {
  it("keeps one nearby speaker and gives the betrayer priority over a witness", () => {
    const arbiter = new BarkArbiter();
    expect(arbiter.offer("Halloran", BARK_SEVERITY.turn, 3, 2.1)).toBe("play");
    expect(arbiter.offer("Imre", BARK_SEVERITY.shock, 3.05, 1.8, true)).toBe("drop");
    expect(arbiter.current?.from).toBe("Halloran");
  });

  it("delays a witness about 0.6 s after the main line, then drops a late overlap", () => {
    const arbiter = new BarkArbiter();
    expect(arbiter.offer("Halloran", BARK_SEVERITY.turn, 1, 2.1)).toBe("play");
    arbiter.scheduleWitness("Imre", 1);
    expect(arbiter.takeWitness(1 + 2.1 + WITNESS_DELAY_S - 0.05)).toBeNull();
    expect(arbiter.takeWitness(1 + 2.1 + WITNESS_DELAY_S)).toBe("Imre");
    expect(arbiter.offer("Imre", BARK_SEVERITY.shock, 1 + 2.1 + WITNESS_DELAY_S, 1.6, true)).toBe("play");

    const late = new BarkArbiter();
    expect(late.offer("Halloran", BARK_SEVERITY.turn, 4, 2.1)).toBe("play");
    late.scheduleWitness("Imre", 4);
    expect(late.offer("Halloran", BARK_SEVERITY.hunt, 4 + 2.1 + WITNESS_DELAY_S, 2)).toBe("play");
    expect(late.takeWitness(4 + 2.1 + WITNESS_DELAY_S)).toBeNull();
  });
});
