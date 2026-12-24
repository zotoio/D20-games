import { clamp, clamp01, lerp } from "@demos/core";
import { BIOMES, BIOME_IDS } from "../content/biomes.ts";
import type { Settings } from "../content/settings/index.ts";
import { OPENING } from "../content/story/index.ts";
import type { Game } from "../game/game.ts";
import { objective } from "../game/objective.ts";
import { CELL, GRID, HALF, LAVA_LEVEL, SEA_LEVEL, WORLD_SIZE, type World } from "../world/types.ts";
import { fit } from "./dom.ts";

/** Marker colours. Every pair stays apart for the kind of colour vision it is named after. */
const PALETTES: Record<Settings["colours"], { ally: string; foe: string; rival: string }> = {
  standard: { ally: "#3fd0c0", foe: "#ff5a3c", rival: "#f0c35a" },
  redgreen: { ally: "#5ab4ff", foe: "#ff8a1f", rival: "#f7ec6e" },
  blueyellow: { ally: "#4fd98a", foe: "#ff4060", rival: "#f3b6dc" },
  contrast: { ally: "#00ffff", foe: "#ff3b30", rival: "#ffff00" },
};
let { ally: TEAL, foe: RED, rival: GOLD } = PALETTES.standard;
export function paletteFor(id: Settings["colours"]): { ally: string; foe: string; rival: string } {
  ({ ally: TEAL, foe: RED, rival: GOLD } = PALETTES[id]);
  return PALETTES[id];
}
const BONE = "#ece7da";

/** Paints the island from its real heightfield: hillshade, contours, biomes, roads, lava and buildings. */
export function paintIsland(world: World): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d")!;
  const img = g.createImageData(1024, 1024);
  const h = world.height;
  for (let y = 0; y < 1024; y++) {
    for (let x = 0; x < 1024; x++) {
      const i = y * GRID + x;
      const e = h[i]!;
      const o = (y * 1024 + x) * 4;
      let r: number;
      let gg: number;
      let b: number;
      if (e < SEA_LEVEL) {
        const d = clamp01(-e / 26);
        r = lerp(38, 12, d);
        gg = lerp(76, 27, d);
        b = lerp(82, 36, d);
      } else {
        const t = BIOMES[BIOME_IDS[world.biome[i]!]!].map;
        const dx = (h[i + 1]! - e) / CELL;
        const dz = (h[i + GRID]! - e) / CELL;
        const shade = clamp(0.82 + (dx + dz) * 0.62, 0.32, 1.5);
        const lift = 0.8 + clamp01(e / 190) * 0.42;
        [r, gg, b] = [t[0] * shade * lift, t[1] * shade * lift, t[2] * shade * lift];
        if (Math.floor(e / 14) !== Math.floor(h[i + 1]! / 14) || Math.floor(e / 14) !== Math.floor(h[i + GRID]! / 14)) {
          r *= 0.83;
          gg *= 0.83;
          b *= 0.83;
        }
        const lava = world.splatB[i * 4]! / 255;
        const lake = e < LAVA_LEVEL && Math.hypot(x * CELL - HALF - world.volcano.x, y * CELL - HALF - world.volcano.z) < world.volcano.rim;
        const k = lake ? 1 : lava * 0.9;
        r = lerp(r, 255, k);
        gg = lerp(gg, 104, k);
        b = lerp(b, 48, k);
      }
      img.data[o] = r;
      img.data[o + 1] = gg;
      img.data[o + 2] = b;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const s = 1024 / WORLD_SIZE;
  g.setTransform(s, 0, 0, s, 512, 512);
  g.lineJoin = g.lineCap = "round";
  for (const pass of [0, 1]) for (const r of world.roads) {
    g.beginPath();
    r.points.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
    if (r.id.includes("ring")) g.closePath();
    g.lineWidth = r.halfWidth * 2 + (pass ? 0 : 5);
    g.strokeStyle = pass ? (r.paved ? "#c9c5b6" : "#a08f6c") : "rgba(16,20,22,0.6)";
    g.stroke();
  }
  for (const b of world.boxes) {
    if (!b.solid || b.w < 5 || b.d < 5 || b.h < 3) continue;
    g.save();
    g.translate(b.x, b.z);
    g.rotate(-b.yaw);
    g.fillStyle = "rgba(24,29,32,0.85)";
    g.fillRect(-b.w / 2, -b.d / 2, b.w, b.d);
    g.strokeStyle = "rgba(236,231,218,0.28)";
    g.lineWidth = 1.2;
    g.strokeRect(-b.w / 2, -b.d / 2, b.w, b.d);
    g.restore();
  }
  // Tunnels are underground, so they are drawn as a dashed survey line.
  g.setLineDash([7, 7]);
  g.strokeStyle = "rgba(143,245,238,0.55)";
  for (const e of world.caveEdges) {
    const a = world.caveNodes[e.a]!;
    const b = world.caveNodes[e.b]!;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(a.x, a.z);
    g.lineTo(b.x, b.z);
    g.stroke();
  }
  return c;
}

type G2 = CanvasRenderingContext2D;

function arrow(g: G2, x: number, y: number, yaw: number, size: number, color: string): void {
  g.save();
  g.translate(x, y);
  g.rotate(-yaw);
  g.beginPath();
  g.moveTo(0, -size);
  g.lineTo(size * 0.68, size * 0.8);
  g.lineTo(0, size * 0.36);
  g.lineTo(-size * 0.68, size * 0.8);
  g.closePath();
  g.fillStyle = color;
  g.strokeStyle = "rgba(10,14,15,0.9)";
  g.lineWidth = 1.5;
  g.fill();
  g.stroke();
  g.restore();
}

function dot(g: G2, x: number, y: number, r: number, color: string): void {
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fillStyle = color;
  g.strokeStyle = "rgba(10,14,15,0.85)";
  g.lineWidth = 1.4;
  g.fill();
  g.stroke();
}

function diamond(g: G2, x: number, y: number, r: number, color: string, hollow = false): void {
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r, y);
  g.closePath();
  g.lineWidth = hollow ? 2 : 1.4;
  g.strokeStyle = hollow ? color : "rgba(10,14,15,0.85)";
  g.fillStyle = hollow ? "rgba(10,14,15,0.6)" : color;
  g.fill();
  g.stroke();
}

