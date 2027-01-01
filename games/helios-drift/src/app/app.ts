import { setBloodWanted } from "@demos/blood-wasm";
import { FixedLoop } from "@demos/core";
import { formatAdaptiveHud, FramePacer, type AdaptiveSession, type QualityOverride } from "@demos/quality";
import { Audio, preloadHeliosAudio } from "../audio/index.ts";
import { BODIES } from "../content/bodies.ts";
import type { Action } from "../content/keys.ts";
import { DAY } from "../content/rules.ts";
import { DEFAULTS } from "../content/settings.ts";
import type { SettingId, Settings } from "../content/settings.ts";
import { STATIONS } from "../content/stations.ts";
import { Game } from "../game/game.ts";
import { parseSave, writeSave } from "../game/save.ts";
import { newState, type State } from "../game/state.ts";
import { drift, vistaState } from "../game/vista.ts";
import { download, el } from "../ui/dom.ts";
import { Film } from "../ui/film.ts";
import { Hud } from "../ui/hud/index.ts";
import { PAGES, type Host, type PageId, type Screen } from "../ui/screens/index.ts";
import { TouchControls } from "../ui/touch.ts";
import { Hearing } from "../view/hearing.ts";
import { View } from "../view/index.ts";
import { Stage } from "../view/stage.ts";
import { preloadHeliosGlbs } from "../render/models/glb.ts";
import { Input } from "./input.ts";
import { createHeliosQuality, readHeliosGpu } from "./quality.ts";
import { firstSettings, readCareer, readSettings, writeCareer, writeSettings } from "./storage.ts";

/** Seconds of watching it happen before the page about losing the ship. */
const LOST = 2.2;
const FILM = new URL("../media/intro.webm", import.meta.url).href;
/** Radians the head turns to follow the mouse on the title page. */
const GLANCE = { x: 0.07, y: 0.035 };
const still = matchMedia("(prefers-reduced-motion: reduce)");
/** Keys that close the page they open. */
const TOGGLES: Partial<Record<Action, PageId>> = { nav: "nav", cargo: "cargo", scan: "scan" };

/** Owns the page: the renderer, the career being played, the screen in front of it, and what is stored. */
export class App implements Host {
  readonly stage: Stage;
  readonly input: Input;
  readonly audio = new Audio();
  readonly touch: TouchControls;
  game: Game | null = null;
  view: View | null = null;
  hud: Hud | null = null;
  page: Screen | null = null;
  pageId: PageId | null = null;
  settings: Settings;
  saved: Host["saved"] = null;
  readonly suggested: number;
  /** The QA harness drives frames itself. */
  manual = false;
  private readonly ui: HTMLElement;
  private readonly loop = new FixedLoop();
  private readonly quality: AdaptiveSession;
  private readonly frames = new FramePacer();
  private gpuRenderer = "";
  private fps = 60;
  private paceAcc = 0;
  private appliedRatio = 0;
  readonly perf = el("p", { class: "perf", "data-perf": "" });
  private hearing: Hearing | null = null;
  /** False while the title page is up and the world behind it is only scenery. */
  private playing = false;
  private last = 0;
  private lost = 0;
  private broken = false;
  /** The opening film, from its first frame until its last note. */
  film: Film | null = null;
  private readonly mouse = { x: 0, y: 0 };
  private readonly glance = { x: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.ui = ui;
    this.settings = readSettings() ?? firstSettings();
    setBloodWanted(this.settings.bloodWasm);
    void preloadHeliosGlbs().finally(() => preloadHeliosAudio());
    this.stage = new Stage(canvas, this.settings);
    this.gpuRenderer = readHeliosGpu(this.stage.renderer.getContext());
    this.quality = createHeliosQuality(this.gpuRenderer, this.settings.quality);
    this.applyQuality();
    this.input = new Input(canvas);
    this.touch = new TouchControls({
      enableTouch: () => this.input.enableTouch(),
      setTouchStick: (x, y) => this.input.setTouchStick(x, y),
      addTouchLook: (dx, dy) => this.input.addTouchLook(dx, dy),
      setTouchFire: (on) => this.input.setTouchFire(on),
      setTouchAction: (a, on) => this.input.setTouchAction(a, on),
      tapTouchAction: (a) => this.input.tapTouchAction(a),
      onMenuAction: (a) => this.menuAction(a),
      onAudio: () => this.audio.start(),
    });
    this.ui.append(this.touch.root, this.perf);
    const query = new URLSearchParams(location.search);
    const asked = Number(query.get("seed") ?? Number.NaN);
    this.suggested = Number.isInteger(asked) && asked >= 0 && asked <= 99999 ? asked : 1 + Math.floor(Math.random() * 99998);
    this.input.onKey = (a, e) => this.key(a, e);
    this.input.onLockLost = () => {
      if (this.playing && !this.page && !this.lost) this.open("pause");
    };
    this.listen(canvas);
    this.apply();
    this.title();
    const wanted = query.get("intro") ?? (query.get("qa") === "1" || still.matches || !this.settings.intro ? "0" : "1");
    if (wanted === "1") this.watch();
    requestAnimationFrame((t) => this.tick(t));
  }

