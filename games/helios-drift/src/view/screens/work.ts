import { BODIES } from "../../content/bodies.ts";
import { COMMODITIES, COMMODITY_IDS } from "../../content/commodities.ts";
import { POWERED, SUBSYSTEMS } from "../../content/faults.ts";
import { css, SIGNAL } from "../../content/palette.ts";
import { RULES } from "../../content/rules.ts";
import type { Game } from "../../game/game.ts";
import { crates, entries } from "../../game/stats.ts";
import type { V3 } from "../../world/vec.ts";
import { date, metres, span } from "./format.ts";
import { DIM, FAINT, ON, TEXT, type Pen } from "./pen.ts";

const RED = css(SIGNAL.hostile);

export function power(p: Pen, game: Game): void {
  const { state, sys } = game;
  const used = POWERED.reduce((n, k) => n + state.ship.power[k], 0);
  p.clear("POWER", `${used} OF ${sys.boarding.budget}`);
  POWERED.forEach((k, i) => {
    const x = 60 + i * 190;
    for (let n = 0; n < RULES.power.perSystem; n++) {
      p.g.fillStyle = n < state.ship.power[k] ? ON : FAINT;
      p.g.fillRect(x, 286 - n * 54, 130, 44);
    }
    const broken = state.ship.faults.includes(k);
    p.text(SUBSYSTEMS[k].name, x + 65, 366, { size: 24, align: "center", color: broken ? RED : TEXT });
  });
}

export function cargo(p: Pen, game: Game): void {
  const { state, ship } = game;
  const used = crates(state.ship.cargo);
  p.clear("CARGO", `${used} OF ${ship.def.crates} CRATES`);
  const list = entries(state.ship.cargo);
  if (!list.length) p.text("The hold is empty.", 24, 96, { size: 26, color: DIM });
  list.slice(0, 8).forEach(([id, n], i) => {
    const y = 84 + i * 38;
    p.g.fillStyle = css(COMMODITIES[id].color);
    p.g.fillRect(24, y - 18, 20, 20);
    p.text(COMMODITIES[id].name, 58, y, { size: 25 });
    p.text(String(n), 400, y, { size: 24, mono: true, align: "right" });
    p.bar(430, y - 16, 180, 14, n / (ship.def.crates * RULES.cargo.unitsPerCrate));
  });
  if (list.length > 8) p.text(`and ${list.length - 8} more`, 58, 384, { size: 20, color: DIM });
}

/** The world unrolled, with what has been found on it. */
export function scan(p: Pen, game: Game): void {
  const { place, sys, ship } = game;
  const { planet } = place;
  const { known, sweep } = sys.scanner;
  p.clear("SURFACE SCAN", sweep !== null ? `${Math.round(sweep * 100)}%` : planet ? `${known.length} SITES` : "NO WORLD", sweep !== null ? ON : DIM);
  if (!planet) return void p.text("Nothing below to scan.", 24, 96, { size: 26, color: DIM });
  const x0 = 20;
  const y0 = 56;
  const w = p.w - 40;
  const h = w / 2;
  for (let i = 0; i <= 12; i++) p.line([[x0 + (w * i) / 12, y0], [x0 + (w * i) / 12, y0 + h]], FAINT, 1);
  for (let i = 0; i <= 6; i++) p.line([[x0, y0 + (h * i) / 6], [x0 + w, y0 + (h * i) / 6]], FAINT, 1);
  const at = (d: V3): [number, number] => [x0 + (Math.atan2(d.z, d.x) / (Math.PI * 2) + 0.5) * w, y0 + (0.5 - Math.asin(Math.max(-1, Math.min(1, d.y))) / Math.PI) * h];
  for (const s of known) {
    const [x, y] = at(s.dir);
    if (s.kind === "hazard") p.ring(x, y, 7, css(SIGNAL.hazard, 0.7), 2);
    else if (s.kind === "flat") p.line([[x - 5, y], [x + 5, y]], css(SIGNAL.friendly, 0.7), 3);
    else p.dot(x, y, s.kind === "wreck" ? 4 : 3 + s.richness * 5, s.item ? css(COMMODITIES[s.item].color) : TEXT);
  }
  const d = ship.pos.clone().normalize();
  p.ring(...at(d), 10, TEXT, 2.5);
  if (sweep !== null) p.line([[x0, y0 + h * sweep], [x0 + w, y0 + h * sweep]], ON, 4);
  p.text(`${BODIES[planet.id].name}, ${place.biome!.name.toLowerCase()}`, 22, 384, { size: 20, color: DIM });
  p.text(metres(Math.max(0, sys.flight.altitude)), p.w - 22, 384, { size: 20, color: DIM, align: "right", mono: true });
}

export function refine(p: Pen, game: Game): void {
  const { state, ship } = game;
  p.clear("REFINERY", ship.def.refinery ? "READY" : "");
  const rows = COMMODITY_IDS.filter((c) => COMMODITIES[c].refine && (state.ship.cargo[c] ?? 0) > 0);
  if (!rows.length) p.text("Nothing in the hold to refine.", 24, 96, { size: 26, color: DIM });
  rows.slice(0, 7).forEach((c, i) => {
    const { to, per } = COMMODITIES[c].refine!;
    const y = 90 + i * 44;
    p.text(`${state.ship.cargo[c]} ${COMMODITIES[c].name}`, 24, y, { size: 24 });
    p.text(`${Math.floor((state.ship.cargo[c] ?? 0) / per)} ${COMMODITIES[to].name}`, p.w - 24, y, { size: 24, align: "right", color: ON });
  });
}

export function cryo(p: Pen, game: Game): void {
  const { state, sys } = game;
  const t = sys.transit;
  p.clear("CRYO-POD", t.sleeping ? "OCCUPIED" : "READY");
  p.field(t.now ? "Wakes on arrival, in" : "Date", t.now ? span(t.now.remaining) : date(state.time), 24, 84, TEXT, 40);
  const wave = Array.from({ length: 60 }, (_, i): [number, number] => {
    const k = (i / 60 + state.played * (t.sleeping ? 0.08 : 0.5)) % 1;
    const beat = Math.exp(-(((k - 0.5) * 26) ** 2)) * 60 - Math.exp(-(((k - 0.56) * 30) ** 2)) * 26;
    return [24 + i * 10, 260 - beat];
  });
  p.line(wave, t.sleeping ? css(SIGNAL.friendly) : ON, 4);
  p.text(t.sleeping ? "Press Enter to wake" : "Lie down with E", 24, 356, { size: 26, color: DIM });
}
