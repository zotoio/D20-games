import { LOGS } from "../../content/story/index.ts";
import { el, time } from "../dom.ts";
import { button } from "../widgets.ts";
import type { RunContext, View } from "./view.ts";

export function victoryScreen({ app: a, game: g }: RunContext): View {
  const root = el(
    "div",
    { class: "panel narrow win" },
    el("h2", {}, "AEGIS is silent"),
    el("p", {}, "The rotors stop first. Then the lights, one block at a time. For the first time in six years the loudest thing on the island is the sea."),
    el("dl", { class: "controls" }, el("dt", {}, "Time ashore"), el("dd", {}, time(g.playSeconds)), el("dt", {}, "Machines destroyed"), el("dd", {}, String(g.story.kills)), el("dt", {}, "Logs recovered"), el("dd", {}, `${g.story.logs.size} of ${Object.keys(LOGS).length}`), el("dt", {}, "Island seed"), el("dd", {}, String(g.stage.world.seed))),
    el("div", { class: "line end" }, g.net ? null : button("New Island", () => a.open("new")), button("Stay a while", () => a.resume(), "main")),
  );
  return { root };
}
