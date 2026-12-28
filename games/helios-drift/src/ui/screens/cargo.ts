import { COMMODITIES, type CommodityId } from "../../content/commodities.ts";
import { RULES } from "../../content/rules.ts";
import { css } from "../../content/palette.ts";
import { crates, entries, shipStats, suitCarry, units } from "../../game/stats.ts";
import type { Hold } from "../../game/state.ts";
import { credits, span } from "../../view/screens/format.ts";
import { describe } from "../../world/contracts.ts";
import { button, chip, el, meter, num, type Child } from "../dom.ts";
import { Screen, type Host } from "./screen.ts";

/** What is aboard, what is owed, and what to leave behind for the way home. */
export class CargoScreen extends Screen {
  private fuel = 0;
  private air = 0;

  constructor(host: Host) {
    super(host, "Manifest", "wide");
  }

  protected body(): Child[] {
    const { state, ship, sys } = this.game;
    return [
      this.head(`The ${state.ship.name}`, el("span", { class: "note" }, ship.def.name), num(credits(state.credits), "cr")),
      el("div", { class: "split" },
        el("div", { class: "pane scroll", "data-scroll": "" },
          el("h3", {}, "Hold ", num(`${crates(state.ship.cargo)} of ${ship.def.crates}`, "crates")),
          ...this.hold(),
          this.carried("In the suit", state.pilot.carried, suitCarry(state), "suit"),
          state.rover.out && this.carried("In the rover", state.rover.cargo, 80, "rover")),
        el("div", { class: "pane scroll", "data-scroll": "" }, el("h3", {}, "Contracts"), ...this.contracts(), el("h3", {}, "Fuel and air"), ...this.stores(), sys.trade.cache && this.found())),
    ];
  }

  private hold(): Child[] {
    const { state, sys } = this.game;
    const list = entries(state.ship.cargo);
    if (!list.length) return [el("p", { class: "note" }, "The hold is empty. Cut some ore, or buy something cheap.")];
    return [
      el("table", {}, el("tbody", {}, ...list.map(([c, n]) =>
        el("tr", {},
          el("th", { scope: "row" }, chip(css(COMMODITIES[c].color)), COMMODITIES[c].name),
          el("td", {}, num(n)),
          el("td", { class: "acts" },
            COMMODITIES[c].fuel ? button(`Burn 1 for ${COMMODITIES[c].fuel} t`, this.act(() => sys.trade.crack(c)), { small: true, key: `f-${c}` }) : null,
            COMMODITIES[c].nourishment ? this.eat(c, "ship") : null,
            !state.docked && !sys.transit.moving ? button("Jettison 8", this.act(() => sys.hold.jettison(c, 8)), { small: true, key: `j-${c}`, label: `Jettison 8 ${COMMODITIES[c].name.toLowerCase()}` }) : null))))),
    ];
  }

  private carried(title: string, h: Hold, limit: number, from: "suit" | "rover"): HTMLElement {
    return el("div", {}, el("h3", {}, `${title} `, num(`${units(h)} of ${limit}`)), el("p", { class: "note" }, entries(h).map(([c, n]) => `${n} ${COMMODITIES[c].name.toLowerCase()}`).join(", ") || "Nothing."),
      ...entries(h).filter(([c]) => COMMODITIES[c].nourishment).map(([c]) => el("div", { class: "row" }, this.eat(c, from))));
  }

  private eat(c: CommodityId, from: "suit" | "rover" | "ship"): HTMLElement {
    const { state, ship, sys, crew } = this.game;
    const food = COMMODITIES[c].nourishment!;
    const no = from === "ship" && crew.outside ? "Go aboard to use provisions from the hold."
      : from === "rover" && crew.mode !== "rover" ? "Get into the rover to use its provisions."
      : state.pilot.health >= RULES.suit.health && state.ship.supplies >= ship.def.supplies ? "You are healthy and the ship's supplies are full."
      : null;
    return button(`Eat 1 (+${food.health} health, +${food.days} day supplies)`, this.act(() => sys.trade.eat(c, from)), { small: true, key: `e-${from}-${c}`, no });
  }

