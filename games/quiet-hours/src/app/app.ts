import { probeTouchEnvironment } from "@demos/core";
import { formatAdaptiveHud, FramePacer, type AdaptiveSession } from "@demos/quality";
import { QuietHoursAudio } from "../audio/index.ts";
import { ACT_IDS, type EmotionalState, MECHANICS, type MechanicId, SIM_DT } from "../content/index.ts";
import { QuietHoursEngine } from "../game/index.ts";
import { QuietHoursRenderer } from "../render/index.ts";
import { QuietHoursUi } from "../ui/index.ts";
import { createQuietQuality, quietDrawQuality, quietOverrideFromSetting, quietOverrideNeedsReset, readQuietGpu } from "./quality.ts";

export class QuietHoursApp {
  readonly engine: QuietHoursEngine;
  readonly audio: QuietHoursAudio;
  renderer: QuietHoursRenderer;
  readonly ui: QuietHoursUi;

  private readonly glCanvas: HTMLCanvasElement;
  private readonly inkCanvas: HTMLCanvasElement;
  private rafId = 0;
  private lastTs = 0;
  private manualClock = false;
  private pointerDown = false;
  private pointerX = 0.5;
  private pointerY = 0.5;
  private pointerVelocity = 0;
  private hoveringTarget = false;
  private idleSeconds = 0;
  private foleyCount = 0;
  private choiceJustFired = false;
  private lastModal: string = "none";
  private downClientX = 0;
  private downClientY = 0;
  private lastDragClientX = 0;
  private lastDragClientY = 0;
  private draggedFar = false;
  private dragTarget: { kind: string; dragMode?: "scent" | "beam"; simClick?: readonly [number, number] } | null = null;
  private dragTargetActive = false;
  private capturedPointerId: number | null = null;
  private tapHoldTimer = 0;
  private tapHoldX = 0.5;
  private tapHoldY = 0.5;
  private thumbX = 0;
  private thumbY = 0;
  private readonly heldMoveKeys = new Set<string>();
  private pendingClickProbe: {
    nx: number;
    ny: number;
    beforeFoley: number;
    beforeProgress: number;
    beforeStatus: string;
    targetX: number;
    targetY: number;
  } | null = null;
  private lastActIndex = 0;
  private lastSceneId: MechanicId = "unquiet_bed";
  private lastChapterComplete = false;
  private lastGoalProgress = 0;
  private readonly isTouchCapable: boolean;
  private disposed = false;
  private readonly quality: AdaptiveSession;
  private readonly frames = new FramePacer();
  private gpuRenderer = "";
  private fps = 60;
  private paceAcc = 0;
  private appliedRatio = 0;
  private readonly perf = document.createElement("p");

  private readonly handleResizeBound: () => void;
  private readonly handleKeyDownBound: (ev: KeyboardEvent) => void;
  private readonly handleKeyUpBound: (ev: KeyboardEvent) => void;
  private readonly handlePointerDownBound: (ev: PointerEvent) => void;
  private readonly handlePointerMoveBound: (ev: PointerEvent) => void;
  private readonly handlePointerUpBound: (ev?: PointerEvent) => void;
  private readonly handleWindowBlurBound: () => void;
  private readonly handleTouchUnlockBound: () => void;

