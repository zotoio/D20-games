import { offer, priceOf, type Purse } from "@demos/campaign";
import { CIRCUITS } from "../content/circuits.ts";
import { ACTIONS, KEYS, PAD_BUTTONS } from "../content/keys.ts";
import { SHOP, UPGRADE_IDS } from "../content/shop.ts";
import { TIERS } from "../content/tuning.ts";
import type { Race } from "../game/race.ts";
import { button, clock, el, keyName, ordinal, slider } from "./dom.ts";
import type { Host } from "./host.ts";
import { comfort, qualityPicker } from "./lab.ts";

const page = (id: string, name: string, ...rest: (Node | string | null)[]): HTMLElement => el("section", { class: `panel ${id}`, "data-page": id, role: "dialog", "aria-label": name }, el("h2", {}, name), ...rest);
const volume = (host: Host) => slider("Volume", host.settings.muted ? 0 : host.settings.volume, 0, 1, 0.05, (v) => host.setVolume(v), (v) => `${Math.round(v * 100)}%`);

export const pause = (host: Host, why: string | null): HTMLElement =>
  page(
    "pause",
    "Paused",
    why && el("p", { role: "status" }, why),
    el("div", { class: "stack" }, button("Go on", () => host.resume(), "main"), button(host.inTour ? "Retry stage" : "Start again", () => host.go()), button("Effects Lab", () => host.openLab()), button("How to drive", () => host.openHelp()), button("Leave the race", () => host.leave())),
    comfort(host),
    qualityPicker(host),
    volume(host),
  );

export function results(host: Host, race: Race, record: boolean, earned: Purse): HTMLElement {
  const { player } = race;
  const order = [...race.crafts].sort((a, b) => a.place - b.place);
  const best = player.laps.length ? Math.min(...player.laps) : 0;
  const wonPhase = host.inTour && !!host.tour?.shop;
  const missedGoal = host.inTour && !wonPhase;
  const note = wonPhase
    ? `Phase ${host.tour!.phase} cleared! Earned ${earned.points} pts${earned.bonus ? ` and ${earned.bonus} bonus` : ""}. Visit the shop before Phase ${host.tour!.phase + 1}.`
    : missedGoal
      ? `Finished ${player.place}${ordinal(player.place)} (needed top ${race.stage.goal}). Earned ${earned.points} pts${earned.bonus ? ` and ${earned.bonus} bonus` : ""}.`
      : `${CIRCUITS[race.world.id].name}, seed ${race.world.seed}. Best lap ${clock(best)}${record ? ", your fastest here. Its ghost will race you next time." : "."}${earned.points ? ` Earned ${earned.points} pts.` : ""}`;
  return page(
    "results",
    wonPhase ? `Phase ${host.tour!.phase} cleared` : player.place === 1 ? "You won" : `You came ${player.place}${ordinal(player.place)}`,
    el("p", {}, note),
    el(
      "ol",
      {},
      ...order.map((c) => el("li", { class: c.player ? "you" : "" }, el("span", {}, c.place), el("strong", {}, c.name), el("span", {}, c.def.name), el("span", { class: "time" }, c.finished === null ? "on the road" : clock(c.finished)))),
    ),
    el(
      "div",
      { class: "row" },
      wonPhase ? button("Open Shop", () => host.openShop(), "main") : button(missedGoal ? "Retry stage" : "Race again", () => host.go(), "main"),
      button("Change setup", () => host.leave()),
    ),
  );
}

