import { FixedLoop, clamp } from "@demos/core";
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
import { BeachAudio } from "../audio/sound.ts";
import { FOODS } from "../content/foods.ts";
import { LINEAGE_TRAITS } from "../content/lineage.ts";
import { RIVALS } from "../content/rivals.ts";
import { RULES, type BeachCowsSave } from "../content/rules.ts";
import { CHAPTERS } from "../content/story.ts";
import type { SimEvent } from "../game/events.ts";
import { type BeachSim, createSim, type SimInput } from "../game/sim.ts";
import { BEACH_QUALITY_CONFIGS, Stage } from "../render/stage.ts";
import { Hud } from "../ui/hud.ts";
import { LookControls } from "./look.ts";
import { loadSave, writeSave } from "./storage.ts";

const STEER: Readonly<Record<string, readonly [x: number, z: number]>> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

/** Joins the page, fixed-step simulation, photo-gloss PBR stage, adaptive `@demos/audio` score, and HUD. */
export class App {
  sim!: BeachSim;
  stage!: Stage;
  audio!: BeachAudio;
  readonly renderer: THREE.WebGLRenderer;
  qualityOverride: QualityOverride = "auto";
  activeQuality: QualityPresetId = "ultra";
  /** QA hooks turn this off and call `frame` directly. */
  running = true;
  paused = false;
  lineageOpen = false;

