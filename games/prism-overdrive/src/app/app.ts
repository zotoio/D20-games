import { buy, earn, leaveShop, type Purse, win } from "@demos/campaign";
import { damp, FixedLoop } from "@demos/core";
import { formatAdaptiveHud, FramePacer, type AdaptiveSession, type QualityOverride } from "@demos/quality";
import { Audio } from "../audio/index.ts";
import { type CircuitId, CIRCUITS } from "../content/circuits.ts";
import type { CraftId } from "../content/crafts.ts";
import { clampLevels, type ComfortId, type EffectId, startLevels } from "../content/effects.ts";
import type { Action } from "../content/keys.ts";
import { toHex } from "../content/munsell.ts";
import { ROLES } from "../content/palette.ts";
import type { Settings } from "../content/settings.ts";
import { SHOP, type UpgradeId } from "../content/shop.ts";
import { freshTour, phaseOf, stageOf, STAGES, type Tour } from "../content/tour.ts";
import { Race } from "../game/race.ts";
import { Scenery } from "../render/scenery.ts";
import { Stage } from "../render/stage.ts";
import type { Host } from "../ui/host.ts";
import { Hud } from "../ui/hud.ts";
import { lab } from "../ui/lab.ts";
import { help, pause, results, shop } from "../ui/panels.ts";
import { title } from "../ui/title.ts";
import { TouchControls } from "../ui/touch.ts";
import { type CameraId, CAMERA_NAMES } from "../view/cameras.ts";
import { Hearing } from "../view/hearing.ts";
import { View } from "../view/index.ts";
import { buildWorld, readSeed, type World } from "../world/world.ts";
import { Hand } from "./hand.ts";
import { Input } from "./input.ts";
import { createPrismQuality, loadPrismQualityOverride, readPrismGpu, savePrismQualityOverride } from "./quality.ts";
import { bestLap, keepLap, readSettings, readTour, writeSettings, writeTour } from "./storage.ts";

export type Page = "title" | "race" | "pause" | "results" | "shop" | "help" | "lab";

const RIVALS = 6;
/** Seconds after the finish before the results come up. */
const COAST = 2.6;
/** Share of the picture's width it moves over for a side panel. */
const ASIDE = { title: 0.17, lab: -0.13 } as const;

/** Joins the parts: one stage, one race at a time, and the pages over it. */
export class App implements Host {
  readonly stage: Stage;
  readonly audio = new Audio();
  readonly hands = new Hand();
  readonly input: Input;
  readonly touch: TouchControls;
  settings: Settings;
  tour: Tour | null;
  inTour = false;
  world!: World;
  race!: Race;
  view!: View;
  page: Page = "title";
  /** A script has the clock. */
  manual = false;
  hand: Host["hand"] = { on: false, busy: false, trouble: null };
  /** Settles when the world last asked for is on the screen. */
  ready: Promise<void>;
  private hearing!: Hearing;
  private scenery!: Scenery;
  private hud: Hud | null = null;
  private stale: View | null = null;
  private readonly ui: HTMLElement;
  private readonly veil = document.createElement("div");
  private sheet: HTMLElement | null = null;
  private from: Page = "title";
  private why: string | null = null;
  private readonly loop = new FixedLoop();
  readonly quality: AdaptiveSession;
  qualityOverride: QualityOverride;
  private readonly frames = new FramePacer();
  private gpuRenderer = "";
  private fps = 60;
  private paceAcc = 0;
  private appliedRatio = 0;
  readonly perf = document.createElement("p");
  private readonly known = new Set<string>();
  private readonly abort = new AbortController();
  private camera: CameraId = "chase";
  private record = false;
  private earned: Purse = { points: 0, bonus: 0 };
  private home = 0;
  private k = 0;
  private inks = "";
  private last = 0;
  private raf = 0;
  /** Counts requests for a world, so that one overtaken by a later choice can tell and stop. */
  private asked = 0;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.ui = ui;
    this.settings = readSettings();
    this.tour = readTour();
    this.stage = new Stage(canvas);
    this.gpuRenderer = readPrismGpu(this.stage.renderer.getContext());
    this.qualityOverride = loadPrismQualityOverride();
    this.quality = createPrismQuality(this.gpuRenderer, this.qualityOverride);
    this.applyQuality();
    this.input = new Input(this.hands);
    this.input.onAction = (a) => this.act(a);
    this.input.onMenu = (move) => this.menu(move);
    this.touch = new TouchControls({
      enableTouch: () => this.input.enableTouch(),
      setTouchSteer: (s) => this.input.setTouchSteer(s),
      setTouchBrake: (on) => this.input.setTouchBrake(on),
      setTouchDrift: (on) => this.input.setTouchDrift(on),
      setTouchFire: (on) => this.input.setTouchFire(on),
      tapTouch: (a) => this.input.tapTouch(a),
      triggerAction: (a) => this.input.triggerAction(a),
      onAudio: () => void this.audio.start(),
    });
    this.perf.className = "perf";
    this.perf.dataset.perf = "";
    this.ui.append(this.touch.root, this.perf);
    this.audio.level(this.settings.volume, this.settings.muted);
    void this.audio.preload().catch(() => undefined);
    this.veil.id = "veil";
    this.veil.classList.add("on");
    ui.after(this.veil);

