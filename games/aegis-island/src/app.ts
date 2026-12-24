import * as THREE from "three";
import { Audio } from "./audio/audio.ts";
import { RELAYS } from "./content/relays.ts";
import type { Settings } from "./content/settings/index.ts";
import type { GameUi } from "./game/events.ts";
import { Game, type Mode } from "./game/game.ts";
import { Input, type Action } from "./game/input.ts";
import type { Npc } from "./game/npcs.ts";
import type { RelayProp } from "./game/props/relay.ts";
import { MAX_IMPORT_BYTES, parseSave, readSave, writeSave, type SaveData } from "./game/save.ts";
import { SETTINGS_KEY, effective, parseSettings, readSettings, writeSettings } from "./game/settings.ts";
import { NetClient, type ServerMessage, type Welcome } from "./net/client.ts";
import { Stage } from "./render/stage.ts";
import { download, el } from "./ui/dom.ts";
import { GuideScreen } from "./ui/guide.ts";
import { HackPanel } from "./ui/hack.ts";
import { Hud } from "./ui/hud.ts";
import { TacticalMap, paintIsland } from "./ui/map.ts";
import { SettingsScreen } from "./ui/options.ts";
import { DialoguePanel, inventoryScreen, mapScreen, multiplayerScreen, newScreen, onSolo, pauseScreen, randomSeed, terminalScreen, titleScreen, victoryScreen, type Actions, type MultiplayerForm } from "./ui/screens.ts";
import { generateWorld, parseSeed } from "./world/worldgen.ts";

interface StartOptions {
  mode: Mode;
  chaos: boolean;
  save: SaveData | null;
  net?: { client: NetClient; welcome: Welcome; backlog: ServerMessage[] };
}

