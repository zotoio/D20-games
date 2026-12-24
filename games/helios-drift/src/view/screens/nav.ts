import { BODIES, BODY_IDS } from "../../content/bodies.ts";
import { css, SIGNAL } from "../../content/palette.ts";
import { PROFILES } from "../../content/travel.ts";
import type { Game } from "../../game/game.ts";
import { shipStats } from "../../game/stats.ts";
import { onPath } from "../../world/orbits.ts";
import type { V3 } from "../../world/vec.ts";
import { metres, span, speed } from "./format.ts";
import { DIM, FAINT, ON, TEXT, type Pen } from "./pen.ts";

const LEGS = { burn: "BURN", coast: "COAST", flip: "FLIP", brake: "BRAKE", arrived: "ARRIVED" } as const;

/** The system from above, the crossing across it, and what the crossing is costing. */
export function nav(p: Pen, game: Game): void {
  const { state, orbits, sys, place } = game;
  const { voyage, time } = state;
  const now = sys.transit.now;
  p.clear("NAVIGATION", voyage ? (sys.transit.halted ? "HOLDING" : LEGS[now?.leg ?? "burn"]) : BODIES[state.body].name.toUpperCase());
  const cx = 178;
  const cy = 210;
  const R = 158;
  // Square roots keep the inner worlds apart without losing the outer ones.
  const at = (v: V3): [number, number] => {
    const r = Math.hypot(v.x, v.z) / 1e9;
    const k = (Math.sqrt(r / 660) * R) / Math.max(r, 1e-6) / 1e9;
    return [cx + v.x * k, cy + v.z * k];
  };
  p.dot(cx, cy, 5, ON);
  for (const id of BODY_IDS) {
    const b = BODIES[id];
    if (b.parent) continue;
    p.ring(cx, cy, Math.sqrt(b.orbit / 660) * R, FAINT, b.kind === "belt" ? 5 : 1.5);
    const [x, y] = at(orbits.at(id, time));
    if (b.kind !== "belt") p.dot(x, y, b.kind === "giant" ? 6 : 4, css(b.tint));
  }
  const [hx, hy] = now ? at(now.pos) : at(orbits.at(state.body, time));
  if (voyage && now) {
    const path = Array.from({ length: 33 }, (_, i) => at(onPath(voyage.p0, voyage.p1, voyage.bend, i / 32)));
    const cut = Math.round(now.along * 32);
    p.line(path.slice(0, cut + 1), DIM, 2.5);
    p.line(path.slice(cut), ON, 2.5, [7, 6]);
    p.ring(...at(voyage.p1), 9, css(SIGNAL.friendly), 2.5);
    const [ax, ay] = at({ x: now.pos.x + now.heading.x * 1e10, y: 0, z: now.pos.z + now.heading.z * 1e10 });
    p.arrow(hx, hy, Math.atan2(ay - hy, ax - hx) + (now.leg === "brake" ? Math.PI : 0), 13, TEXT);
  } else p.ring(hx, hy, 9, TEXT, 2.5);

  const x = 360;
  const st = shipStats(state);
  if (voyage && now) {
    p.field("Bound for", BODIES[voyage.to].name, x, 66, TEXT, 26);
    p.field("Arrives in", span(now.remaining), x, 126, TEXT, 26);
    p.field("Speed", speed(now.speed), x, 186, TEXT, 22);
    p.field("Left", metres(voyage.distance * (1 - now.along)), x + 150, 186, TEXT, 22);
    p.field("Profile", PROFILES[voyage.profile].name, x, 242, DIM, 15);
  } else {
    p.field("Orbiting", place.kind === "belt" ? "Belt station" : BODIES[state.body].name, x, 66, TEXT, 26);
    p.field("Height", Number.isFinite(sys.flight.altitude) ? metres(Math.max(0, sys.flight.altitude)) : "Open space", x, 126, TEXT, 26);
    p.text("N  plan a crossing", x, 212, { size: 20, color: ON });
  }
  p.text("Delta-v", x, 300, { size: 18, color: DIM });
  p.text(`${Math.round(sys.transit.reserve / 1000)} km/s`, 624, 300, { size: 19, mono: true, align: "right" });
  p.text("Fuel", x, 326, { size: 18, color: DIM });
  p.bar(x + 62, 313, 200, 14, state.ship.fuel / st.tank, state.ship.fuel < st.tank * 0.15 ? css(SIGNAL.hostile) : ON);
  p.text("Reactor", x, 352, { size: 18, color: DIM });
  const load = 0.18 + game.ship.burn * 0.62 + (sys.transit.asleep ? 0 : 0.1);
  p.bar(x + 62, 339, 200, 14, load / Math.max(0.3, st.reactor));
  p.text("Air", x, 378, { size: 18, color: DIM });
  p.bar(x + 62, 365, 130, 14, state.ship.supplies / st.def.supplies, state.ship.supplies < 3 ? css(SIGNAL.hostile) : ON);
  p.text(`${(st.draw * (sys.transit.asleep ? 0.08 : 1)).toFixed(1)} kW`, 624, 378, { size: 18, mono: true, align: "right" });
}
