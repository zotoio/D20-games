import { Emitter, FixedLoop } from "@demos/core";
import { DEFAULT_SEED, type EmotionalState, MECHANICS, type MechanicId } from "../content/index.ts";
import {
  type FoleyCue,
  type GameSettings,
  type NarrativeState,
  QuietHoursSession,
  type SceneInput,
  type SceneSnapshot,
  emptyInput,
} from "../world/index.ts";
import {
  clearSavedState,
  clearSeenHelpChapters,
  loadSavedState,
  loadSeenHelpChapters,
  loadSettings,
  persistSeenHelpChapters,
  persistSettings,
  persistState,
} from "./storage.ts";

export type PageId = "title" | "play" | "ending";
export type ModalId = "none" | "journal" | "chapters" | "settings" | "help";
export type HelpIntroReason = "first_entry" | "reoffer";

export interface ChoiceCommitEvent {
  readonly choiceId: string;
  readonly honest: boolean;
  readonly truthsSpoken: number;
}

export interface EngineEvents {
  foley: FoleyCue;
  emotion: EmotionalState;
  choice: ChoiceCommitEvent;
  change: undefined;
}

export class QuietHoursEngine {
  readonly bus = new Emitter<EngineEvents>();
  readonly loop = new FixedLoop();
  readonly session: QuietHoursSession;
  settings: GameSettings;
  page: PageId = "title";
  modal: ModalId = "none";
  hasSave = false;
  simTime = 0;
  readonly seenHelpChapters: Set<MechanicId>;
  helpIntroActive = false;
  helpIntroReason: HelpIntroReason | null = null;

  private heldKeys = new Set<string>();
  private queuedInput: SceneInput = emptyInput();
  private lastEmotion: EmotionalState = "overbooked";
  private introPendingDrawOn = false;
  private readonly reofferedChapters = new Set<MechanicId>();
  private timeSinceProgress = 0;
  private failedTaps = 0;
  private lastIntroSceneId: MechanicId | null = null;
  private completeHold = 0;

  constructor(prefersReducedMotion = false) {
    this.settings = loadSettings(prefersReducedMotion);
    const saved = loadSavedState();
    this.hasSave = saved !== null;
    this.session = new QuietHoursSession(saved ?? undefined);
    this.lastEmotion = this.session.state.emotionalState;
    this.seenHelpChapters = loadSeenHelpChapters();
  }

  get state(): NarrativeState {
    return this.session.state;
  }

  snapshot(): SceneSnapshot {
    return this.session.snapshot();
  }

  private armChapterIntro(id: MechanicId): void {
    this.lastIntroSceneId = id;
    this.helpIntroActive = false;
    this.helpIntroReason = null;
    this.timeSinceProgress = 0;
    this.failedTaps = 0;
    this.introPendingDrawOn = !this.seenHelpChapters.has(id);
  }

  private markChapterHelpSeen(id: MechanicId): void {
    if (!this.seenHelpChapters.has(id)) {
      this.seenHelpChapters.add(id);
      persistSeenHelpChapters(this.seenHelpChapters);
    }
  }

  dismissHelpIntro(): boolean {
    if (!this.helpIntroActive) return false;
    this.helpIntroActive = false;
    this.helpIntroReason = null;
    this.bus.emit("change", undefined);
    return true;
  }

  recordFailedTap(): void {
    this.failedTaps++;
  }

