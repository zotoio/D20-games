import * as THREE from "three";
import { clamp, clamp01, wrapAngle } from "@demos/core";
import { clock, type Settings } from "../content/settings/index.ts";
import type { RadioLine } from "../content/story/index.ts";
import { WEAPONS, WEAPON_IDS } from "../content/weapons.ts";
import { WEATHERS } from "../content/weather.ts";
import type { Game } from "../game/game.ts";
import { objective, type Objective } from "../game/objective.ts";
import { el, fit } from "./dom.ts";
import { ink, useInk } from "./map/ink.ts";
import { drawMinimap } from "./map/minimap.ts";
import type { View } from "./screens/view.ts";

const POINTS: Record<number, string> = { 0: "N", 45: "NW", 90: "W", 135: "SW", 180: "S", 225: "SE", 270: "E", 315: "NE" };

const CROSS = { white: "#ffffff", green: "#5dff6e", cyan: "#54f4ff", yellow: "#ffee4a", magenta: "#ff5cf0" } as const;
const DOING = { rest: "Resting", graze: "Feeding", roam: "Wandering", alert: "Watching you", flee: "Running", stalk: "Hunting", attack: "Attacking", feed: "Eating", dead: "" } as const;

/** Everything drawn over the world while playing. DOM nodes are only touched when their value changes. */
export class Hud {
  readonly root: HTMLElement;
  private readonly refs: Record<string, HTMLElement> = {};
  private readonly compass: HTMLCanvasElement;
  private readonly mini: HTMLCanvasElement;
  private readonly slots: HTMLElement[] = [];
  private readonly pips: HTMLElement[] = [];
  private readonly memo = new Map<string, string>();
  private readonly radioQueue: RadioLine[] = [];
  private currentRadio: RadioLine | null = null;
  private radioHeld = false;
  private radioFor = 0;
  private radioGen = 0;
  private bannerFor = 0;
  private hitFor = 0;
  private miniClock = 0;
  private onRadio: (line: RadioLine, extend: (seconds: number) => void) => void;
  private onRadioClear?: () => void;
  private readonly marks: HTMLElement[] = [];
  private deathBy = "";
  private settings!: Settings;

  constructor(settings: Settings, onRadio: (line: RadioLine, extend: (seconds: number) => void) => void, onRadioClear?: () => void) {
    this.onRadio = onRadio;
    this.onRadioClear = onRadioClear;
    const r = (name: string, cls: string, tag: "div" | "span" | "b" = "div", ...kids: (Node | string)[]) => (this.refs[name] = el(tag, { class: cls }, ...kids));
    this.compass = el("canvas", { class: "compass", "aria-hidden": "true" });
    this.mini = el("canvas", { class: "mini", "aria-hidden": "true" });
    for (let i = 0; i < 5; i++) this.pips.push(el("i"));
    WEAPON_IDS.forEach((_, i) => this.slots.push(el("span", { class: "slot" }, String(i + 1))));
    for (let i = 0; i < 4; i++) this.marks.push(el("div", { class: "mark" }, el("i"), el("span")));
    this.root = el(
      "div",
      { class: "hud", hidden: true },
      r("vignette", "vignette"),
      ...this.marks,
      r("top", "top", "div", this.compass, r("hold", "hold", "div", r("holdText", "hold-text", "span"), el("div", { class: "bar" }, r("holdBar", "fill")))),
      r("goal", "goal", "div", r("goalTitle", "goal-title"), r("goalDetail", "goal-detail")),
      el("div", { class: "corner" }, this.mini, r("sky", "sky", "div", r("clock", "clock", "b"), r("weather", "weather", "span")), r("alert", "alert", "div", el("span", {}, "Alert"), ...this.pips), r("net", "net"), r("fps", "fps"), r("feed", "feed")),
      r("beast", "beast", "div", r("beastName", "beast-name", "b"), r("beastDoing", "beast-doing", "span")),
      r("banner", "banner", "div", r("bannerTitle", "banner-title"), r("bannerSub", "banner-sub")),
      r("cross", "cross", "div", el("i"), el("i"), el("i"), el("i"), el("b")),
      r("hit", "hit", "div", el("i"), el("i"), el("i"), el("i")),
      r("arcs", "arcs"),
      r("prompt", "prompt", "div", r("promptKey", "key", "span"), r("promptText", "prompt-text", "span")),
      r("toasts", "toasts"),
      el(
        "div",
        { class: "vitals" },
        el("div", { class: "row" }, r("hp", "num", "b"), el("div", { class: "bar hp" }, r("hpBar", "fill"))),
        el("div", { class: "row small" }, r("sh", "num", "b"), el("div", { class: "bar sh" }, r("shBar", "fill"))),
        el("div", { class: "quick" }, r("medKey", "key", "span"), r("med", "q", "span"), r("empKey", "key", "span"), r("emp", "q", "span"), r("shard", "q dim", "span")),
      ),
      r("arms", "arms", "div", el("div", { class: "ammo" }, r("mag", "mag", "b"), r("reserve", "reserve", "span")), r("gun", "gun"), el("div", { class: "slots" }, ...this.slots)),
      r("ride", "arms ride", "div", el("div", { class: "ammo" }, r("speed", "mag", "b"), r("unit", "reserve", "span")), r("rideName", "gun"), el("div", { class: "row small" }, el("span", { class: "lbl" }, "Hull"), el("div", { class: "bar hp" }, r("hull", "fill"))), el("div", { class: "row small" }, el("span", { class: "lbl" }, "Boost"), el("div", { class: "bar loot" }, r("boost", "fill")))),
      r("radio", "radio", "div", r("radioFrom", "from", "b"), r("radioText", "say", "span")),
      r("dead", "dead", "div", r("deadText", "dead-title"), r("deadSub", "dead-sub")),
      r("saved", "saved", "div", "Saved"),
    );
    this.refs.radio!.setAttribute("role", "status");
    this.configure(settings);
  }

