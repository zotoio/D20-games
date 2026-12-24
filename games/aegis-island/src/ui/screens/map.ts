import { el } from "../dom.ts";
import { TacticalMap } from "../map/tactical.ts";
import { button } from "../widgets.ts";
import type { RunContext, View } from "./view.ts";

export function mapScreen({ app: a, game, map, sound }: RunContext): View {
  const canvas = el("canvas", { "aria-label": "Island map" });
  const chart = new TacticalMap(canvas, map!, game, () => sound("click"));
  const clear = () => {
    game.story.waypoint = null;
    chart.draw();
  };
  const key = (cls: string, text: string) => el("li", {}, el("i", { class: cls }), text);
  const root = el(
    "div",
    { class: "panel map" },
    canvas,
    el("aside", {}, el("h2", {}, "Island map"), el("ul", { class: "legend" }, key("me", "You"), key("npc", "People"), key("veh", "Vehicle"), key("relay", "Relay"), key("foe", "AEGIS machine"), key("way", "Waypoint"), key("cave", "Tunnel"), key("beast", "Creature")), el("p", { class: "hint" }, "Click to set a waypoint. Click it again to clear it. Scroll to zoom, drag to pan."), button("Clear waypoint", clear), button("Close", () => a.resume(), "main")),
  );
  return { root, opened: () => chart.draw(), resize: () => chart.draw(), frame: () => game.net && chart.draw() };
}