  updateHelpIntro(
    dt: number,
    ctx: { drawProgress: number; idleSeconds: number; chapterComplete: boolean; progressed: boolean },
  ): boolean {
    const id = this.session.state.currentSceneId;
    if (this.lastIntroSceneId !== id) {
      this.armChapterIntro(id);
    }

    if (this.page !== "play" || this.modal !== "none" || ctx.chapterComplete) {
      if (this.helpIntroActive) {
        this.helpIntroActive = false;
        this.helpIntroReason = null;
        this.bus.emit("change", undefined);
      }
      return false;
    }

    if (ctx.progressed) {
      this.timeSinceProgress = 0;
      this.failedTaps = 0;
      if (this.helpIntroActive) {
        this.dismissHelpIntro();
      }
    }

    // Entry line work settles near 0.4; the wash only reaches 1 when the chapter completes.
    if (this.introPendingDrawOn && ctx.drawProgress >= 0.36) {
      this.introPendingDrawOn = false;
      this.helpIntroActive = true;
      this.helpIntroReason = "first_entry";
      this.markChapterHelpSeen(id);
      this.bus.emit("change", undefined);
      return true;
    }

    if (
      !this.helpIntroActive &&
      !this.introPendingDrawOn &&
      this.seenHelpChapters.has(id) &&
      !this.reofferedChapters.has(id)
    ) {
      this.timeSinceProgress += Math.max(0, dt);
      if (ctx.idleSeconds >= 10.0 || this.timeSinceProgress >= 10.0 || this.failedTaps >= 3) {
        this.reofferedChapters.add(id);
        this.helpIntroActive = true;
        this.helpIntroReason = "reoffer";
        this.bus.emit("change", undefined);
        return true;
      }
    }

    return false;
  }

  startNewJourney(seed = DEFAULT_SEED): void {
    this.session.reset(seed);
    this.page = "play";
    this.modal = "none";
    this.hasSave = true;
    this.armChapterIntro(this.session.state.currentSceneId);
    persistState(this.session.state);
    this.bus.emit("change", undefined);
  }

  resumeJourney(): void {
    this.page = this.session.state.activeEnding ? "ending" : "play";
    this.modal = "none";
    if (this.page === "play") {
      this.armChapterIntro(this.session.state.currentSceneId);
    }
    this.bus.emit("change", undefined);
  }

  openModal(modal: ModalId): void {
    this.modal = this.modal === modal ? "none" : modal;
    if (this.modal === "help") {
      this.helpIntroActive = false;
      this.helpIntroReason = null;
      this.introPendingDrawOn = false;
      this.markChapterHelpSeen(this.session.state.currentSceneId);
    }
    this.bus.emit("change", undefined);
  }

