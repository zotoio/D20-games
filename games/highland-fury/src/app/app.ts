import { FixedLoop } from "@demos/core";
import { GuidanceCoachView, GuidanceDirector, HelpCodex } from "@demos/guidance";
import {
  AdaptiveSession,
  DEFAULT_BUDGETS,
  extractGpuRenderer,
  formatAdaptiveHud,
  FramePacer,
  type QualityOverride,
} from "@demos/quality";
import * as THREE from "three";
import { HighlandAudio } from "../audio/sound.ts";
import { PALETTE } from "../content/palette.ts";
import { RULES } from "../content/rules.ts";
import { CHAPTER_COPY, type Chapter } from "../content/story.ts";
import {
  BRUSH_KINDS,
  BRUSHES,
  JUDGE_BOSS,
  MUTATIONS,
  STAGE_IDS,
  STAGES,
  WEIRD_ANOMALIES,
  type BrushKind,
  type MutationKind,
  type StageId,
} from "../content/weird.ts";
import { bots, type BotName } from "../game/bots.ts";
import type { SimEvent } from "../game/events.ts";
import { HighlandFurySim, type SimInput } from "../game/sim.ts";
import { type LoadedOptionalAssets, loadOptionalAssets } from "../render/optional-assets.ts";
import { HighlandStage, type StageSnapshot } from "../render/stage.ts";
import { computeSlowMoTimeScale, STOP_MOTION } from "../render/stop-motion.ts";
import {
  HIGHLAND_MECHANICS,
  type HighlandGuidanceCtx,
  resolveGuidanceWorldTarget,
} from "../ui/guidance-registry.ts";
import {
  type DismissAction,
  HighlandHud,
  resolveEscapeAction,
  resolveOverlayDismissAction,
} from "../ui/hud.ts";
import { HighlandTouchControls } from "../ui/touch.ts";
import { LookControls } from "./look.ts";
import {
  appliedQualityFromGovernor,
  type AppliedQualityView,
  qualityValuesMoved,
} from "./quality-apply.ts";
import { loadSave, persistLineage, recordRunInSave, type SaveData, writeSave } from "./storage.ts";

function createNudgeCowBadge(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const mk = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) => {
    const node = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  };
  const svg = mk("svg", { viewBox: "0 0 36 36", class: "hf-nudge-cow", "aria-hidden": "true" });
  svg.append(
    mk("path", { d: "M6 12 Q4 5 11 9", fill: "none", stroke: "#ece0c6", "stroke-width": 3, "stroke-linecap": "round" }),
    mk("path", { d: "M30 12 Q32 5 25 9", fill: "none", stroke: "#ece0c6", "stroke-width": 3, "stroke-linecap": "round" }),
    mk("circle", { cx: 18, cy: 19, r: 11, fill: "#c96830" }),
    mk("path", { d: "M9 17 Q18 11 27 17 Q22 21 18 17 Q14 21 9 17 Z", fill: "#b05121" }),
    mk("ellipse", { cx: 18, cy: 25, rx: 6.5, ry: 4.2, fill: "#e6c3ab" }),
    mk("circle", { cx: 13.5, cy: 20, r: 1.5, fill: "#1e1612" }),
    mk("circle", { cx: 22.5, cy: 20, r: 1.5, fill: "#1e1612" }),
  );
  return svg;
}

export type ScreenMode = "title" | "play" | "paused" | "over";

export class HighlandFuryApp {
  sim: HighlandFurySim;
  stage: HighlandStage;
  audio: HighlandAudio;
  screen: ScreenMode = "title";
  showLineage = false;
  introVideoOpen = false;
  chapterBannerDismissed = false;

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly look: LookControls;
  private readonly hud: HighlandHud;
  private readonly touch: HighlandTouchControls;
  readonly guidance: GuidanceDirector<HighlandGuidanceCtx>;
  readonly coach: GuidanceCoachView<HighlandGuidanceCtx>;
  readonly codex: HelpCodex<HighlandGuidanceCtx>;
  private readonly fixed = new FixedLoop();
  private readonly keys = new Set<string>();
  private readonly abort = new AbortController();

