import type { Craft } from "../game/craft.ts";
import type { Track } from "../world/track.ts";
import { fit } from "./dom.ts";

/** The road from above, with everyone on it. */
export class Minimap {
  readonly canvas = document.createElement("canvas");
  private readonly track: Track;
  private readonly box: { x: number; z: number; size: number };

  constructor(track: Track) {
    this.track = track;
    this.canvas.className = "minimap";
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label", "Map of the road");
    const [xs, zs] = [track.points.map((p) => p[0]), track.points.map((p) => p[2])];
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    this.box = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, size: Math.max(x1 - x0, z1 - z0) };
  }

  draw(crafts: readonly Craft[], line: string): void {
    const { canvas, track, box } = this;
    const g = fit(canvas);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const k = (Math.min(w, h) - 18) / box.size;
    const at = (p: readonly number[]): [number, number] => [w / 2 + (p[0]! - box.x) * k, h / 2 + (p[2]! - box.z) * k];
    g.lineJoin = g.lineCap = "round";
    const trace = (from: number, to: number, x: number, colour: string, width: number) => {
      g.beginPath();
      for (let s = from; s <= to; s += 14) g.lineTo(...at(track.place(s, x).p));
      g.strokeStyle = colour;
      g.lineWidth = width;
      g.stroke();
    };
    const { split } = track;
    trace(0, track.length + 14, 0, "#0d0a14d0", 7);
    if (split) trace(split.a, split.b, track.branchX, line, 1.2);
    trace(0, track.length + 14, 0, line, 2.6);
    const [x, y] = at(track.place(0, 0).p);
    g.fillStyle = "#f4ecd8";
    g.fillRect(x - 1.5, y - 5, 3, 10);
    for (const c of [...crafts].reverse()) {
      if (c.fate?.kind === "swallowed" || c.fate?.kind === "wrecked") continue;
      g.beginPath();
      g.arc(...at(track.place(c.s, c.pose.x).p), c.player ? 5 : c.wrath ? 4.5 : 3, 0, 7);
      g.fillStyle = c.player ? "#ffffff" : c.wrath ? "#ff331f" : `#${c.paint.glow.toString(16).padStart(6, "0")}`;
      g.strokeStyle = "#0d0a14";
      g.lineWidth = 2;
      g.stroke();
      g.fill();
    }
  }
}