  updateSettings(patch: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...patch };
    persistSettings(this.settings);
    this.bus.emit("change", undefined);
  }

  wipeSave(): void {
    clearSavedState();
    clearSeenHelpChapters();
    this.seenHelpChapters.clear();
    this.reofferedChapters.clear();
    this.helpIntroActive = false;
    this.helpIntroReason = null;
    this.introPendingDrawOn = false;
    this.lastIntroSceneId = null;
    this.session.reset(DEFAULT_SEED);
    this.hasSave = false;
    this.page = "title";
    this.modal = "none";
    this.bus.emit("change", undefined);
  }

  jumpToScene(id: MechanicId): void {
    this.session.jumpToScene(id);
    this.page = "play";
    this.modal = "none";
    this.hasSave = true;
    this.armChapterIntro(id);
    persistState(this.session.state);
    this.bus.emit("emotion", this.session.state.emotionalState);
    this.bus.emit("change", undefined);
  }

  invokeSceneAction(actionId: string): void {
    this.helpIntroActive = false;
    this.helpIntroReason = null;
    this.timeSinceProgress = 0;
    this.failedTaps = 0;
    this.session.invokeAction(actionId, (cue) => this.bus.emit("foley", cue));
    persistState(this.session.state);
    this.bus.emit("change", undefined);
  }

  commitChoice(choiceId: string, opts?: { allowEarly?: boolean }): boolean {
    const snap = this.session.snapshot();
    if (!opts?.allowEarly && !snap.readyToResolve && !snap.chapterComplete) {
      return false;
    }
    const activeSceneId = this.session.state.currentSceneId;
    const effect = MECHANICS[activeSceneId].effects.find((e) => e.id === choiceId) ?? MECHANICS[activeSceneId].effects[0]!;
    const honest = effect.stance === "honest" || effect.stance === "reconciled";
    const next = this.session.commitChoice(choiceId);
    this.hasSave = true;
    persistState(next);
    if (next.activeEnding) {
      this.page = "ending";
      this.helpIntroActive = false;
      this.helpIntroReason = null;
    } else {
      this.armChapterIntro(next.currentSceneId);
    }
    this.bus.emit("emotion", next.emotionalState);
    this.bus.emit("choice", { choiceId: effect.id, honest, truthsSpoken: next.truthsSpoken });
    this.bus.emit("foley", "bloom");
    this.bus.emit("change", undefined);
    return true;
  }

  setPointer(nx: number, ny: number, down: boolean, clicked = false, stageAspect?: number): void {
    this.queuedInput.pointerX = nx;
    this.queuedInput.pointerY = ny;
    this.queuedInput.pointerDown = down;
    if (stageAspect && Number.isFinite(stageAspect) && stageAspect > 0) {
      this.queuedInput.stageAspect = stageAspect;
    }
    if (clicked) {
      this.queuedInput.clicked = true;
      this.queuedInput.clickX = nx;
      this.queuedInput.clickY = ny;
    }
  }

  onKeyDown(code: string, key?: string): boolean {
    this.heldKeys.add(code);
    if (code === "Escape") {
      if (this.modal !== "none") this.openModal("none");
      else this.openModal("settings");
      return true;
    }
    if (code === "KeyM") {
      this.updateSettings({ muted: !this.settings.muted });
      return true;
    }
    if (code === "KeyI") {
      this.updateSettings({ highContrastInk: !this.settings.highContrastInk });
      return true;
    }
    if (this.page === "play" && (code === "KeyH" || key === "?")) {
      if (this.modal === "help") this.openModal("none");
      else if (this.modal === "none") this.openModal("help");
      return true;
    }
    if (code === "KeyJ" && this.page !== "title") {
      this.openModal("journal");
      return true;
    }
    if (code === "KeyC" && this.page !== "title") {
      this.openModal("chapters");
      return true;
    }
    if (this.page !== "play" || this.modal !== "none") return false;

    if (code === "Space" || code === "Enter") {
      this.queuedInput.primaryPressed = true;
      return true;
    }
    if (code === "Tab" || code === "KeyQ" || code === "KeyE") {
      this.queuedInput.secondaryPressed = true;
      return true;
    }
    if (code === "KeyA") this.queuedInput.lanePressed = 0;
    if (code === "KeyS") this.queuedInput.lanePressed = 1;
    if (code === "KeyD") this.queuedInput.lanePressed = 2;
    if (code === "KeyF") this.queuedInput.lanePressed = 3;
    if (code === "Digit1") this.queuedInput.digitPressed = 1;
    if (code === "Digit2") this.queuedInput.digitPressed = 2;
    if (code === "Digit3") this.queuedInput.digitPressed = 3;
    if (code === "Digit4") this.queuedInput.digitPressed = 4;
    return false;
  }

  onKeyUp(code: string): void {
    this.heldKeys.delete(code);
  }

  stepFixed(dt: number): SceneSnapshot {
    this.simTime += dt;
    const moveX =
      (this.heldKeys.has("ArrowRight") || this.heldKeys.has("KeyD") ? 1 : 0) -
      (this.heldKeys.has("ArrowLeft") || this.heldKeys.has("KeyA") ? 1 : 0);
    const moveY =
      (this.heldKeys.has("ArrowDown") || this.heldKeys.has("KeyS") ? 1 : 0) -
      (this.heldKeys.has("ArrowUp") || this.heldKeys.has("KeyW") ? 1 : 0);

    const frameInput: SceneInput = {
      ...this.queuedInput,
      moveX,
      moveY,
    };
    this.queuedInput.clicked = false;
    this.queuedInput.primaryPressed = false;
    this.queuedInput.secondaryPressed = false;
    this.queuedInput.lanePressed = -1;
    this.queuedInput.digitPressed = 0;

    if (this.page === "play" && this.modal === "none") {
      this.session.step(dt, frameInput, (cue) => this.bus.emit("foley", cue));
    }
    const snap = this.session.snapshot();
    if (this.page === "play" && this.modal === "none" && snap.chapterComplete && snap.readyToResolve) {
      this.completeHold += dt;
      if (this.completeHold >= 1.05) {
        this.completeHold = 0;
        this.commitChoice(snap.suggestedChoiceId);
        return this.session.snapshot();
      }
    } else {
      this.completeHold = 0;
    }
    if (snap.liveEmotion !== this.lastEmotion) {
      this.lastEmotion = snap.liveEmotion;
      this.bus.emit("emotion", snap.liveEmotion);
    }
    return snap;
  }
}