  private save: SaveData;
  private selectedStageId: StageId = STAGE_IDS[0]!;
  private lastChapter: Chapter | null = null;
  private manualMode = false;
  private rafId: number | null = null;
  private lastRafMs = 0;
  private touchForward = 0;
  private touchStrafe = 0;
  private touchYawDelta = 0;
  private touchPitchDelta = 0;
  private queuedBrush = false;
  private queuedInteract = false;
  private queuedDash = false;
  private queuedCharge = false;
  private queuedTaunt = false;
  private queuedMooShockwave = false;
  private queuedBrushSlot: 1 | 2 | 3 | 0 = 0;
  private overrideInput: SimInput | null = null;
  private toastText = "";
  private toastTimer = 0;
  private lastAppliedQuality: AppliedQualityView | null = null;
  private seedCounter: number;
  private hitStopTimer = 0;
  private slowMoTimer = 0;
  private slowMoImpactPos: { x: number; y: number; z: number } | null = null;
  private realElapsed = 0;
  private shakeIntensity = 0;
  private dustTrailCooldown = 0;
  private introVideoUrl: string | null = null;
  private optionalAssets: LoadedOptionalAssets | null = null;
  private optionalAssetsPromise: Promise<LoadedOptionalAssets> | null = null;
  private pausedByCodex = false;
  private movedDistance = 0;
  private lookedDelta = 0;
  private calmSeconds = 0;
  private lastGuidanceWorldPos: { x: number; z: number } | null = null;
  private disposed = false;
  private readonly governor: AdaptiveSession;
  private readonly frames = new FramePacer();
  private gpuRenderer = "";
  private fps = 60;
  private paceAcc = 0;
  private readonly perf = document.createElement("p");

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, initialSeed: number) {
    this.canvas = canvas;
    this.seedCounter = initialSeed;
    this.save = loadSave();

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced && !this.save.reducedMotion) {
      this.save = { ...this.save, reducedMotion: true };
    }

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "default" });
    this.gpuRenderer = extractGpuRenderer(this.renderer.getContext());
    this.governor = new AdaptiveSession({
      storageKey: "highland-fury/quality",
      gpuRenderer: this.gpuRenderer,
      fpsPolicy: "pace",
      targetFps: 60,
      floorFps: 30,
    });
    this.renderer.setPixelRatio(this.governor.pixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.sim = new HighlandFurySim(initialSeed, undefined, this.save.lineage);
    this.stage = new HighlandStage(this.renderer, this.sim.layout);
    void this.stage.warmup();
    this.perf.className = "perf";
    this.perf.dataset.perf = "";
    uiRoot.append(this.perf);
    this.applyQuality();
    this.audio = new HighlandAudio(initialSeed, this.save.muted);
    this.look = new LookControls(canvas);

    this.hud = new HighlandHud(uiRoot, {
      onPlay: (stageId) => {
        if (stageId && stageId !== this.sim.stageId) {
          this.startStage(stageId);
        } else {
          this.startPlay();
        }
      },
      onSelectStage: (stageId) => {
        this.selectedStageId = stageId;
        this.syncHud();
      },
      onUnlockAllStages: () => this.unlockAllStages(),
      onSkipIntro: () => this.skipToBeach(),
      onRestart: () => this.restart(),
      onReturnTitle: () => this.returnToTitle(),
      onResume: () => this.setPaused(false),
      onToggleMute: () => this.toggleMute(),
      onToggleReducedMotion: () => this.toggleReducedMotion(),
      onSetLookSensitivity: (value) => this.setLookSensitivity(value),
      onToggleLineage: () => {
        this.showLineage = !this.showLineage;
        this.syncHud();
      },
      onCloseLineage: () => {
        this.showLineage = false;
        this.syncHud();
      },
      onSetIntroVideo: (open) => {
        this.introVideoOpen = open;
        this.syncHud();
      },
      onDismissOverlay: () => this.dismissOverlay(),
      onDismissChapterBanner: () => {
        this.chapterBannerDismissed = true;
        this.syncHud();
      },
      onDismissToast: () => {
        this.toastText = "";
        this.toastTimer = 0;
        this.syncHud();
      },
      onSelectBrush: (kind) => this.selectBrush(kind),
      onTriggerMooShockwave: () => this.triggerMooShockwave(),
      onSetQuality: (value) => this.setQuality(value),
      onSetBloodWasm: (on) => this.setBloodWasm(on),
    });

    this.touch = new HighlandTouchControls(canvas, {
      onAudioUnlock: () => {
        void this.audio.unlock();
      },
      onMove: (forward, strafe) => {
        this.touchForward = forward;
        this.touchStrafe = strafe;
      },
      onLookDelta: (yawDelta, pitchDelta) => {
        this.touchYawDelta += yawDelta;
        this.touchPitchDelta += pitchDelta;
      },
      onDirectBrushAtNdc: (ndcX, ndcY) => {
        if (this.screen !== "play") return false;
        const cowId = this.stage.pickCowAtNdc(ndcX, ndcY, this.sim.cows);
        if (cowId === null) return false;
        const brushed = this.sim.brushCowById(cowId);
        if (brushed) {
          const drained = this.sim.drainEvents();
          this.processEvents(drained);
          const gCtx = this.buildGuidanceCtx();
          for (const ev of drained) this.guidance.notify({ type: ev.type }, gCtx);
          this.guidance.update(gCtx, 0, this.screen !== "play");
          this.syncHud();
        }
        return brushed;
      },
      onBrush: () => {
        this.queuedBrush = true;
      },
      onFeed: () => {
        this.queuedInteract = true;
      },
      onMooShockwave: () => {
        this.queuedMooShockwave = true;
      },
      onDash: () => {
        this.queuedDash = true;
      },
      onCharge: () => {
        this.queuedCharge = true;
      },
      onRecenterCamera: () => {
        this.sim.player.pitch = 0;
      },
      onSelectBrushSlot: (slot) => {
        this.queuedBrushSlot = slot;
      },
      onTogglePause: () => {
        this.setPaused(this.screen === "play");
      },
      onToggleLineage: () => {
        this.showLineage = !this.showLineage;
        this.syncHud();
      },
      onSkipIntro: () => this.skipToBeach(),
    });
    this.touch.setSensitivity(this.save.lookSensitivity);
    uiRoot.appendChild(this.touch.root);

    this.guidance = new GuidanceDirector<HighlandGuidanceCtx>({
      gameId: "highland-fury",
      mechanics: HIGHLAND_MECHANICS,
      onChange: (change) => {
        if (change.reason === "start" || change.reason === "step" || change.reason === "replay") {
          const t = resolveGuidanceWorldTarget(this.guidance.getActiveGuide(), this.sim);
          if (t) this.lastGuidanceWorldPos = { x: t.x, z: t.z };
        }
        if (change.reason === "master" && this.screen === "play") {
          void this.audio.unlock().then(() => this.audio.playMoo("happy", 900));
          // Never spawn celebration wool inside the player camera — use the last world target or nearest distant cow.
          const candidate =
            this.lastGuidanceWorldPos ??
            resolveGuidanceWorldTarget(this.guidance.getActiveGuide(), this.sim) ??
            this.findCowAwayFromCamera(1.8);
          this.lastGuidanceWorldPos = null;
          if (candidate && Math.hypot(candidate.x - this.sim.player.x, candidate.z - this.sim.player.z) >= 1.65) {
            this.stage.spawnBurst("wool", candidate.x, 1.0, candidate.z, PALETTE.coatGingerHex);
            this.stage.spawnBrushMicroFibers(candidate.x, 0.96, candidate.z, PALETTE.coatGingerHex, 14, 1);
          }
          this.setToast(`Learned: ${change.mechanic?.title ?? "New trick"}!`);
        }
      },
    });

    this.coach = new GuidanceCoachView(this.guidance, {
      container: uiRoot,
      createMascot: () => createNudgeCowBadge(),
    });

    this.codex = new HelpCodex(this.guidance, {
      container: uiRoot,
      title: "Highland Fury · Field Guide",
      subtitle: "Wool-felt mechanics, mutations & live controls · Replay anytime",
      onOpenChange: (open) => {
        if (open) {
          this.coach.setVisible(false);
          if (this.screen === "play") {
            this.pausedByCodex = true;
            this.setPaused(true);
          }
        } else {
          if (this.pausedByCodex) {
            this.pausedByCodex = false;
            if (this.screen === "paused") this.setPaused(false);
          }
          this.syncGuidanceVisibility();
        }
        this.syncHud();
      },
      onReplay: () => {
        if (this.screen === "paused") this.setPaused(false);
        this.syncGuidanceVisibility();
      },
    });

    this.bindEvents();
    this.handleResize();
    this.renderFrame();
    this.syncHud();
    this.startLoop();
    void this.hydrateOptionalAssets();
  }

  private async hydrateOptionalAssets(): Promise<void> {
    if (this.optionalAssets) {
      this.stage.applyOptionalAssets(this.optionalAssets);
      void this.audio.loadOptionalMoos(this.optionalAssets.manifest);
      return;
    }
    if (!this.optionalAssetsPromise) {
      this.optionalAssetsPromise = loadOptionalAssets();
    }
    const loaded = await this.optionalAssetsPromise;
    if (this.disposed) {
      loaded.dispose();
      return;
    }
    this.optionalAssets = loaded;
    this.stage.applyOptionalAssets(loaded);
    this.introVideoUrl = loaded.introVideoUrl;
    void this.audio.loadOptionalMoos(loaded.manifest);
    this.renderFrame();
    this.syncHud();
  }

  /** Resolves once optional diorama GLB models and textures have been applied to the active stage. */
  async waitForOptionalAssets(): Promise<void> {
    await this.hydrateOptionalAssets();
    await this.stage.warmup();
    this.renderFrame();
  }

  startPlay(): void {
    this.screen = "play";
    this.introVideoOpen = false;
    this.showLineage = false;
    this.lastChapter = this.sim.chapter;
    this.look.setEngaged(true);
    void this.audio.unlock().then(() => {
      this.audio.playMoo("happy", 1200);
      this.audio.playMoo("calf", 0, 320);
    });
    this.syncHud();
  }

  skipToBeach(): void {
    this.sim.skipToBeach();
    this.chapterBannerDismissed = false;
    this.lastChapter = this.sim.chapter;
    if (this.screen === "title") this.startPlay();
    this.setToast("Arrived at the Coastal Beach Pasture!");
    this.renderFrame();
    this.syncHud();
  }

  setPaused(paused: boolean): void {
    if (this.screen === "title" || this.screen === "over") return;
    this.screen = paused ? "paused" : "play";
    if (paused) this.clearTransientInput();
    this.look.setEngaged(!paused);
    this.syncHud();
  }

  private applyDismissAction(action: DismissAction): void {
    switch (action) {
      case "closeIntroVideo":
        this.introVideoOpen = false;
        this.syncHud();
        break;
      case "play":
        if (this.selectedStageId !== this.sim.stageId) {
          this.startStage(this.selectedStageId);
        } else {
          this.startPlay();
        }
        break;
      case "closeLineage":
        this.showLineage = false;
        this.syncHud();
        break;
      case "pause":
        this.setPaused(true);
        break;
      case "resume":
        this.setPaused(false);
        break;
      case "returnTitle":
        this.returnToTitle();
        break;
      case "none":
        break;
    }
  }

  dismissOverlay(): void {
    this.applyDismissAction(
      resolveOverlayDismissAction({
        screen: this.screen,
        watchingIntroVideo: this.introVideoOpen,
        showLineage: this.showLineage,
      }),
    );
  }

  handleEscape(): void {
    this.applyDismissAction(
      resolveEscapeAction({
        screen: this.screen,
        watchingIntroVideo: this.introVideoOpen,
        showLineage: this.showLineage,
      }),
    );
  }

  private clearTransientInput(): void {
    this.keys.clear();
    this.touchForward = 0;
    this.touchStrafe = 0;
    this.touchYawDelta = 0;
    this.touchPitchDelta = 0;
    this.queuedBrush = false;
    this.queuedInteract = false;
    this.queuedDash = false;
    this.queuedCharge = false;
    this.queuedTaunt = false;
    this.queuedMooShockwave = false;
    this.queuedBrushSlot = 0;
    this.touch.cancelActivePointers();
  }

  toggleMute(): void {
    const muted = this.audio.toggleMute();
    this.save = { ...this.save, muted };
    writeSave(this.save);
    this.syncHud();
  }

  toggleReducedMotion(): void {
    this.save = { ...this.save, reducedMotion: !this.save.reducedMotion };
    if (this.save.reducedMotion) {
      this.hitStopTimer = 0;
      this.slowMoTimer = 0;
      this.slowMoImpactPos = null;
      this.shakeIntensity = 0;
    }
    writeSave(this.save);
    this.syncHud();
  }

  setLookSensitivity(value: number): void {
    const clamped = Math.max(0.4, Math.min(2.4, Number.isFinite(value) ? Number(value.toFixed(1)) : 1));
    this.save = { ...this.save, lookSensitivity: clamped };
    this.touch.setSensitivity(clamped);
    writeSave(this.save);
  }

  restart(seed?: number, stageId?: StageId): void {
    const nextSeed = seed ?? ++this.seedCounter;
    const nextStage = stageId ?? this.sim.stageId;
    this.selectedStageId = nextStage;
    this.stage.dispose();
    this.audio.dispose();

    this.sim = new HighlandFurySim(nextSeed, nextStage, this.save.lineage);
    this.stage = new HighlandStage(this.renderer, this.sim.layout);
    this.stage.resize(window.innerWidth, window.innerHeight);
    this.applyQuality();
    this.audio = new HighlandAudio(nextSeed, this.save.muted);
    this.screen = "play";
    this.introVideoOpen = false;
    this.showLineage = false;
    this.chapterBannerDismissed = false;
    this.lastChapter = this.sim.chapter;
    this.clearTransientInput();
    this.toastText = "";
    this.toastTimer = 0;
    this.hitStopTimer = 0;
    this.slowMoTimer = 0;
    this.slowMoImpactPos = null;
    this.realElapsed = 0;
    this.shakeIntensity = 0;
    this.dustTrailCooldown = 0;
    this.movedDistance = 0;
    this.lookedDelta = 0;
    this.calmSeconds = 0;
    this.lastGuidanceWorldPos = null;
    this.look.setEngaged(true);
    void this.audio.unlock();
    if (this.optionalAssets) {
      // Apply cached HQ wool-felt GLBs synchronously so stage switches & restarts never flash fallback meshes!
      this.stage.applyOptionalAssets(this.optionalAssets);
      void this.audio.loadOptionalMoos(this.optionalAssets.manifest);
    } else {
      void this.hydrateOptionalAssets();
    }
    if (!this.manualMode) this.renderFrame();
    this.stage.compileNow();
    if (!this.manualMode) this.renderFrame();
    this.syncHud();
  }

  startStage(stageId: StageId, seed?: number): void {
    this.restart(seed, stageId);
    const sDef = STAGES[stageId];
    this.setToast(`${sDef.numberLabel}: ${sDef.name} — ${sDef.subtitle}`);
    this.syncHud();
  }

  returnToTitle(): void {
    this.screen = "title";
    this.introVideoOpen = false;
    this.showLineage = false;
    this.chapterBannerDismissed = false;
    this.clearTransientInput();
    this.look.setEngaged(false);
    this.syncHud();
  }

  unlockAllStages(): void {
    this.save = { ...this.save, unlockedStageIndex: STAGE_IDS.length - 1 };
    writeSave(this.save);
    this.setToast("All 5 Campaign Stages & Endless Weird Mode unlocked!");
    this.syncHud();
  }

  selectBrush(kind: BrushKind): void {
    if (this.sim.player.activeBrush === kind) return;
    this.sim.selectBrush(kind);
    const drained = this.sim.drainEvents();
    this.processEvents(drained);
    const gCtx = this.buildGuidanceCtx();
    for (const ev of drained) this.guidance.notify({ type: ev.type }, gCtx);
    this.guidance.update(gCtx, 0, this.screen !== "play");
    this.renderFrame();
    this.syncHud();
  }

  triggerMooShockwave(): boolean {
    const fired = this.sim.triggerMooShockwave();
    if (fired) {
      const drained = this.sim.drainEvents();
      this.processEvents(drained);
      const gCtx = this.buildGuidanceCtx();
      for (const ev of drained) this.guidance.notify({ type: ev.type }, gCtx);
      this.guidance.update(gCtx, 0, this.screen !== "play");
      this.renderFrame();
      this.syncHud();
    } else if (this.screen === "play") {
      this.guidance.recordFailure("herd_moo_shockwave");
      this.setToast(
        this.sim.player.mooShockwaveCooldown > 0
          ? `Moo Shockwave recharging (${Math.ceil(this.sim.player.mooShockwaveCooldown)}s)`
          : `Brush ${RULES.mooShockwaveMinBrushed}+ cows first (${this.sim.brushedCowsCount}/${RULES.mooShockwaveMinBrushed})!`,
      );
      this.syncHud();
    }
    return fired;
  }

  /** Deterministically grants a weird mutation to a cow (used by QA showcase / verification scripts). */
  grantMutation(cowIndex: number, mutation: MutationKind): boolean {
    const cow = this.sim.cows[cowIndex];
    if (!cow) return false;
    const added = this.sim.grantMutation(cow, mutation);
    const drained = this.sim.drainEvents();
    this.processEvents(drained);
    const gCtx = this.buildGuidanceCtx();
    for (const ev of drained) this.guidance.notify({ type: ev.type }, gCtx);
    this.guidance.update(gCtx, 0, this.screen !== "play");
    this.renderFrame();
    this.syncHud();
    return added;
  }

  setManual(on: boolean): void {
    this.manualMode = on;
  }

  setInputOverride(input: SimInput | null): void {
    this.overrideInput = input;
  }

  /** Steps simulation deterministically by `seconds` (used by QA hooks). */
  stepSeconds(seconds: number, render = true): void {
    const steps = Math.max(0, Math.round(seconds / RULES.dt));
    for (let i = 0; i < steps; i++) {
      this.tick(RULES.dt);
    }
    if (render) this.renderFrame();
    this.syncHud();
  }

  /** Drives one of the built-in D20 bots for `seconds` (used by QA scripts). */
  playBot(name: BotName, seconds: number, render = true): void {
    if (this.screen === "title") this.screen = "play";
    const steps = Math.max(0, Math.round(seconds / RULES.dt));
    const bot = bots[name];
    for (let i = 0; i < steps && !this.sim.over; i++) {
      this.realElapsed += RULES.dt;
      this.sim.step(RULES.dt, bot(this.sim));
      this.processEvents(this.sim.drainEvents());
      this.stage.stepParticles(RULES.dt);
      this.stage.stepMicroDetail(RULES.dt, RULES.dt, this.realElapsed, this.save.reducedMotion);
      this.updateAudioMood(RULES.dt);
    }
    if (this.sim.over) this.onRoundOver();
    if (render) this.renderFrame();
    this.syncHud();
  }

  /** Deterministically stages a Rage Charge slow-mo micro-detail impact burst for QA inspection & screenshots. */
  triggerSlowMoPreview(x: number, z: number, heavy = true, advanceSec = 0.08): void {
    this.slowMoTimer = STOP_MOTION.slowMoDurationSec * 0.84;
    this.slowMoImpactPos = { x, y: 0.65, z };
    this.shakeIntensity = 0.035;
    this.stage.spawnBurst("bolts", x, 0.58, z);
    this.stage.spawnRageImpactMicroBurst(x, 0.65, z, heavy);
    const steps = Math.max(1, Math.round(advanceSec / RULES.dt));
    for (let i = 0; i < steps; i++) {
      this.realElapsed += RULES.dt;
      this.stage.stepParticles(RULES.dt * 0.35);
      this.stage.stepMicroDetail(RULES.dt, RULES.dt * 0.38, this.realElapsed, this.save.reducedMotion);
    }
    this.renderFrame();
    this.syncHud();
  }

  renderFrame(): void {
    this.stage.render(this.buildSnapshot());
  }

  getDiagnostics(): Record<string, unknown> {
    const gpu = this.stage.getDiagnostics();
    return {
      screen: this.screen,
      stageId: this.sim.stageId,
      chapter: this.sim.chapter,
      over: this.sim.over,
      loseReason: this.sim.loseReason,
      elapsed: Number(this.sim.elapsed.toFixed(2)),
      playerX: Number(this.sim.player.x.toFixed(2)),
      playerZ: Number(this.sim.player.z.toFixed(2)),
      playerYaw: Number(this.sim.player.yaw.toFixed(4)),
      playerPitch: Number(this.sim.player.pitch.toFixed(4)),
      lookSensitivity: this.save.lookSensitivity,
      hearts: this.sim.player.hearts,
      anger: Math.round(this.sim.player.anger),
      centralHp: Math.round(this.sim.centralHp),
      patchesRestored: this.sim.patchesRestored,
      patchesGoal: this.sim.patchesGoal,
      herdFairValue: this.sim.herdFairValue,
      rivalScore: this.sim.rivalScore,
      score: this.sim.score,
      totalBrushes: this.sim.totalBrushes,
      totalFeeds: this.sim.totalFeeds,
      mowersBonked: this.sim.mowersBonked,
      rivalCrashes: this.sim.rivalCrashes,
      cowsAlive: this.sim.aliveCowsCount,
      brushedCows: this.sim.brushedCowsCount,
      activeBrush: this.sim.player.activeBrush,
      activeAnomaly: this.sim.activeAnomaly,
      endlessWave: this.sim.endlessWave,
      totalMutations: this.sim.uniqueMutations.length,
      mooShockwavesFired: this.sim.mooShockwavesFired,
      mooShockwaveReady: this.sim.mooShockwaveReady,
      bossActive: this.sim.judgeBoss.active,
      bossSpringsLeft: this.sim.judgeBoss.springs,
      driftBuoys: this.sim.driftBuoys.length,
      tapeRibbons: this.sim.tapeRibbons.length,
      unlockedStageIndex: this.save.unlockedStageIndex,
      hallOfFameCount: this.save.hallOfFame.length,
      activeCalmRadiusBonus: this.sim.activeCalmRadiusBonus,
      gateOpen: this.sim.gateOpen,
      showLineage: this.showLineage,
      introVideoAvailable: Boolean(this.introVideoUrl),
      assetsReady: Boolean(this.optionalAssets),
      guidanceActive: this.guidance.getActiveGuide()?.mechanic.id ?? null,
      guidanceUnlockedCount: this.guidance.getCodexEntries().filter((e) => e.progress.unlocked).length,
      guidanceMasteredCount: this.guidance.getCodexEntries().filter((e) => e.progress.mastered).length,
      guidanceTotalCount: this.guidance.getMechanics().length,
      codexOpen: this.codex.isOpen,
      audio: this.audio.diagnostics,
      ...gpu,
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.abort.abort();
    this.coach.dispose();
    this.codex.dispose();
    this.guidance.dispose();
    this.look.dispose();
    this.touch.dispose();
    this.stage.dispose();
    this.optionalAssets?.dispose();
    this.optionalAssets = null;
    this.optionalAssetsPromise = null;
    this.audio.dispose();
    this.renderer.dispose();
  }

  private bindEvents(): void {
    const o = { signal: this.abort.signal };
    const onViewportChange = () => {
      this.clearTransientInput();
      this.handleResize();
      this.syncHud();
    };
    window.addEventListener("resize", onViewportChange, o);
    window.addEventListener("orientationchange", onViewportChange, o);
    window.addEventListener(
      "blur",
      () => {
        this.clearTransientInput();
        this.lastRafMs = 0;
      },
      o,
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) {
          this.clearTransientInput();
          this.lastRafMs = 0;
        }
      },
      o,
    );

    window.addEventListener(
      "keydown",
      (e) => {
        if (e.code === "KeyM" && !e.metaKey && !e.ctrlKey && !e.altKey) {
          this.toggleMute();
          return;
        }
        if (e.code === "KeyL" && this.screen !== "title" && !e.metaKey && !e.ctrlKey && !e.altKey) {
          this.showLineage = !this.showLineage;
          this.syncHud();
          return;
        }
        if (e.code === "KeyR" && this.screen !== "title" && !e.metaKey && !e.ctrlKey && !e.altKey) {
          this.restart();
          return;
        }
        if (e.code === "Escape") {
          if (this.codex.isOpen) return;
          this.handleEscape();
          return;
        }
        if (e.code === "KeyP" && !e.metaKey && !e.ctrlKey && !e.altKey) {
          if (this.codex.isOpen) return;
          if (this.screen === "play") this.setPaused(true);
          else if (this.screen === "paused") this.setPaused(false);
          return;
        }
        if (this.screen !== "play") return;

        this.keys.add(e.code);
        if (e.code === "KeyB") this.queuedBrush = true;
        if (e.code === "KeyE") this.queuedInteract = true;
        if (e.code === "Space") {
          e.preventDefault();
          this.queuedDash = true;
        }
        if (e.code === "KeyF" || e.code === "Enter") this.queuedCharge = true;
        if (e.code === "KeyQ") this.queuedTaunt = true;
        if (e.code === "KeyV") this.queuedMooShockwave = true;
        if (e.code === "Digit1") this.queuedBrushSlot = 1;
        if (e.code === "Digit2") this.queuedBrushSlot = 2;
        if (e.code === "Digit3") this.queuedBrushSlot = 3;
      },
      o,
    );

    window.addEventListener(
      "keyup",
      (e) => {
        this.keys.delete(e.code);
      },
      o,
    );

    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault(), o);
    this.canvas.addEventListener(
      "mousedown",
      (e) => {
        if (this.screen !== "play") return;
        void this.audio.unlock();
        if (e.button === 2) {
          this.queuedBrush = true;
        } else if (e.button === 0 && this.look.locked) {
          if (this.sim.player.anger >= RULES.rageChargeCost) {
            this.queuedCharge = true;
          } else {
            this.queuedBrush = true;
          }
        }
      },
      o,
    );
  }

  private handleResize(): void {
    this.stage.resize(window.innerWidth, window.innerHeight);
    this.applyQuality();
  }

  private applyQuality(): void {
    this.governor.setViewport(window.innerWidth || 1, window.innerHeight || 1);
    this.governor.setBasePixelRatio(window.devicePixelRatio || 1);
    const budget = DEFAULT_BUDGETS[this.governor.preset];
    const view = this.governor.view;
    this.stage.applyQuality({
      pixelRatio: this.governor.pixelRatio,
      farScale: view.farScale,
      fogScale: view.fogScale,
      shadowScale: view.shadowScale,
      postScale: view.postScale,
      particleScale: view.particleScale,
      shadowMapSize: budget.shadowMapSize,
      lite: this.governor.preset === "mobile",
    });
    this.lastAppliedQuality = appliedQualityFromGovernor(this.governor.pixelRatio, view);
    this.governor.publish();
    this.perf.textContent = formatAdaptiveHud({
      preset: this.governor.preset,
      override: this.governor.override,
      fps: this.fps,
      targetFps: this.governor.targetFps,
    });
  }

  setBloodWasm(on: boolean): void {
    this.save = { ...this.save, bloodWasm: on };
    writeSave(this.save);
    this.syncHud();
  }

  setQuality(value: string): void {
    const override = (["auto", "mobile", "low", "medium", "high", "ultra"] as const).includes(
      value as QualityOverride,
    )
      ? (value as QualityOverride)
      : "auto";
    this.governor.setOverride(override, this.gpuRenderer);
    this.applyQuality();
    this.stage.resize(window.innerWidth, window.innerHeight);
    this.syncHud();
  }

  private startLoop(): void {
    const loop = (nowMs: number) => {
      this.rafId = requestAnimationFrame(loop);
      this.codex.pollGamepad();
      if (this.manualMode) {
        this.lastRafMs = nowMs;
        return;
      }
      const dt = this.lastRafMs > 0 ? Math.min(0.08, (nowMs - this.lastRafMs) / 1000) : RULES.dt;
      this.lastRafMs = nowMs;
      this.realElapsed += dt;
      this.fps = this.fps * 0.9 + (1 / Math.max(dt, 1 / 240)) * 0.1;
      const qualityFrame = this.governor.step(dt);
      const nextQuality = appliedQualityFromGovernor(qualityFrame.pixelRatio, qualityFrame.view);
      if (qualityValuesMoved(this.lastAppliedQuality, nextQuality)) this.applyQuality();
      else this.perf.textContent = formatAdaptiveHud({
        preset: this.governor.preset,
        override: this.governor.override,
        fps: this.fps,
        targetFps: this.governor.targetFps,
      });
      this.paceAcc += dt;
      if (!this.frames.step(dt, this.governor.targetFps)) return;
      const frameDt = Math.min(0.08, this.paceAcc);
      this.paceAcc = 0;

      if (this.screen === "play") {
        // Brief tactile hit-stop on heavy impacts (suppressed when reducedMotion is enabled).
        if (this.hitStopTimer > 0 && !this.save.reducedMotion) {
          this.hitStopTimer = Math.max(0, this.hitStopTimer - frameDt);
          this.stage.stepParticles(frameDt * 0.25);
          this.stage.stepMicroDetail(frameDt, frameDt * 0.25, this.realElapsed, this.save.reducedMotion);
          this.renderFrame();
          return;
        }

        // Microsecond-feel bullet-time slow-mo on Rage Charge impacts: dips simulation timeScale to ~0.18x
        // while rendering locked 60 fps macro lean-in, sparks, tin gears & wool shockwave ring!
        if (this.slowMoTimer > 0 && !this.save.reducedMotion) {
          const timeScale = computeSlowMoTimeScale(
            this.slowMoTimer,
            STOP_MOTION.slowMoDurationSec,
            STOP_MOTION.slowMoMinScale,
          );
          this.slowMoTimer = Math.max(0, this.slowMoTimer - frameDt);
          if (this.slowMoTimer <= 0) this.slowMoImpactPos = null;
          this.shakeIntensity = Math.max(0, this.shakeIntensity - frameDt * 0.42);
          this.fixed.advance(frameDt * timeScale, (stepDt) => this.tick(stepDt, false));
          const effectDt = frameDt * Math.max(0.28, timeScale);
          this.stage.stepParticles(effectDt);
          this.stage.stepMicroDetail(frameDt, effectDt, this.realElapsed, this.save.reducedMotion);
          this.renderFrame();
          this.syncHud();
          return;
        }

        this.fixed.advance(frameDt, (stepDt) => this.tick(stepDt, true));
        this.renderFrame();
        this.syncHud();
      } else {
        this.stage.stepMicroDetail(frameDt, frameDt, this.realElapsed, this.save.reducedMotion);
        this.updateAudioMood(frameDt);
      }
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private tick(dt: number, stepVisuals = true): void {
    if (this.manualMode) {
      this.realElapsed += dt;
      if (this.slowMoTimer > 0) {
        this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
        if (this.slowMoTimer <= 0) this.slowMoImpactPos = null;
      }
    }
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0) this.toastText = "";
    }
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 0.48);
    this.dustTrailCooldown = Math.max(0, this.dustTrailCooldown - dt);

    if (this.screen !== "play") return;

    const input = this.overrideInput ?? this.readPlayerInput(dt);
    const prevX = this.sim.player.x;
    const prevZ = this.sim.player.z;
    const prevYaw = this.sim.player.yaw;
    const prevPitch = this.sim.player.pitch;
    this.sim.step(dt, input);
    if (this.sim.chapter !== this.lastChapter) {
      this.chapterBannerDismissed = false;
      this.lastChapter = this.sim.chapter;
    }
    const stepMove = Math.hypot(this.sim.player.x - prevX, this.sim.player.z - prevZ);
    if (stepMove > 0.0005 && stepMove < 2.5) this.movedDistance += stepMove;
    this.lookedDelta +=
      Math.abs(this.sim.player.yaw - prevYaw) + Math.abs(this.sim.player.pitch - prevPitch);
    if (this.sim.player.calm) this.calmSeconds += dt;
    const drained = this.sim.drainEvents();
    this.processEvents(drained);
    const gCtx = this.buildGuidanceCtx();
    for (const ev of drained) {
      this.guidance.notify({ type: ev.type }, gCtx);
    }
    this.guidance.update(gCtx, dt, this.screen !== "play" || this.codex.isOpen);

    // Emit periodic hoof dust puffs during Highland Rage Charge & Barnacle charge!
    if (this.dustTrailCooldown <= 0) {
      if (this.sim.player.rageTimer > 0) {
        const dustColor = this.sim.player.z > RULES.pastureMaxZ ? PALETTE.drySandHex : PALETTE.farmDirtHex;
        this.stage.spawnBurst("dust", this.sim.player.x, 0.14, this.sim.player.z, dustColor);
        this.dustTrailCooldown = 0.09;
      } else if (this.sim.rivalBull.state === "charge") {
        this.stage.spawnBurst("dust", this.sim.rivalBull.x, 0.18, this.sim.rivalBull.z, PALETTE.drySandHex);
        this.dustTrailCooldown = 0.11;
      }
    }

    if (stepVisuals) {
      this.stage.stepParticles(dt);
      this.stage.stepMicroDetail(dt, dt, this.realElapsed, this.save.reducedMotion);
    }
    this.updateAudioMood(dt);

    if (this.sim.over) {
      this.onRoundOver();
    }
  }

  private triggerImpactFeel(hitStopSec: number, shakeAmp: number): void {
    if (this.save.reducedMotion) return;
    if (!this.manualMode) {
      this.hitStopTimer = Math.max(this.hitStopTimer, hitStopSec);
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, shakeAmp);
  }

  private triggerSlowMoImpact(x: number, z: number, heavy: boolean): void {
    this.stage.spawnRageImpactMicroBurst(x, 0.65, z, heavy);
    if (this.save.reducedMotion || this.manualMode) return;
    this.slowMoTimer = Math.max(this.slowMoTimer, STOP_MOTION.slowMoDurationSec);
    this.slowMoImpactPos = { x, y: 0.65, z };
  }

  private readPlayerInput(dt: number): SimInput {
    const keyFwd =
      (this.keys.has("KeyW") || this.keys.has("ArrowUp") ? 1 : 0) -
      (this.keys.has("KeyS") || this.keys.has("ArrowDown") ? 1 : 0);
    const keyStr =
      (this.keys.has("KeyD") || this.keys.has("ArrowRight") ? 1 : 0) -
      (this.keys.has("KeyA") || this.keys.has("ArrowLeft") ? 1 : 0);
    const fwd = Math.max(-1, Math.min(1, keyFwd + this.touchForward));
    const str = Math.max(-1, Math.min(1, keyStr + this.touchStrafe));
    const lookDelta = this.look.takeLook(dt);
    const tYaw = this.touchYawDelta;
    const tPitch = this.touchPitchDelta;
    this.touchYawDelta = 0;
    this.touchPitchDelta = 0;

    const input: SimInput = {
      forward: fwd,
      strafe: str,
      yawDelta: -lookDelta.x * 0.0024 - tYaw,
      pitchDelta: -lookDelta.y * 0.0021 - tPitch,
      calm: this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"),
      brush: this.queuedBrush,
      interact: this.queuedInteract,
      dash: this.queuedDash,
      charge: this.queuedCharge,
      taunt: this.queuedTaunt,
      mooShockwave: this.queuedMooShockwave,
      brushSlot: this.queuedBrushSlot === 0 ? undefined : this.queuedBrushSlot,
    };

    this.queuedBrush = false;
    this.queuedInteract = false;
    this.queuedDash = false;
    this.queuedCharge = false;
    this.queuedTaunt = false;
    this.queuedMooShockwave = false;
    this.queuedBrushSlot = 0;
    return input;
  }

  private processEvents(events: readonly SimEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case "brush":
          this.audio.trigger("brush", 0.95, Math.max(0, ev.combo - 1));
          this.audio.playMoo(ev.groomed < 0.35 ? "grumpy" : ev.isCalf ? "calf" : "happy", 700);
          this.stage.spawnBurst("wool", ev.x, 1.05, ev.z, ev.coatHex);
          this.stage.spawnBrushMicroFibers(ev.x, 1.02, ev.z, ev.coatHex, 38, ev.combo);
          this.setToast(
            ev.combo >= 2
              ? `Brushed ${ev.cowName} (${Math.round(ev.groomed * 100)}%) · ${ev.combo}× FLUFF COMBO — £${ev.value}!`
              : `Brushed ${ev.cowName} (${Math.round(ev.groomed * 100)}%) — Worth £${ev.value}!`,
          );
          break;
        case "glamour":
          this.audio.playMutationChime();
          this.stage.spawnBurst("petals", ev.x, 1.2, ev.z, ev.glamourTier === "crown" ? 0xf0c45a : 0x2f6f78);
          this.setToast(
            ev.glamourTier === "crown"
              ? `${ev.cowName} earned a Show-Ring Crown and runway glow!`
              : `${ev.cowName} put on Coastal Shades!`,
          );
          break;
        case "snort":
          this.audio.trigger("snort", 0.8);
          break;
        case "feed":
          this.audio.trigger("feed", 1);
          this.audio.playMoo(ev.isCalf ? "calf" : "happy", 650);
          this.stage.spawnBurst("petals", ev.x, 0.85, ev.z);
          this.setToast(`Fed ${ev.cowName} (+£${ev.bonus} Fair Value)`);
          break;
        case "pickupFood":
          this.audio.trigger("pickupFood", 0.8);
          break;
        case "pickupSeed":
          this.audio.trigger("pickupSeed", 0.9);
          break;
        case "plant":
          this.audio.trigger("plant", 1);
          this.stage.spawnBurst("petals", ev.x, 0.3, ev.z);
          this.setToast(`Meadow patch restored! (${ev.restored}/${ev.goal})`);
          break;
        case "dodge":
          this.audio.trigger("dodge", ev.close ? 1 : 0.7);
          this.stage.spawnBurst("dust", ev.x, 0.16, ev.z, PALETTE.drySandHex);
          if (ev.close) this.setToast("Close dodge! +Anger");
          break;
        case "taunt":
          this.audio.trigger("taunt", ev.provoked ? 1 : 0.7);
          if (ev.provoked) {
            this.audio.playMoo("grumpy", 900);
            this.setToast("Barnacle provoked! Sidestep so he hits a mower!");
          }
          break;
        case "rageCharge":
          this.audio.trigger("rageCharge", 1);
          this.audio.playMoo("charge", 600);
          this.stage.spawnBurst("dust", ev.x, 0.22, ev.z, PALETTE.farmDirtHex);
          this.setToast(
            ev.droppedSeeds > 0
              ? `HIGHLAND RAGE CHARGE! (${ev.droppedSeeds} seeds scattered)`
              : "HIGHLAND RAGE CHARGE!",
          );
          break;
        case "mowerBonk":
          this.audio.trigger("mowerBonk", ev.heavy ? 1 : 0.85);
          this.stage.spawnBurst("bolts", ev.x, 0.55, ev.z);
          this.stage.spawnBurst("dust", ev.x, 0.22, ev.z, PALETTE.drySandHex);
          if (ev.destroyed || ev.heavy || this.sim.player.rageTimer > 0) {
            this.triggerSlowMoImpact(ev.x, ev.z, ev.heavy);
          }
          this.triggerImpactFeel(ev.destroyed || ev.heavy ? 0.052 : 0.036, ev.destroyed || ev.heavy ? 0.12 : 0.075);
          if (ev.destroyed) {
            this.audio.playMoo("charge", 900);
            this.setToast(ev.heavy ? "Mega-Mulcher smashed!" : "Robo-Trimmer sent spinning!");
          }
          break;
        case "rivalCrash":
          this.audio.trigger("rivalCrash", 1);
          this.audio.playMoo("charge", 700);
          this.stage.spawnBurst("bolts", ev.x, 0.65, ev.z);
          this.stage.spawnBurst("dust", ev.x, 0.26, ev.z, PALETTE.drySandHex);
          this.triggerSlowMoImpact(ev.x, ev.z, true);
          this.triggerImpactFeel(0.055, 0.13);
          this.setToast(`Barnacle crashed straight into a mower! (+${ev.bonus} pts)`);
          break;
        case "crateBreak":
          this.audio.trigger("crateBreak", 0.9);
          this.stage.spawnBurst("splinters", ev.x, 0.48, ev.z);
          this.triggerImpactFeel(0.032, 0.06);
          break;
        case "shotgunWarn":
          this.audio.trigger("shotgunWarn", 0.8);
          break;
        case "shotgunBlast":
          this.audio.trigger("shotgunBlast", 1);
          this.stage.spawnBurst("dust", ev.x + Math.sin(ev.yaw) * 0.9, 1.05, ev.z + Math.cos(ev.yaw) * 0.9, 0xd8cfc0);
          this.triggerImpactFeel(0, 0.055);
          break;
        case "gullChase":
          this.audio.trigger("gullChase", 0.85);
          this.stage.spawnBurst("feathers", ev.x, ev.y, ev.z);
          break;
        case "finalWave":
          this.audio.trigger("finalWave", 1);
          this.audio.playMoo("grumpy", 800);
          this.setToast("FINAL WAVE: Mega-Mulcher rolling onto the pasture!");
          break;
        case "gateOpen":
          this.audio.trigger("gateOpen", 1);
          this.audio.playMoo("happy", 800);
          this.audio.playMoo("calf", 0, 260);
          this.setToast("NORTH GATE OPEN! Lead your Highland herd to the Fair Truck!");
          break;
        case "hurt":
          this.audio.trigger("hurt", 1);
          this.audio.playMoo("grumpy", 700);
          this.triggerImpactFeel(0.038, 0.1);
          break;
        case "win":
          this.audio.trigger("win", 1);
          this.audio.playMoo("happy", 500);
          this.audio.playMoo("calf", 0, 240);
          break;
        case "lose":
          this.audio.trigger("lose", 1);
          break;
        case "mutation":
          this.audio.playMutationChime();
          this.audio.playMoo(ev.inherited ? "calf" : "happy", 500);
          this.stage.spawnBurst("petals", ev.x, 1.1, ev.z, MUTATIONS[ev.mutation].accentHex);
          this.setToast(
            `${ev.cowName} ${ev.inherited ? "inherited" : "awakened"} ${MUTATIONS[ev.mutation].label}!`,
          );
          break;
        case "calfBloom":
          this.audio.playMutationChime();
          this.audio.playMoo("calf", 0);
          this.stage.spawnBurst("wool", ev.x, 0.9, ev.z, 0xf6d46b);
          this.setToast(`LINEAGE BLOOM! ${ev.calfName} (calf of ${ev.parentName}) joined the herd!`);
          break;
        case "staticZap":
          this.audio.playStaticZap();
          this.stage.spawnStaticZapArc(ev.fromX, ev.fromZ, ev.toX, ev.toZ);
          this.stage.spawnBurst("bolts", ev.toX, 0.52, ev.toZ);
          break;
        case "mooShockwave":
          this.audio.playHerdMooChorus(ev.cowCount);
          this.stage.spawnMooShockwaveBurst(ev.x, ev.z, ev.cowCount);
          this.triggerSlowMoImpact(ev.x, ev.z, true);
          this.triggerImpactFeel(0.048, 0.11);
          this.setToast(
            `SYNCHRONIZED MOO SHOCKWAVE! (${ev.cowCount} cows · ${ev.hits} hazards sent cartwheeling!)`,
          );
          break;
        case "brushSwap":
          this.audio.playBrushSwap();
          this.setToast(`Swapped brush: ${BRUSHES[ev.brushKind].label}`);
          break;
        case "weirdAnomaly":
          this.audio.trigger("finalWave", 0.9);
          this.setToast(`WEIRD COASTAL EVENT: ${WEIRD_ANOMALIES[ev.anomaly].label}!`);
          break;
        case "bossSpringBreak": {
          this.audio.playBossSpringSnap();
          this.audio.playTrumpetToot();
          this.stage.spawnBurst("bolts", ev.x, 0.95, ev.z);
          this.triggerSlowMoImpact(ev.x, ev.z, true);
          this.triggerImpactFeel(0.055, 0.13);
          const tauntIdx = Math.max(0, Math.min(JUDGE_BOSS.taunts.length - 1, ev.maxSprings - ev.springsLeft - 1));
          const taunt = JUDGE_BOSS.taunts[tauntIdx] ?? "MY BRASS COILS!";
          this.setToast(`Spring SNAPPED (${ev.springsLeft}/${ev.maxSprings}) — "${taunt}"`);
          break;
        }
        case "bossDefeated":
          this.audio.trigger("gateOpen", 1);
          this.audio.playHerdMooChorus(5);
          this.stage.spawnMooShockwaveBurst(ev.x, ev.z, 5);
          this.stage.spawnBurst("bolts", ev.x, 1.1, ev.z);
          this.triggerSlowMoImpact(ev.x, ev.z, true);
          this.setToast("LORD ARCHIBALD'S JUDGE-O-MATIC SMASHED! Ring the Golden Bell at the North Gate!");
          break;
        case "bossRibbon":
          this.audio.trigger("shotgunWarn", 0.8);
          break;
        case "woolTangled":
          this.stage.spawnBurst("wool", ev.x, 1.0, ev.z);
          break;
        case "chapter":
          break;
      }
    }
  }

  private onRoundOver(): void {
    this.screen = "over";
    this.introVideoOpen = false;
    this.showLineage = false;
    this.clearTransientInput();
    this.look.setEngaged(false);
    const stageDef = STAGES[this.sim.stageId];
    this.save = recordRunInSave(
      this.save,
      {
        stageId: this.sim.stageId,
        stageName: stageDef.name,
        fairValue: this.sim.herdFairValue,
        score: this.sim.score,
        wave: stageDef.isEndless ? this.sim.endlessWave : 1,
        mutations: this.sim.uniqueMutations.map((m) => MUTATIONS[m].shortTag),
        cowCount: this.sim.aliveCowsCount,
        date: new Date().toISOString().slice(0, 10),
      },
      stageDef.index,
      this.sim.over === "win",
    );
    this.save = persistLineage(this.save, this.sim.exportLineage());
    writeSave(this.save);
  }

  private setToast(text: string): void {
    this.toastText = text;
    this.toastTimer = 2.4;
  }

  private updateAudioMood(dt: number): void {
    const scene =
      this.screen === "title"
        ? "title"
        : this.sim.over
          ? "over"
          : CHAPTER_COPY[this.sim.chapter].isIntro
            ? "intro"
            : "play";

    this.audio.update(dt, {
      scene,
      danger: this.sim.dangerLevel,
      anger: this.sim.player.anger / RULES.maxAnger,
      tideLevel: this.sim.tideLevel,
      calming: this.sim.player.calm || this.sim.player.brushSwingTimer > 0,
      raging: this.sim.player.rageTimer > 0,
      telegraphing:
        this.sim.rivalFarmers.some((r) => r.state === "aim") || this.sim.rivalBull.state === "telegraph",
      grooming: this.sim.groomingGrooveTimer > 0,
      victorious: this.sim.over === "win" || this.sim.gateOpen,
    });
  }

  private syncHud(): void {
    const touchMode = this.touch.isEnabled;
    this.hud.update({
      screen: this.screen,
      sim: this.sim,
      selectedStageId: this.selectedStageId,
      unlockedStageIndex: this.save.unlockedStageIndex,
      clearedStages: this.save.clearedStages,
      endlessBestWave: this.save.endlessBestWave,
      hallOfFame: this.save.hallOfFame,
      muted: this.audio.isMuted,
      reducedMotion: this.save.reducedMotion,
      lookSensitivity: this.save.lookSensitivity,
      showLineage: this.showLineage,
      watchingIntroVideo: this.introVideoOpen,
      chapterBannerDismissed: this.chapterBannerDismissed,
      touchMode,
      pointerLocked: this.look.locked,
      bestFairValue: this.save.bestFairValue,
      bestScore: this.save.bestScore,
      toastText: this.toastText,
      introVideoUrl: this.introVideoUrl,
      qualityOverride: this.governor.override,
      bloodWasm: this.save.bloodWasm,
    });
    const rageReady = this.sim.player.anger >= RULES.rageChargeCost || this.sim.player.rageTimer > 0;
    const playControlsActive = this.screen === "play" && !this.showLineage && !this.codex.isOpen;
    this.touch.sync(
      playControlsActive,
      this.sim.mooShockwaveReady,
      rageReady,
      Math.max(0, BRUSH_KINDS.indexOf(this.sim.player.activeBrush)),
      CHAPTER_COPY[this.sim.chapter].isIntro,
    );
    this.look.setEngaged(playControlsActive);
    this.syncGuidanceVisibility();
  }

  private buildGuidanceCtx(): HighlandGuidanceCtx {
    return {
      sim: this.sim,
      showLineage: this.showLineage,
      unlockedStageIndex: this.save.unlockedStageIndex,
      movedDistance: this.movedDistance,
      lookedDelta: this.lookedDelta,
      calmSeconds: this.calmSeconds,
    };
  }

  private syncGuidanceVisibility(): void {
    const showCoach = this.screen === "play" && !this.codex.isOpen;
    this.coach.setVisible(showCoach);
    this.codex.setLauncherVisible(true);
    if (showCoach) {
      this.guidance.update(this.buildGuidanceCtx(), 0, false);
    }
    this.coach.sync();
  }

  private buildSnapshot(): StageSnapshot {
    const slowMoTimeScale =
      this.slowMoTimer > 0 && !this.save.reducedMotion
        ? computeSlowMoTimeScale(this.slowMoTimer, STOP_MOTION.slowMoDurationSec, STOP_MOTION.slowMoMinScale)
        : 1;
    const slowMoFocus =
      this.slowMoImpactPos && slowMoTimeScale < 0.99
        ? {
            x: this.slowMoImpactPos.x,
            y: this.slowMoImpactPos.y,
            z: this.slowMoImpactPos.z,
            intensity: Math.min(1, (1 - slowMoTimeScale) / (1 - STOP_MOTION.slowMoMinScale)),
          }
        : null;

    return {
      elapsed: this.sim.elapsed,
      renderTime: this.realElapsed,
      chapter: this.sim.chapter,
      gateOpen: this.sim.gateOpen,
      tideZ: this.sim.tideZ,
      tideRising: this.sim.tideRising,
      centralHp: this.sim.centralHp,
      activeBrush: this.sim.player.activeBrush,
      activeAnomaly: this.sim.activeAnomaly,
      endlessWave: this.sim.endlessWave,
      reducedMotion: this.save.reducedMotion,
      shakeIntensity: this.shakeIntensity,
      slowMoTimeScale,
      slowMoFocus,
      player: this.sim.player,
      cows: this.sim.cows,
      foods: this.sim.foods,
      seeds: this.sim.seeds,
      patches: this.sim.patches,
      obstacles: this.sim.obstacles,
      mowers: this.sim.mowers,
      driftBuoys: this.sim.driftBuoys,
      tapeRibbons: this.sim.tapeRibbons,
      judgeBoss: this.sim.judgeBoss,
      seagulls: this.sim.seagulls,
      rivalFarmers: this.sim.rivalFarmers,
      rivalBull: this.sim.rivalBull,
      guidanceTarget: (() => {
        if (this.screen !== "play" || this.codex.isOpen) return null;
        const target = resolveGuidanceWorldTarget(this.guidance.getActiveGuide(), this.sim);
        if (target) this.lastGuidanceWorldPos = { x: target.x, z: target.z };
        return target;
      })(),
    };
  }

  private findCowAwayFromCamera(minDist: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestD = Number.POSITIVE_INFINITY;
    for (const cow of this.sim.cows) {
      if (cow.state === "lost" || cow.state === "departed") continue;
      const d = Math.hypot(cow.x - this.sim.player.x, cow.z - this.sim.player.z);
      if (d >= minDist && d < bestD) {
        bestD = d;
        best = { x: cow.x, z: cow.z };
      }
    }
    return best;
  }
}
