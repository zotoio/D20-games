import { FixedLoop } from "@demos/core";
import * as THREE from "three";
import { HighlandAudio } from "../audio/sound.ts";
import { RULES } from "../content/rules.ts";
import { CHAPTER_COPY } from "../content/story.ts";
import { bots, type BotName } from "../game/bots.ts";
import type { SimEvent } from "../game/events.ts";
import { HighlandFurySim, type SimInput } from "../game/sim.ts";
import { HighlandStage, type StageSnapshot } from "../render/stage.ts";
import { HighlandHud } from "../ui/hud.ts";
import { LookControls } from "./look.ts";
import { loadSave, type SaveData, writeSave } from "./storage.ts";

export type ScreenMode = "title" | "play" | "paused" | "over";

export class HighlandFuryApp {
  sim: HighlandFurySim;
  stage: HighlandStage;
  audio: HighlandAudio;
  screen: ScreenMode = "title";
  showLineage = false;

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly look: LookControls;
  private readonly hud: HighlandHud;
  private readonly fixed = new FixedLoop();
  private readonly keys = new Set<string>();
  private readonly abort = new AbortController();

  private save: SaveData;
  private manualMode = false;
  private rafId: number | null = null;
  private lastRafMs = 0;
  private queuedBrush = false;
  private queuedInteract = false;
  private queuedDash = false;
  private queuedCharge = false;
  private queuedTaunt = false;
  private overrideInput: SimInput | null = null;
  private toastText = "";
  private toastTimer = 0;
  private seedCounter: number;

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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;

    this.sim = new HighlandFurySim(initialSeed);
    this.stage = new HighlandStage(this.renderer, this.sim.layout);
    this.audio = new HighlandAudio(initialSeed, this.save.muted);
    this.look = new LookControls(canvas);

    this.hud = new HighlandHud(uiRoot, {
      onPlay: () => this.startPlay(),
      onSkipIntro: () => this.skipToBeach(),
      onRestart: () => this.restart(),
      onResume: () => this.setPaused(false),
      onToggleMute: () => this.toggleMute(),
      onToggleReducedMotion: () => this.toggleReducedMotion(),
      onToggleLineage: () => {
        this.showLineage = !this.showLineage;
        this.syncHud();
      },
    });

