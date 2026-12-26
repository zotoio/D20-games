import { CIRCUITS } from "../content/circuits.ts";
import { ACTIONS, KEYS, PAD_BUTTONS } from "../content/keys.ts";
import { TIERS } from "../content/tuning.ts";
import type { Race } from "../game/race.ts";
import { button, clock, el, keyName, ordinal, slider } from "./dom.ts";
import type { Host } from "./host.ts";
import { comfort } from "./lab.ts";

const page = (id: string, name: string, ...rest: (Node | string | null)[]): HTMLElement => el("section", { class: `panel ${id}`, "data-page": id, role: "dialog", "aria-label": name }, el("h2", {}, name), ...rest);
const volume = (host: Host) => slider("Volume", host.settings.muted ? 0 : host.settings.volume, 0, 1, 0.05, (v) => host.setVolume(v), (v) => `${Math.round(v * 100)}%`);

export const pause = (host: Host, why: string | null): HTMLElement =>
  page(
    "pause",
    "Paused",
    why && el("p", { role: "status" }, why),
    el("div", { class: "stack" }, button("Go on", () => host.resume(), "main"), button("Start again", () => host.go()), button("Effects Lab", () => host.openLab()), button("How to drive", () => host.openHelp()), button("Leave the race", () => host.leave())),
    comfort(host),
    volume(host),
  );

export function results(host: Host, race: Race, record: boolean): HTMLElement {
  const { player } = race;
  const order = [...race.crafts].sort((a, b) => a.place - b.place);
  const best = Math.min(...player.laps);
  return page(
    "results",
    player.place === 1 ? "You won" : `You came ${player.place}${ordinal(player.place)}`,
    el("p", {}, `${CIRCUITS[race.world.id].name}, seed ${race.world.seed}. Best lap ${clock(best)}${record ? ", your fastest here. Its ghost will race you next time." : "."}`),
    el(
      "ol",
      {},
      ...order.map((c) => el("li", { class: c.player ? "you" : "" }, el("span", {}, c.place), el("strong", {}, c.name), el("span", {}, c.def.name), el("span", { class: "time" }, c.finished === null ? "on the road" : clock(c.finished)))),
    ),
    el("div", { class: "row" }, button("Race again", () => host.go(), "main"), button("Change setup", () => host.leave())),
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
        el("li", {}, el("strong", {}, "Spend the gauge."), " Boosts, crystals, warp rings and barriers fill it. Past the mark, press Overdrive."),
        el("li", {}, el("strong", {}, "Sit in the wake."), " Close behind a rival the air pulls you along. Pull out late."),
        el("li", {}, el("strong", {}, "Fly the jumps."), " Nose up floats, nose down dives, left and right roll. Land level for a push."),
        el("li", {}, el("strong", {}, "Break the glass."), " The short lane is closed by a barrier. Hit it fast."),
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
