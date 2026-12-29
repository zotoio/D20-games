import { describe, expect, it } from "vitest";
import {
  defineMechanic,
  deviceLabel,
  GuidanceDirector,
  inferInitialDevice,
  InputDeviceDetector,
  isCodexToggleKey,
  resolveGlyph,
  storageKeyFor,
  type StorageLike,
} from "../src/index.ts";

class MemoryStorage implements StorageLike {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

interface DemoCtx {
  moved: boolean;
  brushed: boolean;
  fed: boolean;
  brushUnlocked: boolean;
  swapped: boolean;
}

const makeCtx = (overrides: Partial<DemoCtx> = {}): DemoCtx => ({
  moved: false,
  brushed: false,
  fed: false,
  brushUnlocked: false,
  swapped: false,
  ...overrides,
});

function createDemoMechanics() {
  return [
    defineMechanic<DemoCtx>({
      id: "move",
      title: "Move Around",
      verb: "Move",
      pictogram: "walk",
      controls: { keyboard: "WASD", touch: "Left Stick", gamepad: "LS" },
      steps: [
        {
          glyph: { keyboard: "WASD", touch: "Left Stick", gamepad: "LS" },
          line: "Take a step forward.",
          completeWhen: (ctx) => ctx.moved,
        },
        {
          glyph: { keyboard: "B", touch: "BRUSH", gamepad: "X" },
          line: "Brush a cow.",
          completeOnEvent: "brush",
        },
      ],
    }),
    defineMechanic<DemoCtx>({
      id: "swap",
      title: "Swap Brushes",
      verb: "Swap",
      pictogram: "swap",
      stageTag: "Stage 1+",
      lockedHint: "Unlocks after brushing your first cow.",
      unlockedWhen: (ctx) => ctx.brushUnlocked,
      steps: [
        {
          glyph: { keyboard: "1/2/3", touch: "Tap Slot", gamepad: "D-Pad" },
          line: "Try another brush.",
          completeWhen: (ctx) => ctx.swapped,
        },
      ],
    }),
  ];
}

describe("defineMechanic", () => {
  it("freezes definitions and rejects invalid inputs", () => {
    const def = defineMechanic<DemoCtx>({
      id: " sample ",
      title: " Sample ",
      verb: " Try ",
      steps: [{ glyph: "E", line: "Press E" }],
    });
    expect(def.id).toBe("sample");
    expect(def.title).toBe("Sample");
    expect(Object.isFrozen(def)).toBe(true);
    expect(Object.isFrozen(def.steps)).toBe(true);

    expect(() => defineMechanic({ id: "", title: "T", verb: "V", steps: [{ glyph: "E", line: "L" }] })).toThrow();
    expect(() => defineMechanic({ id: "x", title: "T", verb: "V", steps: [] })).toThrow();
  });
});

describe("GuidanceDirector state machine & persistence", () => {
  it("transitions locked -> unlocked -> active -> step -> mastered and queues sequential guides", () => {
    const storage = new MemoryStorage();
    const events: string[] = [];
    const director = new GuidanceDirector<DemoCtx>({
      gameId: "test-game",
      storage,
      mechanics: createDemoMechanics(),
      onChange: (c) => events.push(`${c.reason}:${c.mechanic?.id ?? ""}`),
    });

    const ctx = makeCtx();
    director.update(ctx, 0.1);

    expect(director.getStatus("move")).toBe("active");
    expect(director.getStatus("swap")).toBe("locked");
    expect(director.getActiveGuide()?.stepIndex).toBe(0);

    // Unlock swap while move is still active -> queued, not interrupting
    ctx.brushUnlocked = true;
    director.update(ctx, 0.1);
    expect(director.getStatus("swap")).toBe("unlocked");
    expect(director.getActiveGuide()?.mechanic.id).toBe("move");

    // Advance step 0 -> step 1 via real ctx action
    ctx.moved = true;
    director.update(ctx, 0.1);
    expect(director.getActiveGuide()?.mechanic.id).toBe("move");
    expect(director.getActiveGuide()?.stepIndex).toBe(1);

    // Master move via event -> automatically promotes queued swap
    director.notify({ type: "brush" }, ctx);
    expect(director.getStatus("move")).toBe("mastered");
    expect(director.getActiveGuide()?.mechanic.id).toBe("swap");
    expect(director.getStatus("swap")).toBe("active");

    // Master swap
    ctx.swapped = true;
    director.update(ctx, 0.1);
    expect(director.getStatus("swap")).toBe("mastered");
    expect(director.getActiveGuide()).toBeNull();
    expect(events).toContain("master:move");
    expect(events).toContain("master:swap");

    // Persisted in localStorage per gameId
    const raw = storage.getItem(storageKeyFor("test-game"));
    expect(raw).not.toBeNull();
    const reloaded = new GuidanceDirector<DemoCtx>({
      gameId: "test-game",
      storage,
      mechanics: createDemoMechanics(),
    });
    expect(reloaded.getStatus("move")).toBe("mastered");
    expect(reloaded.getStatus("swap")).toBe("mastered");
    // Re-running update doesn't re-trigger mastered tutorials
    reloaded.update(makeCtx({ brushUnlocked: true }), 1);
    expect(reloaded.getActiveGuide()).toBeNull();
  });

  it("isolates storage per gameId and gracefully resets corrupt JSON", () => {
    const storage = new MemoryStorage();
    storage.setItem(storageKeyFor("corrupt-game"), "{bad-json!!");
    const director = new GuidanceDirector<DemoCtx>({
      gameId: "corrupt-game",
      storage,
      mechanics: createDemoMechanics(),
    });
    expect(director.getStatus("move")).toBe("locked");
    director.update(makeCtx(), 0.1);
    expect(director.getStatus("move")).toBe("active");
  });

  it("supports skip and replay without losing replayability", () => {
    const storage = new MemoryStorage();
    const director = new GuidanceDirector<DemoCtx>({
      gameId: "skip-game",
      storage,
      mechanics: createDemoMechanics(),
    });
    director.update(makeCtx({ brushUnlocked: true }), 0.1);
    expect(director.getActiveGuide()?.mechanic.id).toBe("move");

    expect(director.skip()).toBe(true);
    expect(director.getStatus("move")).toBe("skipped");
    // Queued mechanic promotes after skip
    expect(director.getActiveGuide()?.mechanic.id).toBe("swap");

    // Replay mastered/skipped mechanic directly
    expect(director.replay("move")).toBe(true);
    expect(director.getActiveGuide()?.mechanic.id).toBe("move");
    expect(director.getActiveGuide()?.isReplay).toBe(true);
    expect(director.getProgress("move").showCount).toBe(2);
  });

  it("re-offers show-how gently on repeated failures and idle struggle", () => {
    const storage = new MemoryStorage();
    const director = new GuidanceDirector<DemoCtx>({
      gameId: "struggle-game",
      storage,
      mechanics: createDemoMechanics(),
      struggleFailureThreshold: 3,
      struggleIdleSeconds: 5,
      struggleCooldownSeconds: 10,
    });

    const ctx = makeCtx();
    director.update(ctx, 0.1);
    expect(director.getStruggleOffer()).toBeNull();

    // 2 failures -> no offer yet; 3rd failure -> gentle offer
    director.recordFailure("move");
    director.recordFailure("move");
    expect(director.getStruggleOffer()).toBeNull();
    director.recordFailure("move");
    expect(director.getStruggleOffer()?.mechanic.id).toBe("move");
    expect(director.getStruggleOffer()?.reason).toBe("failure");

    // Dismiss offer -> respects cooldown
    director.dismissStruggleOffer();
    expect(director.getStruggleOffer()).toBeNull();
    director.update(ctx, 6);
    expect(director.getStruggleOffer()).toBeNull();

    // After cooldown elapsed, idle triggers re-offer
    director.update(ctx, 6);
    expect(director.getStruggleOffer()?.reason).toBe("idle");

    // Accepting re-offer replays cleanly
    expect(director.acceptStruggleOffer()).toBe(true);
    expect(director.getStruggleOffer()).toBeNull();
    expect(director.getActiveGuide()?.isReplay).toBe(true);
  });

  it("persists text scale and hints preferences", () => {
    const storage = new MemoryStorage();
    const director = new GuidanceDirector<DemoCtx>({
      gameId: "prefs-game",
      storage,
      mechanics: createDemoMechanics(),
    });
    director.setTextScale("lg");
    director.setHintsEnabled(false);

    const reloaded = new GuidanceDirector<DemoCtx>({
      gameId: "prefs-game",
      storage,
      mechanics: createDemoMechanics(),
    });
    expect(reloaded.textScale).toBe("lg");
    expect(reloaded.hintsEnabled).toBe(false);
    // When hints disabled, auto-trigger does not fire even when unlocked
    reloaded.update(makeCtx(), 0.1);
    expect(reloaded.getStatus("move")).toBe("unlocked");
    expect(reloaded.getActiveGuide()).toBeNull();
  });
});

describe("Input device detection & glyphs", () => {
  it("infers devices and resolves matching glyphs", () => {
    expect(inferInitialDevice({ hasGamepad: true, coarsePointer: true, maxTouchPoints: 5 })).toBe("gamepad");
    expect(inferInitialDevice({ coarsePointer: true, maxTouchPoints: 5 })).toBe("touch");
    expect(inferInitialDevice({ coarsePointer: false, maxTouchPoints: 0 })).toBe("keyboard");

    const glyphs = { keyboard: "B / Click", touch: "Tap BRUSH", gamepad: "X" };
    expect(resolveGlyph(glyphs, "keyboard")).toBe("B / Click");
    expect(resolveGlyph(glyphs, "touch")).toBe("Tap BRUSH");
    expect(resolveGlyph(glyphs, "gamepad")).toBe("X");
    expect(deviceLabel("gamepad")).toBe("Gamepad");

    const detector = new InputDeviceDetector("keyboard");
    const seen: string[] = [];
    detector.subscribe((d) => seen.push(d));
    detector.setDevice("touch");
    detector.setDevice("touch");
    detector.setDevice("gamepad");
    expect(seen).toEqual(["touch", "gamepad"]);
    detector.dispose();
  });

  it("recognizes H, ?, and F1 as Help Codex toggle keys", () => {
    expect(isCodexToggleKey({ code: "KeyH", key: "h", metaKey: false, ctrlKey: false, altKey: false })).toBe(true);
    expect(isCodexToggleKey({ code: "Slash", key: "?", metaKey: false, ctrlKey: false, altKey: false })).toBe(true);
    expect(isCodexToggleKey({ code: "Slash", key: "/", shiftKey: true, metaKey: false, ctrlKey: false, altKey: false })).toBe(true);
    expect(isCodexToggleKey({ code: "F1", key: "F1", metaKey: false, ctrlKey: false, altKey: false })).toBe(true);
    expect(isCodexToggleKey({ code: "KeyH", key: "h", metaKey: true, ctrlKey: false, altKey: false })).toBe(false);
    expect(isCodexToggleKey({ code: "KeyB", key: "b", metaKey: false, ctrlKey: false, altKey: false })).toBe(false);
  });
});

describe("Codex locked vs unlocked entries", () => {
  it("reports locked silhouettes separately from unlocked entries with live device controls", () => {
    const storage = new MemoryStorage();
    const detector = new InputDeviceDetector("touch");
    const director = new GuidanceDirector<DemoCtx>({
      gameId: "codex-game",
      storage,
      deviceDetector: detector,
      mechanics: createDemoMechanics(),
    });
    director.update(makeCtx(), 0.1);

    const entries = director.getCodexEntries();
    expect(entries).toHaveLength(2);
    expect(entries[0]?.progress.unlocked).toBe(true);
    expect(entries[0]?.controlsLabel).toBe("Left Stick");
    expect(entries[1]?.progress.unlocked).toBe(false);
    expect(entries[1]?.status).toBe("locked");

    detector.setDevice("gamepad");
    const updated = director.getCodexEntries();
    expect(updated[0]?.controlsLabel).toBe("LS");
  });
});