    this.bindEvents();
    this.handleResize();
    this.renderFrame();
    this.syncHud();
    this.startLoop();
  }

  startPlay(): void {
    this.screen = "play";
    this.look.setEngaged(true);
    void this.audio.unlock();
    this.syncHud();
  }

  skipToBeach(): void {
    this.sim.skipToBeach();
    if (this.screen === "title") this.startPlay();
    this.setToast("Arrived at the Coastal Beach Pasture!");
    this.renderFrame();
    this.syncHud();
  }

  setPaused(paused: boolean): void {
    if (this.screen === "title" || this.screen === "over") return;
    this.screen = paused ? "paused" : "play";
    this.look.setEngaged(!paused);
    this.syncHud();
  }

  toggleMute(): void {
    const muted = this.audio.toggleMute();
    this.save = { ...this.save, muted };
    writeSave(this.save);
    this.syncHud();
  }

  toggleReducedMotion(): void {
    this.save = { ...this.save, reducedMotion: !this.save.reducedMotion };
    writeSave(this.save);
    this.syncHud();
  }

  restart(seed?: number): void {
    const nextSeed = seed ?? ++this.seedCounter;
    this.stage.dispose();
    this.audio.dispose();

    this.sim = new HighlandFurySim(nextSeed);
    this.stage = new HighlandStage(this.renderer, this.sim.layout);
    this.stage.resize(window.innerWidth, window.innerHeight);
    this.audio = new HighlandAudio(nextSeed, this.save.muted);
    this.screen = "play";
    this.toastText = "";
    this.toastTimer = 0;
    this.look.setEngaged(true);
    void this.audio.unlock();
    this.renderFrame();
    this.syncHud();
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
      this.sim.step(RULES.dt, bot(this.sim));
      this.processEvents(this.sim.drainEvents());
      this.updateAudioMood(RULES.dt);
    }
    if (this.sim.over) this.onRoundOver();
    if (render) this.renderFrame();
    this.syncHud();
  }

  renderFrame(): void {
    this.stage.render(this.buildSnapshot());
  }

  getDiagnostics(): Record<string, unknown> {
    const gpu = this.stage.getDiagnostics();
    return {
      screen: this.screen,
      chapter: this.sim.chapter,
      over: this.sim.over,
      loseReason: this.sim.loseReason,
      elapsed: Number(this.sim.elapsed.toFixed(2)),
      playerX: Number(this.sim.player.x.toFixed(2)),
      playerZ: Number(this.sim.player.z.toFixed(2)),
      hearts: this.sim.player.hearts,
      anger: Math.round(this.sim.player.anger),
      centralHp: Math.round(this.sim.centralHp),
      patchesRestored: this.sim.patchesRestored,
      herdFairValue: this.sim.herdFairValue,
      rivalScore: this.sim.rivalScore,
      score: this.sim.score,
      totalBrushes: this.sim.totalBrushes,
      totalFeeds: this.sim.totalFeeds,
      mowersBonked: this.sim.mowersBonked,
      rivalCrashes: this.sim.rivalCrashes,
      cowsAlive: this.sim.aliveCowsCount,
      brushedCows: this.sim.brushedCowsCount,
      gateOpen: this.sim.gateOpen,
      showLineage: this.showLineage,
      audio: this.audio.diagnostics,
      ...gpu,
    };
  }

  dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.abort.abort();
    this.look.dispose();
    this.stage.dispose();
    this.audio.dispose();
    this.renderer.dispose();
  }

  private bindEvents(): void {
    const o = { signal: this.abort.signal };
    window.addEventListener("resize", () => this.handleResize(), o);

    window.addEventListener(
      "keydown",
      (e) => {
        if (e.code === "KeyM") {
          this.toggleMute();
          return;
        }
        if (e.code === "KeyL" && this.screen !== "title") {
          this.showLineage = !this.showLineage;
          this.syncHud();
          return;
        }
        if (e.code === "KeyR" && this.screen !== "title") {
          this.restart();
          return;
        }
        if (e.code === "KeyP" || e.code === "Escape") {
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
          // Left-click unleashes Highland Rage Charge when Anger is ready, otherwise brushes if right beside a cow!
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
  }

  private startLoop(): void {
    const loop = (nowMs: number) => {
      this.rafId = requestAnimationFrame(loop);
      if (this.manualMode) {
        this.lastRafMs = nowMs;
        return;
      }
      const dt = this.lastRafMs > 0 ? Math.min(0.08, (nowMs - this.lastRafMs) / 1000) : RULES.dt;
      this.lastRafMs = nowMs;

      if (this.screen === "play") {
        this.fixed.advance(dt, (stepDt) => this.tick(stepDt));
        this.renderFrame();
        this.syncHud();
      } else {
        this.updateAudioMood(dt);
      }
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private tick(dt: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0) this.toastText = "";
    }

    if (this.screen !== "play") return;

    const input = this.overrideInput ?? this.readPlayerInput(dt);
    this.sim.step(dt, input);
    this.processEvents(this.sim.drainEvents());
    this.updateAudioMood(dt);

    if (this.sim.over) {
      this.onRoundOver();
    }
  }

  private readPlayerInput(dt: number): SimInput {
    const fwd =
      (this.keys.has("KeyW") || this.keys.has("ArrowUp") ? 1 : 0) -
      (this.keys.has("KeyS") || this.keys.has("ArrowDown") ? 1 : 0);
    const str =
      (this.keys.has("KeyD") || this.keys.has("ArrowRight") ? 1 : 0) -
      (this.keys.has("KeyA") || this.keys.has("ArrowLeft") ? 1 : 0);
    const lookDelta = this.look.takeLook(dt);

    const input: SimInput = {
      forward: fwd,
      strafe: str,
      yawDelta: -lookDelta.x * 0.0024,
      pitchDelta: -lookDelta.y * 0.0021,
      calm: this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"),
      brush: this.queuedBrush,
      interact: this.queuedInteract,
      dash: this.queuedDash,
      charge: this.queuedCharge,
      taunt: this.queuedTaunt,
    };

    this.queuedBrush = false;
    this.queuedInteract = false;
    this.queuedDash = false;
    this.queuedCharge = false;
    this.queuedTaunt = false;
    return input;
  }

  private processEvents(events: readonly SimEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case "brush":
          this.audio.trigger("brush", 0.9);
          this.setToast(`Brushed ${ev.cowName} (${Math.round(ev.groomed * 100)}%) — Worth £${ev.value}!`);
          break;
        case "snort":
          this.audio.trigger("snort", 0.8);
          break;
        case "feed":
          this.audio.trigger("feed", 1);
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
          this.setToast(`Meadow patch restored! (${ev.restored}/${ev.goal})`);
          break;
        case "dodge":
          this.audio.trigger("dodge", ev.close ? 1 : 0.7);
          if (ev.close) this.setToast("Close dodge! +Anger");
          break;
        case "taunt":
          this.audio.trigger("taunt", ev.provoked ? 1 : 0.7);
          if (ev.provoked) this.setToast("Barnacle provoked! Sidestep so he hits a mower!");
          break;
        case "rageCharge":
          this.audio.trigger("rageCharge", 1);
          this.setToast(
            ev.droppedSeeds > 0
              ? `HIGHLAND RAGE CHARGE! (${ev.droppedSeeds} seeds scattered)`
              : "HIGHLAND RAGE CHARGE!",
          );
          break;
        case "mowerBonk":
          this.audio.trigger("mowerBonk", ev.heavy ? 1 : 0.85);
          if (ev.destroyed) this.setToast(ev.heavy ? "Mega-Mulcher smashed!" : "Robo-Trimmer sent spinning!");
          break;
        case "rivalCrash":
          this.audio.trigger("rivalCrash", 1);
          this.setToast(`Barnacle crashed straight into a mower! (+${ev.bonus} pts)`);
          break;
        case "crateBreak":
          this.audio.trigger("crateBreak", 0.9);
          break;
        case "shotgunWarn":
          this.audio.trigger("shotgunWarn", 0.8);
          break;
        case "shotgunBlast":
          this.audio.trigger("shotgunBlast", 1);
          break;
        case "gullChase":
          this.audio.trigger("gullChase", 0.85);
          break;
        case "finalWave":
          this.audio.trigger("finalWave", 1);
          this.setToast("FINAL WAVE: Mega-Mulcher rolling onto the pasture!");
          break;
        case "gateOpen":
          this.audio.trigger("gateOpen", 1);
          this.setToast("NORTH GATE OPEN! Lead your Highland herd to the Fair Truck!");
          break;
        case "hurt":
          this.audio.trigger("hurt", 1);
          break;
        case "win":
          this.audio.trigger("win", 1);
          break;
        case "lose":
          this.audio.trigger("lose", 1);
          break;
        case "chapter":
          break;
      }
    }
  }

  private onRoundOver(): void {
    this.screen = "over";
    this.look.setEngaged(false);
    if (this.sim.herdFairValue > this.save.bestFairValue || this.sim.score > this.save.bestScore) {
      this.save = {
        ...this.save,
        bestFairValue: Math.max(this.save.bestFairValue, this.sim.herdFairValue),
        bestScore: Math.max(this.save.bestScore, this.sim.score),
      };
      writeSave(this.save);
    }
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
    });
  }

  private syncHud(): void {
    this.hud.update({
      screen: this.screen,
      sim: this.sim,
      muted: this.audio.isMuted,
      reducedMotion: this.save.reducedMotion,
      showLineage: this.showLineage,
      pointerLocked: this.look.locked,
      bestFairValue: this.save.bestFairValue,
      bestScore: this.save.bestScore,
      toastText: this.toastText,
    });
  }

  private buildSnapshot(): StageSnapshot {
    return {
      elapsed: this.sim.elapsed,
      chapter: this.sim.chapter,
      gateOpen: this.sim.gateOpen,
      tideZ: this.sim.tideZ,
      tideRising: this.sim.tideRising,
      centralHp: this.sim.centralHp,
      reducedMotion: this.save.reducedMotion,
      player: this.sim.player,
      cows: this.sim.cows,
      foods: this.sim.foods,
      seeds: this.sim.seeds,
      patches: this.sim.patches,
      obstacles: this.sim.obstacles,
      mowers: this.sim.mowers,
      seagulls: this.sim.seagulls,
      rivalFarmers: this.sim.rivalFarmers,
      rivalBull: this.sim.rivalBull,
    };
  }
}
