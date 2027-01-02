import { bloodKernels, loadBloodKernels, setBloodWanted } from "@demos/blood-wasm";
import { hashString } from "@demos/core";
import { formatAdaptiveHud, FramePacer, type AdaptiveSession } from "@demos/quality";
import { warmupRenderer } from "@demos/render";
import * as THREE from "three";
import { Audio } from "../audio/audio.ts";
import { RELAYS } from "../content/relays.ts";
import type { Settings } from "../content/settings/index.ts";
import type { GameUi } from "../game/events.ts";
import { Game, type Mode } from "../game/game.ts";
import { oceanScene } from "../game/ocean-scene.ts";
import { Input } from "../game/input.ts";
import type { RelayProp } from "../game/props/relay.ts";
import { MAX_IMPORT_BYTES, parseSave, readSave, writeSave, type SaveData } from "../game/save.ts";
import { effective, hasSettings, parseSettings, readSettings, writeSettings } from "../game/settings.ts";
import { NetClient, type ServerMessage, type Welcome } from "../net/client.ts";
import { Stage } from "../render/stage.ts";
import { download } from "../ui/dom.ts";
import { Hud } from "../ui/hud.ts";
import { TouchControls } from "../ui/touch.ts";
import { paintIsland } from "../ui/map/island.ts";
import { DialoguePanel } from "../ui/screens/dialogue.ts";
import { HackPanel } from "../ui/screens/hack.ts";
import { LoadingView, driverResetView } from "../ui/screens/notices.ts";
import type { Actions, Context, MultiplayerForm } from "../ui/screens/view.ts";
import { randomSeed } from "../ui/widgets.ts";
import { CELL, GRID, HALF } from "../world/types.ts";
import { generateWorld, parseSeed, type TerrainGrids } from "../world/worldgen.ts";
import { FrameCounter } from "./frames.ts";
import { aegisDrawQuality, aegisGovernedRenderScale, aegisGovernorDt, aegisOverrideFromSetting, createAegisQuality, readAegisGpu } from "./quality.ts";
import { Screens, type ScreensHost } from "./screens.ts";
import { TitleCamera } from "./title-camera.ts";

interface StartOptions {
  mode: Mode;
  chaos: boolean;
  save: SaveData | null;
  net?: { client: NetClient; welcome: Welcome; backlog: ServerMessage[] };
}

/** How long the island is left to fall silent before the victory screen, in milliseconds. */
const VICTORY_DELAY = 7000;
/** Messages worth replaying once the island has loaded. The rest are out of date by then. */
const FLEETING: ReadonlySet<ServerMessage["t"]> = new Set(["snap", "ai", "aifx", "shot"]);

/** Batched fbm grids when the player opted in and the Blood module loaded. Otherwise undefined. */
function terrainGrids(seed: number): TerrainGrids | undefined {
  const kernels = bloodKernels();
  if (!kernels) return undefined;
  const terrainSeed = hashString("terrain", seed);
  const detailSeed = hashString("detail", seed);
  const roll = kernels.fillFbm(terrainSeed, -HALF, -HALF, CELL, CELL, GRID, GRID, 4, 0.0021, 0.0021);
  const detail17 = kernels.fillFbm(detailSeed, -HALF, -HALF, CELL, CELL, GRID, GRID, 3, 0.017, 0.017);
  const detail05 = kernels.fillFbm(detailSeed, -HALF, -HALF, CELL, CELL, GRID, GRID, 3, 0.05, 0.05);
  const detail03 = kernels.fillFbm(detailSeed, -HALF, -HALF, CELL, CELL, GRID, GRID, 4, 0.03, 0.03);
  if (!roll || !detail17 || !detail05 || !detail03) return undefined;
  return { roll, detail17, detail05, detail03 };
}

