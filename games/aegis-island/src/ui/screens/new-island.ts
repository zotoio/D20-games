import { readSave } from "../../game/save.ts";
import { parseSeed } from "../../world/worldgen.ts";
import { el } from "../dom.ts";
import { button, randomSeed } from "../widgets.ts";
import type { Context, View } from "./view.ts";

export function newIslandScreen({ app: a }: Context): View {
  const input = el("input", { type: "text", id: "seed", value: String(randomSeed()), maxLength: 40, autocomplete: "off", spellcheck: false });
  const chaos = el("input", { type: "checkbox", id: "chaos" });
  const root = el(
    "form",
    {
      class: "panel narrow",
      on: {
        submit: (e: Event) => {
          e.preventDefault();
          a.newIsland(input.value.trim() ? parseSeed(input.value) : randomSeed(), "story", chaos.checked);
        },
      },
    },
    el("h2", {}, "New Island"),
    el("label", { for: "seed" }, "Seed"),
    el("div", { class: "line" }, input, button("Random", () => (input.value = String(randomSeed())))),
    el("p", { class: "hint" }, "A number or any words. The same seed always builds the same island."),
    el("label", { class: "check" }, chaos, el("span", {}, "Chaos Bots", el("small", {}, "Allied and corsair crews roam the island and fight everyone"))),
    readSave() ? el("p", { class: "hint warn" }, "Your saved run will be replaced at the next autosave. Export it first if you want to keep it.") : null,
    el("div", { class: "line end" }, button("Back", () => a.back()), el("button", { type: "submit", class: "btn main" }, el("span", {}, "Land"))),
  );
  return { root };
}
