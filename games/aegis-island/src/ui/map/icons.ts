import type { Game } from "../../game/game.ts";
import { BONE, ink } from "./ink.ts";

type G2 = CanvasRenderingContext2D;

export function arrow(g: G2, x: number, y: number, yaw: number, size: number, color: string): void {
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

export function dot(g: G2, x: number, y: number, r: number, color: string): void {
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fillStyle = color;
  g.strokeStyle = "rgba(10,14,15,0.85)";
  g.lineWidth = 1.4;
  g.fill();
  g.stroke();
}

export function diamond(g: G2, x: number, y: number, r: number, color: string, hollow = false): void {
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

export function vehicleIcon(g: G2, x: number, y: number, color: string): void {
  g.fillStyle = color;
  g.strokeStyle = "rgba(10,14,15,0.85)";
  g.lineWidth = 1.4;
  g.beginPath();
  g.roundRect(x - 3.5, y - 5, 7, 10, 2);
  g.fill();
  g.stroke();
}

/** Icons shared by the minimap and the tactical map. `at` maps world metres to pixels. */
export function plot(g: G2, game: Game, at: (x: number, z: number) => [number, number], turn: number, full: boolean, inView: (x: number, y: number) => boolean): void {
  const show = game.settings;
  if (show.minimapCreatures || full) for (const c of game.sys.fauna.wildlife.list) {
    if (!c.alive || Math.hypot(c.x - game.player.x, c.z - game.player.z) > 100) continue;
    const [x, y] = at(c.x, c.z);
    if (inView(x, y)) dot(g, x, y, 2, c.prey === (game.player as unknown) ? ink.foe : "#c9b48c");
  }
  for (const v of game.sys.garage.vehicles) {
    if (!v.alive || v === game.sys.garage.riding) continue;
    const [x, y] = at(v.x, v.z);
    if (inView(x, y)) vehicleIcon(g, x, y, v.driver ? (v.driver.betrayed ? ink.foe : v.driver.team === "resistance" ? ink.ally : ink.rival) : BONE);
  }
  for (const n of game.sys.scenery.npcs) {
    const [x, y] = at(n.x, n.z);
    const known = Math.hypot(n.x - game.player.x, n.z - game.player.z) < 130 || [...game.story.flags].some((f) => f.startsWith(n.id)) || n.def.mapped === true || (typeof n.def.mapped === "string" && game.story.flags.has(n.def.mapped));
    if (!known || !inView(x, y)) continue;
    dot(g, x, y, 4, ink.ally);
    if (full) label(g, n.def.name, x, y + 16, ink.ally);
  }
  const p = game.player;
  // Machines only show when they are close or have already noticed you.
  const foes = [...game.sys.machines.list, ...(game.net ? [...game.net.mirrors.values()].map((m) => m.unit) : []), ...game.sys.skirmish.bots];
  for (const e of foes) {
    const marked = e as { betrayed?: boolean };
    if (!e.alive || (!full && !show.minimapFoes && e.team !== game.player.team && !marked.betrayed)) continue;
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d > 100 || (e.kind === "enemy" && e.state === "patrol" && d > 45)) continue;
    const [x, y] = at(e.x, e.z);
    if (inView(x, y)) {
      const betrayed = !!marked.betrayed;
      dot(g, x, y, e.kind === "enemy" && e.h > 3 ? 4.5 : 3, betrayed || e.team === "aegis" ? ink.foe : e.team === "corsair" ? ink.rival : ink.ally);
      if (full && betrayed) label(g, "Betrayed", x, y + 16, ink.foe);
    }
  }
  if (game.net) for (const r of game.net.remotes.values()) {
    if (!r.alive) continue;
    const [x, y] = at(r.x, r.z);
    if (!inView(x, y)) continue;
    arrow(g, x, y, r.yaw - turn, 7, r.team === "corsair" ? ink.rival : ink.ally);
    if (full) label(g, r.name, x, y + 18, BONE);
  }
}

export function label(g: G2, text: string, x: number, y: number, color: string): void {
  g.font = "600 13px 'Barlow Condensed', sans-serif";
  g.textAlign = "center";
  g.lineWidth = 3;
  g.strokeStyle = "rgba(10,14,15,0.85)";
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
}
