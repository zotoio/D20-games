import { RELAY_IDS } from "../../content/relays.ts";
import { readSave } from "../../game/save.ts";
import { el, time } from "../dom.ts";
import { button } from "../widgets.ts";
import type { Context, View } from "./view.ts";

export function titleScreen({ app: a, seed, notice }: Context): View {
  const save = readSave();
  const resume = save ? button("Resume Saved Run", () => a.continueSaved(), "main", `Island ${save.seed}, ${save.story.relays.length} of ${RELAY_IDS.length} relays, ${time(save.playSeconds)}`) : null;
  const root = el(
    "div",
    { class: "title" },
    el("div", { class: "title-in" }, el("h1", {}, "Isle of Aegis"), el("p", { class: "tag" }, "Four relays keep the island awake. Put it to sleep."), notice ? el("p", { class: "notice", role: "alert" }, notice) : null, el("nav", {}, resume, button("New Island", () => a.open("new"), save ? "" : "main"), button("Live Skirmish", () => a.newIsland(seed, "skirmish", true), "", "Chaos Bots, no story"), button("Multiplayer", () => a.open("multiplayer")), button("Settings", () => a.open("settings")))),
    el("p", { class: "seedline" }, "Island seed ", el("b", {}, String(seed))),
  );
  return { root, backdrop: "" };
}
