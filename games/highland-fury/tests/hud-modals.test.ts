import { afterEach, describe, expect, it, vi } from "vitest";
import { LookControls } from "../src/app/look.ts";
import { HighlandFurySim } from "../src/game/sim.ts";
import {
  HighlandHud,
  type HudCallbacks,
  type HudState,
  resolveEscapeAction,
  resolveOverlayDismissAction,
} from "../src/ui/hud.ts";

/** Minimal in-memory DOM shim so HighlandHud runs cleanly in Node without extra deps. */
class FakeElement {
  tagName: string;
  className = "";
  hidden = false;
  disabled = false;
  type = "";
  src = "";
  controls = false;
  playsInline = false;
  autoplay = false;
  style: Record<string, string> = {};
  children: FakeElement[] = [];
  parentNode: FakeElement | null = null;
  attributes = new Map<string, string>();
  listeners = new Map<string, Array<(ev: Record<string, unknown>) => void>>();
  paused = false;
  loaded = false;
  private _text = "";

  readonly classList = {
    toggle: (cls: string, force?: boolean) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      const next = force ?? !set.has(cls);
      if (next) set.add(cls);
      else set.delete(cls);
      this.className = [...set].join(" ");
      return next;
    },
    contains: (cls: string) => this.className.split(/\s+/).filter(Boolean).includes(cls),
  };

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  get textContent(): string {
    if (this.children.length === 0) return this._text;
    return this._text + this.children.map((c) => c.textContent).join("");
  }

  set textContent(v: string) {
    this._text = v;
    this.children = [];
  }

  append(...nodes: Array<FakeElement | { nodeType: number; textContent: string }>): void {
    for (const n of nodes) {
      if (n instanceof FakeElement) {
        n.parentNode = this;
        this.children.push(n);
      } else {
        const txt = new FakeElement("#text");
        txt._text = n.textContent;
        this.children.push(txt);
      }
    }
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === "src") this.src = "";
  }

  addEventListener(type: string, fn: (ev: Record<string, unknown>) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  dispatch(type: string, extra: Record<string, unknown> = {}): void {
    const event = {
      type,
      target: this,
      stopPropagation: () => {},
      preventDefault: () => {},
      ...extra,
    };
    for (const fn of this.listeners.get(type) ?? []) {
      fn(event);
    }
  }

  pause(): void {
    this.paused = true;
  }

  load(): void {
    this.loaded = true;
  }

  querySelectorAll(selector: string): FakeElement[] {
    const out: FakeElement[] = [];
    const visit = (node: FakeElement) => {
      for (const child of node.children) {
        if (matches(child, selector)) out.push(child);
        visit(child);
      }
    };
    visit(this);
    return out;
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

function matches(el: FakeElement, selector: string): boolean {
  if (selector.startsWith(".")) {
    return el.classList.contains(selector.slice(1));
  }
  return el.tagName.toLowerCase() === selector.toLowerCase();
}

const origDocument = globalThis.document;

function installFakeDocument(): void {
  (globalThis as unknown as { document: unknown }).document = {
    createElement: (tag: string) => new FakeElement(tag),
    createTextNode: (text: string) => ({ nodeType: 3, textContent: text }),
  };
}

function makeCallbacks() {
  return {
    onPlay: vi.fn(),
    onSelectStage: vi.fn(),
    onUnlockAllStages: vi.fn(),
    onSkipIntro: vi.fn(),
    onRestart: vi.fn(),
    onReturnTitle: vi.fn(),
    onResume: vi.fn(),
    onToggleMute: vi.fn(),
    onToggleReducedMotion: vi.fn(),
    onSetLookSensitivity: vi.fn(),
    onToggleLineage: vi.fn(),
    onCloseLineage: vi.fn(),
    onSetIntroVideo: vi.fn(),
    onDismissOverlay: vi.fn(),
    onDismissChapterBanner: vi.fn(),
    onDismissToast: vi.fn(),
    onSelectBrush: vi.fn(),
    onTriggerMooShockwave: vi.fn(),
    onSetQuality: vi.fn(),
    onSetBloodWasm: vi.fn(),
  } satisfies HudCallbacks;
}

function makeState(sim: HighlandFurySim, overrides: Partial<HudState> = {}): HudState {
  return {
    screen: "title",
    sim,
    selectedStageId: "croft_dawn",
    unlockedStageIndex: 4,
    clearedStages: ["croft_dawn"],
    endlessBestWave: 3,
    hallOfFame: [
      {
        stageId: "croft_dawn",
        stageName: "Croft Dawn",
        fairValue: 520,
        score: 1200,
        wave: 1,
        mutations: ["Static"],
        cowCount: 5,
        date: "2026-12-29",
      },
    ],
    muted: false,
    reducedMotion: false,
    lookSensitivity: 1,
    showLineage: false,
    watchingIntroVideo: false,
    chapterBannerDismissed: false,
    touchMode: true,
    pointerLocked: false,
    bestFairValue: 520,
    bestScore: 1200,
    toastText: "",
    introVideoUrl: "../media/intro.mp4",
    qualityOverride: "auto",
    bloodWasm: false,
    ...overrides,
  };
}

afterEach(() => {
  (globalThis as unknown as { document: unknown }).document = origDocument;
});

describe("modal dismissal resolvers", () => {
  it("prioritizes intro film and lineage panel before pausing on Escape", () => {
    expect(resolveEscapeAction({ screen: "title", watchingIntroVideo: true, showLineage: false })).toBe(
      "closeIntroVideo",
    );
    expect(resolveEscapeAction({ screen: "title", watchingIntroVideo: false, showLineage: false })).toBe("play");
    expect(resolveEscapeAction({ screen: "play", watchingIntroVideo: false, showLineage: true })).toBe("closeLineage");
    expect(resolveEscapeAction({ screen: "paused", watchingIntroVideo: false, showLineage: true })).toBe(
      "closeLineage",
    );
    expect(resolveEscapeAction({ screen: "play", watchingIntroVideo: false, showLineage: false })).toBe("pause");
    expect(resolveEscapeAction({ screen: "paused", watchingIntroVideo: false, showLineage: false })).toBe("resume");
    expect(resolveEscapeAction({ screen: "over", watchingIntroVideo: false, showLineage: false })).toBe("returnTitle");
  });

  it("maps close button and backdrop taps consistently for every modal", () => {
    expect(resolveOverlayDismissAction({ screen: "title", watchingIntroVideo: true, showLineage: false })).toBe(
      "closeIntroVideo",
    );
    expect(resolveOverlayDismissAction({ screen: "title", watchingIntroVideo: false, showLineage: false })).toBe(
      "play",
    );
    expect(resolveOverlayDismissAction({ screen: "paused", watchingIntroVideo: false, showLineage: false })).toBe(
      "resume",
    );
    expect(resolveOverlayDismissAction({ screen: "over", watchingIntroVideo: false, showLineage: false })).toBe(
      "returnTitle",
    );
    expect(resolveOverlayDismissAction({ screen: "play", watchingIntroVideo: false, showLineage: false })).toBe("none");
  });
});

describe("HighlandHud modal & overlay dismissal regressions", () => {
  it("title modal exposes close button, backdrop dismiss (with drag guard), primary play, and intro film trigger", () => {
    installFakeDocument();
    const root = new FakeElement("div");
    const cb = makeCallbacks();
    const hud = new HighlandHud(root as unknown as HTMLElement, cb);
    const sim = new HighlandFurySim(1977);

    hud.update(makeState(sim, { screen: "title" }));
    const overlay = root.querySelector(".overlay")!;
    const card = root.querySelector(".card")!;
    expect(overlay.hidden).toBe(false);
    expect(card.getAttribute("role")).toBe("dialog");
    expect(card.getAttribute("aria-modal")).toBe("true");
    expect(root.classList.contains("is-touch")).toBe(true);

    // Close button calls onDismissOverlay
    root.querySelector(".modal-close-btn")!.dispatch("click");
    expect(cb.onDismissOverlay).toHaveBeenCalledTimes(1);

    // Drag starting inside card and ending on backdrop must NOT dismiss
    overlay.dispatch("pointerdown", { target: card });
    overlay.dispatch("click", { target: overlay });
    expect(cb.onDismissOverlay).toHaveBeenCalledTimes(1);

    // Clean tap directly on backdrop DOES dismiss
    overlay.dispatch("pointerdown", { target: overlay });
    overlay.dispatch("click", { target: overlay });
    expect(cb.onDismissOverlay).toHaveBeenCalledTimes(2);

    // Primary Play button starts selected stage
    root.querySelector(".btn-primary")!.dispatch("click");
    expect(cb.onPlay).toHaveBeenCalledWith("croft_dawn");

    // Intro Film button toggles intro film state via callback
    const filmBtn = root.querySelectorAll(".btn-secondary").find((b) => b.textContent.includes("Intro Film"))!;
    filmBtn.dispatch("click");
    expect(cb.onSetIntroVideo).toHaveBeenCalledWith(true);
  });

  it("intro film modal shows error fallback on video failure and releases media when dismissed", () => {
    installFakeDocument();
    const root = new FakeElement("div");
    const cb = makeCallbacks();
    const hud = new HighlandHud(root as unknown as HTMLElement, cb);
    const sim = new HighlandFurySim(1977);

    hud.update(makeState(sim, { screen: "title", watchingIntroVideo: true }));
    const video = root.querySelector("video")!;
    const errNote = root.querySelector(".intro-error")!;
    expect(video.src).toBe("../media/intro.mp4");
    expect(errNote.hidden).toBe(true);

    video.dispatch("error");
    expect(errNote.hidden).toBe(false);

    // Close button dismisses intro film
    root.querySelector(".modal-close-btn")!.dispatch("click");
    expect(cb.onDismissOverlay).toHaveBeenCalledTimes(1);

    // Back to Title closes intro video
    const backBtn = root.querySelectorAll(".btn-secondary").find((b) => b.textContent.includes("Back to Title"))!;
    backBtn.dispatch("click");
    expect(cb.onSetIntroVideo).toHaveBeenCalledWith(false);

    // Transitioning into play hides overlay and pauses/unloads video
    hud.update(makeState(sim, { screen: "play", watchingIntroVideo: false }));
    expect(root.querySelector(".overlay")!.hidden).toBe(true);
    expect(video.paused).toBe(true);
    expect(video.src).toBe("");
    expect(video.loaded).toBe(true);
  });

  it("pause modal supports resume, close button, audio/motion toggles, and backdrop dismiss", () => {
    installFakeDocument();
    const root = new FakeElement("div");
    const cb = makeCallbacks();
    const hud = new HighlandHud(root as unknown as HTMLElement, cb);
    const sim = new HighlandFurySim(1977);

    hud.update(makeState(sim, { screen: "paused" }));
    expect(root.querySelector(".overlay")!.hidden).toBe(false);
    root.querySelector(".btn-primary")!.dispatch("click");
    expect(cb.onResume).toHaveBeenCalledTimes(1);
    root.querySelector(".modal-close-btn")!.dispatch("click");
    expect(cb.onDismissOverlay).toHaveBeenCalledTimes(1);

    const prefBtns = root.querySelector(".prefs-row")!.querySelectorAll("button");
    prefBtns[0]!.dispatch("click");
    prefBtns[1]!.dispatch("click");
    expect(cb.onToggleMute).toHaveBeenCalledTimes(1);
    expect(cb.onToggleReducedMotion).toHaveBeenCalledTimes(1);

    const slider = root.querySelector(".sensitivity-slider") as FakeElement & { value: string };
    slider.value = "1.6";
    slider.dispatch("input");
    expect(cb.onSetLookSensitivity).toHaveBeenCalledWith(1.6);
  });

  it("Golden Bell ceremony and lose screens both expose close button, primary action, and Stage Select", () => {
    installFakeDocument();
    const root = new FakeElement("div");
    const cb = makeCallbacks();
    const hud = new HighlandHud(root as unknown as HTMLElement, cb);
    const sim = new HighlandFurySim(1977);

    // Win ceremony
    sim.over = "win";
    hud.update(makeState(sim, { screen: "over" }));
    expect(root.querySelector(".win-title")!.textContent).toContain("CLEARED");
    root.querySelector(".modal-close-btn")!.dispatch("click");
    expect(cb.onDismissOverlay).toHaveBeenCalledTimes(1);
    root.querySelector(".btn-primary")!.dispatch("click");
    expect(cb.onPlay).toHaveBeenCalledWith("coastal_pasture");

    // Lose screen
    sim.over = "lose";
    sim.loseReason = "tide";
    hud.update(makeState(sim, { screen: "over" }));
    expect(root.querySelector(".lose-title")!.textContent).toContain("High Tide");
    root.querySelector(".modal-close-btn")!.dispatch("click");
    expect(cb.onDismissOverlay).toHaveBeenCalledTimes(2);
    root.querySelector(".btn-primary")!.dispatch("click");
    expect(cb.onRestart).toHaveBeenCalledTimes(1);
  });

  it("lineage drawer, chapter banner, and toast all dismiss cleanly via close control or backdrop", () => {
    installFakeDocument();
    const root = new FakeElement("div");
    const cb = makeCallbacks();
    const hud = new HighlandHud(root as unknown as HTMLElement, cb);
    const sim = new HighlandFurySim(1977);

    hud.update(makeState(sim, { screen: "play", showLineage: true, toastText: "Brushed Mairi!" }));
    const lineageBackdrop = root.querySelector(".lineage-backdrop")!;
    expect(lineageBackdrop.hidden).toBe(false);
    expect(root.querySelector(".lineage-panel")!.classList.contains("expanded")).toBe(true);
    expect(root.querySelector(".toast-pill")!.hidden).toBe(true);
    expect(root.querySelector(".crosshair")!.hidden).toBe(true);

    // Close button & backdrop both dismiss lineage
    root.querySelector(".panel-close-btn")!.dispatch("click");
    lineageBackdrop.dispatch("pointerdown", { target: lineageBackdrop });
    lineageBackdrop.dispatch("click", { target: lineageBackdrop });
    expect(cb.onCloseLineage).toHaveBeenCalledTimes(2);

    // Banner dismiss & toast dismiss when playing normally
    hud.update(makeState(sim, { screen: "play", showLineage: false, toastText: "Brushed Mairi!" }));
    expect(root.querySelector(".lineage-backdrop")!.hidden).toBe(true);
    expect(root.querySelector(".toast-pill")!.hidden).toBe(false);
    root.querySelector(".banner-close-btn")!.dispatch("click");
    root.querySelector(".pill-close-btn")!.dispatch("click");
    expect(cb.onDismissChapterBanner).toHaveBeenCalledTimes(1);
    expect(cb.onDismissToast).toHaveBeenCalledTimes(1);

    // Dismissed banner stays hidden
    hud.update(makeState(sim, { screen: "play", chapterBannerDismissed: true, toastText: "" }));
    expect(root.querySelector(".chapter-banner")!.hidden).toBe(true);
    expect(root.querySelector(".toast-pill")!.hidden).toBe(true);
  });
});

describe("LookControls touch pointer lock guard", () => {
  it("never requests pointer lock on touch or pen taps, only on mouse", () => {
    const origWin = globalThis.window;
    const origDoc = globalThis.document;
    const canvasListeners = new Map<string, Array<(ev: Record<string, unknown>) => void>>();
    const requestPointerLock = vi.fn();
    const fakeCanvas = {
      requestPointerLock,
      addEventListener: (type: string, fn: (ev: Record<string, unknown>) => void) => {
        const list = canvasListeners.get(type) ?? [];
        list.push(fn);
        canvasListeners.set(type, list);
      },
    };
    (globalThis as unknown as { window: unknown }).window = {
      innerWidth: 390,
      innerHeight: 844,
      addEventListener: () => {},
    };
    (globalThis as unknown as { document: unknown }).document = {
      pointerLockElement: null,
      addEventListener: () => {},
      exitPointerLock: () => {},
    };

    const look = new LookControls(fakeCanvas as unknown as HTMLCanvasElement);
    look.setEngaged(true);
    for (const fn of canvasListeners.get("pointerdown") ?? []) {
      fn({ pointerType: "touch", button: 0 });
      fn({ pointerType: "pen", button: 0 });
    }
    expect(requestPointerLock).not.toHaveBeenCalled();

    for (const fn of canvasListeners.get("pointerdown") ?? []) {
      fn({ pointerType: "mouse", button: 0 });
    }
    expect(requestPointerLock).toHaveBeenCalledTimes(1);

    look.dispose();
    (globalThis as unknown as { window: unknown }).window = origWin;
    (globalThis as unknown as { document: unknown }).document = origDoc;
  });
});