/** Owns the page: renderer, screens, saving, and which island is loaded. */
export class App implements Actions {
  readonly renderer: THREE.WebGLRenderer;
  readonly input: Input;
  readonly audio = new Audio();
  readonly hud: Hud;
  stage: Stage | null = null;
  game: Game | null = null;
  screen: string | null = null;
  hack: HackPanel | null = null;
  /** The QA harness drives frames itself. */
  manual = false;
  draw = true;
  private readonly host: HTMLElement;
  private options: Settings;
  private seed: number;
  private stack: string[] = [];
  private map: HTMLCanvasElement | null = null;
  private tactical: TacticalMap | null = null;
  private talk: { npc: Npc; panel: DialoguePanel } | null = null;
  private used = false;
  private busy = false;
  private rebuild = false;
  private built: Settings["quality"] = "medium";
  private notice = "";
  private last = 0;
  private attract = 0;
  private slow = 0;
  private quick = 0;
  private auto = 1;
  private frames = 0;
  private counted = 0;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.info.autoReset = false;
    this.options = this.firstSettings();
    this.input = new Input(canvas);
    this.hud = new Hud(this.options, () => this.audio.play("radio", null));
    this.host = el("div", { class: "screens", hidden: true });
    ui.append(this.hud.root, this.host);
    const q = new URLSearchParams(location.search).get("seed");
    this.seed = q ? parseSeed(q) : (readSave()?.seed ?? randomSeed());
    this.input.onKey = (a) => this.key(a);
    this.input.onLockLost = () => {
      if (this.game && !this.screen) this.open("pause");
    };
    onSolo(() => this.newIsland(this.seed, "skirmish", true));
    window.addEventListener("resize", () => {
      this.stage?.resize();
      this.tactical?.draw();
    });
    window.addEventListener("pointerdown", () => this.audio.start());
    window.addEventListener("keydown", () => this.audio.start());
    document.addEventListener("visibilitychange", () => {
      this.audio.setMuted(document.hidden && this.options.muteHidden);
      if (!document.hidden) return;
      this.save(true);
      if (this.options.autoPause && this.game && !this.screen && !this.game.net) this.open("pause");
    });
    window.addEventListener("pagehide", () => this.save(true));
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.save(true);
      this.show(el("div", { class: "panel narrow" }, el("h2", {}, "The graphics driver reset"), el("p", { class: "hint" }, "Your run is saved. Reload the page to carry on."), el("div", { class: "line end" }, el("button", { type: "button", class: "btn main", on: { click: () => location.reload() } }, "Reload"))), "error", "dim");
    });
    this.configure();
  }

  /** Machines without a real GPU start on Low instead of a slideshow. */
  private firstSettings(): Settings {
    const s = readSettings();
    let fresh = true;
    try {
      fresh = localStorage.getItem(SETTINGS_KEY) === null;
    } catch {
      // Treat blocked storage as a first visit.
    }
    if (!fresh) return s;
    const gl = this.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return { ...s, quality: "low", shadows: false };
    return s;
  }

  async boot(): Promise<void> {
    requestAnimationFrame((t) => this.tick(t));
    await this.load(this.seed);
    this.title();
  }

  // ---- Screens -----------------------------------------------------------

  private show(node: HTMLElement, name: string, cls = "dim"): void {
    this.host.className = `screens ${cls}`;
    this.host.hidden = false;
    this.host.replaceChildren(node);
    this.screen = name;
    this.input.captureKey(null);
    this.input.disengage();
    this.audio.hush();
    (node.querySelector<HTMLElement>(".btn.main, input:not([hidden])") ?? null)?.focus({ preventScroll: true });
  }

  private hide(): void {
    this.host.hidden = true;
    this.host.replaceChildren();
    this.screen = null;
    this.stack = [];
    this.tactical = null;
    this.hack = null;
    if (this.talk) this.talk.npc.talking = false;
    this.talk = null;
  }

  title(): void {
    this.hud.root.hidden = true;
    this.stack = [];
    this.show(titleScreen(this, readSave(), this.seed, this.notice), "title", "");
    this.notice = "";
  }

  open(name: string): void {
    if (this.busy) return;
    if (this.screen && this.screen !== name) this.stack.push(this.screen);
    const g = this.game;
    if (name === "title") this.title();
    else if (name === "new") this.show(newScreen(this, randomSeed(), !!readSave()), name);
    else if (name === "multiplayer") this.show(multiplayerScreen(this, this.seed), name);
    else if (name === "settings") this.show(new SettingsScreen(this, this.input, this.seed, !!g).root, name);
    else if (!g) return;
    else if (name === "pause") this.show(pauseScreen(this, g), name);
    else if (name === "guide") this.show(new GuideScreen(this, g).root, name);
    else if (name === "inventory") this.show(inventoryScreen(this, g, () => this.redrawInventory()), name);
    else if (name === "victory") this.show(victoryScreen(this, g), name);
    else if (name.startsWith("log:")) this.show(terminalScreen(this, name.slice(4)), name);
    else if (name === "map") {
      const canvas = el("canvas", { "aria-label": "Island map" });
      const clear = () => {
        g.story.waypoint = null;
        this.tactical?.draw();
      };
      this.show(mapScreen(this, canvas, clear), name);
      this.tactical = new TacticalMap(canvas, this.map!, g, () => this.audio.play("click", null));
      this.tactical.draw();
    }
  }

  private redrawInventory(): void {
    if (this.game && this.screen === "inventory") this.show(inventoryScreen(this, this.game, () => this.redrawInventory()), "inventory");
  }

  back(): void {
    const from = this.screen;
    const prev = this.stack.pop();
    if (from === "settings" && this.rebuild && !this.game?.net) {
      void this.regrade();
      return;
    }
    if (prev) {
      this.screen = null;
      this.open(prev);
    } else if (this.game) this.resume();
    else this.title();
  }

  resume(): void {
    if (!this.game || this.busy) return;
    this.hide();
    this.game.sys.controls.suppressFire();
    this.input.engage();
    (document.activeElement as HTMLElement | null)?.blur();
  }

  /** Menus get first refusal on every key. Returns true when the key was used. */
  private key(a: Action): boolean {
    if (this.busy) return false;
    const g = this.game;
    if (!this.screen) {
      if (!g || !g.player.alive) {
        if (a === "pause" && g) this.open("pause");
        return a === "pause";
      }
      if (a === "pause" || a === "inventory" || a === "map" || a === "guide") {
        this.open(a);
        return true;
      }
      return false;
    }
    if (a === "pause") {
      if (this.screen !== "title") this.screen === "pause" ? this.resume() : this.back();
      return true;
    }
    if (this.screen === "inventory" && a === "inventory") this.resume();
    else if (this.screen === "map" && a === "map") this.resume();
    else if (this.screen === "guide" && a === "guide") this.back();
    else if ((this.screen === "inventory" || this.screen === "guide") && a === "map") this.swap("map");
    else if ((this.screen === "inventory" || this.screen === "map") && a === "guide") this.swap("guide");
    else if (this.screen === "guide" && a === "inventory") this.swap("inventory");
    else if (this.screen === "map" && a === "inventory") this.swap("inventory");
    else if (this.screen === "hack" && (a === "jump" || a === "interact")) this.hack?.press();
    else if (this.screen === "dialogue" && /^w[1-4]$/.test(a)) this.talk?.panel.pick(Number(a[1]) - 1);
    else return false;
    return true;
  }

  private swap(name: string): void {
    this.screen = null;
    this.open(name);
  }

  // ---- Islands -----------------------------------------------------------

  private async load(seed: number): Promise<void> {
    this.busy = true;
    this.input.disengage();
    this.game?.dispose();
    this.game = null;
    this.stage?.dispose();
    this.stage = null;
    this.hud.root.hidden = true;
    const fill = el("div", { class: "fill" });
    const label = el("p", { role: "status" }, "Raising the island");
    this.show(el("div", { class: "load" }, el("h1", {}, "Isle of Aegis"), el("div", { class: "bar" }, fill), label), "loading", "solid");
    const step = (from: number, to: number) => async (f: number, text: string) => {
      fill.style.setProperty("--v", String(from + (to - from) * f));
      label.textContent = text;
      await new Promise((r) => setTimeout(r, 0));
    };
    this.seed = seed;
    const world = await generateWorld(seed, step(0, 0.35));
    this.built = this.options.quality;
    this.stage = await Stage.create(this.renderer, world, this.graphics(), step(0.35, 0.95));
    this.map = paintIsland(world);
    this.used = false;
    this.auto = 1;
    this.rebuild = false;
    this.attractCamera(0);
    this.stage.update(0.016, 0);
    this.stage.showView = false;
    await step(0.95, 1)(0.6, "Lighting the crater");
    this.stage.render();
    this.busy = false;
  }

  private rules(): Settings {
    return effective(this.options, !!this.game?.net);
  }

  private graphics(): Settings {
    return { ...this.rules(), renderScale: this.options.renderScale * this.auto };
  }

  /** Rebuilds the current island at a new quality level without losing the run. */
  private async regrade(): Promise<void> {
    const g = this.game;
    const save = g ? g.snapshot() : null;
    const chaos = g?.chaos ?? false;
    await this.load(this.seed);
    if (save) {
      this.start({ mode: save.mode, chaos, save });
      this.hide();
      this.open("pause");
    } else this.title();
  }

  private async begin(seed: number, o: StartOptions): Promise<void> {
    if (this.busy) return;
    this.audio.start();
    if (this.used || seed !== this.seed || !this.stage || this.rebuild) await this.load(seed);
    this.start(o);
    this.resume();
  }

  private start(o: StartOptions): void {
    const stage = this.stage!;
    this.used = true;
    this.hud.clear();
    const ui: GameUi = {
      radio: (l) => this.hud.radio(l),
      toast: (t, tone) => this.hud.toast(t, tone),
      feed: (t) => this.hud.feed(t),
      banner: (t, s) => this.hud.banner(t, s),
      hitmarker: (k) => this.hud.hitmarker(k),
      hurt: (a, k) => this.hud.hurt(a, k),
      dialogue: (n) => this.talkTo(n),
      terminal: (id) => {
        this.game!.sys.progress.readTerminal(id);
        this.audio.play("click", null);
        this.open(`log:${id}`);
      },
      hack: (r) => this.startHack(r),
      died: (by) => {
        if (this.screen) this.hide();
        this.hud.died(by);
      },
      respawned: () => {
        this.hud.respawned();
        if (!this.screen) this.input.engage();
      },
      won: () => setTimeout(() => this.game?.won && !this.screen && this.open("victory"), 7000),
      save: () => this.save(false),
    };
    this.game = new Game({ stage, audio: this.audio, input: this.input, ui, settings: effective(this.options, !!o.net), mode: o.mode, chaos: o.chaos, save: o.save });
    if (o.net) {
      const { client, welcome, backlog } = o.net;
      this.game.sys.online.connect(client, welcome);
      backlog.forEach((m) => client.onMessage(m));
      client.onState = (s) => {
        if (s === "retrying") this.hud.toast("Connection lost. Reconnecting", "warn");
        else if (s === "offline") {
          this.game?.net?.goSolo();
          this.hud.toast("Server unreachable. Carrying on solo", "warn");
        }
      };
    }
    stage.apply(this.graphics());
    this.hud.root.hidden = false;
  }

  private talkTo(npc: Npc): void {
    npc.talking = true;
    const panel = new DialoguePanel(npc, this.game!, () => this.resume());
    this.show(panel.root, "dialogue", "");
    this.talk = { npc, panel };
    this.audio.play("click", null);
  }

  private startHack(r: RelayProp): void {
    const g = this.game!;
    const panel = new HackPanel(`Breach the ${RELAYS[r.id].name}`, g.story.relays.size, { speed: g.settings.hackSpeed, tries: g.settings.hackTries, keys: [g.key("interact"), g.key("pause")] }, (n) => this.audio.play(n, null), (ok) => {
      if (this.screen !== "hack") return;
      this.resume();
      g.sys.progress.hacked(r, ok);
    });
    this.show(panel.root, "hack", "");
    this.hack = panel;
  }

  // ---- Actions -----------------------------------------------------------

  continueSaved(): void {
    const save = readSave();
    if (!save) {
      this.notice = "The saved run could not be read.";
      this.title();
      return;
    }
    void this.begin(save.seed, { mode: save.mode, chaos: save.mode === "skirmish", save });
  }

  newIsland(seed: number, mode: Mode, chaos: boolean): void {
    void this.begin(seed, { mode, chaos, save: null });
  }

  async multiplayer(f: MultiplayerForm): Promise<string | null> {
    const client = new NetClient({ room: f.room, name: f.name, seed: f.seed >>> 0, pvp: f.pvp });
    const backlog: ServerMessage[] = [];
    client.onMessage = (m) => {
      if (m.t !== "snap" && m.t !== "ai" && m.t !== "aifx" && m.t !== "shot") backlog.push(m);
    };
    let welcome: Welcome;
    try {
      welcome = await client.connect();
    } catch (e) {
      return e instanceof Error ? e.message : "The multiplayer server could not be reached.";
    }
    await this.begin(welcome.seed, { mode: "story", chaos: f.chaos, save: null, net: { client, welcome, backlog } });
    return null;
  }

  save(quiet: boolean): boolean {
    const g = this.game;
    if (!g || g.net || !g.player.alive) return false;
    const ok = writeSave(g.snapshot());
    if (!quiet || !ok) this.hud.saved(ok);
    return ok;
  }

  saveNow(): void {
    this.save(false);
  }

  exportSave(): void {
    const g = this.game;
    if (!g) return;
    download(`isle-of-aegis-${g.stage.world.seed}.json`, g.snapshot());
  }

  exportSettings(): void {
    download("isle-of-aegis-settings.json", this.options);
  }

  async importSettings(file: File): Promise<string | null> {
    if (file.size > MAX_IMPORT_BYTES) return "That file is too large to be a settings file.";
    const r = parseSettings(await file.text());
    if (!r.ok) return r.error;
    this.change(r.settings, true);
    return null;
  }

  inRoom(): boolean {
    return !!this.game?.net;
  }

  async importSave(file: File): Promise<string | null> {
    if (file.size > MAX_IMPORT_BYTES) return "That file is too large to be a save.";
    const r = parseSave(await file.text());
    if (!r.ok) return r.error;
    writeSave(r.data);
    this.used = true;
    void this.begin(r.data.seed, { mode: r.data.mode, chaos: r.data.mode === "skirmish", save: r.data });
    return null;
  }

  quit(): void {
    this.save(true);
    void this.load(this.seed).then(() => this.title());
  }

  settings(): Settings {
    return this.options;
  }

  change(s: Settings, commit: boolean): void {
    const old = this.options;
    this.options = s;
    if (!s.autoScale) this.auto = 1;
    if (old.quality !== s.quality) this.rebuild = !!this.stage && s.quality !== this.built;
    this.configure();
    if (!commit) return;
    writeSettings(s);
    // Quality needs new textures and foliage, so it waits for the rebuild.
    this.stage?.apply(this.graphics());
  }

  private configure(): void {
    this.audio.setLevels(this.options);
    this.input.configure(this.options);
    this.hud.configure(this.options);
    this.game?.configure(this.rules());
  }

  // ---- Frame -------------------------------------------------------------

  private tick(now: number): void {
    requestAnimationFrame((t) => this.tick(t));
    const cap = this.options.frameCap;
    // A little slack, or a 60 Hz screen capped at 60 would drop every other frame.
    if (cap !== "none" && !this.manual && now - this.last < 1000 / Number(cap) - 2) return;
    const dt = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    if (this.manual) return;
    this.frame(dt);
    this.frames++;
    if (now - this.counted < 500) return;
    if (this.options.showFps) this.hud.fps(`${Math.round((this.frames * 1000) / (now - this.counted))} fps`);
    this.frames = 0;
    this.counted = now;
  }

  frame(dt: number): void {
    const stage = this.stage;
    if (!stage || this.busy) return;
    const g = this.game;
    if (g) {
      const live = !this.screen || this.screen === "hack" || !!g.net;
      const r = this.hack ? g.sys.scenery.relays.find((q) => Math.hypot(q.panel.x - g.player.x, q.panel.z - g.player.z) < 5) : true;
      if (this.screen === "hack" && !r) this.resume();
      g.frame(dt * g.settings.slowMotion, !this.screen, !live);
      this.hud.update(dt, g, this.map!, this.screen, !live);
      this.hack?.update(dt);
      if (this.tactical && g.net) this.tactical.draw();
    } else {
      this.attractCamera(dt);
      stage.showView = false;
      stage.update(dt, 0.2);
      this.audio.idle();
    }
    if (this.draw) {
      this.renderer.info.reset();
      stage.render();
    }
    this.pace(dt);
  }

  /** The title drifts along the shore with the crater behind it. */
  private attractCamera(dt: number): void {
    const s = this.stage!;
    this.attract += dt;
    const w = s.world;
    const v = w.volcano;
    const a0 = Math.atan2(w.spawn.z - v.z, w.spawn.x - v.x);
    const a = a0 + Math.sin(this.attract * 0.02) * 0.35;
    const r = Math.hypot(w.spawn.z - v.z, w.spawn.x - v.x) + 30;
    const x = v.x + Math.cos(a) * r;
    const z = v.z + Math.sin(a) * r;
    const y = Math.max(s.collision.groundAt(x, z, 1e4, 0), 0) + 24;
    s.camera.position.set(x, y, z);
    s.camera.fov = 50;
    s.camera.updateProjectionMatrix();
    s.camera.lookAt(v.x + Math.sin(a) * 210, 95, v.z - Math.cos(a) * 210);
  }

  /** Trades resolution for frame rate when a GPU cannot keep up, and gives it back when it can. */
  private pace(dt: number): void {
    if (this.manual || document.hidden || !this.options.autoScale) return;
    // A low frame rate limit must not read as a slow machine.
    const cap = this.options.frameCap === "30" ? 30 : 60;
    if (dt > 1 / (cap * 0.7)) this.slow += dt;
    else if (dt < 1 / (cap * 0.93)) {
      this.quick += dt;
      this.slow = Math.max(0, this.slow - dt * 0.5);
    }
    let next = this.auto;
    if (this.slow > 2.5) next = Math.max(0.6, this.auto - 0.1);
    else if (this.quick > 25) next = Math.min(1, this.auto + 0.1);
    else return;
    this.slow = this.quick = 0;
    if (Math.abs(next - this.auto) < 0.01) return;
    this.auto = next;
    this.stage?.apply(this.graphics());
  }
}
