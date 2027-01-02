import { clamp } from "@demos/core";
import { OPENING } from "../../content/story/index.ts";
import type { Game } from "../../game/game.ts";
import { HALF, WORLD_SIZE } from "../../world/types.ts";
import { fit } from "../dom.ts";
import { arrow, diamond, label, plot } from "./icons.ts";
import { BONE, ink } from "./ink.ts";

/** Pan, zoom and click handling for the full-screen map. */
export class TacticalMap {
  zoom = 1;
  cx = 0;
  cz = 0;
  hover: { x: number; z: number } | null = null;
  private drag: { x: number; y: number; moved: boolean } | null = null;
  private readonly canvas: HTMLCanvasElement;
  private readonly base: HTMLCanvasElement;
  private readonly game: Game;
  private readonly onMark: () => void;

  constructor(canvas: HTMLCanvasElement, base: HTMLCanvasElement, game: Game, onMark: () => void) {
    this.canvas = canvas;
    this.base = base;
    this.game = game;
    this.onMark = onMark;
    canvas.addEventListener("pointerdown", (e) => {
      this.drag = { x: e.clientX, y: e.clientY, moved: false };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      const [x, z] = this.toWorld(e.offsetX, e.offsetY);
      this.hover = { x, z };
      if (this.drag) {
        const dx = e.clientX - this.drag.x;
        const dy = e.clientY - this.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) this.drag.moved = true;
        if (this.drag.moved) {
          this.cx -= dx / this.scale;
          this.cz -= dy / this.scale;
          this.drag.x = e.clientX;
          this.drag.y = e.clientY;
          this.bound();
        }
      }
      this.draw();
    });
    canvas.addEventListener("pointerup", (e) => {
      const d = this.drag;
      this.drag = null;
      if (!d || d.moved) return;
      const [x, z] = this.toWorld(e.offsetX, e.offsetY);
      const w = game.story.waypoint;
      if (e.button === 2 || (w && Math.hypot(w.x - x, w.z - z) * this.scale < 16)) game.story.waypoint = null;
      else game.story.waypoint = { x: clamp(x, -HALF, HALF), z: clamp(z, -HALF, HALF) };
      this.onMark();
      this.draw();
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const [bx, bz] = this.toWorld(e.offsetX, e.offsetY);
        this.zoom = clamp(this.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 1, 7);
        const [ax, az] = this.toWorld(e.offsetX, e.offsetY);
        this.cx += bx - ax;
        this.cz += bz - az;
        this.bound();
        this.draw();
      },
      { passive: false },
    );
  }

  private get scale(): number {
    return (Math.min(this.canvas.clientWidth, this.canvas.clientHeight) / (WORLD_SIZE * 0.92)) * this.zoom;
  }

  private bound(): void {
    const m = HALF * (1 - 0.55 / this.zoom);
    this.cx = clamp(this.cx, -m, m);
    this.cz = clamp(this.cz, -m, m);
  }

  private toWorld(px: number, py: number): [number, number] {
    return [this.cx + (px - this.canvas.clientWidth / 2) / this.scale, this.cz + (py - this.canvas.clientHeight / 2) / this.scale];
  }

  draw(): void {
    const c = this.canvas;
    if (!c.clientWidth) return;
    const g = fit(c);
    const w = c.clientWidth;
    const h = c.clientHeight;
    const s = this.scale;
    const game = this.game;
    g.fillStyle = "#0c1b24";
    g.fillRect(0, 0, w, h);
    const at = (x: number, z: number): [number, number] => [w / 2 + (x - this.cx) * s, h / 2 + (z - this.cz) * s];
    const [x0, y0] = at(-HALF, -HALF);
    g.imageSmoothingQuality = "high";
    g.drawImage(this.base, x0, y0, WORLD_SIZE * s, WORLD_SIZE * s);
    g.strokeStyle = "rgba(236,231,218,0.07)";
    g.lineWidth = 1;
    g.font = "500 11px 'IBM Plex Mono', monospace";
    g.textAlign = "left";
    for (let i = -4; i <= 4; i++) {
      const [x, y] = at(i * 256, i * 256);
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
      g.fillStyle = "rgba(236,231,218,0.4)";
      if (i < 4) {
        g.fillText("ABCDEFGH"[i + 4]!, x + 6, 16);
        g.fillText(String(i + 5), 8, y + 18);
      }
    }
    for (const l of game.stage.world.landmarks) {
      const [x, y] = at(l.x, l.z);
      if (game.story.landmarks.has(l.id)) {
        g.strokeStyle = "rgba(236,231,218,0.8)";
        g.lineWidth = 1.5;
        g.strokeRect(x - 4, y - 4, 8, 8);
        label(g, l.name, x, y - 10, BONE);
      } else label(g, "?", x, y + 4, "rgba(236,231,218,0.5)");
    }
    plot(g, game, at, 0, true, (x, y) => x > -20 && y > -20 && x < w + 20 && y < h + 20);
    for (const r of game.sys.scenery.relays) {
      if (!game.story.flags.has(OPENING.flag) && game.story.relays.size === 0 && !r.severed) continue;
      if (game.story.flags.has(OPENING.flag) && !r.severed && r.id !== "city" && !game.story.relays.has("city") && r.def.role === "outer") continue;
      const [x, y] = at(r.site.x, r.site.z);
      diamond(g, x, y, 8, r.severed ? ink.ally : ink.foe, r.severed);
      label(g, r.severed ? `${r.def.name}: severed` : r.def.name, x, y + 23, r.severed ? ink.ally : ink.foe);
    }
    const wp = game.story.waypoint;
    const p = game.player;
    const [px, py] = at(p.x, p.z);
    if (wp) {
      const [x, y] = at(wp.x, wp.z);
      g.setLineDash([5, 6]);
      g.strokeStyle = ink.rival;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(x, y);
      g.stroke();
      g.setLineDash([]);
      diamond(g, x, y, 8, ink.rival);
      label(g, `${Math.round(Math.hypot(wp.x - p.x, wp.z - p.z))} m`, x, y - 13, ink.rival);
    }
    arrow(g, px, py, p.yaw, 11, "#ffffff");
  }
}
