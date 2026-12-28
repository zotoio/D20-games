import {
  type BlendedAtmosphere,
  type EmotionalState,
  PALETTES,
  RENDER_TUNING,
  blendAtmosphere,
} from "../content/index.ts";
import type { GameSettings, GraphicsQuality, SceneSnapshot } from "../world/index.ts";
import { InkSceneRenderer } from "./ink-canvas.ts";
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

  render(dt: number, snapshot: SceneSnapshot, settings: GameSettings): BlendedAtmosphere {
    this.elapsed += dt;
    if (settings.graphicsQuality !== this.lastQuality) {
      this.resize(this.lastWidth, this.lastHeight, this.lastRawDpr, settings.graphicsQuality);
    }
    this.setTargetEmotion(snapshot.liveEmotion);
    this.blendT = Math.min(1, this.blendT + dt * RENDER_TUNING.atmosphereBlendRate);

    const atm = blendAtmosphere(
      PALETTES[this.fromEmotion],
      PALETTES[this.targetEmotion],
      this.blendT,
      settings.highContrastInk,
      settings.reducedMotion,
    );

    this.paperGl.draw(
      this.elapsed,
      atm,
      snapshot.bloomFocus,
      snapshot.rainOverride,
      snapshot.mirrorSplit,
      settings.reducedMotion,
      settings.graphicsQuality,
    );
    this.inkCanvas.draw(
      snapshot,
      atm,
      this.elapsed,
      settings.dyslexiaFont,
      settings.highContrastInk,
      settings.reducedMotion,
      settings.graphicsQuality,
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
