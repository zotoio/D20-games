import { BODIES, BODY_IDS, type BodyId } from "../content/bodies.ts";
import { COMMODITIES } from "../content/commodities.ts";
import { css, SIGNAL } from "../content/palette.ts";
import type { Game } from "../game/game.ts";
import { DIM, FAINT, MONO, ON, SANS, TEXT } from "../view/screens/pen.ts";
import { onPath, type Journey } from "../world/orbits.ts";
import { heatmap, MAP_H, MAP_W } from "../world/scan.ts";
import type { Site } from "../world/sites.ts";
import type { V3 } from "../world/vec.ts";
import { fit } from "./dom.ts";

const FAR = 700;

/** The system seen from above. Distances are drawn as square roots, so the inner worlds do not pile up. */
export class SystemChart {
  readonly canvas: HTMLCanvasElement;
  private readonly spots = new Map<BodyId, [number, number]>();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  draw(game: Game, chosen: BodyId | null, journey: Journey | null, now: V3 | null): void {
    const g = fit(this.canvas);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) / 2 - 22;
    const { state, orbits } = game;
    const at = (v: V3): [number, number] => {
      const r = Math.hypot(v.x, v.z) / 1e9;
      const k = (Math.sqrt(r / FAR) * R) / Math.max(r, 1e-6) / 1e9;
      return [cx + v.x * k, cy + v.z * k];
    };
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, 34);
    glow.addColorStop(0, css(0xffe2b0));
    glow.addColorStop(0.25, css(0xffb050, 0.8));
    glow.addColorStop(1, css(0xffb050, 0));
    g.fillStyle = glow;
    g.fillRect(cx - 34, cy - 34, 68, 68);
    g.textBaseline = "middle";
    this.spots.clear();
    for (const id of BODY_IDS) {
      const b = BODIES[id];
      if (b.parent) continue;
      g.strokeStyle = b.kind === "belt" ? css(b.tint, 0.22) : FAINT;
      g.lineWidth = b.kind === "belt" ? 9 : 1;
      g.beginPath();
      g.arc(cx, cy, Math.sqrt(b.orbit / FAR) * R, 0, Math.PI * 2);
      g.stroke();
    }
    if (journey) {
      const path = Array.from({ length: 49 }, (_, i) => at(onPath(journey.p0, journey.p1, journey.bend, i / 48)));
      g.strokeStyle = ON;
      g.lineWidth = 2;
      g.setLineDash([7, 5]);
      g.beginPath();
      path.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
      g.setLineDash([]);
      const [ex, ey] = path.at(-1)!;
      g.strokeStyle = css(SIGNAL.friendly);
      g.beginPath();
      g.arc(ex, ey, 9, 0, Math.PI * 2);
      g.stroke();
    }
    for (const id of BODY_IDS) {
      const b = BODIES[id];
      let [x, y] = at(orbits.at(id, state.time));
      // Moons are drawn clear of their planet, on the side they are really on.
      if (b.parent) {
        const [px, py] = at(orbits.at(b.parent, state.time));
        const a = Math.atan2(y - py, x - px);
        const d = BODIES[b.parent].kind === "giant" ? 24 : 18;
        x = px + Math.cos(a) * d;
        y = py + Math.sin(a) * d;
      }
      const r = b.kind === "giant" ? 11 : b.kind === "moon" ? 4 : b.kind === "belt" ? 4 : 6.5;
      g.fillStyle = css(b.tint);
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      if (b.biome === null) continue;
      this.spots.set(id, [x, y]);
      const mine = id === state.body && !state.voyage;
      if (id === chosen || mine) {
        g.strokeStyle = mine ? TEXT : ON;
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(x, y, r + 5, 0, Math.PI * 2);
        g.stroke();
      }
      g.font = `${id === chosen ? 600 : 500} 14px ${SANS}`;
      g.fillStyle = id === chosen ? ON : mine ? TEXT : css(SIGNAL.text, 0.72);
      const left = x > w - 90;
      g.textAlign = left ? "right" : "left";
      const below = b.parent ? 12 : 0;
      g.fillText(b.name, x + (left ? -r - 9 : r + 9), y + below);
      if (state.caches.some((c) => c.body === id)) {
        g.fillStyle = css(SIGNAL.friendly);
        g.fillRect(x - 3, y - r - 12, 6, 6);
      }
    }
    if (now) {
      const [x, y] = at(now);
      g.fillStyle = TEXT;
      g.beginPath();
      g.arc(x, y, 4, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = TEXT;
      g.beginPath();
      g.arc(x, y, 9, 0, Math.PI * 2);
      g.stroke();
    }
  }

  /** The body nearest a click, if one is close. */
  pick(e: MouseEvent): BodyId | null {
    let best: BodyId | null = null;
    let least = 26;
    for (const [id, [x, y]] of this.spots) {
      const d = Math.hypot(e.offsetX - x, e.offsetY - y);
      if (d < least) {
        least = d;
        best = id;
      }
    }
    return best;
  }
}