  constructor(glCanvas: HTMLCanvasElement, inkCanvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.glCanvas = glCanvas;
    this.inkCanvas = inkCanvas;

    const prefersReduced =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
        : false;

    this.engine = new QuietHoursEngine(prefersReduced);
    this.audio = new QuietHoursAudio();
    this.audio.applySettings(this.engine.settings);
    this.renderer = new QuietHoursRenderer(glCanvas, inkCanvas);
    this.gpuRenderer = readQuietGpu(this.renderer.gl.getContext());
    this.quality = createQuietQuality(this.gpuRenderer, quietOverrideFromSetting(this.engine.settings.graphicsQuality));
    this.applyQuality();
    this.perf.className = "perf";
    this.perf.dataset.perf = "";
    uiRoot.append(this.perf);
    this.ui = new QuietHoursUi(
      uiRoot,
      this.engine,
      () => this.unlockAudio(),
      (tx, ty) => this.setThumbstickInput(tx, ty),
    );

    this.isTouchCapable =
      typeof window !== "undefined" ? probeTouchEnvironment() : false;
    if (this.isTouchCapable && typeof document !== "undefined") {
      document.documentElement.dataset.touch = "1";
    }

    this.lastModal = this.engine.modal;

    this.engine.bus.on("foley", (cue) => {
      this.foleyCount++;
      if (this.choiceJustFired && cue === "bloom") {
        this.choiceJustFired = false;
        return;
      }
      const snap = this.engine.snapshot();
      this.audio.playFoley(cue, {
        screenX: this.pointerX,
        interactionKind: snap.interactionKind ?? "tap",
        progress: snap.progress,
      });
    });
    this.engine.bus.on("emotion", (emo) => this.audio.setEmotion(emo));
    this.engine.bus.on("choice", ({ honest, truthsSpoken }) => {
      this.idleSeconds = 0;
      this.choiceJustFired = true;
      const snap = this.engine.snapshot();
      const nextActIdx = Math.max(0, ACT_IDS.indexOf(MECHANICS[snap.id].actId));
      const changedAct = nextActIdx !== this.lastActIndex;
      this.lastActIndex = nextActIdx;
      this.audio.triggerChoiceBloom(honest, truthsSpoken);
      this.audio.playTransitionGust(honest ? 1 : 0.78, honest ? 0.45 : -0.35, changedAct, true);
      this.renderer.triggerTransitionGust(honest ? 1 : 0.85, honest ? -0.22 : -0.08);
    });
    this.engine.bus.on("change", () => {
      this.audio.applySettings(this.engine.settings);
      if (quietOverrideNeedsReset(this.quality.override, this.engine.settings.graphicsQuality)) {
        this.quality.setOverride(quietOverrideFromSetting(this.engine.settings.graphicsQuality), this.gpuRenderer);
      }
      this.applyQuality();
      const nextModal = this.engine.modal;
      if (nextModal !== this.lastModal) {
        if (nextModal === "none") this.audio.playMenuFoley("close");
        else if (this.lastModal === "none") this.audio.playMenuFoley("open");
        else this.audio.playMenuFoley("tab");
        this.audio.setDucked(nextModal === "help");
        if (nextModal === "help") {
          this.renderer.pulseGuidance(1.0);
        }
        this.lastModal = nextModal;
      }
      const snap = this.engine.snapshot();
      const nextActIdx = Math.max(0, ACT_IDS.indexOf(MECHANICS[snap.id].actId));
      if (nextActIdx !== this.lastActIndex) {
        this.lastActIndex = nextActIdx;
        this.audio.playTransitionGust(1, 0.35, true);
        this.renderer.triggerTransitionGust(1, -0.18);
      }
      this.audio.syncScene(snap, this.engine.state, this.pointerTelemetry(), this.engine.page === "ending");
      this.ui.sync(snap);
    });

    this.handleResizeBound = () => this.resize();
    this.handleTouchUnlockBound = () => this.unlockAudio();
    this.handleKeyDownBound = (ev) => {
      this.unlockAudio();
      this.idleSeconds = 0;
      this.heldMoveKeys.add(ev.code);
      this.syncMoveInput();
      if (this.engine.page === "play" && this.engine.modal === "none" && (ev.code === "Space" || ev.code === "Enter")) {
        const hit = this.renderer.raycastCenter();
        if (hit && this.handleSketchInteraction(hit)) {
          ev.preventDefault();
          return;
        }
      }
      if (this.engine.onKeyDown(ev.code, ev.key)) {
        ev.preventDefault();
      }
    };
    this.handleKeyUpBound = (ev) => {
      this.heldMoveKeys.delete(ev.code);
      this.syncMoveInput();
      this.engine.onKeyUp(ev.code);
    };
    this.handlePointerDownBound = (ev) => {
      this.unlockAudio();
      this.idleSeconds = 0;
      this.pointerDown = true;
      this.downClientX = ev.clientX;
      this.downClientY = ev.clientY;
      this.lastDragClientX = ev.clientX;
      this.lastDragClientY = ev.clientY;
      this.draggedFar = false;
      this.dragTarget = null;
      this.dragTargetActive = false;
      const [nx, ny] = this.renderer.updatePointerFromClient(ev.clientX, ev.clientY, true);
      this.recordPointerMotion(nx, ny);
      if (this.engine.page === "play" && this.engine.modal === "none") {
        const hit = this.renderer.raycastClient(ev.clientX, ev.clientY);
        if (hit?.dragMode) {
          this.dragTarget = hit;
          this.capturedPointerId = ev.pointerId;
          try {
            this.inkCanvas.setPointerCapture(ev.pointerId);
          } catch {
            // synthetic pointer events may not support capture
          }
          // Stop any prior tap-hold while the user actively grabs the prop
          this.tapHoldTimer = 0;
        }
      }
    };
    this.handlePointerMoveBound = (ev) => {
      const [nx, ny] = this.renderer.updatePointerFromClient(ev.clientX, ev.clientY, true);
      this.recordPointerMotion(nx, ny);
      if (this.pointerDown && this.engine.page === "play" && this.engine.modal === "none") {
        const totalDist = Math.hypot(ev.clientX - this.downClientX, ev.clientY - this.downClientY);
        if (this.dragTarget?.dragMode) {
          // Capture drag for the interactive prop (scent wisp or lighthouse beam) instead of look camera
          if (totalDist >= 8) {
            this.dragTargetActive = true;
            this.draggedFar = true;
            if (this.engine.helpIntroActive) {
              this.engine.dismissHelpIntro();
            }
          }
          if (this.dragTargetActive) {
            this.engine.setPointer(nx, ny, true, false, this.renderer.getStageAspect());
          }
          this.lastDragClientX = ev.clientX;
          this.lastDragClientY = ev.clientY;
          this.idleSeconds = 0;
        } else {
          if (totalDist >= 14) {
            this.draggedFar = true;
          }
          if (this.draggedFar) {
            this.renderer.applyLookDelta(ev.clientX - this.lastDragClientX, ev.clientY - this.lastDragClientY);
          }
          this.lastDragClientX = ev.clientX;
          this.lastDragClientY = ev.clientY;
          this.idleSeconds = 0;
        }
      }
      if (this.engine.page === "play" && this.engine.modal === "none") {
        const hovered = Boolean(this.renderer.getHoveredMeta());
        const snap = this.engine.snapshot();
        const kind = snap.interactionKind ?? "tap";
        const target = snap.targetHint ?? snap.bloomFocus;
        if (hovered && !this.hoveringTarget && !this.pointerDown) {
          this.audio.playHoverSigh(target[0], kind);
        }
        this.hoveringTarget = hovered;
        this.audio.updateProximityResonance(hovered ? 0.85 : 0.2, nx, this.pointerDown);
        this.audio.updateDragFoley(this.pointerVelocity, nx, this.pointerDown, kind);
      } else {
        this.hoveringTarget = false;
        this.audio.updateProximityResonance(0, nx, false);
        this.audio.updateDragFoley(0, nx, false, "tap");
      }
    };
    this.handlePointerUpBound = (ev?: PointerEvent) => {
      const wasDown = this.pointerDown;
      const wasDrag = this.draggedFar;
      const wasDragTarget = this.dragTarget;
      const wasDragActive = this.dragTargetActive;
      const captureId = this.capturedPointerId;
      this.pointerDown = false;
      this.draggedFar = false;
      this.dragTarget = null;
      this.dragTargetActive = false;
      this.capturedPointerId = null;
      this.hoveringTarget = false;
      if (captureId !== null) {
        try {
          if (this.inkCanvas.hasPointerCapture?.(captureId)) {
            this.inkCanvas.releasePointerCapture(captureId);
          }
        } catch {
          // ignore
        }
      }
      this.audio.updateProximityResonance(0, this.pointerX, false);
      this.audio.updateDragFoley(0, this.pointerX, false, "tap");
      if (this.tapHoldTimer <= 0) {
        this.engine.setPointer(this.pointerX, this.pointerY, false, false);
      }

      if (wasDragActive && wasDragTarget?.dragMode) {
        this.engine.setPointer(this.pointerX, this.pointerY, false, false, this.renderer.getStageAspect());
        return;
      }

      if (wasDown && !wasDrag && this.engine.page === "play" && this.engine.modal === "none") {
        const cx = ev ? ev.clientX : this.downClientX;
        const cy = ev ? ev.clientY : this.downClientY;
        const hit = this.renderer.raycastClient(cx, cy);
        if (hit) {
          this.handleSketchInteraction(hit);
        } else {
          if (this.engine.helpIntroActive) {
            this.engine.dismissHelpIntro();
          } else {
            this.engine.recordFailedTap();
          }
          // Gentle fallback whisper ripple toward the active target (zero dead taps!)
          this.renderer.spawnGuidingFilament(this.pointerX, this.pointerY, 0.5, 0.5);
          this.audio.playGentleNudge(this.pointerX);
        }
      }
    };
    this.handleWindowBlurBound = () => {
      this.pointerDown = false;
      this.draggedFar = false;
      this.dragTarget = null;
      this.dragTargetActive = false;
      this.capturedPointerId = null;
      this.tapHoldTimer = 0;
      this.heldMoveKeys.clear();
      this.syncMoveInput();
      this.pointerVelocity = 0;
      this.hoveringTarget = false;
      this.engine.setPointer(this.pointerX, this.pointerY, false, false);
      this.audio.updateProximityResonance(0, this.pointerX, false);
      this.audio.updateDragFoley(0, this.pointerX, false, "tap");
    };

    window.addEventListener("resize", this.handleResizeBound);
    window.addEventListener("keydown", this.handleKeyDownBound);
    window.addEventListener("keyup", this.handleKeyUpBound);
    window.addEventListener("touchstart", this.handleTouchUnlockBound, { passive: true });
    this.inkCanvas.addEventListener("pointerdown", this.handlePointerDownBound);
    this.inkCanvas.addEventListener("lostpointercapture", this.handlePointerUpBound);
    window.addEventListener("pointermove", this.handlePointerMoveBound);
    window.addEventListener("pointerup", this.handlePointerUpBound);
    window.addEventListener("pointercancel", this.handlePointerUpBound);
    window.addEventListener("blur", this.handleWindowBlurBound);

    this.resize();
    const snap = this.engine.snapshot();
    this.renderFrame(SIM_DT, snap);
    this.ui.sync(snap, true);
    this.startLoop();
  }