/** Between-phase upgrade shop: spends earned points and bonus stars on ship and psychic upgrades. */
export function shop(host: Host): HTMLElement {
  const { tour } = host;
  if (!tour) return page("shop", "Shop", button("Back", () => host.leave(), "main"));
  const group = (kind: "Ship" | "Mind", heading: string) =>
    el(
      "div",
      { class: "shop-group" },
      el("h3", {}, heading),
      ...UPGRADE_IDS.filter((id) => SHOP[id].group === kind).map((id) => {
        const def = SHOP[id];
        const level = tour.levels[id];
        const state = offer(tour, SHOP, id);
        const price = priceOf(def, level);
        const cost = !price ? "Maxed" : `${price.points} pts${price.bonus ? ` + ${price.bonus} bonus` : ""}`;
        const btn = el(
          "button",
          {
            type: "button",
            class: state === "buy" ? "button main" : "button",
            "data-key": `buy-${id}`,
            on: { click: () => host.buyUpgrade(id) },
          },
          cost,
        );
        btn.disabled = state !== "buy";
        return el(
          "div",
          { class: "shop-row" },
          el("div", {}, el("strong", {}, `${def.name} (${level}/${def.prices.length})`), el("p", {}, def.line)),
          btn,
        );
      }),
    );

  return page(
    "shop",
    `Phase ${tour.phase} Shop`,
    el("p", { class: "purse", role: "status" }, `Available: ${tour.points} pts · ${tour.bonus} bonus`),
    el("div", { class: "scroll" }, group("Ship", "Ship upgrades"), group("Mind", "Psychic abilities")),
    el(
      "div",
      { class: "row" },
      button(`Start Phase ${tour.phase + 1}`, () => host.nextPhase(), "main"),
      button("Leave tour", () => host.leave()),
    ),
  );
}

export function help(host: Host): HTMLElement {
  const pad = (a: string) => PAD_BUTTONS.filter(([, x]) => x === a).map(([, , label]) => label).join(" or ");
  return page(
    "help",
    "How to drive",
    el(
      "div",
      { class: "scroll" },
      el(
        "ul",
        { class: "rules" },
        el("li", {}, el("strong", {}, "Drift to charge."), ` Hold drift into a bend and steer. The trail goes from ${TIERS[0].name.toLowerCase()} to ${TIERS.slice(1).map((t) => t.name.toLowerCase()).join(", ")}. Let go, and the charge becomes a boost.`),
        el("li", {}, el("strong", {}, "Fractal Overdrive & Rifts."), " Fill the gauge past the mark and press Overdrive to tear into a continuous fractal rift. Thread gates and hit pads to keep zooming across dimensions — deep in a rift or on a drop, your craft splits into a kaleidoscope formation that sweeps extra crystals."),
        el("li", {}, el("strong", {}, "Psychic offence (Q / E)."), " Press Q to hurl a nearby rival off the track or into a cliff. Buy Portal Missiles in the Shop and press E to cast a rival into a wormhole, black hole or other dimension — steer into the open portal to follow and shift the road's physics laws."),
        el("li", {}, el("strong", {}, "Retaliation & kinetic defence (F)."), " Wronged rivals return enraged and stronger, telegraphing their strike before launching darts. Psychic powers cannot stop them — hold F to shoot down incoming darts or calm the attacker with kinetic fire or a boosted ram."),
        el("li", {}, el("strong", {}, "Tour & Shop."), " Start a Tour to chain multiple stages seamlessly per phase without loading breaks, earning points and bonus stars to upgrade your craft and psychic powers between phases."),
        el("li", {}, el("strong", {}, "Sit in the wake & fly jumps."), " Draft behind rivals to build speed, pitch and roll over jumps, and smash glass barriers for the short lane."),
      ),
      el(
        "table",
        {},
        el("thead", {}, el("tr", {}, el("th", {}, "Action"), el("th", {}, "Keyboard"), el("th", {}, "Gamepad"))),
        el(
          "tbody",
          {},
          ...ACTIONS.map((a) =>
            el("tr", {}, el("td", {}, KEYS[a].name), el("td", {}, ...KEYS[a].codes.map(keyName).filter(Boolean).flatMap((k) => [el("kbd", {}, k), " "])), el("td", {}, a === "left" || a === "right" ? "Left stick" : pad(a))),
          ),
        ),
      ),
      el("p", {}, "By hand: hold one hand up to the camera and tilt it to steer, or hold up two like a wheel. The throttle holds itself. Pinch thumb and finger to drift, make a fist for Overdrive. If your hand goes out of sight the race waits."),
    ),
    button("Back", () => host.back(), "main"),
  );
}
