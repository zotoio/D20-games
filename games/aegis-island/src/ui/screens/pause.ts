import { clock } from "../../content/settings/index.ts";
import { SPECIES } from "../../content/species/index.ts";
import { WEAPONS, WEAPON_HELP, WEAPON_IDS } from "../../content/weapons.ts";
import { PHASES, WEATHERS } from "../../content/weather.ts";
import type { Game } from "../../game/game.ts";
import { el } from "../dom.ts";
import { button, controlsList } from "../widgets.ts";
import type { RunContext, View } from "./view.ts";

/** Clock, moon and what the weather is about to do. Solo runs can move the clock. */
function skyPanel(g: Game): HTMLElement {
  const { sky, climate } = g.stage;
  const next = climate.forecast();
  const soon = next ? `${WEATHERS[next.kind].name} ${next.seconds < 75 ? "within a minute" : `in about ${Math.round(next.seconds / 60)} minutes`}` : "Settled";
  const out = el("b", {}, clock(sky.time * 24));
  const input = el("input", { type: "range", id: "hour", min: "0", max: "23.75", step: "0.25", "aria-label": "Time of day", on: { input: () => {
    sky.time = Number(input.value) / 24;
    out.textContent = clock(Number(input.value));
  } } });
  input.value = String(sky.time * 24);
  return el(
    "div",
    { class: "sky-panel" },
    el("dl", { class: "controls" }, el("dt", {}, `Day ${sky.day + 1}`), el("dd", {}, out), el("dt", {}, "Weather"), el("dd", {}, WEATHERS[climate.kind].name), el("dt", {}, "Forecast"), el("dd", {}, soon), el("dt", {}, "Moon"), el("dd", {}, PHASES[Math.round(sky.phase * 8) % 8]!)),
    g.net ? null : el("label", { for: "hour" }, "Move the clock"),
    g.net ? null : input,
  );
}

function weaponHelp(g: Game): HTMLElement {
  const rows = WEAPON_IDS.filter((id) => g.inventory.weapons.includes(id)).flatMap((id) => {
    const h = WEAPON_HELP[id];
    return [el("dt", {}, WEAPONS[id].name), el("dd", {}, `${[h.fire, h.ads, h.alt, h.reload, h.special].filter(Boolean).join(" ")}`)];
  });
  return el("dl", { class: "controls" }, ...rows);
}

export function pauseScreen({ app: a, game: g }: RunContext): View {
  const note = el("p", { class: "hint", role: "status" });
  const file = el("input", {
    type: "file",
    accept: "application/json,.json",
    hidden: true,
    on: {
      change: async () => {
        const f = file.files?.[0];
        file.value = "";
        if (!f) return;
        note.textContent = (await a.importSave(f)) ?? "";
        note.classList.add("warn");
      },
    },
  });
  const root = el(
    "div",
    { class: "panel pause" },
    el(
      "div",
      { class: "pause-menu" },
      el("h2", {}, "Paused"),
      el("nav", {}, button("Resume", () => a.resume(), "main"), button("Settings", () => a.open("settings")), button("Field guide", () => a.open("guide"), "", `${g.sys.guide.speciesSeen} of ${SPECIES.length} species`), g.net ? null : button("Save now", () => { a.saveNow(); note.classList.remove("warn"); note.textContent = "Run saved in this browser."; }), button("Export save", () => a.exportSave()), g.net ? null : button("Import save", () => file.click()), g.net ? null : button("New Island", () => a.open("new")), button("Quit to title", () => a.quit())),
      file,
      note,
      el("p", { class: "seedline" }, g.net ? `Room ${g.net.room}, island ` : "Island seed ", el("b", {}, String(g.stage.world.seed))),
    ),
    el("div", {}, skyPanel(g), el("h3", {}, "Controls"), controlsList(a.settings()), el("h3", {}, "Weapons"), weaponHelp(g), el("p", { class: "hint" }, "Gore is under Settings, Graphics. On shows blood, giblets and torn metal. Off keeps sparks and dust.")),
  );
  return { root };
}