  private pointerTelemetry() {
    return {
      x: this.pointerX,
      y: this.pointerY,
      velocity: this.pointerVelocity,
      down: this.pointerDown,
    };
  }

  private recordPointerMotion(nx: number, ny: number): void {
    const dist = Math.hypot(nx - this.pointerX, ny - this.pointerY);
    this.pointerX = nx;
    this.pointerY = ny;
    this.pointerVelocity = Math.min(1, this.pointerVelocity * 0.65 + dist * 6.5);
  }

  private unlockAudio(): void {
    this.audio.unlock();
    this.audio.applySettings(this.engine.settings);
    const snap = this.engine.snapshot();
    this.audio.syncScene(snap, this.engine.state, this.pointerTelemetry(), this.engine.page === "ending");
  }

  setThumbstickInput(tx: number, ty: number): void {
    this.thumbX = tx;
    this.thumbY = ty;
    this.syncMoveInput();
  }

  private syncMoveInput(): void {
    const mx =
      (this.heldMoveKeys.has("KeyD") || this.heldMoveKeys.has("ArrowRight") ? 1 : 0) -
      (this.heldMoveKeys.has("KeyA") || this.heldMoveKeys.has("ArrowLeft") ? 1 : 0);
    const mz =
      (this.heldMoveKeys.has("KeyS") || this.heldMoveKeys.has("ArrowDown") ? 1 : 0) -
      (this.heldMoveKeys.has("KeyW") || this.heldMoveKeys.has("ArrowUp") ? 1 : 0);
    this.renderer.setMoveInput(mx, mz, this.thumbX, this.thumbY);
  }

