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
import { clearSavedState, loadSavedState, loadSettings, persistSettings, persistState } from "./storage.ts";

export type PageId = "title" | "play" | "ending";
export type ModalId = "none" | "journal" | "chapters" | "settings";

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

  private heldKeys = new Set<string>();
  private queuedInput: SceneInput = emptyInput();
  private lastEmotion: EmotionalState = "overbooked";

  constructor(prefersReducedMotion = false) {
    this.settings = loadSettings(prefersReducedMotion);
    const saved = loadSavedState();
    this.hasSave = saved !== null;
    this.session = new QuietHoursSession(saved ?? undefined);
    this.lastEmotion = this.session.state.emotionalState;
  }

  get state(): NarrativeState {
    return this.session.state;
  }

  snapshot(): SceneSnapshot {
    return this.session.snapshot();
  }

  startNewJourney(seed = DEFAULT_SEED): void {
    this.session.reset(seed);
    this.page = "play";
    this.modal = "none";
    this.hasSave = true;
    persistState(this.session.state);
    this.bus.emit("change", undefined);
  }

  resumeJourney(): void {
    this.page = this.session.state.activeEnding ? "ending" : "play";
    this.modal = "none";
    this.bus.emit("change", undefined);
  }

  openModal(modal: ModalId): void {
    this.modal = this.modal === modal ? "none" : modal;
    this.bus.emit("change", undefined);
  }

  updateSettings(patch: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...patch };
    persistSettings(this.settings);
    this.bus.emit("change", undefined);
  }

  wipeSave(): void {
    clearSavedState();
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
    persistState(this.session.state);
    this.bus.emit("emotion", this.session.state.emotionalState);
    this.bus.emit("change", undefined);
  }

  invokeSceneAction(actionId: string): void {
    this.session.invokeAction(actionId, (cue) => this.bus.emit("foley", cue));
    persistState(this.session.state);
    this.bus.emit("change", undefined);
  }

  commitChoice(choiceId: string): void {
    const activeSceneId = this.session.state.currentSceneId;
    const effect = MECHANICS[activeSceneId].effects.find((e) => e.id === choiceId) ?? MECHANICS[activeSceneId].effects[0]!;
    const honest = effect.stance === "honest" || effect.stance === "reconciled";
    const next = this.session.commitChoice(choiceId);
    this.hasSave = true;
    persistState(next);
    if (next.activeEnding) {
      this.page = "ending";
    }
    this.bus.emit("emotion", next.emotionalState);
    this.bus.emit("choice", { choiceId: effect.id, honest, truthsSpoken: next.truthsSpoken });
    this.bus.emit("foley", "bloom");
    this.bus.emit("change", undefined);
  }

  setPointer(nx: number, ny: number, down: boolean, clicked = false): void {
    this.queuedInput.pointerX = nx;
    this.queuedInput.pointerY = ny;
    this.queuedInput.pointerDown = down;
    if (clicked) {
      this.queuedInput.clicked = true;
      this.queuedInput.clickX = nx;
      this.queuedInput.clickY = ny;
    }
  }

  cycleTextDensity(): void {
    const order = ["minimal", "balanced", "full"] as const;
    const idx = order.indexOf(this.settings.textDensity);
    const next = order[(idx + 1) % order.length]!;
    this.updateSettings({ textDensity: next });
  }

  onKeyDown(code: string): boolean {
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
    if (code === "KeyH") {
      this.updateSettings({ highContrastInk: !this.settings.highContrastInk });
      return true;
    }
    if (code === "KeyT") {
      this.cycleTextDensity();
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
    if (this.modal !== "none") return false;

    // Effortless, non-confronting keyboard entry from the Title screen
    if (this.page === "title" && (code === "Enter" || code === "Space")) {
      if (this.hasSave) this.resumeJourney();
      else this.startNewJourney();
      return true;
    }
    if (this.page !== "play") return false;

    const snap = this.session.snapshot();
    const meta = MECHANICS[snap.id];

    if (code === "Enter") {
      if (snap.readyToResolve) {
        this.commitChoice(snap.suggestedChoiceId);
      } else {
        this.queuedInput.primaryPressed = true;
      }
      return true;
    }
    if (code === "Space") {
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

    const digitMatch = code === "Digit1" ? 1 : code === "Digit2" ? 2 : code === "Digit3" ? 3 : code === "Digit4" ? 4 : 0;
    if (digitMatch > 0) {
      // Allow 1-3 to pick story choices directly once resolved on non-digit mechanics (or when progress is complete)
      if (
        snap.readyToResolve &&
        (!meta.usesDigitKeys || snap.progress >= 1) &&
        digitMatch <= meta.effects.length
      ) {
        const eff = meta.effects[digitMatch - 1];
        if (eff) {
          this.commitChoice(eff.id);
          return true;
        }
      }
      this.queuedInput.digitPressed = digitMatch;
      return true;
    }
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
    if (snap.liveEmotion !== this.lastEmotion) {
      this.lastEmotion = snap.liveEmotion;
      this.bus.emit("emotion", snap.liveEmotion);
    }
    return snap;
  }
}
