import { FixedLoop } from "@demos/core";
import * as THREE from "three";
import { BeachAudio } from "../audio/sound.ts";
import { COWS } from "../content/cows.ts";
import { FOODS } from "../content/foods.ts";
import { RIVALS } from "../content/rivals.ts";
import type { BeachCowsSave } from "../content/rules.ts";
import type { SimEvent } from "../game/events.ts";
import { type BeachSim, createSim, type SimInput } from "../game/sim.ts";
import { Stage } from "../render/stage.ts";
import { Hud } from "../ui/hud.ts";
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

/** Joins the page, fixed-step simulation, flat grey-box 3D stage, adaptive `@demos/audio` score, and HUD. */
export class App {
  sim!: BeachSim;
  stage!: Stage;
  audio!: BeachAudio;
  readonly renderer: THREE.WebGLRenderer;
  /** QA hooks turn this off and call `frame` directly. */
  running = true;
  paused = false;

  private readonly hud: Hud;
  private readonly loop = new FixedLoop();
  private readonly held = new Set<string>();
  private readonly input: SimInput = { x: 0, z: 0, dash: false, feed: false };
  private save: BeachCowsSave;
  private lastNow = 0;
  private calloutText = "";
  private calloutTimer = 0;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement, seed: number) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.save = loadSave();
    this.hud = new Hud(ui, {
      onRestart: () => this.start(this.sim.seed + 1),
      onToggleMute: () => this.toggleMute(),
    });

    this.start(seed);

    addEventListener("resize", () => this.resize());
    addEventListener("blur", () => {
      this.held.clear();
      this.syncSteer();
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
        this.start(this.sim.seed + 1);
        return;
      }
      if (e.code === "KeyM" && !e.repeat) {
        this.toggleMute();
        return;
      }
      if ((e.code === "KeyP" || e.code === "Escape") && !e.repeat && !this.sim.over) {
        this.paused = !this.paused;
        this.updateHud();
        return;
      }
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
    this.calloutText = "Feed the 3 cows! Grab seaweed at low tide, watch for gulls & rival shotguns.";
    this.calloutTimer = 4.5;

    this.sim = createSim(seed);
    this.stage = new Stage(this.renderer, this.sim.layout);
    this.audio = new BeachAudio(seed, this.save.muted);
    this.input.dash = false;
    this.input.feed = false;
    this.syncSteer();
    this.resize();
    this.stage.sync(this.sim);
    this.stage.render();
    this.updateHud();
  }

  /** External scripts (such as QA) can override input directly. */
  setScriptInput(next: Partial<SimInput>): void {
    if (next.x !== undefined) this.input.x = next.x;
    if (next.z !== undefined) this.input.z = next.z;
    if (next.dash !== undefined) this.input.dash = next.dash;
    if (next.feed !== undefined) this.input.feed = next.feed;
  }

  frame(dt: number, draw = true): void {
    if (!this.paused) {
      this.loop.advance(dt, (step) => {
        this.sim.step(step, this.input);
        this.input.dash = false;
        this.input.feed = false;
        for (const ev of this.sim.drainEvents()) this.handleEvent(ev);
      });
      if (this.calloutTimer > 0) {
        this.calloutTimer = Math.max(0, this.calloutTimer - dt);
        if (this.calloutTimer <= 0) this.calloutText = "";
      }
      this.audio.update(dt, {
        scene: this.sim.over ? "over" : "play",
        danger: this.sim.danger,
        tideLevel: this.sim.tideLevel,
        chasing: this.sim.cows.some((c) => c.state === "chasing"),
        aiming: this.sim.rivals.some((r) => r.state === "aim"),
      });
    }

    if (draw) {
      this.stage.sync(this.sim);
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

  private handleEvent(ev: SimEvent): void {
    switch (ev.type) {
      case "pickup":
        this.audio.trigger("pickup", 0.7, FOODS[ev.food].musicalLift);
        break;
      case "feed": {
        const food = FOODS[ev.food];
        const cow = COWS[ev.cow];
        this.audio.trigger(food.washRisk ? "seaweedFeed" : "feed", 1, food.musicalLift);
        this.say(`${cow.name} ate ${food.name}! +${ev.points}${ev.rescue ? " (Hungry Rescue!)" : ""}`, 2.4);
        break;
      }
      case "rivalFeed": {
        const rival = RIVALS[ev.rival];
        const cow = COWS[ev.cow];
        this.say(`${rival.name} fed ${cow.name}!`, 1.8);
        break;
      }
      case "dash":
        this.audio.trigger("dash", 0.75);
        break;
      case "cowChase": {
        const cow = COWS[ev.cow];
        this.audio.trigger("cowChase", 0.9);
        this.say(`${cow.name} chased off a seagull! +5`, 2.2);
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
        this.say(`${COWS[ev.cow].name} got too hungry and wandered off!`, 3.0);
        break;
      case "roundEnd":
        this.audio.trigger(ev.result === "win" ? "roundWin" : "roundLose", 1);
        if (ev.score > this.save.bestScore) {
          this.save = { ...this.save, bestScore: ev.score };
          writeSave(this.save);
        }
        break;
    }
  }

  private say(text: string, seconds: number): void {
    this.calloutText = text;
    this.calloutTimer = seconds;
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

  private updateHud(): void {
    const aimingRival = this.sim.rivals.find((r) => r.state === "aim");
    const starvingCow = this.sim.cows.find((c) => c.state !== "departed" && c.hunger < 25);
    let warningText = "";
    if (aimingRival) {
      warningText = aimingRival.aimLocked
        ? `${RIVALS[aimingRival.kind].name} LOCKED ON — DASH OUT! (Space)`
        : `${RIVALS[aimingRival.kind].name} aiming shotgun — step clear!`;
    } else if (starvingCow) {
      warningText = `${COWS[starvingCow.kind].name} is getting very hungry!`;
    }

    this.hud.update({
      score: this.sim.score,
      bestScore: Math.max(this.save.bestScore, this.sim.score),
      rivalScore: this.sim.rivalScore,
      timeLeft: this.sim.timeLeft,
      hearts: this.sim.player.hearts,
      cowsAlive: this.sim.cows.filter((c) => c.state !== "departed").length,
      totalCows: this.sim.cows.length,
      playerFeeds: this.sim.playerFeeds,
      carrying: this.sim.player.carrying,
      tideRising: this.sim.tideRising,
      tideLevel: this.sim.tideLevel,
      warningText,
      calloutText: this.calloutText,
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
