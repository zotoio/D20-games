import { SeededRng } from "@demos/core";
import type { Action } from "../../content/keys.ts";
import { el, fit } from "../dom.ts";
import type { View } from "./view.ts";

const RINGS = 3;

/** Relay breach: stop the sweep inside the gap on each ring. Three misses trip the lockout. */
export class HackPanel implements View {
  readonly backdrop = "";
  readonly live = true;
  readonly hud = "keep";
  /** True once the player has been moved out of reach of the panel. */
  readonly abandoned: () => boolean;
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly note: HTMLElement;
  private readonly gaps: { at: number; width: number; speed: number }[];
  private ring = 0;
  private strikes = 0;
  private angle = 0;
  private flash = 0;
  private good = false;
  private over = false;
  private readonly tries: number;
  private lastTick = 0;
  private readonly finish: (ok: boolean) => void;
  private readonly sound: (name: string) => void;

  constructor(title: string, level: number, o: { speed: number; tries: number; keys: readonly [press: string, leave: string]; abandoned: () => boolean }, sound: (name: string) => void, finish: (ok: boolean) => void) {
    this.finish = finish;
    this.abandoned = o.abandoned;
    this.tries = o.tries;
    this.sound = sound;
    const rng = new SeededRng(Math.floor(Math.random() * 1e9));
    this.gaps = Array.from({ length: RINGS }, (_, i) => ({ at: rng.range(0, Math.PI * 2), width: 0.62 - i * 0.08 - level * 0.05, speed: (i % 2 ? -1 : 1) * (2 + i * 0.55 + level * 0.3) * o.speed }));
    this.canvas = el("canvas", { class: "hack-ring", on: { pointerdown: () => this.press() } });
    this.note = el("p", { class: "hack-note" }, "Stop the sweep inside the gap. Three rings.");
    this.root = el("div", { class: "panel hack" }, el("h2", {}, title), this.canvas, this.note, el("div", { class: "keys" }, el("span", { class: "key" }, o.keys[0]), "or click to set", el("span", { class: "key" }, o.keys[1]), "to back out"));
  }

  key(a: Action): boolean {
    const used = a === "jump" || a === "interact";
    if (used) this.press();
    return used;
  }

  private press(): void {
    if (this.over) return;
    const g = this.gaps[this.ring]!;
    const off = Math.abs(Math.atan2(Math.sin(this.angle - g.at), Math.cos(this.angle - g.at)));
    this.good = off < g.width / 2 + 0.03;
    this.flash = 0.25;
    if (this.good) {
      this.sound("hack-good");
      this.ring++;
      this.angle = Math.random() * 6;
      this.note.textContent = this.ring < RINGS ? `Ring ${this.ring} of ${RINGS} open.` : "Relay open.";
      if (this.ring >= RINGS) this.end(true);
    } else {
      this.sound("hack-bad");
      this.strikes++;
      this.note.textContent = this.strikes < this.tries ? `Missed. ${this.tries - this.strikes} ${this.tries - this.strikes === 1 ? "try" : "tries"} left.` : "Lockout.";
      if (this.strikes >= this.tries) this.end(false);
    }
  }

  private end(ok: boolean): void {
    this.over = true;
    setTimeout(() => this.finish(ok), 420);
  }

  /** Lands every ring. Used by the automated playtest only. */
  solve(): void {
    while (!this.over) {
      this.angle = this.gaps[this.ring]!.at;
      this.press();
    }
  }

  frame(dt: number): void {
    const cur = this.gaps[this.ring];
    if (cur && !this.over) {
      this.angle += cur.speed * dt;
      const tick = Math.floor(this.angle / 0.6);
      if (tick !== this.lastTick) this.sound("hack-tick");
      this.lastTick = tick;
    }
    this.flash = Math.max(0, this.flash - dt);
    const g = fit(this.canvas);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    g.clearRect(0, 0, w, h);
    const [cx, cy] = [w / 2, h / 2];
    const R = Math.min(w, h) / 2 - 12;
    g.lineCap = "butt";
    for (let i = 0; i < RINGS; i++) {
      const gap = this.gaps[i]!;
      const r = R - i * (R * 0.25);
      const open = i < this.ring;
      g.lineWidth = i === this.ring ? 15 : 9;
      g.strokeStyle = open ? "rgba(63,208,192,0.85)" : i === this.ring ? "rgba(255,90,60,0.9)" : "rgba(255,90,60,0.32)";
      g.beginPath();
      g.arc(cx, cy, r, gap.at + gap.width / 2, gap.at - gap.width / 2 + Math.PI * 2);
      g.stroke();
      if (i === this.ring) {
        g.strokeStyle = "rgba(236,231,218,0.35)";
        g.lineWidth = 2;
        g.beginPath();
        g.arc(cx, cy, r + 9, gap.at - gap.width / 2, gap.at + gap.width / 2);
        g.stroke();
        const [c, s] = [Math.cos(this.angle), Math.sin(this.angle)];
        g.strokeStyle = "#ffffff";
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(cx + c * (r - 13), cy + s * (r - 13));
        g.lineTo(cx + c * (r + 13), cy + s * (r + 13));
        g.stroke();
      }
    }
    g.fillStyle = this.flash > 0 ? (this.good ? "#3fd0c0" : "#ff5a3c") : "#ece7da";
    g.font = "600 22px 'IBM Plex Mono', monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(`${this.ring}/${RINGS}`, cx, cy);
    for (let i = 0; i < this.tries; i++) {
      g.fillStyle = i < this.strikes ? "#ff5a3c" : "rgba(236,231,218,0.25)";
      g.fillRect(cx - (this.tries * 15 - 5) / 2 + i * 15, cy + 18, 10, 3);
    }
  }
}
