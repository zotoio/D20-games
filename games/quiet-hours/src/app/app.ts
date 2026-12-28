import { QuietHoursAudio } from "../audio/index.ts";
import { type EmotionalState, MECHANICS, type MechanicId, SIM_DT } from "../content/index.ts";
import { QuietHoursEngine } from "../game/index.ts";
import { SCENE_DENSITY_COPY } from "../narrative/index.ts";
import { QuietHoursRenderer } from "../render/index.ts";
import { QuietHoursUi } from "../ui/index.ts";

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
  private pointerActive = false;
  private pointerX = 0.5;
  private pointerY = 0.5;
  private pointerVelocity = 0;
  private pointerTension = 0;
  private lastHoveredIdx = -1;
  private lastScoreKey = "";
  private disposed = false;

  private readonly handleResizeBound: () => void;
  private readonly handleKeyDownBound: (ev: KeyboardEvent) => void;
  private readonly handleKeyUpBound: (ev: KeyboardEvent) => void;
  private readonly handlePointerDownBound: (ev: PointerEvent) => void;
  private readonly handlePointerMoveBound: (ev: PointerEvent) => void;
  private readonly handlePointerUpBound: () => void;
  private readonly handlePointerLeaveBound: () => void;

  constructor(
    glCanvas: HTMLCanvasElement,
    inkCanvas: HTMLCanvasElement,
    uiRoot: HTMLElement,
    autoStart = true,
  ) {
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
    this.ui = new QuietHoursUi(
      uiRoot,
      this.engine,
      () => this.unlockAudio(),
      (normX) => this.audio.playHoverDetent(normX, (normX - 0.5) * 1.1),
    );

    this.engine.bus.on("foley", (cue) => {
      this.audio.playFoley(cue);
      const snap = this.engine.snapshot();
      this.renderer.spawnInteractionBurst(snap.bloomFocus[0], snap.bloomFocus[1], cue === "bloom" || cue === "echo");
    });
    this.engine.bus.on("emotion", (emo) => this.audio.setEmotion(emo));
    this.engine.bus.on("choice", ({ honest, truthsSpoken }) =>
      this.audio.triggerChoiceBloom(honest, truthsSpoken),
    );
    this.engine.bus.on("change", () => {
      this.audio.applySettings(this.engine.settings);
      const snap = this.engine.snapshot();
      this.audio.syncScene(snap, this.engine.state, this.pointerTelemetry(), this.engine.page === "ending");
      const meta = MECHANICS[snap.id];
      const nextScoreKey = `${this.engine.page}:${meta.actId}:${snap.id}:${this.engine.state.activeEnding ?? ""}`;
      if (this.lastScoreKey && nextScoreKey !== this.lastScoreKey) {
        this.audio.triggerSceneTransitionBloom(this.engine.page, meta.actId, this.engine.state.activeEnding);
      }
      this.lastScoreKey = nextScoreKey;
      this.ui.sync(snap);
    });

    this.handleResizeBound = () => this.resize();
    this.handleKeyDownBound = (ev) => {
      this.unlockAudio();
      if (this.engine.onKeyDown(ev.code)) {
        ev.preventDefault();
      }
    };
    this.handleKeyUpBound = (ev) => this.engine.onKeyUp(ev.code);
    this.handlePointerDownBound = (ev) => {
      this.unlockAudio();
      this.pointerDown = true;
      this.pointerActive = true;
      const [nx, ny] = this.renderer.clientToNormalized(ev.clientX, ev.clientY);
      this.recordPointerMotion(nx, ny);

      if (this.engine.page === "title") {
        // Clicking the open Title harbour sketchbook softly blooms warm light & welcomes the player
        this.renderer.spawnBeckonRipple(nx, ny, true);
        this.audio.triggerWelcomeBreath(nx);
        return;
      }

      const snap = this.engine.snapshot();
      const hitInfo = this.renderer.resolveInteractiveHit(snap, nx, ny);
      if (hitInfo.hit) {
        // Generous magnetic snap ensures zero finicky misses on mouse or touch
        this.renderer.spawnInteractionBurst(hitInfo.snappedX, hitInfo.snappedY, true);
        this.renderer.spawnBeckonRipple(hitInfo.snappedX, hitInfo.snappedY, true);
        this.engine.setPointer(hitInfo.snappedX, hitInfo.snappedY, true, true);
      } else {
        // Zero dead clicks: luminous ink-and-paper ripple + curving charcoal filament + stereo musical nudge
        this.renderer.spawnGuidingFilament(nx, ny, hitInfo.targetX, hitInfo.targetY);
        this.audio.playGentleNudge((hitInfo.targetX - 0.5) * 1.44);
        this.engine.setPointer(nx, ny, true, true);
      }
    };
    this.handlePointerMoveBound = (ev) => {
      this.pointerActive = true;
      const [nx, ny] = this.renderer.clientToNormalized(ev.clientX, ev.clientY);
      this.recordPointerMotion(nx, ny);
      if (this.pointerDown && this.pointerVelocity > 0.14) {
        this.audio.playPaperRustle(this.pointerVelocity, (nx - 0.5) * 1.4);
      }
      this.engine.setPointer(nx, ny, this.pointerDown, false);
    };
    this.handlePointerUpBound = () => {
      this.pointerDown = false;
      this.engine.setPointer(this.pointerX, this.pointerY, false, false);
    };
    this.handlePointerLeaveBound = () => {
      this.pointerActive = false;
      this.lastHoveredIdx = -1;
    };

    window.addEventListener("resize", this.handleResizeBound);
    window.addEventListener("keydown", this.handleKeyDownBound);
    window.addEventListener("keyup", this.handleKeyUpBound);
    this.inkCanvas.addEventListener("pointerdown", this.handlePointerDownBound);
    window.addEventListener("pointermove", this.handlePointerMoveBound);
    window.addEventListener("pointerup", this.handlePointerUpBound);
    this.inkCanvas.addEventListener("pointerleave", this.handlePointerLeaveBound);

    this.resize();
    const snap = this.engine.snapshot();
    this.ui.sync(snap, true);
    if (autoStart) {
      this.startLoop();
    }
  }

  start(): void {
    if (!this.disposed && !this.manualClock && !this.rafId) {
      this.startLoop();
    }
  }

  private pointerTelemetry() {
    return {
      x: this.pointerX,
      y: this.pointerY,
      velocity: this.pointerVelocity,
      down: this.pointerDown,
      tension: this.pointerTension,
    };
  }

  private recordPointerMotion(nx: number, ny: number): void {
    const dist = Math.hypot(nx - this.pointerX, ny - this.pointerY);
    this.pointerX = nx;
    this.pointerY = ny;
    this.pointerVelocity = Math.min(1, this.pointerVelocity * 0.65 + dist * 6.5);
  }

  private unlockAudio(): void {
    const wasRunning = this.audio.running;
    this.audio.unlock();
    this.audio.applySettings(this.engine.settings);
    const snap = this.engine.snapshot();
    this.audio.syncScene(snap, this.engine.state, this.pointerTelemetry(), this.engine.page === "ending");
    if (!wasRunning) {
      this.audio.triggerWelcomeBreath(this.pointerX);
    }
  }

  resize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.renderer.resize(w, h, window.devicePixelRatio || 1, this.engine.settings.graphicsQuality);
    if (!this.disposed) {
      this.renderFrame(0, this.engine.snapshot());
    }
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

  /** Steps deterministic fixed simulation ticks for QA or frame captures. */
  stepSeconds(seconds: number, draw = true): void {
    const steps = Math.max(1, Math.round(seconds / SIM_DT));
    let snap = this.engine.snapshot();
    for (let i = 0; i < steps; i++) {
      this.pointerVelocity *= 0.92;
      snap = this.engine.stepFixed(SIM_DT);
      this.audio.syncScene(snap, this.engine.state, this.pointerTelemetry(), this.engine.page === "ending");
      this.audio.step(SIM_DT);
    }
    if (draw) {
      this.renderFrame(Math.min(seconds, 0.5), snap);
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

  private renderFrame(dt: number, snap: ReturnType<QuietHoursEngine["snapshot"]>): void {
    const safeDt = dt > 0 ? dt : SIM_DT;
    const meta = MECHANICS[snap.id];
    const guidance = this.audio.syncMusicalGuidance(
      this.engine.page,
      meta.actId,
      this.engine.state.activeEnding,
      snap.primitives,
      this.pointerX,
      this.pointerY,
      snap.progress,
      snap.readyToResolve,
      safeDt,
    );
    if (guidance.beckoned && this.engine.page === "play" && this.engine.modal === "none") {
      this.renderer.spawnBeckonRipple(guidance.targetX, guidance.targetY, true);
    }

    const reactivity = this.audio.sampleReactivity(safeDt);
    const hint = SCENE_DENSITY_COPY[snap.id].marginWhisper;
    const { atm, spring } = this.renderer.render(
      dt,
      this.engine.page,
      snap,
      this.engine.settings,
      reactivity,
      {
        x: this.pointerX,
        y: this.pointerY,
        down: this.pointerDown,
        active: this.pointerActive,
      },
      hint,
    );

    this.pointerTension = spring.tension;
    if (spring.hoveredIndex !== this.lastHoveredIdx) {
      if (spring.hoveredIndex >= 0 && this.engine.page === "play" && this.engine.modal === "none") {
        this.audio.playHoverDetent(spring.hoverPitch, (this.pointerX - 0.5) * 1.4);
      }
      this.lastHoveredIdx = spring.hoveredIndex;
    }

    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--qh-paper", atm.paperHex);
    rootStyle.setProperty("--qh-ink", atm.inkHex);
    rootStyle.setProperty("--qh-muted", atm.inkMutedHex);
    rootStyle.setProperty("--qh-accent", atm.accentHex);
    rootStyle.setProperty("--qh-wash", atm.washPrimaryRgba(0.16));
  }

  private startLoop(): void {
    this.lastTs = performance.now();
    const tick = (now: number) => {
      if (this.disposed || this.manualClock) return;
      const frameDt = Math.min(0.1, Math.max(0, (now - this.lastTs) / 1000));
      this.lastTs = now;
      let snap = this.engine.snapshot();
      this.engine.loop.advance(frameDt, (dt) => {
        this.pointerVelocity *= 0.92;
        snap = this.engine.stepFixed(dt);
        this.audio.syncScene(snap, this.engine.state, this.pointerTelemetry(), this.engine.page === "ending");
        this.audio.step(dt);
      });
      this.renderFrame(frameDt, snap);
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
    this.inkCanvas.removeEventListener("pointerdown", this.handlePointerDownBound);
    window.removeEventListener("pointermove", this.handlePointerMoveBound);
    window.removeEventListener("pointerup", this.handlePointerUpBound);
    this.inkCanvas.removeEventListener("pointerleave", this.handlePointerLeaveBound);
    this.renderer.dispose();
    this.audio.dispose();
  }
}
