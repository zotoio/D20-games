import {
  extractGpuRenderer,
  loadQualityOverride,
  probeQualityPreset,
  ResolutionGovernor,
  saveQualityOverride,
  type QualityOverride,
  type QualityPresetId,
} from "@demos/quality";
import * as THREE from "three";
import { FuryFluffBand } from "../audio/band.ts";
import { TUNING } from "../content/tuning.ts";
import { createSim, type FuryFluffSim, type SimInput } from "../game/sim.ts";
import { FLUFF_QUALITY_CONFIGS, MeadowStage } from "../render/stage.ts";
import { Hud } from "../ui/hud.ts";
import { loadSave, type SaveData, writeSave } from "./storage.ts";

export type AppScreen = "title" | "play" | "paused" | "end";

/**
 * Top-level game coordinator: owns WebGLRenderer, MeadowStage, FuryFluffSim, FuryFluffBand,
 * fixed 1/60s simulation loop, input handling, and clean resource teardown across restarts.
 */
export class App {
  readonly renderer: THREE.WebGLRenderer;
  stage: MeadowStage;
  qualityOverride: QualityOverride = "auto";
  activeQuality: QualityPresetId = "ultra";
  readonly hud: Hud;
  sim: FuryFluffSim;
  band: FuryFluffBand;

  running = true;
  screen: AppScreen = "title";
  private seed: number;
  private save: SaveData;
  private accumulator = 0;
  private lastNow = 0;
  private rafId = 0;
  private disposed = false;
  private governor: ResolutionGovernor;