  private handleSketchInteraction(meta: { kind: string; actionId?: string; choiceId?: string; simClick?: readonly [number, number]; dragMode?: "scent" | "beam" }): boolean {
    if (this.engine.helpIntroActive) {
      this.engine.dismissHelpIntro();
    }
    if (meta.kind === "choice" && meta.choiceId) {
      const snap = this.engine.snapshot();
      if (!snap.readyToResolve && !snap.chapterComplete) {
        return false;
      }
      this.renderer.triggerReachAndBurst(true);
      return this.engine.commitChoice(meta.choiceId);
    }
    if (meta.kind === "action" && meta.actionId) {
      this.renderer.triggerReachAndBurst(true);
      this.engine.invokeSceneAction(meta.actionId);
      return true;
    }
    if (meta.kind === "target" && meta.simClick) {
      const snap = this.engine.snapshot();
      this.pendingClickProbe = {
        nx: meta.simClick[0],
        ny: meta.simClick[1],
        beforeFoley: this.foleyCount,
        beforeProgress: snap.progress,
        beforeStatus: snap.statusLine,
        targetX: meta.simClick[0],
        targetY: meta.simClick[1],
      };
      this.renderer.triggerReachAndBurst(true);
      this.engine.setPointer(meta.simClick[0], meta.simClick[1], true, true, this.renderer.getStageAspect());
      if (meta.dragMode === "scent") {
        // Hold pointerDown across simulation steps so tapping dog/kitchen pulls the scent smoothly
        this.tapHoldTimer = 0.45;
        this.tapHoldX = meta.simClick[0];
        this.tapHoldY = meta.simClick[1];
      } else {
        // Step once immediately on direct raycast tap so even manual-clock/touch QA updates state right away
        this.engine.setPointer(meta.simClick[0], meta.simClick[1], false, false, this.renderer.getStageAspect());
      }
      return true;
    }
    return false;
  }

