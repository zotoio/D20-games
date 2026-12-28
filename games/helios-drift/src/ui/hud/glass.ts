import { clamp } from "@demos/core";
import { Vector3 } from "three";
import { COMMODITIES } from "../../content/commodities.ts";
import { css, SIGNAL } from "../../content/palette.ts";
import { STATIONS } from "../../content/stations.ts";
import type { Foe } from "../../game/enemies/foe.ts";
import type { Game } from "../../game/game.ts";
import type { Animal } from "../../game/systems/fauna.ts";
import { metres } from "../../view/screens/format.ts";
import { MONO, SANS } from "../../view/screens/pen.ts";
import type { Stage } from "../../view/stage.ts";
import { el, fit } from "../dom.ts";

const AMBER = css(SIGNAL.instrument);
const SOFT = css(SIGNAL.instrument, 0.85);
const BLUE = css(SIGNAL.friendly);
/** Lighter than the signal colour, so thin lines and small words hold up over dark ground. */
const RED = "#ff7a66";
const GREEN = css(SIGNAL.resource);
const TEXT = css(SIGNAL.text);
const v = new Vector3();
const w = new Vector3();

interface Spot {
  x: number;
  y: number;
  /** In front of the camera and on the page. */
  seen: boolean;
  far: number;
}
type Shape = "diamond" | "bracket" | "square" | "ring" | "dot";
interface MarkOptions {
  color: string;
  shape?: Shape;
  label?: string;
  size?: number;
  /** Keep an arrow at the edge while it is out of sight. */
  chase?: boolean;
  /** Hides the distance. */
  plain?: boolean;
}

/** Everything drawn over the world at the place it belongs: the gunsight, where to go, and who is out there. */
export class Glass {
  readonly canvas = el("canvas", { class: "glass", "aria-hidden": "true" });
  private g: CanvasRenderingContext2D;
  private readonly game: Game;
  private readonly stage: Stage;
  private w = 1;
  private h = 1;

  constructor(game: Game, stage: Stage) {
    this.game = game;
    this.stage = stage;
    this.g = this.canvas.getContext("2d")!;
  }

  draw(): void {
    this.g = fit(this.canvas);
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.g.lineWidth = 1.5;
    this.g.lineJoin = "round";
    const { crew, state, sys, ship } = this.game;
    if (sys.transit.sleeping || (state.docked && crew.mode === "seat")) return;
    if (crew.mode === "walk") {
      this.walking();
      return;
    }
    if (sys.transit.moving) return;
    this.places();
    this.foes();
    this.wildlife();
    if (crew.mode === "seat") {
      if (!ship.landed) this.sight();
      if (ship.mode === "mining") this.vein();
    } else {
      this.echoes();
      this.vein();
      this.plant();
      this.crosshair();
    }
  }

  private at(p: { x: number; y: number; z: number }): Spot {
    v.set(p.x, p.y, p.z);
    const far = v.distanceTo(this.stage.camera.position);
    v.applyMatrix4(this.stage.camera.matrixWorldInverse);
    const behind = v.z > -0.05;
    v.applyMatrix4(this.stage.camera.projectionMatrix);
    let x = (v.x * 0.5 + 0.5) * this.w;
    let y = (0.5 - v.y * 0.5) * this.h;
    if (behind) {
      x = this.w - x;
      y = this.h - y;
    }
    return { x, y, far, seen: !behind && x > 0 && x < this.w && y > 0 && y < this.h };
  }

  private text(t: string, x: number, y: number, color: string, o: { size?: number; mono?: boolean; align?: CanvasTextAlign; weight?: number } = {}): void {
    const { g } = this;
    g.font = `${o.weight ?? 500} ${o.size ?? 14}px ${o.mono ? MONO : SANS}`;
    g.textAlign = o.align ?? "left";
    g.textBaseline = "middle";
    // Soft optical drop shadow keeps typography razor-sharp over snow, clouds, and dark space alike.
    g.save();
    g.shadowColor = "rgba(4, 5, 7, 0.88)";
    g.shadowBlur = 4;
    g.shadowOffsetY = 1;
    g.strokeStyle = "rgba(5, 6, 8, 0.48)";
    g.lineWidth = 1.6;
    g.strokeText(t, x, y);
    g.fillStyle = color;
    g.fillText(t, x, y);
    g.restore();
    g.lineWidth = 1.5;
  }

