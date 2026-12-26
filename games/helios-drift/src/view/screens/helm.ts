import { Vector3 } from "three";
import { COMMODITIES } from "../../content/commodities.ts";
import { ENEMIES } from "../../content/enemies.ts";
import { SUBSYSTEMS, SUBSYSTEM_IDS } from "../../content/faults.ts";
import { css, SIGNAL } from "../../content/palette.ts";
import type { Game } from "../../game/game.ts";
import { shipStats } from "../../game/stats.ts";
import { metres } from "./format.ts";
import { DIM, FAINT, ON, TEXT, type Pen } from "./pen.ts";

const RED = css(SIGNAL.hostile);
const BLUE = css(SIGNAL.friendly);
const v = new Vector3();

export function flight(p: Pen, game: Game): void {
  const { ship, sys, state } = game;
  const f = sys.flight;
  const mode = ship.landed ? "LANDED" : state.docked ? "DOCKED" : f.landing ? "LANDING" : ship.mode === "mining" ? "MINING" : "GUNS";
  p.clear("FLIGHT", mode, mode === "MINING" ? css(SIGNAL.resource) : ON);
  const lane = sys.transit.moving;
  p.field("Speed, m/s", lane ? "TORCH" : String(Math.round(f.speed)), 22, 76, TEXT, 58);
  p.bar(22, 168, 300, 16, f.limit ? f.speed / f.limit : 0);
  p.text(`limit ${Math.round(f.limit)}`, 22, 208, { size: 18, color: DIM });
  const up = ship.vel.dot(game.up);
  p.field("Height", Number.isFinite(f.altitude) ? metres(Math.max(0, f.altitude)) : "-", 22, 250, TEXT, 34);
  p.field("Climb", `${up >= 0 ? "+" : ""}${up.toFixed(0)}`, 22, 326, up < -30 && f.altitude < 300 ? RED : TEXT, 34);
  // Attitude ball.
  const cx = 480;
  const cy = 176;
  const { g } = p;
  const pitch = Math.asin(Math.max(-1, Math.min(1, ship.forward.dot(game.up))));
  const roll = Math.atan2(-ship.right.dot(game.up), ship.up.dot(game.up));
  g.save();
  g.beginPath();
  g.arc(cx, cy, 104, 0, Math.PI * 2);
  g.clip();
  g.translate(cx, cy);
  g.rotate(roll);
  const y = pitch * 130;
  g.fillStyle = "#162432";
  g.fillRect(-160, -300, 320, 300 + y);
  g.fillStyle = "#362210";
  g.fillRect(-160, y, 320, 300);
  p.line([[-160, y], [160, y]], ON, 3);
  for (let i = -6; i <= 6; i++) if (i) p.line([[-20 - (i % 2 ? 0 : 18), y - i * 34], [20 + (i % 2 ? 0 : 18), y - i * 34]], i % 2 ? DIM : ON, i % 2 ? 1.5 : 2.2);
  g.restore();
  p.ring(cx, cy, 104, ON, 2.5);
  // Bank-angle scale ticks along the top of the attitude bezel.
  for (const deg of [-60, -45, -30, -15, 0, 15, 30, 45, 60]) {
    const a = ((deg - 90) * Math.PI) / 180;
    const r0 = deg % 30 === 0 ? 92 : 97;
    p.line([[cx + Math.cos(a) * r0, cy + Math.sin(a) * r0], [cx + Math.cos(a) * 104, cy + Math.sin(a) * 104]], deg === 0 ? ON : DIM, deg === 0 ? 3 : 2);
  }
  p.line([[cx - 46, cy], [cx - 16, cy], [cx, cy + 12], [cx + 16, cy], [cx + 46, cy]], TEXT, 4);
  p.text("Throttle", 384, 322, { size: 18, color: DIM });
  p.bar(384, 334, 232, 18, ship.throttle, f.boosting ? RED : ON);
}

