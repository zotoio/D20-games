import {
  ACTS,
  type BlendedAtmosphere,
  type EmotionalState,
  MECHANICS,
  type MechanicId,
  PALETTES,
  RENDER_TUNING,
  blendAtmosphere,
} from "../content/index.ts";
import type { AudioReactivityFrame, GameSettings, GraphicsQuality, SceneSnapshot, TextDensity } from "../world/index.ts";
import {
  InkSceneRenderer,
  type InteractiveHitResult,
  type PointerRenderInput,
  type PointerSpringResult,
} from "./ink-canvas.ts";
import { type GpuStats, PaperGlRenderer } from "./paper-gl.ts";

export interface RenderFrameResult {
  readonly atm: BlendedAtmosphere;
  readonly spring: PointerSpringResult;
}

export class QuietHoursRenderer {
  private readonly paperGl: PaperGlRenderer;
  private readonly inkCanvas: InkSceneRenderer;
  private fromEmotion: EmotionalState = "overbooked";
  private targetEmotion: EmotionalState = "grounded";
  private blendT = 1;
  private elapsed = 0;
  private lastQuality: GraphicsQuality = "ultra";
  private lastWidth = 960;
  private lastHeight = 540;
  private lastRawDpr = 1;

  // Smooth ink-wash crossfades between scenes, pages, and Acts
  private lastSceneId: MechanicId | null = null;
  private lastActId: string | null = null;
  private lastPage: "title" | "play" | "ending" = "title";
  private transitionAlpha = 0;
  private actBannerText = "";
  private actBannerTimer = 0;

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

  spawnInteractionBurst(nx: number, ny: number, accent = true): void {
    this.inkCanvas.spawnInteractionBurst(nx, ny, accent);
  }

  resolveInteractiveHit(snapshot: SceneSnapshot, nx: number, ny: number): InteractiveHitResult {
    return this.inkCanvas.resolveInteractiveHit(snapshot, nx, ny);
  }

  spawnBeckonRipple(nx: number, ny: number, warm = true): void {
    this.inkCanvas.spawnBeckonRipple(nx, ny, warm);
  }

  spawnGuidingFilament(fromX: number, fromY: number, toX: number, toY: number): void {
    this.inkCanvas.spawnGuidingFilament(fromX, fromY, toX, toY);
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
    page: "title" | "play" | "ending",
    snapshot: SceneSnapshot,
    settings: GameSettings,
    audio: AudioReactivityFrame,
    pointer: PointerRenderInput,
    marginHint: string | null = null,
  ): RenderFrameResult {
    this.elapsed += dt;
    if (settings.graphicsQuality !== this.lastQuality) {
      this.resize(this.lastWidth, this.lastHeight, this.lastRawDpr, settings.graphicsQuality);
    }

    // Trigger gentle ink-wash crossfade & clear lingering filaments when changing pages, scenes, or Acts
    if (page !== this.lastPage) {
      this.transitionAlpha = settings.reducedMotion ? 0.25 : 0.72;
      this.inkCanvas.clearTransientEffects();
      this.lastPage = page;
    }
    if (page === "play" && snapshot.id !== this.lastSceneId) {
      if (this.lastSceneId !== null) {
        this.transitionAlpha = settings.reducedMotion ? 0.22 : 0.68;
        this.inkCanvas.clearTransientEffects();
      }
      const meta = MECHANICS[snapshot.id];
      if (meta.actId !== this.lastActId) {
        const act = ACTS[meta.actId];
        this.actBannerText = `${act.roman} · ${act.title.toUpperCase()} — ${act.district}`;
        this.actBannerTimer = settings.reducedMotion ? 0.8 : 2.3;
        this.lastActId = meta.actId;
      }
      this.lastSceneId = snapshot.id;
    }

    const fadeRate = settings.reducedMotion ? 4.5 : 1.75;
    this.transitionAlpha = Math.max(0, this.transitionAlpha - dt * fadeRate);
    this.actBannerTimer = Math.max(0, this.actBannerTimer - dt);

    // Keep the Title & Ending screens warmly grounded and non-confronting!
    const desiredEmotion: EmotionalState = page === "play" ? snapshot.liveEmotion : "grounded";
    this.setTargetEmotion(desiredEmotion);
    this.blendT = Math.min(1, this.blendT + dt * RENDER_TUNING.atmosphereBlendRate);

    const atm = blendAtmosphere(
      PALETTES[this.fromEmotion],
      PALETTES[this.targetEmotion],
      this.blendT,
      settings.highContrastInk,
      settings.reducedMotion,
    );

    const focus: readonly [number, number] =
      page === "play" ? snapshot.bloomFocus : [0.5 + (pointer.x - 0.5) * 0.14, 0.45 + (pointer.y - 0.5) * 0.1];

    this.paperGl.draw(
      this.elapsed,
      atm,
      focus,
      page === "play" ? snapshot.rainOverride : 0,
      page === "play" ? snapshot.mirrorSplit : 0,
      settings.reducedMotion,
      settings.graphicsQuality,
      audio,
    );

    const actBanner =
      this.actBannerTimer > 0
        ? {
            text: this.actBannerText,
            alpha: Math.min(1, this.actBannerTimer * 0.85) * 0.72,
          }
        : null;

    const spring = this.inkCanvas.draw(
      dt,
      page,
      snapshot,
      atm,
      audio,
      pointer,
      this.elapsed,
      settings.dyslexiaFont,
      settings.highContrastInk,
      settings.reducedMotion,
      settings.graphicsQuality,
      settings.textDensity,
      this.transitionAlpha,
      actBanner,
      marginHint,
    );

    return { atm, spring };
  }

  getStageCoverage(density?: TextDensity): {
    stageHeightRatio: number;
    stageWidthRatio: number;
  } {
    const rect = this.inkCanvas.getStageRect(density);
    return {
      stageHeightRatio: Math.round((rect.h / Math.max(1, this.lastHeight)) * 1000) / 1000,
      stageWidthRatio: Math.round((rect.w / Math.max(1, this.lastWidth)) * 1000) / 1000,
    };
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