    const o = { signal: this.abort.signal };
    window.addEventListener("resize", () => this.applyQuality(), o);
    // Browsers allow sound only from inside a press.
    for (const e of ["pointerdown", "keydown"]) window.addEventListener(e, () => void this.audio.start(), o);
    window.addEventListener("touchstart", () => void this.audio.start(), { ...o, passive: true });
    const away = () => this.page === "race" && !this.manual && this.show("pause", "The race waited while you were away.");
    document.addEventListener("visibilitychange", () => document.hidden && away(), o);
    window.addEventListener("blur", away, o);
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      if (this.page === "race") this.show("pause", "The graphics card dropped the picture. Reload the page if it does not come back.");
    }, o);

    this.ready = this.enter();
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  // ---- What the pages can ask for ----

  get best(): number | null {
    return bestLap(this.world.id, this.world.seed)?.time ?? null;
  }

  pickCircuit(circuit: CircuitId): void {
    if (circuit === this.settings.circuit) return;
    this.change({ circuit });
    this.ready = this.enter();
  }
  pickCraft(craft: CraftId): void {
    this.change({ craft });
    this.ready = this.enter();
  }
  setSeed(text: string): void {
    this.change({ seeds: { ...this.settings.seeds, [this.settings.circuit]: text.trim() } });
    this.ready = this.enter();
  }
  setComfort(comfort: ComfortId): void {
    this.change({ comfort, levels: startLevels(comfort) });
    this.refresh();
  }
  setBloodWasm(on: boolean): void {
    this.change({ bloodWasm: on });
    this.refresh();
  }
  setQualityOverride(override: QualityOverride): void {
    this.qualityOverride = override;
    savePrismQualityOverride(override);
    this.quality.setOverride(override, this.gpuRenderer);
    this.applyQuality();
    this.refresh();
  }
  private applyQuality(): void {
    this.quality.setViewport(window.innerWidth || 1, window.innerHeight || 1);
    this.quality.setBasePixelRatio(window.devicePixelRatio || 1);
    this.stage.applyAdaptive(this.quality.preset, this.quality.view, this.quality.pixelRatio);
    this.appliedRatio = this.quality.pixelRatio;
    this.quality.publish();
    this.perf.textContent = formatAdaptiveHud({
      preset: this.quality.preset,
      override: this.quality.override,
      fps: this.fps,
      targetFps: this.quality.targetFps,
    });
  }
  setLevel(id: EffectId, value: number): void {
    this.change({ levels: clampLevels({ ...this.settings.levels, [id]: value }, this.settings.comfort) });
  }
  resetLevels(): void {
    this.setComfort(this.settings.comfort);
  }
  setVolume(volume: number): void {
    this.change({ volume, muted: false });
    this.audio.level(volume, false);
  }
  toggleMute(): void {
    this.change({ muted: !this.settings.muted });
    this.audio.level(this.settings.volume, this.settings.muted);
    this.hud?.say(this.settings.muted ? "Sound off" : "Sound on", 0.9);
    this.refresh();
  }
  async toggleHand(): Promise<void> {
    if (this.hands.on || this.hand.busy) {
      this.hands.stop();
      this.hand = { on: false, busy: false, trouble: null };
      return this.refresh();
    }
    this.hand = { on: false, busy: true, trouble: null };
    this.refresh();
    const trouble = await this.hands.start();
    this.hand = { on: this.hands.on, busy: false, trouble };
    this.refresh();
  }

  go(): void {
    if (this.page === "title") this.inTour = false;
    this.audio.sound("choose");
    this.start(false);
    this.show("race");
  }
  startTour(fresh = false): void {
    if (fresh || !this.tour) {
      const seed = readSeed(this.settings.seeds[this.settings.circuit]) ?? CIRCUITS[this.settings.circuit].seed;
      this.tour = freshTour(seed);
      writeTour(this.tour);
    }
    this.inTour = true;
    this.audio.sound("choose");
    const { circuit, seed } = phaseOf(this.tour.seed, this.tour.phase);
    this.ready = this.enter({ circuit, seed, target: this.tour.shop ? "shop" : "race" });
  }
  buyUpgrade(id: UpgradeId): void {
    if (!this.tour?.shop) return;
    const next = buy(this.tour, SHOP, id);
    if (next === this.tour) return;
    this.tour = next;
    writeTour(this.tour);
    this.audio.sound("buy");
    this.refresh();
  }
  openShop(): void {
    if (!this.tour?.shop) return;
    this.audio.sound("choose");
    const { circuit, seed } = phaseOf(this.tour.seed, this.tour.phase);
    this.ready = this.enter({ circuit, seed, target: "shop" });
  }
  nextPhase(): void {
    if (!this.tour) return;
    this.tour = leaveShop(this.tour);
    writeTour(this.tour);
    this.inTour = true;
    this.audio.sound("choose");
    const { circuit, seed } = phaseOf(this.tour.seed, this.tour.phase);
    this.ready = this.enter({ circuit, seed, target: "race" });
  }
  resume(): void {
    this.hands.away = 0;
    this.show("race");
  }
  leave(): void {
    this.inTour = false;
    this.show("title");
    this.ready = this.enter();
  }
  openLab(): void {
    this.open("lab");
  }
  openHelp(): void {
    this.open("help");
  }
  back(): void {
    this.show(this.from, this.why);
  }

  private open(page: "lab" | "help"): void {
    if (this.page !== "lab" && this.page !== "help") this.from = this.page === "race" ? "pause" : this.page;
    this.show(page);
  }

  private change(part: Partial<Settings>): void {
    this.settings = { ...this.settings, ...part };
    writeSettings(this.settings);
  }

  // ---- Worlds and races ----

  /** Builds the world that is asked for, behind a curtain if it is not the one already there. */
  private async enter(over?: { circuit: CircuitId; seed: number; target?: "race" | "shop" }): Promise<void> {
    const circuit = over?.circuit ?? this.settings.circuit;
    const seed = over?.seed ?? readSeed(this.settings.seeds[circuit]) ?? CIRCUITS[circuit].seed;
    const target = over?.target;
    const asked = ++this.asked;
    if (this.world && this.world.id === circuit && this.world.seed === seed) {
      if (target === "race") {
        this.start(false);
        this.show("race");
      } else {
        this.start(true);
        if (target) this.show(target);
        else this.refresh();
      }
    } else {
      this.veil.classList.add("on");
      this.refresh();
      await new Promise((r) => setTimeout(r, this.world ? 240 : 0));
      if (asked !== this.asked) return;
      this.world = buildWorld(circuit, seed);
      this.scenery = new Scenery(this.world, RIVALS + 1);
      this.stage.enter(this.scenery);
      const wantRace = target ? target === "race" : this.page === "race";
      this.start(!wantRace);
      if (target) this.show(target);
    }
    if (!this.veil.classList.contains("on")) return;
    await this.scenery.ready;
    await this.stage.warmup();
    if (!this.manual) await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (asked !== this.asked) return;
    this.veil.classList.remove("on");
    this.quality.reset();
    this.frames.reset();
    this.applyQuality();
    this.refresh();
  }

  /** Puts everyone on the grid. With `show`, the computer drives and the race never ends. */
  private start(show: boolean): void {
    const { world, settings } = this;
    this.hearing?.dispose();
    this.hud?.dispose();
    this.hud = null;
    this.race?.dispose();
    this.stale?.dispose();
    // Kept until the next one has been drawn, so that their shaders need not be built again.
    this.stale = this.view ?? null;
    this.stale?.retire();
    const lap = show ? null : bestLap(world.id, world.seed);
    const tour = !show && this.inTour ? this.tour : null;
    const stages = tour ? STAGES.slice(tour.stage).map((_, i) => stageOf(tour.phase, tour.stage + i)) : undefined;
    const race = new Race(world, {
      craft: settings.craft,
      rivals: RIVALS,
      autopilot: show,
      ghost: lap,
      ...(show ? { laps: 999 } : {}),
      ...(tour ? { loadout: tour.levels, stages } : {}),
    });
    this.race = race;
    this.view = new View(this.stage, race, this.scenery);
    this.hearing = new Hearing(race, this.audio, show);
    this.home = 0;
    this.record = false;
    this.earned = { points: 0, bonus: 0 };
    this.k = 0;
    this.loop.reset();
    if (show) {
      this.view.rig.id = "orbit";
      this.frame(0);
      this.stage.compileNow();
      this.frame(0);
      return;
    }
    this.view.rig.id = this.camera;
    race.bus.on("lap", ({ craft }) => {
      const { best } = race.sys.standings;
      if (craft !== race.player || !best || race.autopilot) return;
      if (keepLap({ version: 1, circuit: world.id, craft: craft.id, seed: world.seed, time: best.time, path: best.path })) this.record = true;
    });
    race.bus.on("stage", () => {
      if (!this.inTour || !this.tour) return;
      const got = race.sys.scoring.take();
      this.earned = { points: this.earned.points + got.points, bonus: this.earned.bonus + got.bonus };
      this.tour = win(this.tour, STAGES.length, got);
      writeTour(this.tour);
    });
    race.bus.on("finish", ({ craft, place }) => {
      if (craft !== race.player) return;
      if (this.inTour && this.tour) {
        if (place <= race.stage.goal && race.index + 1 < race.stages.length) return;
        const got = race.sys.scoring.take();
        this.earned = { points: this.earned.points + got.points, bonus: this.earned.bonus + got.bonus };
        this.tour = place <= race.stage.goal ? win(this.tour, STAGES.length, got) : earn(this.tour, got);
        writeTour(this.tour);
      } else {
        this.earned = race.sys.scoring.take();
      }
    });
    this.hud = new Hud(race, lap?.time ?? null, this.known, this.hands.on ? this.hands.canvas : null, () => (this.inTour ? this.tour : null));
    this.ui.prepend(this.hud.root);
    this.frame(0);
    this.stage.compileNow();
    this.frame(0);
  }

  // ---- Pages ----

  show(page: Page, why: string | null = null): void {
    this.page = page;
    this.why = why;
    this.input.driving = page === "race";
    if (page !== "race") this.touch.release();
    this.input.release();
    this.refresh();
    if (page !== "race") this.sheet?.querySelector<HTMLElement>(page === "title" ? ".main" : "button")?.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
  }

  /** Draws the open page again and keeps the focus and the scroll where they were. */
  private refresh(): void {
    const key = (document.activeElement as HTMLElement | null)?.dataset.key;
    const scroll = this.sheet?.querySelector(".scroll")?.scrollTop ?? 0;
    this.sheet?.remove();
    this.sheet = null;
    if (!this.world) return;
    this.ui.classList.toggle("racing", this.page === "race");
    const pages: Record<Page, () => HTMLElement | null> = {
      title: () => title(this),
      race: () => null,
      pause: () => pause(this, this.why),
      results: () => results(this, this.race, this.record, this.earned),
      shop: () => shop(this),
      help: () => help(this),
      lab: () => lab(this),
    };
    this.sheet = pages[this.page]();
    if (!this.sheet) return;
    this.ui.append(this.sheet);
    const list = this.sheet.querySelector(".scroll");
    if (list) list.scrollTop = scroll;
    if (key) [...this.sheet.querySelectorAll<HTMLElement>("[data-key]")].find((e) => e.dataset.key === key)?.focus({ preventScroll: true });
  }

  private act(a: Action): boolean {
    switch (a) {
      case "mute":
        this.toggleMute();
        return true;
      case "pause":
        if (this.page === "race") this.show("pause");
        else if (this.page === "pause") this.resume();
        else if (this.page === "lab" || this.page === "help") this.back();
        return true;
      case "lab":
        if (this.page === "lab") this.back();
        else this.openLab();
        return true;
      case "camera":
        if (this.page !== "race") return false;
        this.camera = this.view.rig.next();
        this.hud?.say(CAMERA_NAMES[this.camera], 0.8);
        return true;
      case "reset":
        if (this.page !== "race" || this.race.phase !== "run") return false;
        this.race.sys.motion.recover(this.race.player);
        this.view.rig.cut();
        return true;
      default:
        return false;
    }
  }

  private menu(move: -1 | 0 | 1): void {
    const all = [...(this.sheet?.querySelectorAll<HTMLElement>("button:not(:disabled), input") ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (move === 0) {
      (at < 0 ? this.sheet?.querySelector<HTMLElement>(".main") : all[at])?.click();
      return;
    }
    this.audio.sound("tick");
    all[(at + move + all.length) % all.length]?.focus();
  }

  // ---- Time ----

  private tick(now: number): void {
    this.raf = requestAnimationFrame((t) => this.tick(t));
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.manual || !this.view || document.hidden) return;
    this.fps = this.fps * 0.9 + (1 / Math.max(dt, 1 / 240)) * 0.1;
    const stepped = this.quality.step(dt);
    if (stepped.changed || Math.abs(stepped.pixelRatio - this.appliedRatio) > 0.001) this.applyQuality();
    else this.perf.textContent = formatAdaptiveHud({
      preset: this.quality.preset,
      override: this.quality.override,
      fps: this.fps,
      targetFps: this.quality.targetFps,
    });
    this.paceAcc += dt;
    if (!this.frames.step(dt, this.quality.targetFps)) return;
    const stepDt = Math.min(0.1, this.paceAcc);
    this.paceAcc = 0;
    this.frame(stepDt);
  }

  /** One picture, and as much of the race as fits in it. */
  frame(dt: number): void {
    const { race, view, stage, settings } = this;
    const { player } = race;
    this.hands.update(dt);
    if (this.hands.lost && this.page === "race" && race.phase === "run") this.show("pause", "Your hand went out of sight.");
    this.input.read(player.controls, dt);
    // A page over the race stops it. The world goes on breathing, so the Lab has something to show.
    const held = race.autopilot ? false : this.page !== "race" && this.page !== "results";
    // By hand, the clock on the wall has nothing to do with the race, which then keeps its own beat.
    if (!this.manual) race.sys.looping.hear(this.audio.beats);
    if (!held)
      this.k = this.loop.advance(dt, (step) => {
        race.tick(step);
        if (!race.autopilot) {
          player.controls.overdrive = false;
          player.controls.push = false;
          player.controls.missile = false;
        }
      });
    const aside = this.page === "title" ? ASIDE.title : this.page === "lab" ? ASIDE.lab : 0;
    const roomy = window.innerWidth > 900 ? aside : 0;
    if (Math.abs(stage.shift - roomy) > 0.0005) stage.shift = damp(stage.shift, roomy, 7, dt);

    const beat = this.hearing.update(dt, held);
    view.frame(this.k, dt, beat, settings);
    if (!stage.idle) {
      this.stale?.dispose();
      this.stale = null;
    }
    const { palette } = view;
    this.ink();
    this.hud?.root.classList.toggle("touch-on", this.touch.active);
    this.hud?.update(dt, beat, this.audio.bpm, { line: toHex(palette.contour), tier: toHex(palette.accent), gauge: toHex(palette.sun) });
    this.touch.update(race, this.page === "race");

    if (race.phase === "over" && this.page === "race") {
      this.home += dt;
      if (this.home > COAST) this.show("results");
    }
  }

  /** Gives the pages the colours the road has now. */
  private ink(): void {
    const { palette } = this.view;
    const css = ROLES.map((r) => `--${r}:${toHex(palette[r])}`).join(";");
    if (css === this.inks) return;
    this.inks = css;
    this.ui.style.cssText = css;
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.abort.abort();
    this.input.dispose();
    this.touch.dispose();
    this.hands.dispose();
    this.hearing?.dispose();
    this.hud?.dispose();
    this.race?.dispose();
    this.stale?.dispose();
    this.view?.dispose();
    this.stage.dispose();
    this.audio.dispose();
    this.sheet?.remove();
    this.veil.remove();
  }
}