  private listen(canvas: HTMLCanvasElement): void {
    window.addEventListener("resize", () => {
      this.size();
      this.page?.paint();
    });
    canvas.addEventListener("click", () => {
      if (this.playing && !this.page) this.input.engage();
    });
    window.addEventListener("pointerdown", () => this.audio.start());
    window.addEventListener("touchstart", () => this.audio.start(), { passive: true });
    window.addEventListener("keydown", () => this.audio.start());
    window.addEventListener("pointermove", (e) => {
      this.mouse.x = 1 - (2 * e.clientX) / window.innerWidth;
      this.mouse.y = 1 - (2 * e.clientY) / window.innerHeight;
    });
    document.addEventListener("visibilitychange", () => {
      this.hush();
      if (!document.hidden) return;
      this.save();
      if (this.playing && !this.page && !this.lost) this.open("pause");
    });
    window.addEventListener("pagehide", () => this.save());
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.save();
      this.broken = true;
      this.input.disengage();
      this.ui.replaceChildren(el("section", { class: "screen narrow", role: "alertdialog", "aria-label": "The graphics driver stopped" }, el("header", {}, el("h2", {}, "The graphics driver stopped")), el("p", {}, "Your career is saved. Reload the page to carry on."), el("div", { class: "row end" }, el("button", { type: "button", class: "button main", on: { click: () => location.reload() } }, "Reload"))));
    });
    this.size();
  }

  private size(): void {
    this.quality.setViewport(window.innerWidth, window.innerHeight);
    this.quality.setBasePixelRatio(window.devicePixelRatio || 1);
    this.applyQuality();
    this.stage.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  }

  private applyQuality(): void {
    this.stage.applyAdaptive(this.quality.preset, this.quality.view, this.quality.pixelRatio);
    this.stage.apply(this.settings);
    this.appliedRatio = this.quality.pixelRatio;
    if (this.game) this.game.detail = this.quality.preset;
    this.quality.publish();
    this.perf.textContent = formatAdaptiveHud({
      preset: this.quality.preset,
      override: this.quality.override,
      fps: this.fps,
      targetFps: this.quality.targetFps,
    });
  }

  // ---- Screens -------------------------------------------------------------

  private key(a: Action, e: KeyboardEvent): boolean {
    const { page } = this;
    if (page) {
      if ((a === "pause" && e.code === "Escape" && page.closes) || (TOGGLES[a] === this.pageId && e.code !== "Tab")) {
        this.resume();
        return true;
      }
      return false;
    }
    if (!this.playing || this.lost) return false;
    if (a === "pause") {
      this.open("pause");
      return true;
    }
    if (a === "camera") {
      this.view!.rig.chase = !this.view!.rig.chase;
      return true;
    }
    if (!this.input.engaged) this.input.engage();
    return false;
  }

  private menuAction(a: "pause" | "nav" | "cargo" | "camera"): void {
    if (!this.playing || this.lost || this.page) return;
    if (a === "camera") {
      this.view!.rig.chase = !this.view!.rig.chase;
      return;
    }
    this.open(a);
  }

  open(id: PageId): void {
    this.close();
    this.touch.release();
    this.input.disengage();
    this.pageId = id;
    this.page = PAGES[id](this);
    this.hud?.root.classList.toggle("behind", this.page.pauses);
    this.ui.append(this.page.root);
    this.page.draw();
    this.focus();
    if (this.playing) this.play("tick");
  }

  private focus(): void {
    const { root } = this.page!;
    (root.querySelector<HTMLElement>(".button.main:not(:disabled)") ?? root.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
  }

  private close(): void {
    this.page?.dispose();
    this.page?.root.remove();
    this.page = null;
    this.pageId = null;
    this.hud?.root.classList.remove("behind");
  }

  resume(): void {
    this.close();
    if (!this.playing) {
      this.title();
      return;
    }
    (document.activeElement as HTMLElement | null)?.blur();
    this.input.engage();
  }

  play(name: string): void {
    this.audio.play(name);
  }

  title(said = ""): void {
    this.playing = false;
    const stored = readCareer();
    this.note(stored && "file" in stored ? stored.file.state : null, stored && "file" in stored ? stored.file.saved : 0);
    this.start(vistaState(this.suggested), false);
    this.open("title");
    const bad = said || (stored && "reason" in stored ? stored.reason : "");
    if (bad) this.game!.say(bad, "warn");
  }

  private note(s: State | null, when: number): void {
    this.saved = s && { when, ship: s.ship.name, place: s.docked ? `docked at ${STATIONS[s.station].name}` : s.voyage ? `bound for ${BODIES[s.voyage.to].name}` : `at ${BODIES[s.body].name}`, credits: s.credits, day: Math.floor(s.time / DAY) + 1 };
  }

  // ---- Careers -------------------------------------------------------------

  private start(state: State, playing: boolean): void {
    this.hud?.dispose();
    this.hearing?.dispose();
    this.view?.dispose();
    this.input.attach(null);
    this.lost = 0;
    const game = new Game(state, this.settings);
    game.detail = this.quality.preset;
    this.game = game;
    this.view = new View(game, this.stage);
    this.hud = new Hud(game, this.stage, this.view);
    this.hud.root.classList.toggle("backdrop", !playing);
    this.ui.prepend(this.hud.root);
    this.hearing = new Hearing(game, this.stage, this.view.rig, this.audio);
    this.stage.renderer.compile(this.stage.scene, this.stage.camera);
    this.stage.renderer.compile(this.stage.vmScene, this.stage.vmCamera);
    this.playing = playing;
    this.quality.reset();
    this.frames.reset();
    this.size();
    if (!playing) return;
    this.film?.leave();
    this.input.attach(game.controls);
    game.bus.on("open", (id) => {
      if (id !== "wreck") {
        this.open(id);
        return;
      }
      this.close();
      this.input.disengage();
      this.lost = LOST;
    });
    game.bus.on("checkpoint", () => this.save());
    for (const e of ["fault", "repaired"] as const) game.bus.on(e, () => this.page?.draw());
    this.close();
    if (state.docked) this.open("station");
    else this.input.engage();
  }

  carryOn(): void {
    const stored = readCareer();
    if (stored && "file" in stored) this.start(stored.file.state, true);
    else this.title("That career could not be read.");
  }

  begin(seed: number): void {
    this.start(newState(seed), true);
    this.save();
  }

  /** The career as text, or null when there is none worth writing. */
  private text(): string | null {
    const { game } = this;
    return game && this.playing && !this.lost && !game.sys.damage.lost ? writeSave(game.snapshot(), Date.now()) : null;
  }

  save(): boolean {
    const text = this.text();
    return text !== null && writeCareer(text);
  }

  exportSave(): void {
    const stored = readCareer();
    const text = this.text() ?? (stored && "text" in stored ? stored.text : null);
    if (text) download(`helios-drift-day-${Math.floor((this.playing ? this.game!.state.time / DAY : (this.saved?.day ?? 1) - 1)) + 1}.json`, text);
  }

  async importSave(file: File): Promise<string | null> {
    if (file.size > 400_000) return "That file is too large to be a save.";
    const r = parseSave(await file.text());
    if (!r.ok) return r.reason;
    this.start(r.file.state, true);
    this.save();
    return null;
  }

  quit(): void {
    this.save();
    this.title();
  }

  // ---- The film ------------------------------------------------------------

  /** Shows the opening film over the title page, which waits behind it with its eyes shut. */
  watch(): void {
    this.film?.dispose();
    this.film = new Film({ src: FILM, volume: this.loud, pressed: () => this.audio.start(), over: () => this.endFilm() });
    this.ui.append(this.film.root);
    this.hush();
    void this.film.play();
  }

  private endFilm(): void {
    this.film?.dispose();
    this.film = null;
    this.hush();
  }

  /** How loud the film is: the volume, and the music setting measured from where it starts. */
  private get loud(): number {
    return this.settings.master ** 1.5 * Math.min(1, this.settings.music / DEFAULTS.music);
  }

  private hush(): void {
    this.audio.setMuted(document.hidden || (this.film?.sounding ?? false));
  }

  /** Moves the film along and shows the page behind it as the eyes open. Returns true while there is nothing else to draw. */
  private roll(dt: number): boolean {
    const { film, view } = this;
    if (!film || !view) return false;
    const { sounding } = film;
    film.update(dt);
    if (film.sounding !== sounding) this.hush();
    const { open, blur, menu } = this.film ? film.eyes : { open: 1, blur: 0, menu: 1 };
    view.eyes.open = open;
    view.eyes.blur = blur;
    if (this.page && !this.playing) {
      const { root } = this.page;
      root.style.opacity = menu < 1 ? String(menu) : "";
      const held = menu < 0.5;
      if (root.inert && !held) {
        root.inert = false;
        this.focus();
      } else root.inert = held;
    }
    return this.film !== null && film.covers && view.ready;
  }

  // ---- Settings ------------------------------------------------------------

  change<K extends SettingId>(id: K, value: Settings[K]): void {
    this.settings = { ...this.settings, [id]: value };
    writeSettings(this.settings);
    if (id === "quality") this.quality.setOverride(value as QualityOverride, this.gpuRenderer);
    if (id === "bloodWasm") setBloodWanted(Boolean(value));
    this.apply();
    this.applyQuality();
  }

  private apply(): void {
    this.input.sensitivity = this.settings.sensitivity;
    this.audio.setLevels(this.settings.master, this.settings.music);
    this.film?.setVolume(this.loud);
    this.stage.apply(this.settings);
    if (this.game) this.game.settings = this.settings;
  }

  // ---- Frame ---------------------------------------------------------------

  private tick(t: number): void {
    requestAnimationFrame((n) => this.tick(n));
    const dt = Math.min(0.1, Math.max(0.001, (t - this.last) / 1000));
    this.last = t;
    if (this.manual) return;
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

  /** On the title page the ship goes round its world by itself, and the head follows the mouse a little. */
  private look(game: Game, dt: number): void {
    const { glance, mouse } = this;
    const k = 1 - Math.exp(-dt * 2.2);
    glance.x += (mouse.x * GLANCE.x - glance.x) * k;
    glance.y += (mouse.y * GLANCE.y - glance.y) * k;
    if (still.matches) glance.x = glance.y = 0;
    const tall = Math.min(1, Math.max(0, (1.3 - this.stage.camera.aspect) / 0.6));
    drift(game, still.matches ? 0 : dt, glance, tall);
  }

  frame(dt: number): void {
    const { game, view } = this;
    if (!game || !view || this.broken) return;
    const covered = this.roll(dt);
    if (!this.playing) this.look(game, dt);
    const held = !this.playing || (this.page?.pauses ?? false);
    let alpha = 1;
    if (!held) {
      this.input.update(dt);
      alpha = this.loop.advance(dt, (s) => {
        view.rig.keep();
        game.update(s);
      });
    }
    // Something in that step may have closed this career.
    if (this.game !== game) return;
    let fade = 0;
    if (this.lost > 0) {
      this.lost -= dt;
      fade = 1 - Math.max(0, this.lost - 0.4) / (LOST - 0.4);
      if (this.lost <= 0) this.open("wreck");
    } else if (this.pageId === "wreck") fade = 1;
    if (!covered) view.frame(dt, alpha, fade);
    this.hearing!.update(dt, held);
    this.hud!.root.classList.toggle("touch-on", this.touch.active);
    this.hud!.update(held ? 0 : dt, this.settings.hints);
    this.touch.update(game, this.playing && !this.page && !this.lost && !this.film);
  }
}