/** A world unrolled, with what the scanner knows painted on it. */
export class SurfaceChart {
  readonly canvas: HTMLCanvasElement;
  private heat: HTMLCanvasElement | null = null;
  private readonly spots: { site: Site; x: number; y: number }[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  draw(game: Game, chosen: Site | null): void {
    const g = fit(this.canvas);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const planet = game.place.planet!;
    const { known } = game.sys.scanner;
    this.heat ??= paintHeat(heatmap(planet, known));
    g.save();
    g.translate(0, h);
    g.scale(1, -1);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.heat, 0, 0, w, h);
    g.restore();
    g.strokeStyle = css(SIGNAL.instrument, 0.13);
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 1; i < 12; i++) {
      g.moveTo((w * i) / 12, 0);
      g.lineTo((w * i) / 12, h);
    }
    for (let i = 1; i < 6; i++) {
      g.moveTo(0, (h * i) / 6);
      g.lineTo(w, (h * i) / 6);
    }
    g.stroke();
    const at = (d: V3): [number, number] => [(Math.atan2(d.z, d.x) / (Math.PI * 2) + 0.5) * w, (0.5 - Math.asin(Math.max(-1, Math.min(1, d.y))) / Math.PI) * h];
    // Night, so a landing in the dark is a choice.
    const s = game.place.sun(game.state.time);
    g.fillStyle = "rgba(0, 0, 0, 0.42)";
    for (let x = 0; x < w; x += 6) {
      for (let y = 0; y < h; y += 6) {
        const lon = (x / w - 0.5) * Math.PI * 2;
        const lat = (0.5 - y / h) * Math.PI;
        if (Math.cos(lat) * Math.cos(lon) * s.x + Math.sin(lat) * s.y + Math.cos(lat) * Math.sin(lon) * s.z < 0) g.fillRect(x, y, 6, 6);
      }
    }
    this.spots.length = 0;
    for (const site of known) {
      const [x, y] = at(site.dir);
      if (site.kind === "hazard") {
        g.strokeStyle = css(SIGNAL.hazard, 0.85);
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(x, y - 5);
        g.lineTo(x + 5, y + 4);
        g.lineTo(x - 5, y + 4);
        g.closePath();
        g.stroke();
        continue;
      }
      if (site.kind === "flat") {
        g.fillStyle = css(SIGNAL.friendly, 0.85);
        g.fillRect(x - 6, y - 1, 12, 2.5);
        continue;
      }
      this.spots.push({ site, x, y });
      g.fillStyle = site.item ? css(COMMODITIES[site.item].color) : TEXT;
      if (site.kind === "wreck") g.fillRect(x - 3.5, y - 3.5, 7, 7);
      else {
        g.beginPath();
        g.arc(x, y, 3 + site.richness * 4, 0, Math.PI * 2);
        g.fill();
      }
      if (site.guards.length) {
        g.strokeStyle = css(SIGNAL.hostile);
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(x, y, 9, 0, Math.PI * 2);
        g.stroke();
      }
    }
    if (chosen) {
      const [x, y] = at(chosen.dir);
      g.strokeStyle = ON;
      g.lineWidth = 2;
      g.strokeRect(x - 11, y - 11, 22, 22);
    }
    const p = (game.crew.outside ? game.crew.pos : game.ship.pos).clone().normalize();
    const [x, y] = at(p);
    g.strokeStyle = TEXT;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x - 9, y);
    g.lineTo(x + 9, y);
    g.moveTo(x, y - 9);
    g.lineTo(x, y + 9);
    g.stroke();
    g.font = `500 11px ${MONO}`;
    g.fillStyle = DIM;
    g.textAlign = "left";
    g.fillText("You", x + 11, y - 6);
  }

  pick(e: MouseEvent): Site | null {
    const near = this.spots.map((s) => ({ s, d: Math.hypot(e.offsetX - s.x, e.offsetY - s.y) })).sort((a, b) => a.d - b.d)[0];
    return near && near.d < 18 ? near.s.site : null;
  }
}

function paintHeat(map: Uint8Array): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = MAP_W;
  c.height = MAP_H;
  const g = c.getContext("2d")!;
  const img = g.createImageData(MAP_W, MAP_H);
  for (let i = 0; i < map.length; i += 4) {
    const ore = map[i]! / 255;
    const bad = map[i + 1]! / 255;
    const flat = map[i + 2]! / 255;
    img.data[i] = 16 + ore * 70 + bad * 90 + flat * 14;
    img.data[i + 1] = 15 + ore * 110 + bad * 40 + flat * 26;
    img.data[i + 2] = 13 + ore * 20 + bad * 150 + flat * 38;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
