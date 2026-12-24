import { COMMODITIES, COMMODITY_IDS } from "../../content/commodities.ts";
import { css } from "../../content/palette.ts";
import { rate } from "../../world/market.ts";
import type { Game } from "../../game/game.ts";
import { button, chip, el, num, type Child } from "../dom.ts";
import { Screen, type Host } from "./screen.ts";

/** Raw into refined, at a foundry or aboard. `act` wraps whatever changes something. */
export function refinery(game: Game, act: (f: () => unknown) => () => void): Child[] {
  const { state, sys } = game;
  const { trade } = sys;
  const rows = COMMODITY_IDS.filter((c) => COMMODITIES[c].refine && (state.ship.cargo[c] ?? 0) > 0);
  if (!rows.length) return [el("p", { class: "note" }, "Nothing in the hold can be refined.")];
  return [
    el("table", {},
      el("thead", {}, el("tr", {}, ...["From", "Makes", "Worth here", "Fee", ""].map((t) => el("th", { scope: "col" }, t)))),
      el("tbody", {}, ...rows.map((c) => {
        const { to, per } = COMMODITIES[c].refine!;
        const n = trade.yield(c);
        const at = (x: typeof c) => rate(state.station, x, state.seed, state.time, state.shelves[state.station][x].glut) * 0.95;
        const gain = at(to) * n - at(c) * n * per;
        const no = n < 1 ? `Needs ${per} units` : trade.refineCost(c, n) > state.credits ? "Not enough credits" : null;
        return el("tr", {},
          el("th", { scope: "row" }, chip(css(COMMODITIES[c].color)), `${state.ship.cargo[c]} ${COMMODITIES[c].name.toLowerCase()}`),
          el("td", {}, `${n} ${COMMODITIES[to].name.toLowerCase()}`, el("span", { class: "unit" }, `  ${per} for 1`)),
          el("td", { class: gain > 0 ? "good" : "" }, num(`${gain >= 0 ? "+" : ""}${Math.round(gain)}`, "cr")),
          el("td", {}, num(trade.refineCost(c, n))),
          el("td", { class: "acts" }, no && n < 1 ? el("span", { class: "note" }, no) : button("Refine", act(() => trade.refine(c, n)), { small: true, no, key: `r-${c}`, label: `Refine ${COMMODITIES[c].name.toLowerCase()}` })));
      }))),
  ];
}

export class RefineScreen extends Screen {
  constructor(host: Host) {
    super(host, "Refinery");
  }
  protected body(): Child[] {
    return [this.head("Onboard refinery"), el("div", { class: "scroll", "data-scroll": "" }, ...refinery(this.game, (f) => this.act(f)))];
  }
}
