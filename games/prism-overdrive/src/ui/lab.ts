import { QUALITY_OVERRIDE_LABELS, QUALITY_OVERRIDES } from "@demos/quality";
import { COMFORT, COMFORT_IDS, EFFECT_IDS, EFFECTS } from "../content/effects.ts";
import { button, choice, el, slider } from "./dom.ts";
import type { Host } from "./host.ts";

const GROUPS = ["Lens", "World", "Motion"] as const;

export const comfort = (host: Host): HTMLElement => {
  const now = COMFORT[host.settings.comfort];
  return el("div", { class: "preset" }, choice("Comfort", COMFORT_IDS.map((id) => [id, COMFORT[id].name, COMFORT[id].line] as const), host.settings.comfort, (id) => host.setComfort(id)), el("p", {}, `${now.line}.`));
};

export const qualityPicker = (host: Host): HTMLElement =>
  el(
    "div",
    { class: "preset" },
    choice(
      "Detail",
      QUALITY_OVERRIDES.map((id) => [id, QUALITY_OVERRIDE_LABELS[id]] as const),
      host.qualityOverride ?? "auto",
      (id) => host.setQualityOverride?.(id),
    ),
  );

/** The Effects Lab: every effect on a slider that acts at once on the picture behind it. */
export function lab(host: Host): HTMLElement {
  const { comfort: preset, levels } = host.settings;
  return el(
    "aside",
    { class: "lab", "data-page": "lab", "aria-label": "Effects Lab" },
    el("header", {}, el("h2", {}, "Effects Lab"), button("Close", () => host.back(), "quiet")),
    comfort(host),
    qualityPicker(host),
    el("div", { class: "preset" }, button(host.settings.bloodWasm ? "Blood WASM acceleration (experimental): On" : "Blood WASM acceleration (experimental): Off", () => host.setBloodWasm(!host.settings.bloodWasm), "quiet")),
    el(
      "div",
      { class: "scroll" },
      ...GROUPS.map((group) =>
        el(
          "section",
          {},
          el("h3", {}, group),
          ...EFFECT_IDS.filter((id) => EFFECTS[id].group === group).map((id) => {
            const d = EFFECTS[id];
            const top = Math.min(d.max, d.cap[preset]);
            return slider(d.name, levels[id], d.min, top, d.step, (v) => host.setLevel(id, v), (v) => (d.max > 10 ? `${Math.round(v)}°` : v <= d.min && d.min === 0 ? "Off" : v.toFixed(2)));
          }),
        ),
      ),
    ),
    el("footer", {}, button("Reset to preset", () => host.resetLevels()), el("p", {}, "Each preset sets how far a slider can go.")),
  );
}
