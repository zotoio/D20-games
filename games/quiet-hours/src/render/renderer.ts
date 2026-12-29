import {
  type AudioEnergyBands,
  type BlendedAtmosphere,
  type EmotionalState,
  PALETTES,
  RENDER_TUNING,
  SILENT_ENERGY_BANDS,
  blendAtmosphere,
} from "../content/index.ts";
import type { GameSettings, GraphicsQuality, SceneSnapshot } from "../world/index.ts";
import { InkSceneRenderer, type RenderPageMode } from "./ink-canvas.ts";
import { type GpuStats, PaperGlRenderer } from "./paper-gl.ts";

export class QuietHoursRenderer {
  private readonly paperGl: PaperGlRenderer;
  private readonly inkCanvas: InkSceneRenderer;
  private fromEmotion: EmotionalState = "overbooked";
  private targetEmotion: EmotionalState = "overbooked";
  private blendT = 1;
  private elapsed = 0;
  private lastQuality: GraphicsQuality = "ultra";
  private lastWidth = 960;
  private lastHeight = 540;
  private lastRawDpr = 1;
  private pointerViewport: [number, number] = [0.5, 0.5];

  constructor(glCanvas: HTMLCanvasElement, inkCanvas: HTMLCanvasElement) {
    this.paperGl = new PaperGlRenderer(glCanvas);
    this.inkCanvas = new InkSceneRenderer(inkCanvas);
  }

  private dprForQuality(rawDpr: number, quality: GraphicsQuality): number {
    const cap = quality === "ultra" ? 2.0 : quality === "high" ? 1.5 : 1.0;
    return Math.min(cap, Math.max(1, rawDpr));
  }

  resize(width: number, height: number, dpr: number, quality: GraphicsQuality = this.lastQuality): void {
    this.lastWidth = width;
    this.lastHeight = height;
    this.lastRawDpr = dpr;
    this.lastQuality = quality;
    const effDpr = this.dprForQuality(dpr, quality);
    this.paperGl.resize(width, height, effDpr);
    this.inkCanvas.resize(width, height, effDpr);
  }

  clientToNormalized(clientX: number, clientY: number): [number, number] {
    return this.inkCanvas.clientToNormalized(clientX, clientY);
  }

  updatePointerFromClient(clientX: number, clientY: number, active: boolean): [number, number] {
    const [vx, vy] = this.inkCanvas.clientToViewport(clientX, clientY);
    this.pointerViewport = [vx, vy];
    this.inkCanvas.setPointer(vx, vy, active);
    return this.inkCanvas.clientToNormalized(clientX, clientY);
  }

  spawnPointerRipple(nx: number, ny: number, hit: boolean): void {
    this.inkCanvas.spawnPointerRipple(nx, ny, hit);
  }

  spawnGuidingFilament(fromX: number, fromY: number, toX: number, toY: number): void {
    this.inkCanvas.spawnGuidingFilament(fromX, fromY, toX, toY);
  }

  recordDragTrail(nx: number, ny: number, active: boolean): void {
    this.inkCanvas.recordDragTrail(nx, ny, active);
  }

  spawnBurst(nx: number, ny: number, count = 12): void {
    this.inkCanvas.spawnBurst(nx, ny, count);
  }

  triggerTransitionGust(dirX = 1, dirY = -0.18): void {
    this.inkCanvas.triggerTransitionGust(dirX, dirY);
  }

  setMaraWalkTarget(nx: number, ny: number): void {
    this.inkCanvas.setMaraWalkTarget(nx, ny);
  }

  triggerCelebration(cx = 0.5, cy = 0.48): void {
    this.inkCanvas.triggerCelebration(cx, cy);
  }

  setGhostHintActive(active: boolean): void {
    this.inkCanvas.setGhostHintActive(active);
  }

  getStageAspect(): number {
    const r = this.inkCanvas.getStageRect();
    return r.w / Math.max(1, r.h);
  }

  getMovementEnergy(): number {
    return this.inkCanvas.getMovementEnergy();
  }

  setTargetEmotion(next: EmotionalState, snap = false): void {
    if (snap) {
      this.fromEmotion = next;
      this.targetEmotion = next;
      this.blendT = 1;
      return;
    }
    if (next !== this.targetEmotion) {
      this.fromEmotion = this.blendT > 0.5 ? this.targetEmotion : this.fromEmotion;
      this.targetEmotion = next;
      this.blendT = 0;
    }
  }

  render(
    dt: number,
    snapshot: SceneSnapshot,
    settings: GameSettings,
    audioEnergy: AudioEnergyBands = SILENT_ENERGY_BANDS,
    pageMode: RenderPageMode = "play",
    actIndex = 0,
  ): BlendedAtmosphere {
    this.elapsed += dt;
    if (settings.graphicsQuality !== this.lastQuality) {
      this.resize(this.lastWidth, this.lastHeight, this.lastRawDpr, settings.graphicsQuality);
    }
    const targetEmo: EmotionalState =
      pageMode === "title" ? "dissociated" : pageMode === "ending" ? "grounded" : snapshot.liveEmotion;
    this.setTargetEmotion(targetEmo);
    this.blendT = Math.min(1, this.blendT + dt * RENDER_TUNING.atmosphereBlendRate);

    const atm = blendAtmosphere(
      PALETTES[this.fromEmotion],
      PALETTES[this.targetEmotion],
      this.blendT,
      settings.highContrastInk,
      settings.reducedMotion,
    );

    const focus: readonly [number, number] =
      pageMode === "title"
        ? [0.72, 0.36]
        : pageMode === "ending"
          ? [0.5, 0.56]
          : (snapshot.targetHint ?? snapshot.bloomFocus);
    const pageNum = pageMode === "title" ? 1.0 : pageMode === "ending" ? 2.0 : 0.0;

    this.paperGl.draw(
      this.elapsed,
      atm,
      focus,
      pageMode === "play" ? snapshot.rainOverride : pageMode === "title" ? 0.22 : 0.0,
      pageMode === "play" ? snapshot.mirrorSplit : undefined,
      settings.reducedMotion,
      settings.graphicsQuality,
      audioEnergy,
      this.pointerViewport,
      pageNum,
    );
    this.inkCanvas.draw(
      dt,
      snapshot,
      atm,
      this.elapsed,
      audioEnergy,
      pageMode,
      settings.dyslexiaFont,
      settings.highContrastInk,
      settings.reducedMotion,
      settings.graphicsQuality,
      actIndex,
    );
    return atm;
  }

  sampleFrame(): { mean: number; spread: number; colour: number; black: number; white: number } | null {
    return this.paperGl.samplePixels();
  }

  getGpuStats(): GpuStats {
    return this.paperGl.getGpuStats();
  }

  dispose(): void {
    this.paperGl.dispose();
  }
}
