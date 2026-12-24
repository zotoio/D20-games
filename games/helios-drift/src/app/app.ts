import { FixedLoop } from "@demos/core";
import { Audio } from "../audio/index.ts";
import { BODIES } from "../content/bodies.ts";
import type { Action } from "../content/keys.ts";
import { DAY } from "../content/rules.ts";
import type { SettingId, Settings } from "../content/settings.ts";
import { STATIONS } from "../content/stations.ts";
import { Game } from "../game/game.ts";
import { parseSave, writeSave } from "../game/save.ts";
import { newState, type State } from "../game/state.ts";
import { download, el } from "../ui/dom.ts";
import { Hud } from "../ui/hud/index.ts";
import { PAGES, type Host, type PageId, type Screen } from "../ui/screens/index.ts";
import { Hearing } from "../view/hearing.ts";
import { View } from "../view/index.ts";
import { Stage } from "../view/stage.ts";
import { Input } from "./input.ts";
import { Pacer } from "./pacer.ts";
import { firstSettings, readCareer, readSettings, writeCareer, writeSettings } from "./storage.ts";

/** Seconds of watching it happen before the page about losing the ship. */
const LOST = 2.2;
/** Keys that close the page they open. */
const TOGGLES: Partial<Record<Action, PageId>> = { nav: "nav", cargo: "cargo", scan: "scan" };

/** Owns the page: the renderer, the career being played, the screen in front of it, and what is stored. */
export class App implements Host {
  readonly stage: Stage;
  readonly input: Input;
  readonly audio = new Audio();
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
  private readonly pacer = new Pacer();
  private hearing: Hearing | null = null;
  /** False while the title page is up and the world behind it is only scenery. */
  private playing = false;
  private last = 0;
  private lost = 0;
  private broken = false;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.ui = ui;
    this.settings = readSettings() ?? firstSettings();
    this.stage = new Stage(canvas, this.settings);
    this.input = new Input(canvas);
    const asked = Number(new URLSearchParams(location.search).get("seed") ?? Number.NaN);
    this.suggested = Number.isInteger(asked) && asked >= 0 && asked <= 99999 ? asked : 1 + Math.floor(Math.random() * 99998);
    this.input.onKey = (a, e) => this.key(a, e);
    this.input.onLockLost = () => {
      if (this.playing && !this.page && !this.lost) this.open("pause");
    };
    this.listen(canvas);
    this.apply();
    this.title();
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
    window.addEventListener("keydown", () => this.audio.start());
    document.addEventListener("visibilitychange", () => {
      this.audio.setMuted(document.hidden);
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
    this.stage.scale = this.pacer.scale;
    this.stage.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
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

  open(id: PageId): void {
    this.close();
    this.input.disengage();
    this.pageId = id;
    this.page = PAGES[id](this);
    this.hud?.root.classList.toggle("behind", this.page.pauses);
    this.ui.append(this.page.root);
    this.page.draw();
    (this.page.root.querySelector<HTMLElement>(".button.main:not(:disabled)") ?? this.page.root.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
    if (this.playing) this.play("tick");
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
    this.start(newState(this.suggested), false);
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
    this.game = game;
    this.view = new View(game, this.stage);
    this.view.rig.orbit = !playing;
    this.hud = new Hud(game, this.stage, this.view);
    this.hud.root.classList.toggle("backdrop", !playing);
    this.ui.prepend(this.hud.root);
    this.hearing = new Hearing(game, this.stage, this.view.rig, this.audio);
    this.playing = playing;
    this.pacer.reset();
    this.size();
    if (!playing) return;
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

  // ---- Settings ------------------------------------------------------------

  change<K extends SettingId>(id: K, value: Settings[K]): void {
    this.settings = { ...this.settings, [id]: value };
    writeSettings(this.settings);
    this.apply();
  }

  private apply(): void {
    this.input.sensitivity = this.settings.sensitivity;
    this.audio.setLevels(this.settings.master, this.settings.music);
    this.stage.apply(this.settings);
    if (this.game) this.game.settings = this.settings;
  }

  // ---- Frame ---------------------------------------------------------------

  private tick(t: number): void {
    requestAnimationFrame((n) => this.tick(n));
    const dt = Math.min(0.1, Math.max(0.001, (t - this.last) / 1000));
    this.last = t;
    if (this.manual) return;
    this.frame(dt);
    if (!document.hidden && !this.page && this.pacer.step(dt)) this.size();
  }

  frame(dt: number): void {
    const { game, view } = this;
    if (!game || !view || this.broken) return;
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
    view.frame(dt, alpha, fade);
    this.hearing!.update(dt, held);
    this.hud!.update(held ? 0 : dt, this.settings.hints);
  }
}
