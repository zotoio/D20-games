import * as THREE from "three";
import { clamp, clamp01, wrapAngle } from "@demos/core";
import { WEAPONS, WEAPON_ORDER } from "../game/defs.ts";
import type { Game } from "../game/game.ts";
import type { RadioLine } from "../game/story.ts";
import { el, fit } from "./dom.ts";
import { drawMinimap } from "./map.ts";

const POINTS: Record<number, string> = { 0: "N", 45: "NW", 90: "W", 135: "SW", 180: "S", 225: "SE", 270: "E", 315: "NE" };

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
  private radioFor = 0;
  private bannerFor = 0;
  private hitFor = 0;
  private miniClock = 0;
  private onRadio: () => void;
  private readonly marks: HTMLElement[] = [];
  private deathBy = "";

  constructor(onRadio: () => void) {
    this.onRadio = onRadio;
    const r = (name: string, cls: string, tag: "div" | "span" | "b" = "div", ...kids: (Node | string)[]) => (this.refs[name] = el(tag, { class: cls }, ...kids));
    this.compass = el("canvas", { class: "compass", "aria-hidden": "true" });
    this.mini = el("canvas", { class: "mini", "aria-hidden": "true" });
    for (let i = 0; i < 5; i++) this.pips.push(el("i"));
    WEAPON_ORDER.forEach((_, i) => this.slots.push(el("span", { class: "slot" }, String(i + 1))));
    for (let i = 0; i < 4; i++) this.marks.push(el("div", { class: "mark" }, el("i"), el("span")));
    this.root = el(
      "div",
      { class: "hud", hidden: true },
      r("vignette", "vignette"),
      ...this.marks,
      el("div", { class: "top" }, this.compass, r("hold", "hold", "div", r("holdText", "hold-text", "span"), el("div", { class: "bar" }, r("holdBar", "fill")))),
      el("div", { class: "goal" }, r("goalTitle", "goal-title"), r("goalDetail", "goal-detail")),
      el("div", { class: "corner" }, this.mini, el("div", { class: "alert" }, el("span", {}, "Alert"), ...this.pips), r("net", "net"), r("feed", "feed")),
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
        el("div", { class: "quick" }, el("span", { class: "key" }, "H"), r("med", "q", "span"), el("span", { class: "key" }, "G"), r("emp", "q", "span"), r("shard", "q dim", "span")),
      ),
      r("arms", "arms", "div", el("div", { class: "ammo" }, r("mag", "mag", "b"), r("reserve", "reserve", "span")), r("gun", "gun"), el("div", { class: "slots" }, ...this.slots)),
      r("ride", "arms ride", "div", el("div", { class: "ammo" }, r("speed", "mag", "b"), el("span", { class: "reserve" }, "km/h")), r("rideName", "gun"), el("div", { class: "row small" }, el("span", { class: "lbl" }, "Hull"), el("div", { class: "bar hp" }, r("hull", "fill"))), el("div", { class: "row small" }, el("span", { class: "lbl" }, "Boost"), el("div", { class: "bar loot" }, r("boost", "fill")))),
      r("radio", "radio", "div", r("radioFrom", "from", "b"), r("radioText", "say", "span")),
      r("dead", "dead", "div", r("deadText", "dead-title"), r("deadSub", "dead-sub")),
      r("saved", "saved", "div", "Saved"),
    );
    this.refs.radio!.setAttribute("role", "status");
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
    this.radioFor = this.bannerFor = 0;
    this.refs.toasts!.replaceChildren();
    this.refs.feed!.replaceChildren();
    this.refs.arcs!.replaceChildren();
    for (const n of ["radio", "banner", "dead", "saved", "hold"]) this.show(n, false);
  }

  radio(lines: readonly RadioLine[]): void {
    this.radioQueue.push(...lines);
  }

  toast(text: string, tone?: string): void {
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

  update(dt: number, g: Game, map: HTMLCanvasElement, screen: string | null, paused: boolean): void {
    const menu = !!screen;
    this.root.classList.toggle("menu", menu && screen !== "hack");
    this.root.classList.toggle("talking", screen === "dialogue");
    const p = g.player;
    const inv = g.inventory;
    this.text("hp", String(Math.ceil(p.hp)));
    this.text("sh", String(Math.round(p.shield)));
    this.css(this.refs.hpBar!, "hpw", "--v", clamp01(p.hp / 100).toFixed(3));
    this.css(this.refs.shBar!, "shw", "--v", clamp01(p.shield / 100).toFixed(3));
    this.root.classList.toggle("low", p.alive && p.hp < 30);
    this.text("med", String(inv.items.med));
    this.text("emp", String(inv.items.emp));
    this.text("shard", `${inv.items.shard} shards`);
    this.css(this.refs.vignette!, "vig", "opacity", (g.stage.hurt * 0.85).toFixed(2));

    const v = g.riding;
    this.show("arms", !v && p.alive);
    this.show("ride", !!v);
    if (v) {
      this.text("speed", String(Math.round(v.speed * 3.6)));
      this.text("rideName", v.tune.name);
      this.css(this.refs.hull!, "hull", "--v", clamp01(v.hp / v.tune.hp).toFixed(3));
      this.css(this.refs.boost!, "boost", "--v", v.boost.toFixed(3));
    } else {
      const a = inv.ammo[g.weapons.current];
      this.text("mag", g.weapons.reloading > 0 ? "--" : String(a.mag));
      this.text("reserve", String(a.reserve));
      this.text("gun", WEAPONS[g.weapons.current].name);
      this.refs.mag!.classList.toggle("warn", a.mag <= WEAPONS[g.weapons.current].mag * 0.25);
    }
    WEAPON_ORDER.forEach((w, i) => {
      const s = this.slots[i]!;
      s.classList.toggle("own", inv.weapons.includes(w));
      s.classList.toggle("on", g.weapons.current === w);
    });

    const o = g.objective();
    this.text("goalTitle", o.title);
    this.text("goalDetail", o.detail);
    this.show("hold", !!g.hold);
    if (g.hold) {
      this.text("holdText", g.hold.inside ? `Shutdown ${Math.floor(g.hold.progress * 100)}%` : "Return to the ring");
      this.css(this.refs.holdBar!, "holdw", "--v", g.hold.progress.toFixed(3));
    }
    const alert = g.won ? 0 : g.story.alert;
    this.pips.forEach((e, i) => this.css(e, `pip${i}`, "--v", clamp01(alert - i).toFixed(2)));
    const n = g.net;
    this.text("net", n ? (n.client.state === "online" ? `Room ${n.room}  ${n.active + 1} online  ${Math.round(n.client.ping)} ms` : n.client.state === "retrying" ? "Reconnecting" : "Offline. Playing solo") : "");

    const aim = p.alive && !menu;
    this.show("cross", aim);
    const gap = v ? 9 : clamp((Math.tan(g.weapons.spread) / Math.tan((g.stage.camera.fov * Math.PI) / 360)) * (window.innerHeight / 2), 3, 90);
    this.css(this.refs.cross!, "gap", "--gap", `${gap.toFixed(1)}px`);
    this.refs.cross!.classList.toggle("ads", !v && g.weapons.aim > 0.6 && g.weapons.current !== "scatter");
    this.show("prompt", !!g.prompt && !menu);
    if (g.prompt) {
      this.text("promptKey", g.prompt.key);
      this.refs.promptKey!.hidden = !g.prompt.key;
      this.text("promptText", g.prompt.text);
    }

    if ((this.hitFor -= dt) <= 0) this.show("hit", false);
    if ((this.bannerFor -= paused ? 0 : dt) <= 0) this.show("banner", false);
    if (!paused) this.radioFor -= dt;
    if (this.radioFor <= 0) {
      const next = this.radioQueue.shift();
      this.show("radio", !!next);
      if (next) {
        this.text("radioFrom", next.from);
        this.text("radioText", next.text);
        this.refs.radio!.classList.toggle("hostile", !!next.hostile);
        this.radioFor = 2.2 + next.text.length * 0.052;
        this.onRadio();
      }
    }
    if (!p.alive) this.text("deadSub", `${this.deathBy}. Back in ${Math.max(1, Math.ceil(g.respawnIn))}`);

    this.placeMarks(g, o.marks, menu);
    this.miniClock -= dt;
    if (this.miniClock <= 0) {
      this.miniClock = 1 / 30;
      drawMinimap(this.mini, map, g);
      this.drawCompass(g, o.marks);
    }
  }

  private placeMarks(g: Game, marks: ReturnType<Game["objective"]>["marks"], menu: boolean): void {
    const cam = g.stage.camera;
    const list = marks.filter((m) => m.main || m.label === "Waypoint");
    this.marks.forEach((node, i) => {
      const m = list[i];
      if (!m || menu || !g.player.alive) {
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

  private drawCompass(game: Game, marks: ReturnType<Game["objective"]>["marks"]): void {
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
      g.fillStyle = m.label === "Waypoint" ? "#f0c35a" : m.main ? "#ffffff" : "#3fd0c0";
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
    g.fillStyle = "#3fd0c0";
    g.fillRect(w / 2 - 1, 0, 2, 5);
  }
}