  /** Applies every HUD, reading and colour setting. */
  configure(s: Settings): void {
    this.settings = s;
    useInk(s.colours);
    const page = document.documentElement.style;
    page.setProperty("--teal", ink.ally);
    page.setProperty("--red", ink.foe);
    page.setProperty("--gold", ink.rival);
    page.setProperty("--text", String(s.textScale));
    const root = this.root.style;
    root.setProperty("--hud", String(s.hudScale));
    root.setProperty("--show", String(s.hudOpacity));
    root.setProperty("--say", String(s.radioScale));
    root.setProperty("--aim", CROSS[s.crosshairColour]);
    root.setProperty("--reach", String(s.crosshairSize));
    this.refs.cross!.dataset.shape = s.crosshair;
    const parts: [HTMLElement, boolean][] = [
      [this.compass, s.showCompass], [this.mini, s.showMinimap], [this.refs.sky!, s.showClock], [this.refs.alert!, s.showAlert], [this.refs.goal!, s.showGoal],
      [this.root.querySelector<HTMLElement>(".vitals")!, s.showVitals], [this.refs.arms!, s.showAmmo], [this.refs.ride!, s.showAmmo], [this.refs.prompt!, s.showPrompts],
      [this.refs.banner!, s.showBanners], [this.refs.feed!, s.showFeed], [this.refs.fps!, s.showFps], [this.refs.hit!, s.hitMarkers], [this.refs.arcs!, s.damageArcs], [this.refs.radio!, s.radioText],
    ];
    for (const [e, on] of parts) e.hidden = !on;
    this.text("unit", s.speedUnit === "mph" ? "mph" : "km/h");
  }

  fps(text: string): void {
    this.text("fps", text);
  }

  private text(name: string, v: string): void {
    if (this.memo.get(name) === v) return;
    this.memo.set(name, v);
    this.refs[name]!.textContent = v;
  }

  private css(node: HTMLElement, key: string, prop: string, v: string): void {
    if (this.memo.get(key) === v) return;
    this.memo.set(key, v);
    node.style.setProperty(prop, v);
  }

  private show(name: string, on: boolean): void {
    this.refs[name]!.classList.toggle("on", on);
  }

  clear(): void {
    this.radioQueue.length = 0;
    this.currentRadio = null;
    this.radioHeld = false;
    this.radioFor = this.bannerFor = 0;
    this.radioGen++;
    this.onRadioClear?.();
    this.refs.toasts!.replaceChildren();
    this.refs.feed!.replaceChildren();
    this.refs.arcs!.replaceChildren();
    for (const n of ["radio", "banner", "dead", "saved", "hold"]) this.show(n, false);
  }

  radio(lines: readonly RadioLine[]): void {
    this.radioQueue.push(...lines);
  }

  /**
   * Show and speak a combat bark on this frame. Lower queued barks are dropped.
   * A harder line already playing is left alone.
   */
  bark(line: RadioLine): void {
    const sev = line.severity ?? 0;
    for (let i = this.radioQueue.length - 1; i >= 0; i--) {
      const queued = this.radioQueue[i]!;
      if (queued.clip && (queued.severity ?? 0) <= sev) this.radioQueue.splice(i, 1);
    }
    if (this.currentRadio?.clip && this.radioFor > 0 && (this.currentRadio.severity ?? 0) >= sev) return;
    this.presentRadio(line);
  }