  private readonly hud: Hud;
  private readonly look: LookControls;
  private readonly loop = new FixedLoop();
  private readonly held = new Set<string>();
  private readonly input: SimInput = { x: 0, z: 0, dash: false, feed: false, brush: false };
  private save: BeachCowsSave;
  private governor: ResolutionGovernor;
  private lastNow = 0;
  private calloutText = "";
  private calloutTimer = 0;
  private glamourBannerText = "";
  private glamourBannerTimer = 0;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement, seed: number) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.save = loadSave();
    this.qualityOverride = loadQualityOverride("beach-cows/quality");
    this.activeQuality = probeQualityPreset(
      this.qualityOverride,
      extractGpuRenderer(this.renderer.getContext()),
      "ultra",
    ).preset;
    this.governor = new ResolutionGovernor({
      basePixelRatio: window.devicePixelRatio || 1,
      maxPixelRatio: BEACH_QUALITY_CONFIGS[this.activeQuality].maxRatio,
      minPixelRatio: this.activeQuality === "mobile" ? 0.75 : 0.65,
    });
    this.renderer.setPixelRatio(this.governor.pixelRatio);
    this.look = new LookControls(canvas);
    this.hud = new Hud(ui, {
      onRestart: () => this.start(this.sim.seed + 1),
      onToggleMute: () => this.toggleMute(),
      onToggleLineage: () => this.toggleLineage(),
      onResetLineage: () => this.resetLineage(),
      onQuality: (override) => this.setQualityOverride(override),
    });
    this.hud.setQuality(this.qualityOverride, this.activeQuality);

    this.start(seed);

    addEventListener("resize", () => this.resize());
    addEventListener("blur", () => {
      this.held.clear();
      this.syncSteer();
    });
    canvas.addEventListener("mousedown", (e) => {
      void this.audio.unlock();
      // Left-click while looking brushes a nearby cow in aim.
      if (e.button === 0 && !this.paused && !this.lineageOpen && !this.sim.over && this.look.locked) {
        this.input.brush = true;
      }
    });
    addEventListener("pointerdown", () => {
      void this.audio.unlock();
    });
    addEventListener("keyup", (e) => {
      if (this.held.delete(e.code)) this.syncSteer();
    });
    addEventListener("keydown", (e) => {
      void this.audio.unlock();
      if (e.code === "KeyR" && !e.repeat) {
        this.persistLineage();
        this.start(this.sim.seed + 1);
        return;
      }
      if (e.code === "KeyM" && !e.repeat) {
        this.toggleMute();
        return;
      }
      if (e.code === "KeyL" && !e.repeat) {
        this.toggleLineage();
        return;
      }
      if ((e.code === "KeyP" || e.code === "Escape") && !e.repeat && !this.sim.over) {
        if (this.lineageOpen) {
          this.toggleLineage();
          return;
        }
        if (e.code === "Escape" && this.look.locked) {
          // Esc releases pointer lock first; second Esc pauses.
          return;
        }
        this.paused = !this.paused;
        this.look.setEngaged(!this.paused && !this.sim.over);
        this.updateHud();
        return;
      }
      if (this.lineageOpen || this.paused) return;
      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        this.input.dash = true;
        return;
      }
      if (e.code === "KeyE" && !e.repeat) {
        e.preventDefault();
        this.input.feed = true;
        return;
      }
      if (e.code === "KeyF" && !e.repeat) {
        e.preventDefault();
        this.input.brush = true;
        return;
      }
      if (!STEER[e.code]) return;
      e.preventDefault();
      this.held.add(e.code);
      this.syncSteer();
    });

    this.renderer.setAnimationLoop((now) => {
      const dt = this.lastNow > 0 ? (now - this.lastNow) / 1000 : 1 / 60;
      this.lastNow = now;
      if (this.running) this.frame(dt, true);
    });
  }

  start(seed: number): void {
    this.stage?.dispose();
    this.audio?.dispose();
    this.loop.reset();
    this.paused = false;
    this.lineageOpen = false;
    this.calloutText = CHAPTERS.farm_feed.prompt;
    this.calloutTimer = 5.5;
    this.glamourBannerText = "";
    this.glamourBannerTimer = 0;
    this.look.setEngaged(true);

    this.sim = createSim(seed, { savedLineage: this.save.lineage });
    this.stage = new Stage(this.renderer, this.sim.layout, this.activeQuality);
    this.audio = new BeachAudio(seed, this.save.muted);
    this.input.dash = false;
    this.input.feed = false;
    this.input.brush = false;
    this.syncSteer();
    this.resize();
    this.stage.sync(this.snapshot());
    this.stage.render();
    this.updateHud();
  }

  /** External scripts (such as QA) can override input directly. */
  setScriptInput(next: Partial<SimInput>): void {
    if (next.x !== undefined) this.input.x = next.x;
    if (next.z !== undefined) this.input.z = next.z;
    if (next.dash !== undefined) this.input.dash = next.dash;
    if (next.feed !== undefined) this.input.feed = next.feed;
    if (next.brush !== undefined) this.input.brush = next.brush;
  }

  /** QA helper: jump straight to the beach contest. */
  skipToBeach(): void {
    const seed = this.sim.seed;
    this.persistLineage();
    this.stage?.dispose();
    this.audio?.dispose();
    this.loop.reset();
    this.paused = false;
    this.lineageOpen = false;
    this.sim = createSim(seed, { skipIntro: true, savedLineage: this.save.lineage });
    this.stage = new Stage(this.renderer, this.sim.layout, this.activeQuality);
    this.audio = new BeachAudio(seed, this.save.muted);
    this.calloutText = CHAPTERS.beach_play.prompt;
    this.calloutTimer = 4;
    this.resize();
    this.stage.sync(this.snapshot());
    this.stage.render();
    this.updateHud();
  }

  toggleLineage(): void {
    this.lineageOpen = !this.lineageOpen;
    this.look.setEngaged(!this.lineageOpen && !this.paused && !this.sim.over);
    this.updateHud();
  }

  resetLineage(): void {
    this.save = { ...this.save, lineage: [] };
    writeSave(this.save);
    this.start(this.sim.seed + 1);
  }

  setQualityOverride(override: QualityOverride): void {
    this.qualityOverride = override;
    saveQualityOverride("beach-cows/quality", override);
    const next = probeQualityPreset(override, extractGpuRenderer(this.renderer.getContext()), "ultra").preset;
    this.activeQuality = next;
    this.governor = new ResolutionGovernor({
      basePixelRatio: window.devicePixelRatio || 1,
      maxPixelRatio: BEACH_QUALITY_CONFIGS[next].maxRatio,
      minPixelRatio: next === "mobile" ? 0.75 : 0.65,
    });
    this.renderer.setPixelRatio(this.governor.pixelRatio);
    this.stage?.dispose();
    this.stage = new Stage(this.renderer, this.sim.layout, next);
    this.resize();
    this.stage.sync(this.snapshot());
    this.stage.render();
    this.hud.setQuality(this.qualityOverride, this.activeQuality);
  }

  frame(dt: number, draw = true): void {
    if (this.governor.step(dt).changed) {
      this.renderer.setPixelRatio(this.governor.pixelRatio);
      this.resize();
    }
    if (!this.paused && !this.lineageOpen) {
      const look = this.look.takeLook(dt);
      this.sim.player.yaw += look.x * RULES.lookSensitivity;
      this.sim.player.pitch = clamp(this.sim.player.pitch - look.y * RULES.lookSensitivity, -RULES.maxPitch, RULES.maxPitch);

      this.loop.advance(dt, (step) => {
        this.sim.step(step, this.input);
        this.input.dash = false;
        this.input.feed = false;
        this.input.brush = false;
        for (const ev of this.sim.drainEvents()) this.handleEvent(ev);
      });
      if (this.calloutTimer > 0) {
        this.calloutTimer = Math.max(0, this.calloutTimer - dt);
        if (this.calloutTimer <= 0) this.calloutText = "";
      }
      if (this.glamourBannerTimer > 0) {
        this.glamourBannerTimer = Math.max(0, this.glamourBannerTimer - dt);
        if (this.glamourBannerTimer <= 0) this.glamourBannerText = "";
      }
      this.audio.update(dt, {
        scene: this.sim.over ? "over" : this.sim.chapter === "farm_feed" || this.sim.chapter === "coast_path" ? "intro" : "play",
        danger: this.sim.danger,
        tideLevel: this.sim.tideLevel,
        chasing: this.sim.cows.some((c) => c.state === "chasing"),
        aiming: this.sim.rivals.some((r) => r.state === "aim"),
      });
    }

    if (draw) {
      this.stage.sync(this.snapshot());
      this.stage.render();
    }
    this.updateHud();
  }

  toggleMute(): void {
    const muted = this.audio.toggleMute();
    this.save = { ...this.save, muted };
    writeSave(this.save);
    this.updateHud();
  }

  private persistLineage(): void {
    const lineage = this.sim.exportLineage();
    const bestHerdValue = Math.max(this.save.bestHerdValue, this.sim.herdValue);
    this.save = { ...this.save, bestHerdValue, lineage };
    writeSave(this.save);
  }

  private snapshot() {
    return {
      elapsed: this.sim.elapsed,
      chapter: this.sim.chapter,
      gateOpen: this.sim.gateOpen,
      tideZ: this.sim.tideZ,
      tideRising: this.sim.tideRising,
      player: this.sim.player,
      cows: this.sim.cows,
      foods: this.sim.foods,
      seagulls: this.sim.seagulls,
      rivals: this.sim.rivals,
    };
  }

  private handleEvent(ev: SimEvent): void {
    switch (ev.type) {
      case "pickup":
        this.audio.trigger("pickup", 0.7, FOODS[ev.food].musicalLift);
        break;
      case "feed": {
        const food = FOODS[ev.food];
        this.audio.trigger(food.washRisk ? "seaweedFeed" : "feed", 1, food.musicalLift);
        this.say(`${ev.cowName} ate ${food.name}! +${ev.points}${ev.rescue ? " (Hungry Rescue!)" : ""}`, 2.4);
        break;
      }
      case "brush": {
        const lift = Math.min(6, ev.combo + (ev.newlyUnlockedTier === "crown" ? 3 : ev.newlyUnlockedTier === "shades" ? 2 : 0));
        this.audio.trigger("brush", ev.newlyUnlockedTier !== "none" ? 1 : 0.9, lift);
        if (ev.newlyUnlockedTier === "crown") {
          this.flashGlamour(`★ SHOW-RING CROWN! · ${ev.cowName} HIT PEAK GLOSS (+10)`, 3.0);
        } else if (ev.newlyUnlockedTier === "shades") {
          this.flashGlamour(`★ SHADES ON! · ${ev.cowName} PARTED THE BANGS (+10)`, 2.8);
        } else if (ev.combo >= 2) {
          this.flashGlamour(`GROOM GROOVE ×${ev.combo} · ${ev.cowName} $${ev.value}`, 1.9);
        }
        this.say(
          `Brushed ${ev.cowName}! Friend ${ev.friendship}% · Gloss ${Math.round(ev.gloss * 100)}% · Value $${ev.value}`,
          2.6,
        );
        this.persistLineage();
        break;
      }
      case "calfBorn": {
        this.audio.trigger("calfBorn", 1, 2);
        this.flashGlamour(`★ TARTAN HEIR! · ${ev.calfName} (Gen ${ev.generation} · $${ev.value})`, 3.6);
        this.say(
          `New Gen ${ev.generation} Highland calf ${ev.calfName} born (${LINEAGE_TRAITS[ev.trait].label}) — worth $${ev.value}!`,
          4.2,
        );
        this.persistLineage();
        break;
      }
      case "rivalFeed": {
        const rival = RIVALS[ev.rival];
        this.say(`${rival.name} fed ${ev.cowName}!`, 1.8);
        break;
      }
      case "dash":
        this.audio.trigger("dash", 0.75);
        break;
      case "cowChase": {
        this.audio.trigger("cowChase", 0.9);
        this.say(`${ev.cowName} chased off a seagull! +5`, 2.2);
        break;
      }
      case "gullSteal":
        this.audio.trigger("gullSteal", 0.7);
        this.say(`A seagull stole ${FOODS[ev.food].name}!`, 2.0);
        break;
      case "tideWash":
        this.audio.trigger("tideWash", 0.65);
        this.say(`The tide washed ${FOODS[ev.food].name} out to sea!`, 2.0);
        break;
      case "shotgunWarn":
        this.audio.trigger("shotgunWarn", 0.95);
        break;
      case "shotgunBlast":
        this.audio.trigger("shotgunBlast", 1);
        break;
      case "playerHit":
        this.audio.trigger("playerHit", 1);
        this.say(`${RIVALS[ev.rival].name} blasted you back! (${ev.heartsLeft} hearts left)`, 2.5);
        break;
      case "cowLost":
        this.audio.trigger("cowLost", 1);
        this.say(`${ev.cowName} got too hungry and wandered off!`, 3.0);
        break;
      case "chapter":
        this.say(CHAPTERS[ev.chapter].prompt, ev.chapter === "beach_arrive" ? 3.5 : 4.2);
        break;
      case "gateOpened":
        this.audio.trigger("roundWin", 0.55);
        this.say("Farm truck arrived — the marked gate is open! Lead your glossy herd north.", 4.5);
        break;
      case "roundEnd":
        this.audio.trigger(ev.result === "win" ? "roundWin" : "roundLose", 1);
        this.look.setEngaged(false);
        this.save = {
          ...this.save,
          bestScore: Math.max(this.save.bestScore, ev.score),
          bestHerdValue: Math.max(this.save.bestHerdValue, ev.herdValue),
          lineage: this.sim.exportLineage(),
        };
        writeSave(this.save);
        break;
    }
  }

  private say(text: string, seconds: number): void {
    this.calloutText = text;
    this.calloutTimer = seconds;
  }

  private flashGlamour(text: string, seconds: number): void {
    this.glamourBannerText = text;
    this.glamourBannerTimer = seconds;
  }

  private syncSteer(): void {
    let x = 0;
    let z = 0;
    for (const code of this.held) {
      const dir = STEER[code];
      if (!dir) continue;
      x += dir[0];
      z += dir[1];
    }
    this.input.x = x;
    this.input.z = z;
  }

  private findBrushTarget(): { readonly name: string; readonly friendship: number; readonly value: number } | null {
    const fwdX = -Math.sin(this.sim.player.yaw);
    const fwdZ = -Math.cos(this.sim.player.yaw);
    let best: { readonly name: string; readonly friendship: number; readonly value: number } | null = null;
    let bestScore = Infinity;
    for (const cow of this.sim.cows) {
      if (cow.state === "departed") continue;
      const dx = cow.x - this.sim.player.x;
      const dz = cow.z - this.sim.player.z;
      const d = Math.hypot(dx, dz);
      if (d > RULES.brushRadius) continue;
      const align = d > 1e-4 ? (dx * fwdX + dz * fwdZ) / d : 1;
      if (align < 0.2 && d > 2.2) continue;
      const score = d - align * 1.1;
      if (score < bestScore) {
        bestScore = score;
        best = { name: cow.name, friendship: cow.friendship, value: cow.value };
      }
    }
    return best;
  }

  private updateHud(): void {
    const aimingRival = this.sim.rivals.find((r) => r.state === "aim");
    const starvingCow = this.sim.cows.find((c) => c.state !== "departed" && c.hunger < 25);
    let warningText = "";
    if (aimingRival) {
      warningText = aimingRival.aimLocked
        ? `${RIVALS[aimingRival.kind].name} LOCKED ON — DASH CLEAR (Space)`
        : `${RIVALS[aimingRival.kind].name} aiming shotgun — step clear`;
    } else if (this.sim.gateOpen) {
      warningText = "GATE OPEN — lead your glossy herd to the north exit";
    } else if (starvingCow) {
      warningText = `${starvingCow.name} is getting hungry!`;
    }

    const lookHint = this.look.locked
      ? ""
      : this.look.unlockedMode
        ? "Pointer lock unavailable — drag mouse to look · Press F near a cow to brush"
        : "Click canvas to look · Press F (or click) near a cow to brush";

    this.hud.update({
      score: this.sim.score,
      bestScore: Math.max(this.save.bestScore, this.sim.score),
      rivalScore: this.sim.rivalScore,
      herdValue: this.sim.herdValue,
      bestHerdValue: Math.max(this.save.bestHerdValue, this.sim.herdValue),
      brushStrokes: this.sim.brushStrokes,
      brushCombo: this.sim.brushCombo,
      glamourBannerText: this.glamourBannerText,
      calvesBorn: this.sim.calvesBorn,
      timeLeft: this.sim.timeLeft,
      hearts: this.sim.player.hearts,
      cowsAlive: this.sim.cows.filter((c) => c.state !== "departed").length,
      totalCows: this.sim.cows.length,
      playerFeeds: this.sim.playerFeeds,
      cows: this.sim.cows.map((c) => ({
        id: c.id,
        name: c.name,
        generation: c.generation,
        isCalf: c.isCalf,
        coatColor: c.coatColor,
        patchColor: c.patchColor,
        hunger: c.hunger,
        friendship: c.friendship,
        gloss: c.gloss,
        value: c.value,
        playerFeeds: c.playerFeeds,
        departed: c.state === "departed",
        traitLabel: LINEAGE_TRAITS[c.trait].label,
      })),
      lineage: this.sim.exportLineage(),
      brushTarget: this.findBrushTarget(),
      carrying: this.sim.player.carrying,
      tideRising: this.sim.tideRising,
      tideLevel: this.sim.tideLevel,
      chapter: this.sim.chapter,
      gateOpen: this.sim.gateOpen,
      objectivesMet: this.sim.objectivesMet,
      warningText,
      calloutText: this.calloutText,
      lookHint,
      lineageOpen: this.lineageOpen,
      muted: this.audio.isMuted,
      paused: this.paused,
      over: this.sim.over,
      loseReason: this.sim.loseReason,
      cowChases: this.sim.cowChases,
    });
  }

  private resize(): void {
    this.stage?.resize(innerWidth, innerHeight);
  }
}