  resize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.applyQuality();
    this.renderer.resize(w, h, quietDrawQuality(this.quality.preset), this.quality.pixelRatio);
    if (!this.disposed) {
      this.renderFrame(0, this.engine.snapshot());
    }
  }

  private applyQuality(): void {
    this.quality.setViewport(window.innerWidth || 1, window.innerHeight || 1);
    this.quality.setBasePixelRatio(window.devicePixelRatio || 1);
    const ratio = this.quality.pixelRatio;
    this.renderer.resize(window.innerWidth || 1, window.innerHeight || 1, quietDrawQuality(this.quality.preset), ratio);
    this.renderer.setCharcoalMobile(this.quality.preset === "mobile");
    this.appliedRatio = ratio;
    this.quality.publish();
    this.perf.textContent = formatAdaptiveHud({
      preset: this.quality.preset,
      override: this.quality.override,
      fps: this.fps,
      targetFps: this.quality.targetFps,
    });
  }

  private drawSettings() {
    return { ...this.engine.settings, graphicsQuality: quietDrawQuality(this.quality.preset) };
  }

  setManual(on: boolean): void {
    this.manualClock = on;
    if (on && this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    } else if (!on && !this.rafId && !this.disposed) {
      this.lastTs = performance.now();
      this.startLoop();
    }
  }

  private resolvePendingClick(snap: ReturnType<QuietHoursEngine["snapshot"]>): void {
    const probe = this.pendingClickProbe;
    if (!probe) return;
    this.pendingClickProbe = null;
    const hit =
      this.foleyCount > probe.beforeFoley ||
      Math.abs(snap.progress - probe.beforeProgress) > 0.004 ||
      snap.statusLine !== probe.beforeStatus;
    this.renderer.spawnPointerRipple(probe.nx, probe.ny, hit);
    if (hit) {
      this.renderer.spawnBurst(probe.nx, probe.ny, 10);
      this.audio.playHarmonicLift(probe.nx, Math.round(snap.progress * 5), snap.interactionKind ?? "tap");
      if (snap.progress >= 0.99 && probe.beforeProgress < 0.99) {
        this.audio.playTransitionGust(0.78, 0.35, false);
        this.renderer.triggerTransitionGust(1, -0.2);
      }
    } else {
      this.engine.recordFailedTap();
      // Zero dead clicks: soft ripple + curved leading filament + cotton-paper nudge & beckoning cue
      this.renderer.spawnGuidingFilament(probe.nx, probe.ny, probe.targetX, probe.targetY);
      this.audio.playGentleNudge(probe.nx);
      this.audio.playBeckonCue(probe.targetX, Math.round(snap.progress * 4));
      this.renderer.triggerTransitionGust(probe.targetX - probe.nx, probe.targetY - probe.ny);
    }
  }

  /** Steps deterministic fixed simulation ticks for QA or frame captures. */
  stepSeconds(seconds: number, draw = true): void {
    const steps = Math.max(1, Math.round(seconds / SIM_DT));
    let snap = this.engine.snapshot();
    for (let i = 0; i < steps; i++) {
      if (this.tapHoldTimer > 0) {
        this.tapHoldTimer = Math.max(0, this.tapHoldTimer - SIM_DT);
        this.engine.setPointer(this.tapHoldX, this.tapHoldY, true, false, this.renderer.getStageAspect());
        if (this.tapHoldTimer === 0 && !this.dragTargetActive) {
          this.engine.setPointer(this.tapHoldX, this.tapHoldY, false, false, this.renderer.getStageAspect());
        }
      }
      this.pointerVelocity *= 0.92;
      if (this.pointerVelocity < 0.004) this.pointerVelocity = 0;
      if (this.engine.page === "play" && this.engine.modal === "none") this.idleSeconds += SIM_DT;
      snap = this.engine.stepFixed(SIM_DT);
      this.resolvePendingClick(snap);
      const hintX = (snap.targetHint ?? snap.bloomFocus)[0];
      const dragVel = this.engine.page === "play" && this.engine.modal === "none" ? this.pointerVelocity : 0;
      this.audio.updateDragFoley(dragVel, this.pointerX, this.pointerDown, snap.interactionKind ?? "tap");
      this.audio.syncScene(snap, this.engine.state, this.pointerTelemetry(), this.engine.page === "ending");
      this.audio.step(SIM_DT, this.idleSeconds, hintX, this.renderer.getMovementEnergy());
    }
    if (draw) {
      this.renderFrame(Math.min(seconds, 1.8), snap);
      this.ui.sync(snap);
    }
  }

  /** Recreates the WebGL renderer cleanly after disposing GPU resources (for leak verification). */
  recreateRenderer(): void {
    this.renderer.dispose();
    this.renderer = new QuietHoursRenderer(this.glCanvas, this.inkCanvas);
    this.resize();
    const snap = this.engine.snapshot();
    this.renderFrame(SIM_DT, snap);
  }

  setSceneAndSnapEmotion(id: MechanicId, emotion?: EmotionalState): void {
    this.engine.jumpToScene(id);
    if (emotion) {
      this.renderer.setTargetEmotion(emotion, true);
    } else {
      this.renderer.setTargetEmotion(this.engine.snapshot().liveEmotion, true);
    }
    const snap = this.engine.snapshot();
    this.renderFrame(SIM_DT, snap);
    this.ui.sync(snap, true);
  }

  private checkChapterCompletion(snap: ReturnType<QuietHoursEngine["snapshot"]>): boolean {
    const complete = Boolean(snap.chapterComplete);
    if (snap.id !== this.lastSceneId) {
      this.lastSceneId = snap.id;
      this.lastChapterComplete = complete;
      this.lastGoalProgress = snap.progress;
      return false;
    }
    const progressed = snap.progress > this.lastGoalProgress + 0.004;
    if (progressed) {
      this.lastGoalProgress = snap.progress;
    }
    if (complete && !this.lastChapterComplete && this.engine.page === "play") {
      const target = snap.targetHint ?? snap.bloomFocus;
      this.renderer.triggerCelebration(target[0], target[1]);
      this.audio.playCompletionFlourish(target[0]);
    }
    this.lastChapterComplete = complete;
    return progressed;
  }

  private renderFrame(dt: number, snap: ReturnType<QuietHoursEngine["snapshot"]>): void {
    const progressed = this.checkChapterCompletion(snap);
    const actIndex = Math.max(0, ACT_IDS.indexOf(MECHANICS[snap.id].actId));
    this.lastActIndex = actIndex;
    const atm = this.renderer.render(
      dt,
      snap,
      this.drawSettings(),
      this.audio.getAudioEnergy(),
      this.engine.page,
      actIndex,
      {
        idleSeconds: this.idleSeconds,
        helpOpen: this.engine.modal === "help",
        helpHighlight: this.engine.modal === "help" || this.engine.helpIntroActive,
      },
    );
    const introJustActivated = this.engine.updateHelpIntro(dt, {
      drawProgress: this.renderer.getDrawProgress(),
      idleSeconds: this.idleSeconds,
      chapterComplete: Boolean(snap.chapterComplete),
      progressed,
    });
    if (introJustActivated) {
      this.renderer.pulseGuidance(1.0);
    }
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--qh-paper", atm.paperHex);
    rootStyle.setProperty("--qh-ink", atm.inkHex);
    rootStyle.setProperty("--qh-muted", atm.inkMutedHex);
    rootStyle.setProperty("--qh-accent", atm.accentHex);
    rootStyle.setProperty("--qh-wash", atm.washPrimaryRgba(0.18));
  }

  private startLoop(): void {
    this.lastTs = performance.now();
    const tick = (now: number) => {
      if (this.disposed || this.manualClock) return;
      const frameDt = Math.min(0.1, Math.max(0, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.fps = this.fps * 0.9 + (1 / Math.max(frameDt, 1 / 240)) * 0.1;
      const stepped = this.quality.step(frameDt);
      if (stepped.changed || Math.abs(stepped.pixelRatio - this.appliedRatio) > 0.001) {
        this.applyQuality();
      } else this.perf.textContent = formatAdaptiveHud({
        preset: this.quality.preset,
        override: this.quality.override,
        fps: this.fps,
        targetFps: this.quality.targetFps,
      });
      this.paceAcc += frameDt;
      if (!this.frames.step(frameDt, this.quality.targetFps)) {
        this.rafId = requestAnimationFrame(tick);
        return;
      }
      const simDt = Math.min(0.1, this.paceAcc);
      this.paceAcc = 0;
      let snap = this.engine.snapshot();
      this.engine.loop.advance(simDt, (dt) => {
        if (this.tapHoldTimer > 0) {
          this.tapHoldTimer = Math.max(0, this.tapHoldTimer - dt);
          this.engine.setPointer(this.tapHoldX, this.tapHoldY, true, false, this.renderer.getStageAspect());
          if (this.tapHoldTimer === 0 && !this.dragTargetActive) {
            this.engine.setPointer(this.tapHoldX, this.tapHoldY, false, false, this.renderer.getStageAspect());
          }
        }
        this.pointerVelocity *= 0.92;
        if (this.pointerVelocity < 0.004) this.pointerVelocity = 0;
        if (this.engine.page === "play" && this.engine.modal === "none") this.idleSeconds += dt;
        snap = this.engine.stepFixed(dt);
        this.resolvePendingClick(snap);
        const hintX = (snap.targetHint ?? snap.bloomFocus)[0];
        const dragVel = this.engine.page === "play" && this.engine.modal === "none" ? this.pointerVelocity : 0;
        this.audio.updateDragFoley(dragVel, this.pointerX, this.pointerDown, snap.interactionKind ?? "tap");
        this.audio.syncScene(snap, this.engine.state, this.pointerTelemetry(), this.engine.page === "ending");
        this.audio.step(dt, this.idleSeconds, hintX, this.renderer.getMovementEnergy());
      });
      this.renderFrame(simDt, snap);
      this.ui.sync(snap);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.handleResizeBound);
    window.removeEventListener("keydown", this.handleKeyDownBound);
    window.removeEventListener("keyup", this.handleKeyUpBound);
    window.removeEventListener("touchstart", this.handleTouchUnlockBound);
    this.inkCanvas.removeEventListener("pointerdown", this.handlePointerDownBound);
    this.inkCanvas.removeEventListener("lostpointercapture", this.handlePointerUpBound);
    window.removeEventListener("pointermove", this.handlePointerMoveBound);
    window.removeEventListener("pointerup", this.handlePointerUpBound);
    window.removeEventListener("pointercancel", this.handlePointerUpBound);
    window.removeEventListener("blur", this.handleWindowBlurBound);
    this.renderer.dispose();
    this.audio.dispose();
  }
}
