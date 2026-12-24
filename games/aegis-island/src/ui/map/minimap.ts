import type { Game } from "../../game/game.ts";
import { objective } from "../../game/objective.ts";
import { HALF } from "../../world/types.ts";
import { fit } from "../dom.ts";
import { arrow, diamond, label, plot } from "./icons.ts";
import { BONE, ink } from "./ink.ts";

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
    diamond(g, x, y, m.main ? 6 : 4.5, m.label === "Waypoint" ? ink.rival : m.main ? BONE : ink.ally, !m.main && m.label !== "Waypoint");
  }
  arrow(g, s / 2, s / 2, p.yaw - yaw, 8, "#ffffff");
  g.restore();
  const [nx, ny] = [s / 2 + sin * (s / 2 - 9), s / 2 - cos * (s / 2 - 9)];
  label(g, "N", nx, ny + 4, BONE);
}