  private contracts(): Child[] {
    const { state, sys } = this.game;
    if (!state.contracts.length) return [el("p", { class: "note" }, "None. Every station has a board.")];
    return state.contracts.map((c) => {
      const left = c.deadline - state.time;
      return el("div", { class: "card" },
        el("div", { class: "row" }, el("strong", { class: "grow" }, describe(c).title), num(credits(c.reward), "cr")),
        el("p", { class: "note" }, describe(c).detail),
        c.kind !== "delivery" && meter(c.done / c.count, c.done >= c.count ? "ore" : ""),
        el("div", { class: "row" }, el("span", { class: `grow ${left < 4 * 86400 ? "warn" : "note"}` }, left > 0 ? `${c.kind === "delivery" ? "" : `${c.done} of ${c.count}. `}${span(left)} left` : "Overdue"), button("Drop", this.act(() => sys.trade.drop(c.id)), { small: true, key: `drop-${c.id}`, label: `Drop ${describe(c).title}` })));
    });
  }

  private stores(): Child[] {
    const { state, ship, sys } = this.game;
    const st = shipStats(state);
    const slide = (label: string, max: number, value: number, unit: string, set: (n: number) => void) =>
      el("label", { class: "slide" }, el("span", {}, label), el("input", { type: "range", min: "0", max: String(Math.floor(max)), step: "1", value: String(value), on: { input: (e: Event) => set(Number((e.target as HTMLInputElement).value)), change: () => this.draw() } }), num(value, unit));
    const no = this.fuel + this.air === 0 ? "Nothing to leave" : null;
    const adrift = !state.docked && state.ship.fuel < st.tank * 0.12;
    return [
      el("p", {}, "Fuel ", num(state.ship.fuel.toFixed(1), `of ${st.tank.toFixed(0)} t`), "   Air ", num(state.ship.supplies.toFixed(1), `of ${ship.def.supplies} days`)),
      !state.docked && !ship.landed && !sys.transit.under
        ? el("div", { class: "card" }, el("strong", {}, "Leave a cache"), el("p", { class: "note" }, "A beacon with fuel and air, for the way back. It stays in this orbit until you fetch it."),
            slide("Fuel", state.ship.fuel, this.fuel, "t", (n) => { this.fuel = n; }), slide("Air", state.ship.supplies, this.air, "days", (n) => { this.air = n; }),
            el("div", { class: "row end" }, button("Leave it here", this.act(() => {
              const bad = sys.trade.leaveCache(this.fuel, this.air);
              if (bad) this.game.say(bad, "warn");
              this.fuel = this.air = 0;
            }), { small: true, no, key: "leave" })))
        : null,
      ...(state.caches.length ? [el("p", { class: "note" }, `${state.caches.length} ${state.caches.length === 1 ? "cache" : "caches"} out there. The route planner marks them.`)] : []),
      adrift && !sys.transit.under && el("div", { class: "card" }, el("strong", {}, "Call a tanker"), el("p", { class: "note" }, "Four days, and it is not cheap. It will come even if you cannot pay today."), el("div", { class: "row end" }, button(`Call, ${credits(sys.trade.tankerPrice)} cr`, this.act(() => sys.trade.callTanker()), { small: true, key: "tanker" }))),
    ];
  }

  private found(): HTMLElement {
    const c = this.game.sys.trade.cache!;
    return el("div", { class: "card" }, el("strong", {}, "Cache within reach"), el("p", { class: "note" }, `${c.fuel.toFixed(1)} t of fuel, ${c.supplies.toFixed(0)} days of air.`), el("div", { class: "row end" }, button("Bring it aboard", this.act(() => this.game.sys.trade.takeCache()), { main: true, small: true, key: "take" })));
  }
}
