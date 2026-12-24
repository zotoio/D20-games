import { FINAL_RELAY, OUTER_RELAYS } from "../content/relays.ts";
import { OPENING } from "../content/story/index.ts";
import { terrainHeight } from "../world/sample.ts";
import type { P3 } from "./combat.ts";
import type { Game } from "./game.ts";

export interface Mark extends P3 {
  label: string;
  main: boolean;
}

export interface Objective {
  title: string;
  detail: string;
  marks: Mark[];
}

/** What to do next, worked out from the state of the run rather than stored. */
export function objective(g: Game): Objective {
  const s = g.story;
  const { npcs, relays } = g.sys.scenery;
  const marks: Mark[] = [];
  const at = (p: P3, label: string, main: boolean) => marks.push({ x: p.x, y: p.y + 2, z: p.z, label, main });
  const person = (id: string) => npcs.find((n) => n.id === id)!;
  if (s.waypoint) at({ ...s.waypoint, y: terrainHeight(g.stage.world.height, s.waypoint.x, s.waypoint.z) }, "Waypoint", false);

  if (g.mode === "skirmish") {
    const t = g.sys.skirmish.tally;
    return { title: "Live skirmish", detail: `Resistance ${t.resistance}  Corsairs ${t.corsair}  AEGIS ${t.aegis}`, marks };
  }
  if (g.won) return { title: "AEGIS is silent", detail: "The island is yours. Roam, or start a new one.", marks };
  if (!s.flags.has(OPENING.flag) && s.relays.size === 0) {
    at(person(OPENING.person), OPENING.label, true);
    return { title: OPENING.title, detail: OPENING.detail, marks };
  }
  const nexus = relays.find((r) => r.id === FINAL_RELAY)!;
  const { hold } = g.sys.nexus;
  if (hold) {
    at(nexus.site, "Nexus", true);
    return { title: "Hold the nexus", detail: hold.inside ? "Stay inside the ring." : "Get back inside the ring.", marks };
  }
  if (s.relays.size >= OUTER_RELAYS.length) {
    at(nexus.panel, "Nexus", true);
    return { title: "Shut down the nexus", detail: "Drive to the crater rim and cross the causeway.", marks };
  }
  const open = relays.filter((r) => r.def.role === "outer" && !r.severed);
  const near = open.reduce((a, b) => (g.distance(a.site) < g.distance(b.site) ? a : b));
  for (const r of open) if (r !== near) at(r.panel, r.def.name, false);
  const { needs } = near.def;
  if (needs && g.inventory.items[needs.item] === 0) {
    at(person(needs.goal.person), needs.goal.label, true);
    return { title: needs.goal.title, detail: needs.goal.detail, marks };
  }
  at(near.panel, near.def.name, true);
  return { title: `Sever the ${near.def.name}`, detail: `${s.relays.size} of ${OUTER_RELAYS.length} outer relays down`, marks };
}