  private presentRadio(line: RadioLine): void {
    this.currentRadio = line;
    this.show("radio", true);
    this.text("radioFrom", line.from);
    this.text("radioText", line.text);
    this.refs.radio!.classList.toggle("hostile", !!line.hostile);
    this.radioFor = line.clip ? 2.4 : (2.2 + line.text.length * 0.052) * this.settings.radioPace;
    const gen = ++this.radioGen;
    this.onRadio(line, (seconds) => {
      if (gen === this.radioGen && seconds > this.radioFor) this.radioFor = seconds;
    });
  }

  /** Pause radio subtitles and speech so an NPC conversation can play alone. */
  holdRadio(): void {
    if (this.radioHeld) return;
    this.radioHeld = true;
    if (this.currentRadio) {
      this.radioQueue.unshift(this.currentRadio);
      this.currentRadio = null;
    }
    this.radioFor = 0;
    this.radioGen++;
    this.show("radio", false);
    this.onRadioClear?.();
  }

  toast(text: string, tone?: string): void {
    if (!this.settings.showToasts && tone !== "warn") return;
    const box = this.refs.toasts!;
    const same = [...box.children].find((c) => c.firstChild?.textContent === text) as HTMLElement | undefined;
    same?.remove();
    const t = el("div", { class: `toast ${tone ?? ""}` }, el("span", {}, text));
    box.append(t);
    while (box.children.length > 5) box.firstChild!.remove();
    setTimeout(() => t.remove(), 3600);
  }

  feed(text: string): void {
    const box = this.refs.feed!;
    const t = el("div", {}, text);
    box.append(t);
    while (box.children.length > 5) box.firstChild!.remove();
    setTimeout(() => t.remove(), 6000);
  }

  banner(title: string, sub: string): void {
    this.text("bannerTitle", title);
    this.text("bannerSub", sub);
    this.bannerFor = 4;
    const b = this.refs.banner!;
    b.classList.remove("on");
    void b.offsetWidth;
    b.classList.add("on");
  }

  hitmarker(kind: "hit" | "crit" | "kill"): void {
    const h = this.refs.hit!;
    if (h.dataset.kind === "kill" && kind !== "kill" && this.hitFor > 0.1) return;
    h.dataset.kind = kind;
    this.hitFor = kind === "kill" ? 0.32 : 0.13;
    h.classList.remove("on");
    void h.offsetWidth;
    h.classList.add("on");
  }

  hurt(angle: number | null, k: number): void {
    if (angle === null) return;
    const a = el("i");
    a.style.transform = `rotate(${(-angle * 180) / Math.PI}deg)`;
    a.style.setProperty("--k", String(0.45 + k * 0.55));
    const box = this.refs.arcs!;
    box.append(a);
    while (box.children.length > 6) box.firstChild!.remove();
    setTimeout(() => a.remove(), 900);
  }

  died(by: string | null): void {
    this.text("deadText", "Signal lost");
    this.deathBy = `Taken down by ${by ?? "AEGIS"}`;
    this.show("dead", true);
  }

  respawned(): void {
    this.show("dead", false);
  }

  saved(ok: boolean): void {
    this.text("saved", ok ? "Saved" : "Could not save. Browser storage is full or blocked");
    this.show("saved", true);
    setTimeout(() => this.show("saved", false), ok ? 1400 : 5000);
  }