  private readonly keys = new Set<string>();
  private queuedDodge = false;
  private queuedCharge = false;
  private queuedTaunt = false;
  private overrideInput: Partial<SimInput> | null = null;

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onResizeBound: () => void;
  private readonly onVisibilityBound: () => void;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, initialSeed?: number, autoPlay = false) {
    const params = new URLSearchParams(window.location.search);
    const seedParam = Number(params.get("seed"));
    this.seed = initialSeed ?? (Number.isInteger(seedParam) && seedParam > 0 ? seedParam : 1984);

    const prefersReduced =
      typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.save = loadSave(window.localStorage, prefersReduced);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.qualityOverride = loadQualityOverride("fury-fluff/quality");
    this.activeQuality = probeQualityPreset(
      this.qualityOverride,
      extractGpuRenderer(this.renderer.getContext()),
      "ultra",
    ).preset;
    this.governor = new ResolutionGovernor({
      basePixelRatio: window.devicePixelRatio || 1,
      maxPixelRatio: FLUFF_QUALITY_CONFIGS[this.activeQuality].maxRatio,
      minPixelRatio: this.activeQuality === "mobile" ? 0.75 : 0.65,
    });
    this.renderer.setPixelRatio(this.governor.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.stage = new MeadowStage(this.activeQuality);
    this.stage.reducedMotion = this.save.reducedMotion;
    this.stage.resize(window.innerWidth, window.innerHeight);

    this.sim = createSim(this.seed);
    this.band = new FuryFluffBand(this.seed, this.save.muted);

    this.hud = new Hud(uiRoot, {
      onStart: () => this.startPlay(),
      onRestart: () => this.restart(),
      onResume: () => this.setPaused(false),
      onToggleMute: () => this.toggleMute(),
      onToggleReducedMotion: () => this.toggleReducedMotion(),
      onQuality: (override) => this.setQualityOverride(override),
    });
    this.hud.setQuality(this.qualityOverride, this.activeQuality);

    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onMouseDownBound = (e) => this.handleMouseDown(e);
    this.onResizeBound = () => this.handleResize();
    this.onVisibilityBound = () => this.handleVisibility();

    window.addEventListener("keydown", this.onKeyDownBound);
    window.addEventListener("keyup", this.onKeyUpBound);
    canvas.addEventListener("mousedown", this.onMouseDownBound);
    window.addEventListener("resize", this.onResizeBound);
    document.addEventListener("visibilitychange", this.onVisibilityBound);

    if (autoPlay) {
      this.screen = "play";
      this.hud.setScreens("play");
      this.band.setMode("play");
    } else {
      this.screen = "title";
      this.hud.setScreens("title");
      this.band.setMode("intro");
    }

    // Initial scene sync & frame so title screen shows the live 3D meadow behind the card
    this.stage.sync(this.sim, 0, []);
    this.hud.update(this.sim, 0, this.save.bestScore, this.band.snapshot(), this.save.reducedMotion, []);
    this.renderer.render(this.stage.scene, this.stage.camera);

    this.lastNow = performance.now();
    this.rafId = requestAnimationFrame((now) => this.tick(now));
  }

  private unlockAudioSafe(): void {
    void this.band.unlock().catch(() => {
      // Headless or blocked audio contexts degrade gracefully to silent visuals.
    });
  }

  startPlay(): void {
    this.unlockAudioSafe();
    this.screen = "play";
    this.hud.setScreens("play");
    this.band.setMode("play");
  }

  setPaused(paused: boolean): void {
    if (this.screen !== "play" && this.screen !== "paused") return;
    this.screen = paused ? "paused" : "play";
    this.hud.setScreens(this.screen);
    this.band.setMode(paused ? "paused" : "play");
  }

  toggleMute(): void {
    this.save = { ...this.save, muted: !this.save.muted };
    this.band.setMuted(this.save.muted);
    writeSave(window.localStorage, this.save);
  }

  toggleReducedMotion(): void {
    this.save = { ...this.save, reducedMotion: !this.save.reducedMotion };
    this.stage.reducedMotion = this.save.reducedMotion;
    writeSave(window.localStorage, this.save);
  }

  setQualityOverride(override: QualityOverride): void {
    this.qualityOverride = override;
    saveQualityOverride("fury-fluff/quality", override);
    const next = probeQualityPreset(override, extractGpuRenderer(this.renderer.getContext()), "ultra").preset;
    this.activeQuality = next;
    this.governor = new ResolutionGovernor({
      basePixelRatio: window.devicePixelRatio || 1,
      maxPixelRatio: FLUFF_QUALITY_CONFIGS[next].maxRatio,
      minPixelRatio: next === "mobile" ? 0.75 : 0.65,
    });
    this.renderer.setPixelRatio(this.governor.pixelRatio);
    const reduced = this.stage.reducedMotion;
    this.stage.dispose();
    this.stage = new MeadowStage(next);
    this.stage.reducedMotion = reduced;
    this.stage.resize(window.innerWidth, window.innerHeight);
    this.stage.sync(this.sim, 0, []);
    this.hud.setQuality(this.qualityOverride, this.activeQuality);
  }

  restart(nextSeed?: number): void {
    if (nextSeed !== undefined) this.seed = nextSeed;
    this.sim = createSim(this.seed);
    this.accumulator = 0;
    this.queuedDodge = false;
    this.queuedCharge = false;
    this.queuedTaunt = false;
    this.band.session.looper.clear();
    this.screen = "play";
    this.hud.setScreens("play");
    this.band.setMode("play");
    this.unlockAudioSafe();
    this.stage.sync(this.sim, 0, []);
    this.hud.update(this.sim, 0, this.save.bestScore, this.band.snapshot(), this.save.reducedMotion, []);
  }

  setInputOverride(input: Partial<SimInput> | null): void {
    this.overrideInput = input;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.keys.add(e.code);
    if (this.screen === "title") {
      this.unlockAudioSafe();
      if (e.code === "Enter" || e.code === "Space") {
        e.preventDefault();
        this.startPlay();
      }
      return;
    }

    if (e.code === "KeyM") {
      this.toggleMute();
      return;
    }
    if (e.code === "KeyR") {
      this.restart();
      return;
    }
    if (e.code === "Escape" || e.code === "KeyP") {
      this.setPaused(this.screen === "play");
      return;
    }
    if (this.screen !== "play") return;

    if (e.code === "Space") {
      e.preventDefault();
      this.queuedDodge = true;
    } else if (e.code === "KeyF" || e.code === "Enter") {
      this.queuedCharge = true;
    } else if (e.code === "KeyQ") {
      this.queuedTaunt = true;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleMouseDown(e: MouseEvent): void {
    if (e.button !== 0) return;
    this.unlockAudioSafe();
    if (this.screen === "play") this.queuedCharge = true;
  }

  private handleResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.stage.resize(w, h);
  }

  private handleVisibility(): void {
    if (document.hidden && this.screen === "play") {
      this.setPaused(true);
    }
  }

  private readInput(): SimInput {
    if (this.overrideInput) {
      return {
        moveX: this.overrideInput.moveX ?? 0,
        moveZ: this.overrideInput.moveZ ?? 0,
        dodge: Boolean(this.overrideInput.dodge),
        charge: Boolean(this.overrideInput.charge),
        taunt: Boolean(this.overrideInput.taunt),
        calm: Boolean(this.overrideInput.calm),
      };
    }
    const left = this.keys.has("KeyA") || this.keys.has("ArrowLeft") ? 1 : 0;
    const right = this.keys.has("KeyD") || this.keys.has("ArrowRight") ? 1 : 0;
    const up = this.keys.has("KeyW") || this.keys.has("ArrowUp") ? 1 : 0;
    const down = this.keys.has("KeyS") || this.keys.has("ArrowDown") ? 1 : 0;

    const dodge = this.queuedDodge;
    const charge = this.queuedCharge;
    const taunt = this.queuedTaunt;
    this.queuedDodge = false;
    this.queuedCharge = false;
    this.queuedTaunt = false;

    return {
      moveX: right - left,
      moveZ: down - up,
      dodge,
      charge,
      taunt,
      calm: this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"),
    };
  }

  /** Steps simulation at fixed 1/60s increments (capped at 0.1s catch-up) and optionally renders. */
  frame(dt: number, render = true): void {
    if (this.disposed) return;
    const clamped = Math.min(0.1, Math.max(0, dt));

    const frameEvents = [];
    if (this.screen === "play" && !this.sim.over) {
      this.accumulator += clamped;
      while (this.accumulator >= TUNING.dt) {
        this.sim.step(TUNING.dt, this.readInput());
        frameEvents.push(...this.sim.drainEvents());
        this.accumulator -= TUNING.dt;
        if (this.sim.over) break;
      }

      if (this.sim.score > this.save.bestScore) {
        this.save = { ...this.save, bestScore: this.sim.score };
        writeSave(window.localStorage, this.save);
      }
      if (this.sim.over) {
        this.screen = "end";
        this.hud.setScreens("end");
      }
    }

    this.band.update(clamped, this.sim, frameEvents);
    this.stage.sync(this.sim, clamped, frameEvents);
    this.hud.update(this.sim, clamped, this.save.bestScore, this.band.snapshot(), this.save.reducedMotion, frameEvents);

    if (this.governor.step(clamped).changed) {
      this.renderer.setPixelRatio(this.governor.pixelRatio);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    if (render) {
      this.renderer.render(this.stage.scene, this.stage.camera);
    }
  }

  private tick(now: number): void {
    if (this.disposed) return;
    const dt = (now - this.lastNow) / 1000;
    this.lastNow = now;
    if (this.running) this.frame(dt, true);
    this.rafId = requestAnimationFrame((t) => this.tick(t));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("keydown", this.onKeyDownBound);
    window.removeEventListener("keyup", this.onKeyUpBound);
    this.renderer.domElement.removeEventListener("mousedown", this.onMouseDownBound);
    window.removeEventListener("resize", this.onResizeBound);
    document.removeEventListener("visibilitychange", this.onVisibilityBound);
    this.band.dispose();
    this.stage.dispose();
    this.renderer.dispose();
  }
}