  private path(color: string, draw: (g: CanvasRenderingContext2D) => void, width = 1.5): void {
    const { g } = this;
    g.beginPath();
    draw(g);
    g.strokeStyle = "rgba(5, 6, 8, 0.42)";
    g.lineWidth = width + 1.5;
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  }

  private shape(kind: Shape, x: number, y: number, r: number, color: string): void {
    this.path(color, (g) => {
      if (kind === "ring" || kind === "dot") g.arc(x, y, kind === "dot" ? 2 : r, 0, Math.PI * 2);
      else if (kind === "diamond") {
        g.moveTo(x, y - r);
        g.lineTo(x + r, y);
        g.lineTo(x, y + r);
        g.lineTo(x - r, y);
        g.closePath();
      } else if (kind === "square") g.rect(x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5);
      else
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          g.moveTo(x + a * r, y + b * r * 0.45);
          g.lineTo(x + a * r, y + b * r);
          g.lineTo(x + a * r * 0.45, y + b * r);
        }
    });
  }

  private mark(p: { x: number; y: number; z: number }, o: MarkOptions): Spot {
    const s = this.at(p);
    const r = o.size ?? 9;
    if (s.seen) {
      this.shape(o.shape ?? "diamond", s.x, s.y, r, o.color);
      const right = s.x > this.w - 180;
      const x = s.x + (right ? -r - 8 : r + 8);
      const align = right ? "right" : "left";
      if (o.label) this.text(o.label, x, s.y - (o.plain ? 0 : 8), o.color, { align, weight: 600 });
      if (!o.plain) this.text(metres(s.far), x, s.y + (o.label ? 9 : 0), o.color, { align, mono: true, size: 11 });
    } else if (o.chase) this.arrow(s, o);
    return s;
  }

  /** Points at something out of sight from an oval inside the page. */
  private arrow(s: Spot, o: MarkOptions): void {
    const cx = this.w / 2;
    const cy = this.h / 2;
    const a = Math.atan2(s.y - cy, s.x - cx);
    const x = cx + Math.cos(a) * Math.min(this.w * 0.36, 460);
    const y = cy + Math.sin(a) * this.h * 0.31;
    const { g } = this;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    this.path(o.color, (c) => {
      c.moveTo(-6, -8);
      c.lineTo(6, 0);
      c.lineTo(-6, 8);
    }, 2);
    g.restore();
    const side = Math.cos(a) > 0 ? "right" : "left";
    if (o.label) this.text(o.label, x - Math.cos(a) * 16, y - Math.sin(a) * 22, o.color, { align: Math.abs(Math.cos(a)) < 0.3 ? "center" : side, weight: 600, size: 13 });
  }

  // ---- Where things are ---------------------------------------------------

  private places(): void {
    const { place, state, crew, ship, sys } = this.game;
    const { planet } = place;
    const outside = crew.outside;
    const id = state.target?.startsWith(`${place.body}/`) ? state.target.split("/")[1] : null;
    const site = id ? planet?.sites.find((s) => s.id === id) : null;
    const from = outside ? crew.pos : ship.pos;
    if (site && planet) {
      const r = planet.radius + planet.height(site.dir) + 6;
      w.set(site.dir.x * r, site.dir.y * r, site.dir.z * r);
      const gap = w.distanceTo(from);
      // Once the ore itself is in view the marker only gets in the way.
      if (gap > (outside ? 60 : 160)) this.mark(w, { color: AMBER, label: site.item ? COMMODITIES[site.item].name : "Wreck", chase: true, size: 10 });
    }
    for (const p of place.ports) {
      const gap = p.core.distanceTo(from);
      if (gap < 20_000 && (!outside || gap > 300)) this.mark(outside ? p.core : p.pos, { color: BLUE, shape: "bracket", label: STATIONS[p.id].name, chase: !outside && !site, size: 12 });
    }
    for (const c of state.caches) if (c.body === place.body) this.mark(c.pos, { color: BLUE, shape: "square", label: "Cache", chase: false });
    for (const h of place.hulks) if (h.pos.distanceTo(from) > 120) this.mark(h.pos, { color: TEXT, shape: "bracket", label: h.name, chase: !place.body, size: 11 });
    if (outside) {
      if (ship.pos.distanceTo(from) > 14) this.mark(ship.pos, { color: BLUE, shape: "bracket", label: state.ship.name, chase: true });
      if (sys.rover.out && crew.mode !== "rover" && sys.rover.pos.distanceTo(from) > 6) this.mark(w.copy(sys.rover.pos).addScaledVector(this.game.up, 1.5), { color: BLUE, shape: "square", label: "Rover", size: 7 });
    }
    for (const d of sys.mining.drops) if (d.pos.distanceTo(from) < (outside ? 60 : 900)) this.mark(d.pos, { color: css(COMMODITIES[d.item].color), shape: "square", size: 5, plain: outside });
  }

  private foes(): void {
    const { sys, crew } = this.game;
    if (sys.scanner.clarity() < 0.3) return;
    const nearest = sys.enemies.list.filter((f) => f.awake).sort((a, b) => a.pos.distanceTo(sys.enemies.target) - b.pos.distanceTo(sys.enemies.target))[0];
    for (const f of sys.enemies.list) {
      const heart = sys.enemies.heart(f);
      const far = heart.distanceTo(this.stage.camera.position);
      if (!f.awake && far > (f.def.realm === "ground" ? 700 : 2500)) continue;
      const locked = f === sys.combat.lock;
      const s = this.mark(heart, { color: f.awake ? RED : css(SIGNAL.hostile, 0.6), shape: "bracket", label: locked || crew.outside || f === nearest ? f.def.name : undefined, chase: f === nearest, size: clamp((f.def.radius / far) * this.h * 0.9, 9, 60), plain: crew.outside });
      if (s.seen && (locked || (crew.outside && f.awake))) this.health(f, s, clamp((f.def.radius / far) * this.h * 0.9, 9, 60));
    }
    const { lock } = sys.combat;
    if (lock && crew.mode === "seat" && this.game.ship.mode === "guns") {
      const p = this.at(sys.combat.lead);
      if (p.seen) {
        this.path(RED, (g) => g.arc(p.x, p.y, 7, 0, Math.PI * 2));
        this.path(RED, (g) => g.arc(p.x, p.y, 1.2, 0, Math.PI * 2));
      }
    }
  }

  private wildlife(): void {
    const { sys, crew, ship, place } = this.game;
    if (!sys.fauna.active) return;
    let aimed: Animal | null = null;
    if (crew.mode === "foot" || (crew.mode === "seat" && !ship.landed && ship.mode === "guns")) {
      const eye = crew.mode === "foot" ? this.game.eye() : { pos: ship.pos, dir: ship.forward };
      const end = eye.pos.clone().addScaledVector(eye.dir, 140);
      const hit = sys.fauna.trace(eye.pos, end);
      if (hit) {
        const at = eye.pos.clone().lerp(end, hit.t);
        const steps = Math.max(1, Math.ceil(eye.pos.distanceTo(at) / 2));
        let clear = true;
        for (let i = 1; i <= steps && clear; i++) {
          if (place.altitude(w.lerpVectors(eye.pos, at, i / steps)) < 0) clear = false;
        }
        if (clear) aimed = hit.animal;
      }
    }
    for (const a of sys.fauna.list) {
      if (!a.visible || a.mood === "dead") continue;
      const attacking = a.mood === "attack";
      if (a !== aimed && !attacking) continue;
      const drops = a.hunt.drops.map((d) => `${d.units} ${COMMODITIES[d.item].name.toLowerCase()}`).join(", ");
      const status = sys.fauna.status(a);
      const label = a === aimed ? `${a.hunt.name} ${Math.ceil(a.hp)}/${a.hunt.hp} · ${status} · ${drops}` : `${a.hunt.name} ${status}`;
      this.mark(sys.fauna.heart(a), { color: attacking ? RED : GREEN, shape: "bracket", label, size: 16, plain: true });
    }
  }

  private health(f: Foe, s: Spot, r: number): void {
    const { g } = this;
    const bar = (y: number, share: number, color: string) => {
      g.fillStyle = "rgba(6, 6, 5, 0.6)";
      g.fillRect(s.x - 26, y, 52, 4);
      g.fillStyle = color;
      g.fillRect(s.x - 26, y, 52 * clamp(share, 0, 1), 4);
    };
    bar(s.y + r + 7, f.hull / f.def.hull, RED);
    if (f.def.shield) bar(s.y + r + 13, f.shield / f.def.shield, BLUE);
  }

  // ---- Flying -------------------------------------------------------------

  private sight(): void {
    const { ship, sys } = this.game;
    const { flight } = sys;
    const nose = this.at(w.copy(ship.pos).addScaledVector(ship.forward, 900));
    if (!nose.seen) return;
    const { x, y } = nose;
    const mining = ship.mode === "mining";
    const color = mining ? GREEN : AMBER;
    if (mining) for (const a of [0.25, 0.75, 1.25, 1.75]) this.path(color, (g) => g.arc(x, y, 17, (a - 0.12) * Math.PI, (a + 0.12) * Math.PI), 2);
    else
      this.path(color, (g) => {
        g.moveTo(x - 22, y);
        g.lineTo(x - 8, y);
        g.moveTo(x + 8, y);
        g.lineTo(x + 22, y);
        g.moveTo(x, y + 8);
        g.lineTo(x, y + 16);
      }, 2);
    this.path(color, (g) => g.arc(x, y, 1, 0, Math.PI * 2));
    const { stick } = flight;
    if (Math.hypot(stick.x, stick.y) > 0.04) {
      this.path(SOFT, (g) => {
        g.moveTo(x, y);
        g.lineTo(x + stick.x * 90, y + stick.y * 90);
      }, 1);
      this.path(TEXT, (g) => g.arc(x + stick.x * 90, y + stick.y * 90, 3.5, 0, Math.PI * 2));
    }
    if (flight.speed > 6) {
      const p = this.at(w.copy(ship.pos).addScaledVector(v.copy(ship.vel).normalize(), 900));
      if (p.seen && Math.hypot(p.x - x, p.y - y) > 12)
        this.path(GREEN, (g) => {
          g.arc(p.x, p.y, 6, 0, Math.PI * 2);
          g.moveTo(p.x - 14, p.y);
          g.lineTo(p.x - 6, p.y);
          g.moveTo(p.x + 6, p.y);
          g.lineTo(p.x + 14, p.y);
          g.moveTo(p.x, p.y - 6);
          g.lineTo(p.x, p.y - 12);
        });
    }
    const off = Math.min(150, this.w * 0.14);
    this.text(String(Math.round(flight.speed)), x - off, y - 6, flight.boosting ? RED : TEXT, { mono: true, size: 19, align: "right" });
    this.text(`of ${Math.round(flight.limit)} m/s`, x - off, y + 14, SOFT, { size: 13, align: "right" });
    const { g } = this;
    g.fillStyle = "rgba(6, 6, 5, 0.5)";
    g.fillRect(x - off + 9, y - 26, 5, 52);
    g.fillStyle = flight.boosting ? RED : AMBER;
    g.fillRect(x - off + 9, y + 26 - 52 * ship.throttle, 5, 52 * ship.throttle);
    if (Number.isFinite(flight.altitude)) {
      const falling = ship.vel.dot(this.game.up) < -40 && flight.altitude < 400;
      this.text(metres(Math.max(0, flight.altitude)), x + off, y - 6, falling ? RED : TEXT, { mono: true, size: 19 });
      this.text(flight.landing ? `slope ${Math.round((Math.atan(flight.slope) * 180) / Math.PI)}°` : "height", x + off, y + 14, flight.landing && flight.slope > 0.2 ? RED : SOFT, { size: 13 });
    }
    const wind = flight.wind.length();
    if (wind > 3) this.text(`wind ${Math.round(wind)} m/s`, x + off, y + 33, SOFT, { size: 13 });
    const state = flight.landing ? "Landing" : mining ? "Mining laser" : null;
    if (state) this.text(state, x, y + 44, color, { align: "center", weight: 600 });
    else if (sys.combat.charge < 98) {
      g.fillStyle = "rgba(6, 6, 5, 0.5)";
      g.fillRect(x - 30, y + 38, 60, 4);
      g.fillStyle = sys.combat.charge < 20 ? RED : AMBER;
      g.fillRect(x - 30, y + 38, 0.6 * sys.combat.charge, 4);
    }
  }

  private vein(): void {
    const { target, progress } = this.game.sys.mining;
    if (!target) return;
    const s = this.at(target.pos);
    if (!s.seen) return;
    const r = clamp((target.r / Math.max(1, s.far)) * this.h * 0.62, 16, 130);
    const c = COMMODITIES[target.item];
    this.path(css(c.color, 0.5), (g) => g.arc(s.x, s.y, r, 0, Math.PI * 2));
    if (progress > 0) this.path(css(c.color), (g) => g.arc(s.x, s.y, r, -Math.PI / 2, -Math.PI / 2 + Math.min(1, progress) * Math.PI * 2), 3.5);
    this.text(c.name, s.x + r * 0.75 + 10, s.y - r * 0.7, TEXT, { weight: 600, size: 15 });
    this.text(`${target.left} of ${target.units}`, s.x + r * 0.75 + 10, s.y - r * 0.7 + 17, css(c.color), { mono: true, size: 11 });
  }

  private plant(): void {
    const { target, progress } = this.game.sys.forage;
    if (!target) return;
    const s = this.at(target.pos);
    if (!s.seen) return;
    const item = target.forage.drops[0]!.item;
    const c = COMMODITIES[item];
    const r = clamp((0.7 / Math.max(1, s.far)) * this.h * 0.62, 14, 90);
    this.path(css(c.color, 0.45), (g) => g.arc(s.x, s.y, r, 0, Math.PI * 2));
    if (progress > 0) this.path(css(c.color), (g) => g.arc(s.x, s.y, r, -Math.PI / 2, -Math.PI / 2 + Math.min(1, progress) * Math.PI * 2), 3.5);
    this.text("Forage", s.x + r * 0.75 + 10, s.y - r * 0.7, TEXT, { weight: 600, size: 15 });
    this.text(c.name, s.x + r * 0.75 + 10, s.y - r * 0.7 + 17, css(c.color), { mono: true, size: 11 });
  }

  // ---- On foot -------------------------------------------------------------

  private crosshair(): void {
    const x = this.w / 2;
    const y = this.h / 2;
    const pulse = this.game.crew.tool === "pulse" && this.game.crew.mode !== "rover";
    this.path(pulse ? RED : TEXT, (g) => {
      if (pulse)
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          g.moveTo(x + a * 5, y + b * 5);
          g.lineTo(x + a * 11, y + b * 11);
        }
      else g.arc(x, y, 3, 0, Math.PI * 2);
    });
  }

  private echoes(): void {
    const { ping, echoes } = this.game.sys.scanner;
    const fade = clamp(1 - (ping - 9) / 4, 0, 1);
    if (fade <= 0) return;
    this.g.globalAlpha = fade;
    for (const e of echoes) {
      const c = COMMODITIES[e.item as keyof typeof COMMODITIES];
      if (e.pos.distanceTo(this.stage.camera.position) < 7) continue;
      // The wave reaches near ore first.
      if (ping * 300 > e.pos.distanceTo(this.game.crew.pos)) this.mark(e.pos, { color: css(c.color), shape: "ring", size: 6, label: c.name });
    }
    this.g.globalAlpha = 1;
  }

  /** On the decks there is only a dot, and a mark on whatever a hand would land on. */
  private walking(): void {
    const { sys, ship } = this.game;
    const x = this.w / 2;
    const y = this.h / 2;
    const { focus } = sys.boarding;
    this.path(css(SIGNAL.text, focus ? 0.9 : 0.5), (g) => g.arc(x, y, 1.6, 0, Math.PI * 2));
    if (focus?.spot) {
      const s = this.at(ship.toWorld(focus.spot.reach, w));
      if (s.seen) this.shape("diamond", s.x, s.y, 7, AMBER);
    }
    // The way to anything broken, so damage control is a run and not a hunt.
    for (const spot of ship.hull.spots) {
      const id = (spot.def.fixes ?? []).find((f) => this.game.state.ship.faults.includes(f));
      if (id && spot !== focus?.spot) this.mark(ship.toWorld(spot.reach, w), { color: RED, shape: "diamond", size: 8, label: spot.def.name, chase: true });
    }
  }
}
