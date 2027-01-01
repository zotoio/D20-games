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
import { FACE_IDS, RULES, type FaceId } from "../content/index.ts";
import { IntentReader } from "../game/index.ts";
import { FacetfallStage } from "../render/index.ts";
import { FACETFALL_MECHANICS, type FacetfallGuideCtx, Hud, ShowHowOverlay } from "../ui/index.ts";
import {
  activePressure,
  createSim,
  edgeCross,
  hardDrop,
  moveFocus,
  occupies,
  rotateCube,
  rotateFocusShard,
  setFocus,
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
  film = false;
  cinematic = false;
  private readonly stage: FacetfallStage;
  private readonly hud: Hud;
  private readonly score: FacetfallScore;
  private readonly governor: AdaptiveSession;
  private readonly guidance: GuidanceDirector<FacetfallGuideCtx>;
  readonly coach: GuidanceCoachView<FacetfallGuideCtx>;
  private readonly showhow: ShowHowOverlay;
  private readonly codex: HelpCodex<FacetfallGuideCtx>;
  private last = 0;
  private acc = 0;
  private paceAcc = 0;
  private lastPresent = 0;
  private probeUntil = 0;
  private nextProbe = 0;
  private readonly frameTimes: number[] = [];
  private raf = 0;
  private muted = false;
  private orbitYaw = 0;
  private orbitPitch = 0;
  private dragging = false;
  private swipe = { x: 0, y: 0, t: 0, onWell: false, fingers: 1 };
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private wellDrag = { x: 0, y: 0 };
  private gpuRenderer = "";
  private stuckFor = 0;
  private lastChapter = 1;
  private lastUnlockedCount = 1;
  private readonly warnCooldown = new Map<FaceId, number>();
  private lastCalls = 0;
  private lastTriangles = 0;
  private timelapse = false;
  private timelapseIndex = 0;
  private filmCard: HTMLElement | null = null;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement, seed = 1977) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.gpuRenderer = extractGpuRenderer(this.renderer.getContext());
    this.governor = new AdaptiveSession({
      storageKey: "facetfall/quality",
      gpuRenderer: this.gpuRenderer,
      fpsPolicy: "pace",
      targetFps: 40,
      floorFps: 30,
      raiseHoldSec: 2,
    });
    const budget = DEFAULT_BUDGETS[this.governor.preset];
    this.renderer.setPixelRatio(this.governor.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.info.autoReset = false;
    this.stage = new FacetfallStage(budget, this.renderer);
    this.stage.resize(window.innerWidth, window.innerHeight);
    this.renderer.compile(this.stage.scene, this.stage.camera);
    this.sim = createSim(seed, 1);
    this.score = new FacetfallScore();
    ui.replaceChildren();
    this.hud = new Hud(ui, {
      onStart: () => this.start(),
      onResume: () => this.setPaused(false),
      onRestart: () => this.restart(),
      onHelp: () => this.codex.toggle(),
      onQuality: (value) => this.setQuality(value as QualityOverride),
      onBloodWasm: () => undefined,
      onMute: () => this.toggleMute(),
      onExport: () => this.exportImage(),
      onIntent: (name) => this.touchIntent(name),
      onRelease: (name) => this.touchRelease(name),
      onFocus: (face) => this.focusFace(face),
      onWatchIntro: () => this.watchIntro(),
      onTimelapse: () => this.playTimelapse(),
    });
    this.showhow = new ShowHowOverlay(ui);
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
    document.body.classList.add("title-screen");
    this.loop(0);
  }

  start(): void {
    void this.unlockAudio();
    this.renderer.compile(this.stage.scene, this.stage.camera);
    this.screen = "play";
    this.hud.setTitleVisible(false);
    document.body.classList.remove("title-screen");
    this.sim.paused = false;
    this.stage.sculpture = false;
    this.stage.cinematic = this.cinematic;
  }

  restart(): void {
    this.sim = createSim(this.sim.seed, 1);
    this.moved = this.rotatedShard = this.rotatedCube = this.crossed = this.cleared = false;
    this.lastChapter = 1;
    this.lastUnlockedCount = 1;
    this.warnCooldown.clear();
    this.screen = "play";
    this.hud.setTitleVisible(false);
    this.hud.setFinale(false, this.sim);
    this.hud.setPaused(false);
    document.body.classList.remove("finale-screen");
    this.stage.sculpture = false;
    this.timelapse = false;
    this.coach.setVisible(true);
    this.score.restart();
  }

  presentFinale(): void {
    this.sim.paused = false;
    this.screen = "finale";
    this.stage.sculpture = true;
    this.hud.setPaused(false);
    this.hud.setFinale(true, this.sim);
    this.showhow.setMechanic(null);
    this.coach.setVisible(false);
    document.body.classList.add("finale-screen");
    this.score.playGameOver(this.sim.won);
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
    if (draw) this.draw(Math.max(seconds, 1 / 60));
  }

  wellRect(): { x: number; y: number; w: number; h: number } {
    return this.stage.wellScreenRect(this.canvas, this.sim.focus);
  }

  cubeRect(): { x: number; y: number; w: number; h: number } {
    return this.stage.cubeScreenRect(this.canvas);
  }

  captureAudio(): MediaStream {
    return this.score.captureStream();
  }

  audioState() {
    return this.score.state;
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
      startQuality: this.governor.boot.startPreset,
      stepIndex: this.governor.governor.currentStep,
      targetFps: this.governor.targetFps,
      fpsPolicy: this.governor.fpsPolicy,
      frameP90Ms: this.frameP90(),
      calls: this.lastCalls,
      triangles: this.lastTriangles,
      gpu: this.gpuRenderer,
      glass: this.stage.lookGlass(),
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

  setFilmMode(on: boolean, cinematic = false): void {
    this.film = on;
    this.cinematic = cinematic;
    this.stage.film = on;
    this.stage.cinematic = cinematic;
    this.hud.setTitleVisible(!on);
    if (on) this.coach.setVisible(false);
  }

  setFilmCard(kind: "title" | "end" | null): void {
    if (!this.filmCard) {
      this.filmCard = document.createElement("div");
      this.filmCard.className = "overlay film-card";
      this.canvas.parentElement?.append(this.filmCard);
    }
    this.filmCard.replaceChildren();
    if (!kind) {
      this.filmCard.hidden = true;
      return;
    }
    this.filmCard.hidden = false;
    const h = document.createElement("h1");
    h.textContent = "FACETFALL";
    const p = document.createElement("p");
    p.textContent = kind === "title" ? "Six wells. One lit face." : "Look back at the cube you held.";
    this.filmCard.append(h, p);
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

  private async unlockAudio(): Promise<void> {
    await this.score.unlock();
    this.score.setMuted(this.muted);
  }

  private tick(dt: number): void {
    if (this.timelapse && this.screen === "finale") {
      this.advanceTimelapse();
      return;
    }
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
    this.unstickGuidance(dt);
    const unlockedNow = FACE_IDS.filter((id) => this.sim.faces[id].unlocked).length;
    if (this.sim.chapter !== this.lastChapter || (unlockedNow >= 2 && this.lastUnlockedCount < 2)) {
      this.lastChapter = this.sim.chapter;
      if (this.sim.chapter === 2 || (unlockedNow >= 2 && this.lastUnlockedCount < 2)) {
        this.guidance.replay("rotate_cube");
      }
    }
    this.lastUnlockedCount = unlockedNow;
    this.tickUnfocusedWarnings(dt);
    if (this.sim.won || this.sim.over) {
      this.presentFinale();
    }
  }

  private tickUnfocusedWarnings(dt: number): void {
    for (const id of FACE_IDS) {
      const prev = this.warnCooldown.get(id) ?? 0;
      const next = Math.max(0, prev - dt);
      if (next > 0) this.warnCooldown.set(id, next);
      else this.warnCooldown.delete(id);
      if (id === this.sim.focus) continue;
      const face = this.sim.faces[id];
      if (!face.unlocked || face.pressure < RULES.warnPressure) continue;
      if (next <= 0) {
        this.score.play("warn", id);
        this.warnCooldown.set(id, face.pressure >= RULES.dangerPressure ? 2.4 : 4.2);
      }
    }
  }

  private unstickGuidance(dt: number): void {
    const active = this.guidance.getActiveGuide();
    if (!active) {
      this.stuckFor = 0;
      this.showhow.setMechanic(null);
      return;
    }
    this.showhow.setMechanic(this.film ? null : active.mechanic.id);
    this.stuckFor += dt;
    if (this.stuckFor > 11) {
      this.guidance.skip();
      this.stuckFor = 0;
    }
  }

  flushSimEvents(): void {
    this.handleEvents();
    this.sim.events = [];
  }

  private handleEvents(): void {
    for (const event of this.sim.events) {
      const face = event.face ?? this.sim.focus;
      if (event.type === "shift") this.score.play("shift", face);
      if (event.type === "rotate_shard" || event.type === "rotate_cube") this.score.play("rotate", face);
      if (event.type === "lock") {
        this.score.play("lock", face);
        this.stage.pulse("lock", this.sim, face, event.cells);
      }
      if (event.type === "clear") {
        this.cleared = true;
        this.score.play("clear", face);
        this.stage.pulse("clear", this.sim, face, event.cells, event.rows);
      }
      if (event.type === "warn") this.score.play("warn", face);
      if (event.type === "affinity") {
        this.score.play("affinity", face);
        this.stage.pulse("affinity", this.sim, this.sim.focus);
      }
      if (event.type === "ring") {
        this.score.play("ring", face);
        this.stage.pulse("ring", this.sim, face);
      }
      if (event.type === "cube") {
        this.score.play("cube", face);
        this.stage.pulse("cube", this.sim, face);
      }
      if (event.type === "unlock") this.stage.pulse("unlock", this.sim, face);
      if (event.type === "edge") {
        this.score.play("edge", face);
        this.stage.pulse("edge", this.sim, face);
      }
      this.guidance.notify({ type: event.type }, this.ctx());
    }
    const activeFaces = FACE_IDS.filter((id) => this.sim.faces[id].unlocked).length;
    const speed = 1 + (this.sim.chapter - 1) * 0.25 + Math.min(1.5, this.sim.stats.lines / 18);
    this.score.setTelemetry({
      activeFaces,
      pressure: activePressure(this.sim),
      focus: this.sim.focus,
      intensity: Math.min(1, this.sim.stats.lines / 24),
      chapter: this.sim.chapter,
      lines: this.sim.stats.lines,
      speed,
    });
  }

  private draw(dt: number): void {
    this.noteFrame(dt);
    const frame = this.governor.step(dt);
    const budget = DEFAULT_BUDGETS[this.governor.preset];
    this.stage.applyQuality(budget, frame.view, frame.pixelRatio, this.renderer);
    this.stage.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.stage.film = this.film;
    this.stage.cinematic = this.cinematic;
    this.stage.setOrbit(this.orbitYaw, this.orbitPitch);
    this.stage.sync(this.sim, dt);
    this.renderer.info.reset();
    this.stage.render(this.renderer);
    this.lastCalls = this.renderer.info.render.calls;
    this.lastTriangles = this.renderer.info.render.triangles;
    if (!this.film) this.hud.sync(this.sim);
    this.showhow.tick(dt);
    this.showhow.place(this.stage.wellScreenRect(this.canvas, this.sim.focus));
  }

  private loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    if (this.manual) return;
    const rawDt = this.last ? (now - this.last) / 1000 : 1 / 60;
    const dt = Math.min(0.1, rawDt);
    this.last = now;
    this.acc += dt;
    while (this.acc >= 1 / 60) {
      this.tick(1 / 60);
      this.acc -= 1 / 60;
    }
    if (this.governor.targetFps >= 60) {
      this.paceAcc = 0;
      this.draw(Math.min(0.25, rawDt));
      return;
    }
    const needsProbe = this.governor.targetFps < 40 || this.governor.governor.currentStep > 0;
    if (needsProbe) {
      if (this.nextProbe === 0) this.nextProbe = now + 20000;
      if (now >= this.nextProbe && this.probeUntil === 0) {
        this.probeUntil = now + 3000;
        this.nextProbe = now + 16000;
      }
    }
    if (now < this.probeUntil) {
      this.paceAcc = 0;
      this.draw(Math.min(0.25, rawDt));
      return;
    }
    this.probeUntil = 0;
    const budget = 1 / this.governor.targetFps;
    this.paceAcc += dt;
    if (this.paceAcc + 0.001 < budget) return;
    const stamp = performance.now();
    const presented = this.lastPresent > 0 ? Math.min(0.25, (stamp - this.lastPresent) / 1000) : budget;
    this.paceAcc = Math.min(this.paceAcc - budget, budget);
    this.draw(presented);
  };

  private noteFrame(_dt: number): void {
    const now = performance.now();
    if (this.lastPresent > 0) {
      this.frameTimes.push(now - this.lastPresent);
      if (this.frameTimes.length > 120) this.frameTimes.shift();
    }
    this.lastPresent = now;
  }

  private frameP90(): number {
    if (this.frameTimes.length === 0) return 0;
    const sorted = [...this.frameTimes].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))] ?? 0;
  }

  private touchIntent(name: string): void {
    void this.unlockAudio();
    if (name === "left") this.input.press("ArrowLeft");
    if (name === "right") this.input.press("ArrowRight");
    if (name === "rotR") this.input.press("ArrowUp");
    if (name === "soft") this.input.press("ArrowDown");
    if (name === "hard") this.input.press("Space");
    if (name === "pushL") this.input.press("KeyU");
    if (name === "pushR") this.input.press("KeyO");
    if (name === "cubeL") this.input.press("KeyJ");
    if (name === "cubeR") this.input.press("KeyL");
    if (name === "cubeU") this.input.press("KeyI");
    if (name === "cubeD") this.input.press("KeyK");
    if (name === "pause") this.input.press("Escape");
  }

  private touchRelease(name: string): void {
    if (name === "soft") this.input.release("ArrowDown");
  }

  private toggleMute(): void {
    void this.unlockAudio();
    this.muted = !this.muted;
    this.score.setMuted(this.muted);
    this.hud.setMuted(this.muted);
  }

  private watchIntro(): void {
    void this.unlockAudio();
    this.hud.showIntro();
  }

  private focusFace(face: FaceId): void {
    if (this.screen !== "play") return;
    setFocus(this.sim, face);
    this.rotatedCube = true;
  }

  private playTimelapse(): void {
    this.timelapse = true;
    this.timelapseIndex = 0;
  }

  private advanceTimelapse(): void {
    const frames = this.sim.replay;
    if (frames.length === 0) {
      this.timelapse = false;
      return;
    }
    const frame = frames[Math.min(this.timelapseIndex, frames.length - 1)]!;
    this.sim.focus = frame.focus;
    for (const id of FACE_IDS) {
      const snap = frame.grids[id];
      for (let y = 0; y < snap.length; y++) {
        for (let x = 0; x < snap[y]!.length; x++) {
          const shardId = snap[y]![x];
          this.sim.faces[id].grid[y]![x] = shardId ? { shardId, affinity: id } : null;
        }
      }
    }
    this.timelapseIndex++;
    if (this.timelapseIndex >= frames.length) this.timelapse = false;
  }

  private exportImage(): void {
    this.draw(1 / 60);
    const url = this.canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = "facetfall-sculpture.png";
    a.click();
  }

  private onWell(x: number, y: number): boolean {
    const rect = this.stage.wellScreenRect(this.canvas, this.sim.focus);
    return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  }

  private bind(): void {
    window.addEventListener("keydown", (e) => {
      void this.unlockAudio();
      this.input.press(e.code);
      if (e.code === "Space") e.preventDefault();
    });
    window.addEventListener("keyup", (e) => this.input.release(e.code));
    window.addEventListener("resize", () => {
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.stage.resize(window.innerWidth, window.innerHeight);
    });
    this.canvas.addEventListener("pointerdown", (e) => {
      void this.unlockAudio();
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.dragging = true;
      this.wellDrag = { x: 0, y: 0 };
      this.swipe = {
        x: e.clientX,
        y: e.clientY,
        t: performance.now(),
        onWell: this.onWell(e.clientX, e.clientY),
        fingers: this.pointers.size,
      };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      const previous = this.pointers.get(e.pointerId) ?? { x: e.clientX, y: e.clientY };
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const dx = e.clientX - previous.x;
      const dy = e.clientY - previous.y;
      if (this.screen === "finale") {
        this.orbitYaw += dx * 0.005;
        this.orbitPitch += dy * 0.005;
        return;
      }
      if (this.screen !== "play") return;
      if (this.pointers.size >= 2 || this.swipe.fingers > 1) {
        this.swipe.fingers = 2;
        return;
      }
      if (!this.swipe.onWell) return;
      const rect = this.stage.wellScreenRect(this.canvas, this.sim.focus);
      const cell = Math.max(18, rect.w / RULES.cols);
      this.wellDrag.x += dx;
      this.wellDrag.y += dy;
      let stepped = false;
      while (this.wellDrag.x > cell) {
        moveFocus(this.sim, "right");
        this.moved = true;
        this.wellDrag.x -= cell;
        stepped = true;
      }
      while (this.wellDrag.x < -cell) {
        moveFocus(this.sim, "left");
        this.moved = true;
        this.wellDrag.x += cell;
        stepped = true;
      }
      while (this.wellDrag.y > cell) {
        moveFocus(this.sim, "down");
        this.wellDrag.y -= cell;
        stepped = true;
      }
      if (stepped) {
        this.handleEvents();
        this.sim.events = [];
      }
    });
    const endPointer = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size > 0) return;
      this.dragging = false;
      const dx = e.clientX - this.swipe.x;
      const dy = e.clientY - this.swipe.y;
      const dt = performance.now() - this.swipe.t;
      if (this.screen !== "play") return;
      const flicked = this.flickEdge(e.clientX, dx, dy);
      if (flicked) return;
      const rotateCubeSwipe = !this.swipe.onWell || this.swipe.fingers > 1;
      if (rotateCubeSwipe && Math.hypot(dx, dy) > 42 && dt < 700) {
        if (Math.abs(dx) > Math.abs(dy)) {
          rotateCube(this.sim, dx > 0 ? -1 : 1, 0);
        } else {
          rotateCube(this.sim, 0, dy > 0 ? -1 : 1);
        }
        this.rotatedCube = true;
        this.handleEvents();
        this.sim.events = [];
      } else if (this.swipe.onWell && Math.abs(dx) < 16 && Math.abs(dy) < 16) {
        rotateFocusShard(this.sim, 1);
        this.rotatedShard = true;
        this.handleEvents();
        this.sim.events = [];
      } else if (this.swipe.onWell && dy > 56 && Math.abs(dy) > Math.abs(dx) * 1.4) {
        hardDrop(this.sim);
        this.handleEvents();
        this.sim.events = [];
      }
    };
    this.canvas.addEventListener("pointerup", endPointer);
    this.canvas.addEventListener("pointercancel", endPointer);
  }

  private flickEdge(x: number, dx: number, dy: number): boolean {
    if (this.swipe.fingers > 1 || !this.swipe.onWell || this.sim.chapter < 3) return false;
    const face = this.sim.faces[this.sim.focus];
    if (!face.active) return false;
    const cells = occupies(face.active);
    const rect = this.stage.wellScreenRect(this.canvas, this.sim.focus);
    const outwardLeft = cells.some(([cx]) => cx <= 0) && dx < -28 && (x < rect.x + 12 || dx < -36);
    const outwardRight = cells.some(([cx]) => cx >= RULES.cols - 1) && dx > 28 && (x > rect.x + rect.w - 12 || dx > 36);
    if (outwardLeft && Math.abs(dx) >= Math.abs(dy) && edgeCross(this.sim, "left")) {
      this.crossed = true;
      this.handleEvents();
      this.sim.events = [];
      return true;
    }
    if (outwardRight && Math.abs(dx) >= Math.abs(dy) && edgeCross(this.sim, "right")) {
      this.crossed = true;
      this.handleEvents();
      this.sim.events = [];
      return true;
    }
    return false;
  }
}