  update(dt: number, g: Game, map: HTMLCanvasElement, view: View | null, paused: boolean): void {
    const menu = !!view;
    this.root.classList.toggle("menu", menu && view.hud !== "keep");
    this.root.classList.toggle("talking", view?.hud === "talking");
    const p = g.player;
    const inv = g.inventory;
    this.text("hp", String(Math.ceil(p.hp)));
    this.text("sh", String(Math.round(p.shield)));
    this.css(this.refs.hpBar!, "hpw", "--v", clamp01(p.hp / 100).toFixed(3));
    this.css(this.refs.shBar!, "shw", "--v", clamp01(p.shield / 100).toFixed(3));
    this.root.classList.toggle("low", p.alive && p.hp < 30);
    this.text("med", String(inv.items.med));
    this.text("emp", String(inv.items.emp));
    this.text("shard", `${inv.items.shard} ${inv.items.shard === 1 ? "shard" : "shards"}`);
    this.css(this.refs.vignette!, "vig", "opacity", (g.stage.hurt * 0.85).toFixed(2));

    this.text("medKey", g.key("med"));
    this.text("empKey", g.key("emp"));
    const climate = g.stage.climate;
    this.text("clock", clock(Math.floor(g.stage.sky.time * 1440) / 60));
    this.text("weather", g.stage.under > 0.5 ? "Underground" : WEATHERS[climate.kind].name);

    const v = g.sys.garage.riding;
    this.show("arms", !v && p.alive);
    this.show("ride", !!v);
    if (v) {
      this.text("speed", String(Math.round(v.speed * (this.settings.speedUnit === "mph" ? 2.237 : 3.6))));
      this.text("rideName", v.def.name);
      this.css(this.refs.hull!, "hull", "--v", clamp01(v.hp / v.def.hp).toFixed(3));
      this.css(this.refs.boost!, "boost", "--v", v.boost.toFixed(3));
    } else {
      const a = inv.ammo[g.sys.arsenal.weapons.current];
      this.text("mag", g.sys.arsenal.weapons.reloading > 0 ? "--" : String(a.mag));
      this.text("reserve", g.sys.arsenal.weapons.current === "hmg" ? `${a.reserve} belt` : String(a.reserve));
      const gun = g.sys.arsenal.weapons;
      this.text("gun", gun.current === "hmg" ? `${WEAPONS.hmg.name}  heat ${Math.round((gun.heat / (WEAPONS.hmg.heat?.max ?? 1)) * 100)}%` : WEAPONS[gun.current].name);
      this.refs.mag!.classList.toggle("warn", a.mag <= WEAPONS[g.sys.arsenal.weapons.current].mag * 0.25);
    }
    WEAPON_IDS.forEach((w, i) => {
      const s = this.slots[i]!;
      s.classList.toggle("own", inv.weapons.includes(w));
      s.classList.toggle("on", g.sys.arsenal.weapons.current === w);
    });

    const o = objective(g);
    this.text("goalTitle", o.title);
    this.text("goalDetail", o.detail);
    this.show("hold", !!g.sys.nexus.hold);
    if (g.sys.nexus.hold) {
      this.text("holdText", g.sys.nexus.hold.inside ? `Shutdown ${Math.floor(g.sys.nexus.hold.progress * 100)}%` : "Return to the ring");
      this.css(this.refs.holdBar!, "holdw", "--v", g.sys.nexus.hold.progress.toFixed(3));
    }
    const alert = g.won ? 0 : g.story.alert;
    this.pips.forEach((e, i) => this.css(e, `pip${i}`, "--v", clamp01(alert - i).toFixed(2)));
    const n = g.net;
    this.text("net", n ? (n.client.state === "online" ? `Room ${n.room}  ${n.active + 1} online  ${Math.round(n.client.ping)} ms` : n.client.state === "retrying" ? "Reconnecting" : "Offline. Playing solo") : "");

    const aim = p.alive && !menu;
    this.show("cross", aim);
    const gap = v || !this.settings.crosshairMoves ? 9 : clamp((Math.tan(g.sys.arsenal.weapons.spread) / Math.tan((g.stage.camera.fov * Math.PI) / 360)) * (window.innerHeight / 2), 3, 90);
    this.css(this.refs.cross!, "gap", "--gap", `${gap.toFixed(1)}px`);
    this.refs.cross!.classList.toggle("ads", !v && g.sys.arsenal.weapons.aim > 0.6 && !WEAPONS[g.sys.arsenal.weapons.current].aimCrosshair);
    this.show("prompt", !!g.sys.interaction.prompt && !menu);
    if (g.sys.interaction.prompt) {
      this.text("promptKey", g.sys.interaction.prompt.key);
      this.refs.promptKey!.hidden = !g.sys.interaction.prompt.key;
      this.text("promptText", g.sys.interaction.prompt.text);
    }

    if ((this.hitFor -= dt) <= 0) this.show("hit", false);
    if ((this.bannerFor -= paused ? 0 : dt) <= 0) this.show("banner", false);
    if (view?.hud === "talking") this.holdRadio();
    else {
      this.radioHeld = false;
      if (!paused) this.radioFor -= dt;
      if (this.radioFor <= 0) {
        const next = this.radioQueue.shift() ?? null;
        if (next) this.presentRadio({ ...next, text: g.fill(next.text) });
        else {
          this.currentRadio = null;
          this.show("radio", false);
        }
      }
    }
    if (!p.alive) this.text("deadSub", `${this.deathBy}. Back in ${Math.max(1, Math.ceil(g.sys.life.respawnIn))}`);

    this.placeMarks(g, o.marks, menu);
    this.placeName(g, menu);
    this.miniClock -= dt;
    if (this.miniClock <= 0) {
      this.miniClock = 1 / 30;
      if (this.settings.showMinimap) drawMinimap(this.mini, map, g);
      if (this.settings.showCompass) this.drawCompass(g, o.marks);
    }
  }