/** Owns the page: the renderer, saving, and which island is loaded. */
export class App implements Actions, ScreensHost {
  readonly renderer: THREE.WebGLRenderer;
  readonly input: Input;
  readonly audio = new Audio();
  readonly hud: Hud;
  readonly touch: TouchControls;
  readonly screens: Screens;
  stage: Stage | null = null;
  game: Game | null = null;
  busy = false;
  /** The QA harness drives frames itself. */
  manual = false;
  draw = true;
  private options: Settings;
  private seed: number;
  private map: HTMLCanvasElement | null = null;
  /** Whether this island has been played on, and so needs building again for a new run. */
  private used = false;
  private rebuild = false;
  private built: Settings["quality"] = "ultra";
  private notice = "";
  private last = 0;
  private readonly counter = new FrameCounter();
  private readonly titleCamera = new TitleCamera();
  private readonly quality: AdaptiveSession;
  private readonly frames = new FramePacer();
  private gpuRenderer = "";
  private fpsNow = 60;
  private paceAcc = 0;
  private appliedRatio = 0;
  private readonly perf = document.createElement("p");

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.info.autoReset = false;
    this.options = this.firstSettings();
    this.gpuRenderer = readAegisGpu(this.renderer.getContext());
    this.quality = createAegisQuality(this.gpuRenderer, aegisOverrideFromSetting(this.options.quality));
    this.applyQuality();
    this.perf.className = "perf";
    this.perf.dataset.perf = "";
    ui.append(this.perf);
    this.input = new Input(canvas);
    this.hud = new Hud(
      this.options,
      (line, extend) => {
        this.audio.play("radio", null);
        void this.audio.playRadioLine(line).then((dur) => {
          if (dur && dur > 0) extend(dur + 0.45);
        });
      },
      () => this.audio.stopRadioLine(),
    );
    this.touch = new TouchControls(this.input, {
      settings: () => this.options,
      onChange: (next) => this.change(next, true),
      onAudio: () => this.audio.start(),
    });
    this.screens = new Screens(this);
    ui.append(this.hud.root, this.touch.root, this.screens.root);
    const q = new URLSearchParams(location.search).get("seed");
    this.seed = q ? parseSeed(q) : (readSave()?.seed ?? randomSeed());
    this.input.onKey = (a) => this.screens.key(a);
    this.input.onLockLost = () => {
      if (this.game && !this.screen) this.open("pause");
    };
    this.listen(canvas);
    this.configure();
  }

  private listen(canvas: HTMLCanvasElement): void {
    window.addEventListener("resize", () => {
      this.applyQuality();
      this.stage?.apply(this.graphics());
      this.screens.view?.resize?.();
    });
    window.addEventListener("pointerdown", () => this.audio.start());
    window.addEventListener("touchstart", () => this.audio.start(), { passive: true });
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
      this.screens.show(driverResetView(), "error");
    });
  }

  /** Machines without a real GPU start on Low instead of a slideshow. */
  private firstSettings(): Settings {
    const s = readSettings();
    if (hasSettings()) return s;
    const gl = this.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    return /swiftshader|llvmpipe|software|basic render/i.test(name) ? { ...s, quality: "low", shadows: false } : { ...s, quality: "auto" };
  }

  async boot(): Promise<void> {
    requestAnimationFrame((t) => this.tick(t));
    await this.load(this.seed);
    this.title();
  }

  // ---- Screens -----------------------------------------------------------

  /** Name of the open screen, or null while playing. */
  get screen(): string | null {
    return this.screens.current;
  }

  context(): Context {
    return { app: this, game: this.game, input: this.input, seed: this.seed, notice: this.notice, map: this.map, sound: (n) => this.audio.play(n, null) };
  }

  covered(): void {
    this.input.captureKey(null);
    this.touch.release();
    this.input.disengage();
    this.audio.hush();
  }

  title(): void {
    this.hud.root.hidden = true;
    this.screens.replace("title");
    this.screens.forget();
    this.notice = "";
  }

  open(name: string): void {
    this.screens.open(name);
  }

  back(): void {
    if (this.screen === "settings" && this.rebuild && !this.game?.net) void this.regrade();
    else this.screens.back();
  }

  resume(): void {
    if (!this.game || this.busy) return;
    this.screens.hide();
    this.game.sys.controls.suppressFire();
    this.input.engage();
    (document.activeElement as HTMLElement | null)?.blur();
  }

  // ---- Islands -----------------------------------------------------------

  private async load(seed: number): Promise<void> {
    // Blood grids are optional. A missing kernel leaves generateWorld on TypeScript.
    this.busy = true;
    this.input.disengage();
    this.audio.stopVoices();
    this.game?.dispose();
    this.game = null;
    this.stage?.dispose();
    this.stage = null;
    this.hud.root.hidden = true;
    const view = new LoadingView();
    this.screens.show(view, "loading");
    this.seed = seed;
    setBloodWanted(this.rules().bloodWasm);
    if (this.rules().bloodWasm) await loadBloodKernels();
    const world = await generateWorld(seed, view.stage(0, 0.35), terrainGrids(seed));
    this.built = aegisDrawQuality(this.quality.preset);
    this.stage = await Stage.create(this.renderer, world, this.graphics(), view.stage(0.35, 0.95));
    this.map = paintIsland(world);
    this.used = false;
    this.rebuild = false;
    this.titleCamera.update(this.stage, 0);
    this.stage.update(0.016, 0);
    this.stage.showView = false;
    await view.stage(0.95, 1)(0.6, "Lighting the crater");
    this.stage.render();
    await warmupRenderer(this.renderer, this.stage.scene, this.stage.camera);
    this.busy = false;
  }

  private rules(): Settings {
    return effective(this.options, !!this.game?.net);
  }

  private graphics(): Settings {
    const quality = aegisDrawQuality(this.quality.preset);
    const maxRatio = quality === "mobile" || quality === "low" ? 1 : quality === "medium" ? 1.35 : quality === "high" ? 1.75 : 2;
    return {
      ...this.rules(),
      quality,
      renderScale: aegisGovernedRenderScale(this.options.renderScale, this.quality.pixelRatio, window.devicePixelRatio || 1, maxRatio),
    };
  }

  private applyQuality(): void {
    this.quality.setViewport(window.innerWidth || 1, window.innerHeight || 1);
    this.quality.setBasePixelRatio(window.devicePixelRatio || 1);
    this.appliedRatio = this.quality.pixelRatio;
    this.quality.publish();
    this.perf.textContent = formatAdaptiveHud({
      preset: this.quality.preset,
      override: this.quality.override,
      fps: this.fpsNow,
      targetFps: this.quality.targetFps,
    });
  }

  /** Rebuilds the current island at a new quality level without losing the run. */
  private async regrade(pause = true): Promise<void> {
    const g = this.game;
    const save = g ? g.snapshot() : null;
    const chaos = g?.chaos ?? false;
    await this.load(this.seed);
    if (save) {
      this.start({ mode: save.mode, chaos, save });
      this.screens.hide();
      if (pause) this.open("pause");
      else this.resume();
    } else this.title();
  }

  private async begin(seed: number, o: StartOptions): Promise<void> {
    if (this.busy) return;
    this.audio.start();
    if (this.used || seed !== this.seed || !this.stage || this.rebuild) await this.load(seed);
    this.start(o);
    void this.audio.preloadBarks();
    this.resume();
  }

  private start(o: StartOptions): void {
    const stage = this.stage!;
    this.used = true;
    this.hud.clear();
    this.game = new Game({ stage, audio: this.audio, input: this.input, ui: this.gameUi(), settings: effective(this.options, !!o.net), mode: o.mode, chaos: o.chaos, save: o.save });
    if (o.net) this.connect(this.game, o.net);
    stage.apply(this.graphics());
    this.hud.root.hidden = false;
  }

  private connect(game: Game, { client, welcome, backlog }: NonNullable<StartOptions["net"]>): void {
    game.sys.online.connect(client, welcome);
    backlog.forEach((m) => client.onMessage(m));
    client.onState = (s) => {
      if (s === "retrying") this.hud.toast("Connection lost. Reconnecting", "warn");
      else if (s === "offline") {
        this.game?.net?.goSolo();
        this.hud.toast("Server unreachable. Carrying on solo", "warn");
      }
    };
  }

  /** What a run can show the player. */
  private gameUi(): GameUi {
    const { hud } = this;
    return {
      radio: (l) => hud.radio(l),
      bark: (l) => hud.bark(l),
      toast: (t, tone) => hud.toast(t, tone),
      feed: (t) => hud.feed(t),
      banner: (t, s) => hud.banner(t, s),
      hitmarker: (k) => hud.hitmarker(k),
      hurt: (a, k) => hud.hurt(a, k),
      dialogue: (npc) => {
        this.hud.holdRadio();
        this.audio.stopRadioLine();
        this.screens.show(new DialoguePanel(npc, this.game!, () => this.resume()), "dialogue");
        this.audio.play("click", null);
      },
      terminal: (id) => {
        this.game!.sys.progress.readTerminal(id);
        this.audio.play("click", null);
        this.open(`log:${id}`);
      },
      hack: (r) => this.startHack(r),
      died: (by) => {
        if (this.screen) this.screens.hide();
        hud.died(by);
      },
      respawned: () => {
        hud.respawned();
        if (!this.screen) this.input.engage();
      },
      won: () => setTimeout(() => this.game?.won && !this.screen && this.open("victory"), VICTORY_DELAY),
      save: () => this.save(false),
      patchSettings: (patch) => this.change({ ...this.options, ...patch }, true),
    };
  }

  private startHack(r: RelayProp): void {
    const g = this.game!;
    const { hackSpeed: speed, hackTries: tries } = g.settings;
    const abandoned = () => !g.sys.scenery.relays.some((q) => Math.hypot(q.panel.x - g.player.x, q.panel.z - g.player.z) < 5);
    const panel = new HackPanel(`Breach the ${RELAYS[r.id].name}`, g.story.relays.size, { speed, tries, keys: [g.key("interact"), g.key("pause")], abandoned }, (n) => this.audio.play(n, null), (ok) => {
      if (this.screens.view !== panel) return;
      this.resume();
      g.sys.progress.hacked(r, ok);
    });
    this.screens.show(panel, "hack");
  }

  // ---- Actions -----------------------------------------------------------

  continueSaved(): void {
    const save = readSave();
    if (!save) {
      this.notice = "The saved run could not be read.";
      this.title();
      return;
    }
    this.play(save);
  }

  private play(save: SaveData): void {
    void this.begin(save.seed, { mode: save.mode, chaos: save.mode === "skirmish", save });
  }

  newIsland(seed: number, mode: Mode, chaos: boolean): void {
    void this.begin(seed, { mode, chaos, save: null });
  }

  async multiplayer(f: MultiplayerForm): Promise<string | null> {
    const client = new NetClient({ room: f.room, name: f.name, seed: f.seed >>> 0, pvp: f.pvp });
    const backlog: ServerMessage[] = [];
    client.onMessage = (m) => {
      if (!FLEETING.has(m.t)) backlog.push(m);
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
    if (g) download(`isle-of-aegis-${g.stage.world.seed}.json`, g.snapshot());
  }

  async importSave(file: File): Promise<string | null> {
    if (file.size > MAX_IMPORT_BYTES) return "That file is too large to be a save.";
    const r = parseSave(await file.text());
    if (!r.ok) return r.error;
    writeSave(r.data);
    this.used = true;
    this.play(r.data);
    return null;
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

  quit(): void {
    this.save(true);
    void this.load(this.seed).then(() => this.title());
  }

  // ---- Settings ----------------------------------------------------------

  inRoom(): boolean {
    return !!this.game?.net;
  }

  settings(): Settings {
    return this.options;
  }

  change(s: Settings, commit: boolean): void {
    const old = this.options;
    this.options = s;
    if (old.quality !== s.quality) {
      this.quality.setOverride(aegisOverrideFromSetting(s.quality), this.gpuRenderer);
      this.applyQuality();
      this.rebuild = !!this.stage && aegisDrawQuality(this.quality.preset) !== this.built;
    }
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
    this.touch.configure(this.options);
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
    const stepped = this.quality.step(aegisGovernorDt(dt, cap));
    if (stepped.changed || Math.abs(stepped.pixelRatio - this.appliedRatio) > 0.001) {
      this.applyQuality();
      if (this.stage && aegisDrawQuality(this.quality.preset) !== this.built) {
        this.rebuild = true;
        if (this.game && !this.game.net && !this.busy) void this.regrade(false);
      } else this.stage?.apply(this.graphics());
    } else this.perf.textContent = formatAdaptiveHud({
      preset: this.quality.preset,
      override: this.quality.override,
      fps: this.fpsNow,
      targetFps: this.quality.targetFps,
    });
    this.paceAcc += dt;
    if (!this.frames.step(dt, this.quality.targetFps)) return;
    const stepDt = Math.min(0.1, this.paceAcc);
    this.paceAcc = 0;
    this.fpsNow = this.fpsNow * 0.9 + (1 / Math.max(stepDt, 1 / 240)) * 0.1;
    this.frame(stepDt);
    const fps = this.counter.count(now);
    if (fps !== null && this.options.showFps) this.hud.fps(`${fps} fps`);
  }

  frame(dt: number): void {
    const { stage, game: g, screens } = this;
    if (!stage || this.busy) return;
    if (g) {
      const live = !screens.view || !!screens.view.live || !!g.net;
      if (screens.view?.abandoned?.()) this.resume();
      g.frame(dt * g.settings.slowMotion, !screens.view, !live);
      this.hud.root.classList.toggle("touch-on", this.touch.active && !screens.view);
      this.hud.update(dt, g, this.map!, screens.view, !live);
      this.touch.update(g, !!screens.view, dt);
      screens.view?.frame?.(dt);
    } else {
      this.hud.root.classList.toggle("touch-on", false);
      this.touch.update(null, true);
      this.titleCamera.update(stage, dt);
      stage.showView = false;
      stage.update(dt, 0.2);
      const cam = stage.camera;
      cam.updateMatrixWorld();
      const dir = cam.getWorldDirection(new THREE.Vector3());
      const yaw = Math.atan2(-dir.x, -dir.z);
      const ocean = oceanScene(stage.world, cam.position.x, cam.position.y, cam.position.z, yaw);
      this.audio.idle(ocean.sea, ocean.seaPan, ocean.seaOcclusion);
    }
    if (!this.draw) return;
    this.renderer.info.reset();
    stage.render();
  }
}
