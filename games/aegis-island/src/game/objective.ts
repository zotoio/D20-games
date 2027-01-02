import { activeQuest } from "./quest.ts";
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

/** What to do next: the current local goal only. */
export function objective(g: Game): Objective {
  const s = g.story;
  const { npcs, relays, terminals } = g.sys.scenery;
  const marks: Mark[] = [];
  const at = (p: P3, label: string, main: boolean) => marks.push({ x: p.x, y: p.y + 2, z: p.z, label, main });
  if (s.waypoint) at({ ...s.waypoint, y: terrainHeight(g.stage.world.height, s.waypoint.x, s.waypoint.z) }, "Waypoint", false);

  if (g.mode === "skirmish") {
    const t = g.sys.skirmish.tally;
    return { title: "Live skirmish", detail: `Resistance ${t.resistance}  Corsairs ${t.corsair}  AEGIS ${t.aegis}`, marks };
  }
  if (g.won) return { title: "AEGIS is silent", detail: "The island is yours. Roam, or start a new one.", marks };

  const step = activeQuest(g);
  if (!step) return { title: "AEGIS is silent", detail: "The island is yours. Roam, or start a new one.", marks };

  const mark = step.mark;
  if (mark?.kind === "person") {
    const n = npcs.find((q) => q.id === mark.id);
    if (n) at(n, mark.label, true);
  } else if (mark?.kind === "terminal") {
    const t = terminals.find((q) => q.site.id === mark.id);
    if (t) at(t.site, mark.label, true);
  } else if (mark?.kind === "relay" || mark?.kind === "nexus") {
    const r = relays.find((q) => q.id === mark.id);
    if (r) at(mark.kind === "nexus" ? r.site : r.panel, mark.label, true);
  }
  const detail = step.id === "a3-hold" && g.sys.nexus.hold ? (g.sys.nexus.hold.inside ? "Stay inside the ring." : "Get back inside the ring.") : step.detail;
  return { title: step.title, detail, marks };
}