  private placeName(g: Game, menu: boolean): void {
    const c = this.settings.creatureNames && !menu && g.player.alive ? g.sys.guide.watching : null;
    const e = this.refs.beast!;
    const q = c && new THREE.Vector3(c.x, c.y + c.h + 0.25, c.z).project(g.stage.camera);
    const on = !!q && q.z < 1 && Math.abs(q.x) < 0.95 && Math.abs(q.y) < 1.2;
    e.classList.toggle("on", on);
    if (!c || !q || !on) return;
    e.style.transform = `translate(${(((q.x + 1) / 2) * window.innerWidth).toFixed(1)}px, ${Math.max(90, ((1 - q.y) / 2) * window.innerHeight).toFixed(1)}px)`;
    this.text("beastName", c.genome.name);
    this.text("beastDoing", c.prey === (g.player as unknown) && c.mood === "attack" ? "Attacking you" : c.prey === (g.player as unknown) && c.mood === "stalk" ? "Hunting you" : DOING[c.mood]);
    e.classList.toggle("angry", c.prey === (g.player as unknown));
  }

  private placeMarks(g: Game, marks: Objective["marks"], menu: boolean): void {
    const cam = g.stage.camera;
    const list = marks.filter((m) => m.main || m.label === "Waypoint");
    this.marks.forEach((node, i) => {
      const m = list[i];
      if (!m || menu || !g.player.alive || !this.settings.showMarks) {
        node.classList.remove("on");
        return;
      }
      const d = Math.hypot(m.x - g.player.x, m.z - g.player.z);
      const q = new THREE.Vector3(m.x, m.y, m.z).project(cam);
      const visible = q.z < 1 && Math.abs(q.x) < 0.94 && Math.abs(q.y) < 0.86 && d > 6;
      node.classList.toggle("on", visible);
      if (!visible) return;
      node.style.transform = `translate(${(((q.x + 1) / 2) * window.innerWidth).toFixed(1)}px, ${(((1 - q.y) / 2) * window.innerHeight).toFixed(1)}px)`;
      node.classList.toggle("way", !m.main);
      const t = `${m.label}  ${Math.round(d)} m`;
      if (node.lastChild!.textContent !== t) node.lastChild!.textContent = t;
    });
  }

  private drawCompass(game: Game, marks: Objective["marks"]): void {
    const c = this.compass;
    const g = fit(c);
    const w = c.clientWidth;
    const yaw = game.player.yaw;
    const span = 1.9;
    g.clearRect(0, 0, w, 48);
    g.textAlign = "center";
    const at = (a: number) => {
      const d = wrapAngle(yaw - a);
      return Math.abs(d) < span / 2 ? w / 2 + (d / span) * w : null;
    };
    const fade = (x: number) => clamp01((1 - Math.abs(x / w - 0.5) * 2) * 3.2);
    for (let deg = 0; deg < 360; deg += 15) {
      const x = at((deg * Math.PI) / 180);
      if (x === null) continue;
      g.globalAlpha = fade(x);
      const name = POINTS[deg];
      if (name) {
        g.font = `600 ${name.length === 1 ? 17 : 13}px 'Barlow Condensed', sans-serif`;
        g.fillStyle = "#ece7da";
        g.fillText(name, x, 18);
      } else {
        g.fillStyle = "rgba(236,231,218,0.55)";
        g.fillRect(x - 0.5, 8, 1, 8);
      }
    }
    for (const m of marks) {
      const x = at(Math.atan2(-(m.x - game.player.x), -(m.z - game.player.z)));
      if (x === null) continue;
      g.globalAlpha = Math.max(0.35, fade(x));
      g.fillStyle = m.label === "Waypoint" ? ink.rival : m.main ? "#ffffff" : ink.ally;
      g.beginPath();
      g.moveTo(x, 25);
      g.lineTo(x + 5, 30);
      g.lineTo(x, 35);
      g.lineTo(x - 5, 30);
      g.fill();
      if (m.main || m.label === "Waypoint") {
        g.font = "500 11px 'IBM Plex Mono', monospace";
        g.fillText(`${Math.round(Math.hypot(m.x - game.player.x, m.z - game.player.z))} m`, x, 46);
      }
    }
    g.globalAlpha = 1;
    g.fillStyle = ink.ally;
    g.fillRect(w / 2 - 1, 0, 2, 5);
  }
}