/** Everyone and everything within reach, seen from above with the nose up. */
export function tactical(p: Pen, game: Game): void {
  const { ship, sys, state, place, crew } = game;
  const reach = place.planet && sys.flight.altitude < 1500 ? 1500 : 6000;
  const clear = sys.scanner.clarity();
  p.clear("TACTICAL", sys.enemies.hunting ? `${sys.enemies.hunting} HOSTILE` : clear < 0.6 ? "STATIC" : metres(reach), sys.enemies.hunting || clear < 0.6 ? RED : DIM);
  const cx = p.w / 2;
  const cy = 212;
  const R = 160;
  for (const k of [1 / 3, 2 / 3, 1]) p.ring(cx, cy, R * k, FAINT);
  p.line([[cx, cy - R], [cx, cy + R]], FAINT);
  p.line([[cx - R, cy], [cx + R, cy]], FAINT);
  const plot = (pos: Vector3, color: string, size: number, label = "") => {
    ship.toLocal(pos, v);
    const l = Math.hypot(v.x, v.z);
    const k = Math.min(1, l / reach) * R;
    const x = cx + (v.x / (l || 1)) * k;
    const y = cy + (v.z / (l || 1)) * k;
    const lift = Math.max(-46, Math.min(46, (v.y / reach) * R));
    p.line([[x, y], [x, y - lift]], css(0xffffff, 0.2), 2);
    p.dot(x, y - lift, size, color);
    if (label) p.text(label, x + 9, y - lift + 6, { size: 16, color });
  };
  for (const port of place.ports) plot(port.core, BLUE, 7);
  for (const h of place.hulks) plot(h.pos, TEXT, 4, h.name);
  if (clear > 0.3) {
    for (const f of sys.enemies.list) if (f.awake || f.def.realm === "ground") plot(f.pos, RED, 5, f === sys.combat.lock ? ENEMIES[f.kind].name.split(" ")[0] : "");
    for (const d of sys.mining.drops) plot(d.pos, css(COMMODITIES[d.item].color), 3);
  }
  if (crew.outside) plot(crew.pos, TEXT, 5, "YOU");
  p.arrow(cx, cy, -Math.PI / 2, 12, ON);
  const st = shipStats(state);
  p.text("Shield", 18, 78, { size: 18, color: DIM });
  p.bar(18, 88, 100, 12, st.shield ? state.ship.shield / st.shield : 0, BLUE);
  p.text("Hull", 18, 126, { size: 18, color: DIM });
  p.bar(18, 136, 100, 12, state.ship.hull / st.hull, state.ship.hull < st.hull * 0.35 ? RED : ON);
  p.text("Capacitor", p.w - 118, 78, { size: 18, color: DIM });
  p.bar(p.w - 118, 88, 100, 12, sys.combat.charge / 100);
  if (state.ship.charged) p.text(`HOT ${state.ship.charged}`, p.w - 118, 130, { size: 18, color: ON, mono: true });
}

export function systems(p: Pen, game: Game): void {
  const { state } = game;
  const st = shipStats(state);
  const bad = state.ship.faults.length;
  p.clear("SHIP SYSTEMS", bad ? `${bad} FAULT${bad > 1 ? "S" : ""}` : "NOMINAL", bad ? RED : DIM);
  SUBSYSTEM_IDS.forEach((id, i) => {
    const y = 84 + i * 36;
    const broken = state.ship.faults.includes(id);
    p.dot(28, y - 7, 7, broken ? RED : css(SIGNAL.resource, 0.8));
    p.text(SUBSYSTEMS[id].name, 48, y, { size: 24, color: broken ? RED : TEXT });
    p.text(broken ? "FAULT" : "OK", 296, y, { size: 19, mono: true, align: "right", color: broken ? RED : DIM });
  });
  p.field("Hull", `${Math.max(0, Math.round(state.ship.hull))}/${Math.round(st.hull)}`, 350, 74, state.ship.hull < st.hull * 0.35 ? RED : TEXT, 28);
  p.field("Shield", `${Math.round(state.ship.shield)}/${Math.round(st.shield)}`, 350, 140, TEXT, 28);
  p.field("Mass, t", st.mass.toFixed(0), 350, 206, TEXT, 28);
  p.field("Air and food", `${state.ship.supplies.toFixed(1)} days`, 350, 272, state.ship.supplies < 3 ? RED : TEXT, 28);
  p.text(bad ? "Repair at the panel for that system." : "All panels closed.", 24, 356, { size: 20, color: DIM });
}
