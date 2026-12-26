import { CIRCUIT_IDS, CIRCUITS } from "../content/circuits.ts";
import { CRAFT_IDS, CRAFTS, type CraftDef } from "../content/crafts.ts";
import { SEED_LENGTH } from "../content/settings.ts";
import { STAGES } from "../content/tour.ts";
import { button, choice, clock, el, slider } from "./dom.ts";
import type { Host } from "./host.ts";
import { comfort } from "./lab.ts";
import { Minimap } from "./minimap.ts";
import { wordmark } from "./wordmark.ts";

/** The bars under a craft: a name, and how it is worked out. Each bar runs from the worst craft to the best. */
const BARS: readonly (readonly [string, (d: CraftDef) => number])[] = [
  ["Top speed", (d) => d.top],
  ["Pull", (d) => d.accel],
  ["Grip", (d) => d.grip],
  ["Drift charge", (d) => d.charge],
  ["Overdrive", (d) => d.overdrive],
];

function stats(d: CraftDef): HTMLElement {
  return el(
    "dl",
    { class: "stats" },
    ...BARS.map(([name, of]) => {
      const all = CRAFT_IDS.map((id) => of(CRAFTS[id]));
      const [low, high] = [Math.min(...all), Math.max(...all)];
      const share = 0.28 + (0.72 * (of(d) - low)) / (high - low);
      return el("div", {}, el("dt", {}, name), el("dd", {}, el("i", { style: `width:${Math.round(share * 100)}%` })));
    }),
  );
}

/** The first page. The race behind it is a real one, driven by the computer. */
export function title(host: Host): HTMLElement {
  const { settings, world, hand } = host;
  const def = CRAFTS[settings.craft];
  const own = CIRCUITS[settings.circuit].seed;
  const seed = el("input", {
    type: "text",
    id: "seed",
    maxLength: SEED_LENGTH,
    value: settings.seeds[settings.circuit],
    placeholder: `${own}, or any word`,
    autocomplete: "off",
    spellcheck: false,
    "data-key": "seed",
    on: { change: () => host.setSeed(seed.value) },
  });
  const map = new Minimap(world.track);
  requestAnimationFrame(() => map.canvas.isConnected && map.draw([], getComputedStyle(map.canvas).getPropertyValue("--contour")));

  return el(
    "main",
    { class: "title", "data-page": "title" },
    wordmark(),
    el(
      "section",
      { class: "circuits", "aria-label": "Circuit" },
      ...CIRCUIT_IDS.map((id) =>
        el("button", { type: "button", "aria-pressed": String(id === settings.circuit), "data-key": id, on: { click: () => host.pickCircuit(id) } }, el("strong", {}, CIRCUITS[id].name), el("span", {}, CIRCUITS[id].line)),
      ),
    ),
    el(
      "section",
      { class: "road" },
      map.canvas,
      el(
        "div",
        {},
        el("label", { for: "seed" }, "Seed"),
        seed,
        el("p", { class: "facts" }, `${(world.track.length / 1000).toFixed(2)} km a lap`, el("br"), host.best === null ? "No lap here yet" : `Best lap ${clock(host.best)}`),
      ),
    ),
    el(
      "section",
      { class: "garage", "aria-label": "Craft" },
      choice("Craft", CRAFT_IDS.map((id) => [id, CRAFTS[id].name] as const), settings.craft, (id) => host.pickCraft(id)),
      el("p", {}, def.line),
      stats(def),
    ),
    el(
      "div",
      { class: "go" },
      button("Race", () => host.go(), "main"),
      button(host.tour ? (host.tour.shop ? `Shop · Phase ${host.tour.phase}` : `Tour · P${host.tour.phase + 1} S${host.tour.stage + 1}`) : "Tour", () => host.startTour(false)),
      button("How to drive", () => host.openHelp()),
      button("Effects Lab", () => host.openLab()),
    ),
    host.tour &&
      el(
        "p",
        { class: "tour-bar" },
        el("span", {}, `Saved tour: Phase ${host.tour.phase + 1}${host.tour.shop ? " (Shop ready)" : `, Stage ${host.tour.stage + 1}/${STAGES.length}`} · ${host.tour.points} pts · ${host.tour.bonus} bonus`),
        button("New tour", () => host.startTour(true), "quiet"),
      ),
    el("section", { class: "comfort", "aria-label": "Comfort" }, comfort(host), slider("Volume", settings.muted ? 0 : settings.volume, 0, 1, 0.05, (v) => host.setVolume(v), (v) => `${Math.round(v * 100)}%`)),
    el(
      "p",
      { class: "camera" },
      button(hand.busy ? "Starting the camera" : hand.on ? "Stop hand steering" : "Steer with your hand", () => host.toggleHand(), "quiet"),
      el("span", { role: "status" }, hand.trouble ? `${hand.trouble} The keyboard and gamepad still work.` : "Uses your camera. The picture never leaves this page."),
    ),
  );
}