function vehicleIcon(g: G2, x: number, y: number, color: string): void {
  g.fillStyle = color;
  g.strokeStyle = "rgba(10,14,15,0.85)";
  g.lineWidth = 1.4;
  g.beginPath();
  g.roundRect(x - 3.5, y - 5, 7, 10, 2);
  g.fill();
  g.stroke();
}

/** Icons shared by the minimap and the tactical map. `at` maps world metres to pixels. */
function plot(g: G2, game: Game, at: (x: number, z: number) => [number, number], turn: number, full: boolean, inView: (x: number, y: number) => boolean): void {
  const show = game.settings;
  if (show.minimapCreatures || full) for (const c of game.sys.fauna.wildlife.list) {
    if (!c.alive || Math.hypot(c.x - game.player.x, c.z - game.player.z) > 100) continue;
    const [x, y] = at(c.x, c.z);
    if (inView(x, y)) dot(g, x, y, 2, c.prey === (game.player as unknown) ? RED : "#c9b48c");
  }
  for (const v of game.sys.garage.vehicles) {
    if (!v.alive || v === game.sys.garage.riding) continue;
    const [x, y] = at(v.x, v.z);
    if (inView(x, y)) vehicleIcon(g, x, y, v.driver ? (v.driver.team === "resistance" ? TEAL : GOLD) : BONE);
  }
  for (const n of game.sys.scenery.npcs) {
    const [x, y] = at(n.x, n.z);
    const known = Math.hypot(n.x - game.player.x, n.z - game.player.z) < 130 || [...game.story.flags].some((f) => f.startsWith(n.id)) || n.def.mapped === true || (typeof n.def.mapped === "string" && game.story.flags.has(n.def.mapped));
    if (!known || !inView(x, y)) continue;
    dot(g, x, y, 4, TEAL);
    if (full) label(g, n.def.name, x, y + 16, TEAL);
  }
  const p = game.player;
  // Machines only show when they are close or have already noticed you.
  const foes = [...game.sys.machines.list, ...(game.net ? [...game.net.mirrors.values()].map((m) => m.unit) : []), ...game.sys.skirmish.bots];
  for (const e of foes) {
    if (!e.alive || (!full && !show.minimapFoes && e.team !== game.player.team)) continue;
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d > 100 || (e.kind === "enemy" && e.state === "patrol" && d > 45)) continue;
    const [x, y] = at(e.x, e.z);
    if (inView(x, y)) dot(g, x, y, e.kind === "enemy" && e.h > 3 ? 4.5 : 3, e.team === "aegis" ? RED : e.team === "corsair" ? GOLD : TEAL);
  }
  if (game.net) for (const r of game.net.remotes.values()) {
    if (!r.alive) continue;
    const [x, y] = at(r.x, r.z);
    if (!inView(x, y)) continue;
    arrow(g, x, y, r.yaw - turn, 7, r.team === "corsair" ? GOLD : TEAL);
    if (full) label(g, r.name, x, y + 18, BONE);
  }
}

