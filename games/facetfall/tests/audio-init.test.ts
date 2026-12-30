import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FacetfallScore } from "../src/audio/score.ts";

class FakeParam {
  value = 0;
  setValueAtTime(value: number): this {
    this.value = value;
    return this;
  }
  linearRampToValueAtTime(): this {
    return this;
  }
  exponentialRampToValueAtTime(): this {
    return this;
  }
  cancelScheduledValues(): this {
    return this;
  }
}

class FakeNode {
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  readonly detune = new FakeParam();
  readonly Q = new FakeParam();
  readonly pan = new FakeParam();
  readonly threshold = new FakeParam();
  readonly knee = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  readonly release = new FakeParam();
  readonly delayTime = new FakeParam();
  type = "";
  buffer: unknown = null;
  stream = {} as MediaStream;
  constructor(readonly context: FakeContext) {}
  connect<T extends FakeNode>(dest: T): T {
    if (dest.context !== this.context) {
      throw Object.assign(new Error("Nodes belong to different AudioContexts"), { name: "InvalidAccessError" });
    }
    return dest;
  }
  start(): void {}
  stop(): void {}
}

class FakeContext {
  static instances: FakeContext[] = [];
  state: "suspended" | "running" = "suspended";
  currentTime = 0;
  sampleRate = 48000;
  resumeCalls = 0;
  failNextGain = false;
  readonly destination: FakeNode;

  constructor() {
    this.destination = new FakeNode(this);
    FakeContext.instances.push(this);
  }
  resume(): Promise<void> {
    this.resumeCalls++;
    this.state = "running";
    return Promise.resolve();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
  createGain(): FakeNode {
    if (this.failNextGain) {
      this.failNextGain = false;
      throw new Error("audio device busy");
    }
    return new FakeNode(this);
  }
  createDynamicsCompressor(): FakeNode {
    return new FakeNode(this);
  }
  createDelay(): FakeNode {
    return new FakeNode(this);
  }
  createBiquadFilter(): FakeNode {
    return new FakeNode(this);
  }
  createOscillator(): FakeNode {
    return new FakeNode(this);
  }
  createBufferSource(): FakeNode {
    return new FakeNode(this);
  }
  createStereoPanner(): FakeNode {
    return new FakeNode(this);
  }
  createMediaStreamDestination(): FakeNode {
    return new FakeNode(this);
  }
  createBuffer(_channels: number, length: number, sampleRate: number) {
    return { length, sampleRate, getChannelData: () => new Float32Array(length) };
  }
}

describe("audio initialisation", () => {
  let score: FacetfallScore | null = null;

  beforeEach(() => {
    FakeContext.instances = [];
    vi.stubGlobal("window", { AudioContext: FakeContext });
  });

  afterEach(() => {
    score?.dispose();
    score = null;
    vi.unstubAllGlobals();
  });

  it("captures and plays before the first gesture without breaking the first unlock", async () => {
    score = new FacetfallScore();
    score.captureStream();
    score.play("clear", "dawn");
    await score.unlock();
    expect(score.unlocked).toBe(true);
    expect(FakeContext.instances).toHaveLength(1);
  });

  it("is idempotent: repeated and concurrent unlocks share one context", async () => {
    score = new FacetfallScore();
    await Promise.all([score.unlock(), score.unlock()]);
    await score.unlock();
    expect(FakeContext.instances).toHaveLength(1);
    expect(score.unlocked).toBe(true);
    expect(FakeContext.instances[0]!.resumeCalls).toBeGreaterThanOrEqual(1);
  });

  it("retries a failed init on the next gesture using the same context", async () => {
    score = new FacetfallScore();
    score.captureStream();
    FakeContext.instances[0]!.failNextGain = true;

    await expect(score.unlock()).resolves.toBeUndefined();
    expect(score.unlocked).toBe(false);

    await expect(score.unlock()).resolves.toBeUndefined();
    expect(score.unlocked).toBe(true);
    expect(FakeContext.instances).toHaveLength(1);
  });
});
