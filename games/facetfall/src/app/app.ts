import {
  GuidanceCoachView,
  GuidanceDirector,
  HelpCodex,
} from "@demos/guidance";
import {
  AdaptiveSession,
  DEFAULT_BUDGETS,
  extractGpuRenderer,
  type QualityOverride,
} from "@demos/quality";
import "@demos/guidance/styles.css";
import * as THREE from "three";
import { FacetfallScore } from "../audio/index.ts";
import { FACE_IDS } from "../content/index.ts";
import { IntentReader } from "../game/index.ts";
import { FacetfallStage } from "../render/index.ts";
import { FACETFALL_MECHANICS, type FacetfallGuideCtx, Hud } from "../ui/index.ts";
import {
  activePressure,
  createSim,
  edgeCross,
  hardDrop,
  moveFocus,
  rotateCube,
  rotateFocusShard,
  stepSim,
  type FacetfallSim,
} from "../world/index.ts";

export type Screen = "title" | "play" | "paused" | "finale";

export class FacetfallApp {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  sim: FacetfallSim;
  screen: Screen = "title";
  manual = false;
  readonly input = new IntentReader();
  moved = false;
  rotatedShard = false;
  rotatedCube = false;
  crossed = false;
  cleared = false;
  private readonly stage: FacetfallStage;
  private readonly hud: Hud;
  private readonly score: FacetfallScore;
  private readonly governor: AdaptiveSession;
  private readonly guidance: GuidanceDirector<FacetfallGuideCtx>;
  readonly coach: GuidanceCoachView<FacetfallGuideCtx>;
  private readonly codex: HelpCodex<FacetfallGuideCtx>;
  private last = 0;
  private acc = 0;
  private raf = 0;
  private muted = false;
  private orbitYaw = 0;
  private orbitPitch = 0;
  private dragging = false;
  private lastPtr = { x: 0, y: 0 };
  private swipe = { x: 0, y: 0, t: 0 };
  private gpuRenderer = "";

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement, seed = 1977) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.gpuRenderer = extractGpuRenderer(this.renderer.getContext());
    this.governor = new AdaptiveSession({ storageKey: "facetfall/quality", gpuRenderer: this.gpuRenderer });
    const budget = DEFAULT_BUDGETS[this.governor.preset];
    this.renderer.setPixelRatio(this.governor.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.stage = new FacetfallStage(budget);
    this.stage.resize(window.innerWidth, window.innerHeight);
    this.sim = createSim(seed, 1);
    this.score = new FacetfallScore();
    ui.replaceChildren();
    this.hud = new Hud(ui, {
      onStart: () => this.start(),
      onResume: () => this.setPaused(false),
      onRestart: () => this.restart(),
      onHelp: () => this.codex.toggle(),
      onQuality: (value) => this.setQuality(value as QualityOverride),
      onMute: () => this.toggleMute(),
      onExport: () => this.exportImage(),
      onIntent: (name) => this.touchIntent(name),
    });
    this.guidance = new GuidanceDirector<FacetfallGuideCtx>({
      gameId: "facetfall",
      mechanics: FACETFALL_MECHANICS,
    });
    this.coach = new GuidanceCoachView(this.guidance, { container: ui });
    this.codex = new HelpCodex(this.guidance, {
      container: ui,
      title: "Facetfall · Help",
      subtitle: "Mechanics, controls, and replayable show-how",
      onOpenChange: (open) => {
        if (open && this.screen === "play") this.setPaused(true);
      },
    });
    this.bind();
    this.hud.setTitleVisible(true);
    this.loop(0);
  }

  start(): void {
    void this.score.unlock();
    this.screen = "play";
    this.hud.setTitleVisible(false);
    this.sim.paused = false;
  }

  restart(): void {
    this.sim = createSim(this.sim.seed, 1);
    this.moved = this.rotatedShard = this.rotatedCube = this.crossed = this.cleared = false;
    this.screen = "play";
    this.hud.setTitleVisible(false);
    this.hud.setFinale(false, this.sim);
    this.hud.setPaused(false);
  }

  setPaused(on: boolean): void {
    if (this.screen === "title" || this.screen === "finale") return;
    this.screen = on ? "paused" : "play";
    this.sim.paused = on;
    this.hud.setPaused(on);
  }

  setQuality(override: QualityOverride): void {
    this.governor.setOverride(override, this.gpuRenderer);
  }

  step(seconds: number, draw = true): void {
    const steps = Math.max(1, Math.round(seconds * 60));
    for (let i = 0; i < steps; i++) this.tick(1 / 60);
    if (draw) this.draw(1 / 60);
  }

  diagnostics() {
    return {
      screen: this.screen,
      chapter: this.sim.chapter,
      focus: this.sim.focus,
      lines: this.sim.stats.lines,
      score: this.sim.stats.score,
      over: this.sim.over,
      won: this.sim.won,
      quality: this.governor.preset,
      override: this.governor.override,
      calls: this.renderer.info.render.calls,
      faces: FACE_IDS.filter((id) => this.sim.faces[id].unlocked).length,
      helpOpen: this.codex.isOpen,
    };
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.stage.dispose();
    this.score.dispose();
    this.renderer.dispose();
  }

  private ctx(): FacetfallGuideCtx {
    return {
      sim: this.sim,
      moved: this.moved,
      rotatedShard: this.rotatedShard,
      rotatedCube: this.rotatedCube,
      crossed: this.crossed,
      cleared: this.cleared,
    };
  }

  private tick(dt: number): void {
    if (this.screen !== "play") return;
    this.sim.events = [];
    const intent = this.input.consume();
    if (intent.pause) this.setPaused(true);
    if (intent.help) this.codex.toggle();
    if (intent.left) {
      moveFocus(this.sim, "left");
      this.moved = true;
    }
    if (intent.right) {
      moveFocus(this.sim, "right");
      this.moved = true;
    }
    if (intent.down) moveFocus(this.sim, "down");
    if (intent.rotL) {
      rotateFocusShard(this.sim, -1);
      this.rotatedShard = true;
    }
    if (intent.rotR) {
      rotateFocusShard(this.sim, 1);
      this.rotatedShard = true;
    }
    if (intent.hard) hardDrop(this.sim);
    if (intent.cubeL) {
      rotateCube(this.sim, -1, 0);
      this.rotatedCube = true;
    }
    if (intent.cubeR) {
      rotateCube(this.sim, 1, 0);
      this.rotatedCube = true;
    }
    if (intent.cubeU) {
      rotateCube(this.sim, 0, 1);
      this.rotatedCube = true;
    }
    if (intent.cubeD) {
      rotateCube(this.sim, 0, -1);
      this.rotatedCube = true;
    }
    if (intent.pushL && edgeCross(this.sim, "left")) this.crossed = true;
    if (intent.pushR && edgeCross(this.sim, "right")) this.crossed = true;
    stepSim(this.sim, dt);
    this.handleEvents();
    this.guidance.update(this.ctx(), dt, this.codex.isOpen);
    if (this.sim.won || this.sim.over) {
      this.screen = "finale";
      this.hud.setFinale(true, this.sim);
    }
  }

  private handleEvents(): void {
    for (const event of this.sim.events) {
      const face = event.face ?? this.sim.focus;
      if (event.type === "shift") this.score.play("shift", face);
      if (event.type === "rotate_shard") this.score.play("rotate", face);
      if (event.type === "lock") this.score.play("lock", face);
      if (event.type === "clear") {
        this.cleared = true;
        this.score.play("clear", face);
      }
      if (event.type === "warn") this.score.play("warn", face);
      if (event.type === "affinity") this.score.play("affinity", face);
      if (event.type === "ring") this.score.play("ring", face);
      if (event.type === "cube") this.score.play("cube", face);
      if (event.type === "edge") this.score.play("edge", face);
      this.guidance.notify({ type: event.type }, this.ctx());
    }
    this.score.setTelemetry({
      activeFaces: FACE_IDS.filter((id) => this.sim.faces[id].unlocked).length,
      pressure: activePressure(this.sim),
      focus: this.sim.focus,
      intensity: Math.min(1, this.sim.stats.lines / 24),
    });
  }

  private draw(dt: number): void {
    const frame = this.governor.step(dt);
    const budget = DEFAULT_BUDGETS[this.governor.preset];
    this.stage.applyQuality(budget, frame.view, frame.pixelRatio, this.renderer);
    this.stage.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.stage.setOrbit(this.orbitYaw, this.orbitPitch);
    this.stage.sync(this.sim, dt);
    this.stage.render(this.renderer);
    this.hud.sync(this.sim);
  }

  private loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    if (this.manual) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    this.acc += dt;
    while (this.acc >= 1 / 60) {
      this.tick(1 / 60);
      this.acc -= 1 / 60;
    }
    this.draw(dt);
  };

  private touchIntent(name: string): void {
    if (name === "left") this.input.press("ArrowLeft");
    if (name === "right") this.input.press("ArrowRight");
    if (name === "rotR") this.input.press("ArrowUp");
    if (name === "hard") this.input.press("Space");
    if (name === "cubeL") this.input.press("KeyJ");
    if (name === "cubeR") this.input.press("KeyL");
  }

  private toggleMute(): void {
    this.muted = !this.muted;
    this.score.setMuted(this.muted);
  }

  private exportImage(): void {
    this.draw(1 / 60);
    const url = this.canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = "facetfall-sculpture.png";
    a.click();
  }

  private bind(): void {
    window.addEventListener("keydown", (e) => {
      this.input.press(e.code);
      if (e.code === "Space") e.preventDefault();
    });
    window.addEventListener("keyup", (e) => this.input.release(e.code));
    window.addEventListener("resize", () => {
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.stage.resize(window.innerWidth, window.innerHeight);
    });
    this.canvas.addEventListener("pointerdown", (e) => {
      this.dragging = true;
      this.lastPtr = { x: e.clientX, y: e.clientY };
      this.swipe = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastPtr.x;
      const dy = e.clientY - this.lastPtr.y;
      this.lastPtr = { x: e.clientX, y: e.clientY };
      if (this.screen === "finale") {
        this.orbitYaw += dx * 0.005;
        this.orbitPitch += dy * 0.005;
      }
    });
    this.canvas.addEventListener("pointerup", (e) => {
      this.dragging = false;
      const dx = e.clientX - this.swipe.x;
      const dy = e.clientY - this.swipe.y;
      const dt = performance.now() - this.swipe.t;
      if (this.screen !== "play") return;
      if (Math.hypot(dx, dy) > 48 && dt < 500) {
        if (Math.abs(dx) > Math.abs(dy)) {
          rotateCube(this.sim, dx > 0 ? -1 : 1, 0);
          this.rotatedCube = true;
        } else {
          rotateCube(this.sim, 0, dy > 0 ? -1 : 1);
          this.rotatedCube = true;
        }
      } else if (Math.abs(dx) > 18) {
        moveFocus(this.sim, dx > 0 ? "right" : "left");
        this.moved = true;
      } else {
        rotateFocusShard(this.sim, 1);
        this.rotatedShard = true;
      }
    });
  }
}