function label(g: G2, text: string, x: number, y: number, color: string): void {
  g.font = "600 13px 'Barlow Condensed', sans-serif";
  g.textAlign = "center";
  g.lineWidth = 3;
  g.strokeStyle = "rgba(10,14,15,0.85)";
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

export function drawMinimap(c: HTMLCanvasElement, base: HTMLCanvasElement, game: Game): void {
  const g = fit(c);
  const s = c.clientWidth;
  const p = game.player;
  const span = (game.sys.garage.riding ? 300 : game.stage.under > 0.4 ? 130 : 190) / game.settings.minimapZoom;
  const k = s / span;
  const yaw = game.settings.minimapTurns ? p.yaw : 0;
  g.clearRect(0, 0, s, s);
  g.save();
  g.beginPath();
  g.arc(s / 2, s / 2, s / 2 - 1, 0, 7);
  g.clip();
  g.fillStyle = "#0c1b24";
  g.fillRect(0, 0, s, s);
  g.save();
  g.translate(s / 2, s / 2);
  g.rotate(yaw);
  g.scale(k * 2, k * 2);
  g.globalAlpha = game.stage.under > 0.4 ? 0.35 : 0.92;
  g.drawImage(base, -(p.x + HALF) / 2, -(p.z + HALF) / 2);
  g.restore();
  g.globalAlpha = 1;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const at = (x: number, z: number): [number, number] => {
    const dx = (x - p.x) * k;
    const dz = (z - p.z) * k;
    return [s / 2 + dx * cos - dz * sin, s / 2 + dx * sin + dz * cos];
  };
  const R = s / 2 - 8;
  plot(g, game, at, yaw, false, (x, y) => Math.hypot(x - s / 2, y - s / 2) < s / 2);
  for (const m of objective(game).marks) {
    let [x, y] = at(m.x, m.z);
    const d = Math.hypot(x - s / 2, y - s / 2);
    if (d > R) {
      x = s / 2 + ((x - s / 2) / d) * R;
      y = s / 2 + ((y - s / 2) / d) * R;
    }
    diamond(g, x, y, m.main ? 6 : 4.5, m.label === "Waypoint" ? GOLD : m.main ? BONE : TEAL, !m.main && m.label !== "Waypoint");
  }
  arrow(g, s / 2, s / 2, p.yaw - yaw, 8, "#ffffff");
  g.restore();
  const [nx, ny] = [s / 2 + sin * (s / 2 - 9), s / 2 - cos * (s / 2 - 9)];
  label(g, "N", nx, ny + 4, BONE);
}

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
      const [x, y] = at(r.site.x, r.site.z);
      diamond(g, x, y, 8, r.severed ? TEAL : RED, r.severed);
      label(g, r.severed ? `${r.def.name}: severed` : r.def.name, x, y + 23, r.severed ? TEAL : RED);
    }
    const wp = game.story.waypoint;
    const p = game.player;
    const [px, py] = at(p.x, p.z);
    if (wp) {
      const [x, y] = at(wp.x, wp.z);
      g.setLineDash([5, 6]);
      g.strokeStyle = GOLD;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(x, y);
      g.stroke();
      g.setLineDash([]);
      diamond(g, x, y, 8, GOLD);
      label(g, `${Math.round(Math.hypot(wp.x - p.x, wp.z - p.z))} m`, x, y - 13, GOLD);
    }
    arrow(g, px, py, p.yaw, 11, "#ffffff");
  }
}
