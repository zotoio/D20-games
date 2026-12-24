import { BODIES } from "../../content/bodies.ts";
import { COMMODITIES, COMMODITY_IDS, type CommodityId } from "../../content/commodities.ts";
import { css } from "../../content/palette.ts";
import { SHIPS, SHIP_IDS, type ShipId } from "../../content/ships/index.ts";
import { STATIONS, STATION_KINDS } from "../../content/stations.ts";
import { MAX_LEVEL, UPGRADES } from "../../content/upgrades.ts";
import { WEAPONS } from "../../content/weapons.ts";
import { crates, levelOf, room, shipStats } from "../../game/stats.ts";
import { credits, date, span } from "../../view/screens/format.ts";
import { describe } from "../../world/contracts.ts";
import { button, chip, el, fact, meter, num, type Child } from "../dom.ts";
import { refinery } from "./refine.ts";
import { Screen, type Host } from "./screen.ts";

const TABS = { market: "Market", work: "Contracts", dock: "Dock services", shop: "Workshop", yard: "Shipyard", refine: "Refinery" } as const;
type TabId = keyof typeof TABS;

/** Everything a station does. */
export class StationScreen extends Screen {
  private tab: TabId = "market";
  private look: ShipId | null = null;

  constructor(host: Host) {
    super(host, "Station", "wide");
  }

  private get def() {
    return STATIONS[this.game.state.station];
  }

  protected body(): Child[] {
    const { state, sys, ship } = this.game;
    const tabs = (Object.keys(TABS) as TabId[]).filter((t) => t !== "refine" || sys.trade.canRefine());
    const ready = state.contracts.filter((c) => sys.trade.ready(c)).length;
    return [
      this.head(this.def.name, el("span", { class: "note" }, `${STATION_KINDS[this.def.kind].name}, ${BODIES[this.def.body].name}`), num(date(state.time)), el("span", { class: "purse" }, num(credits(state.credits), "cr"))),
      el("nav", { class: "tabs", role: "tablist" }, ...tabs.map((t) => el("button", { type: "button", role: "tab", "aria-selected": String(t === this.tab), "data-key": `tab-${t}`, class: t === this.tab ? "on" : "", on: { click: this.act(() => { this.tab = t; }) } }, TABS[t], t === "work" && ready > 0 && el("span", { class: "badge" }, String(ready))))),
      el("div", { class: "scroll grow", "data-scroll": "", role: "tabpanel" }, ...this.pages[this.tab]()),
      el("footer", {}, el("span", { class: "note grow" }, `Hold ${crates(state.ship.cargo)} of ${ship.def.crates} crates. Fuel ${state.ship.fuel.toFixed(1)} of ${shipStats(state).tank.toFixed(0)} t. Air ${state.ship.supplies.toFixed(0)} days.`), button("Stay aboard", () => this.host.resume()), button("Undock", () => {
        sys.docking.undock();
        this.host.resume();
      }, { main: true })),
    ];
  }

  private readonly pages: Readonly<Record<TabId, () => Child[]>> = {
    market: () => this.market(),
    work: () => this.work(),
    dock: () => this.dock(),
    shop: () => this.shop(),
    yard: () => this.yard(),
    refine: () => refinery(this.game, (f) => this.act(f)),
  };

  private market(): Child[] {
    const { state, sys, ship } = this.game;
    const { trade } = sys;
    const shelf = state.shelves[state.station];
    const rows = COMMODITY_IDS.filter((c) => (state.ship.cargo[c] ?? 0) > 0 || this.def.stocks.includes(c));
    const rest = COMMODITY_IDS.filter((c) => !rows.includes(c));
    const swing = (c: CommodityId) => trade.price(c, 1, "sell") / COMMODITIES[c].price - 1;
    const line = (c: CommodityId) => {
      const have = state.ship.cargo[c] ?? 0;
      const s = swing(c);
      const name = COMMODITIES[c].name.toLowerCase();
      const sold = this.def.stocks.includes(c);
      const fits = room(state.ship.cargo, c, ship.def.crates);
      const no = shelf[c].stock < 1 ? "None left" : fits < 1 ? "No room" : trade.price(c, 1, "buy") > state.credits ? "Too dear" : null;
      return el("tr", {},
        el("th", { scope: "row" }, chip(css(COMMODITIES[c].color)), COMMODITIES[c].name),
        el("td", {}, have ? num(have) : ""),
        el("td", {}, num(trade.price(c, 1, "sell"))),
        el("td", { class: s > 0.08 ? "good" : s < -0.15 ? "bad" : "note" }, num(`${s >= 0 ? "+" : ""}${Math.round(s * 100)}%`)),
        el("td", { class: "acts" }, have > 0 && button("Sell 8", this.act(() => trade.sell(c, 8)), { small: true, key: `s8-${c}`, label: `Sell 8 ${name}` }), have > 0 && button(`Sell all for ${credits(trade.price(c, have, "sell"))}`, this.act(() => trade.sell(c, have)), { small: true, main: true, key: `sa-${c}`, label: `Sell all ${name}` })),
        el("td", {}, sold ? num(trade.price(c, 1, "buy")) : ""),
        el("td", {}, sold ? num(Math.floor(shelf[c].stock)) : ""),
        el("td", { class: "acts" }, ...(!sold ? [] : no ? [el("span", { class: "note" }, no)] : [1, 8].map((n) => button(`Buy ${n}`, this.act(() => trade.buy(c, n)), { small: true, key: `b${n}-${c}`, label: `Buy ${n} ${name}` })))));
    };
    return [
      state.data > 0 && el("div", { class: "card row" }, el("span", { class: "grow" }, "Survey data", this.def.kind === "spire" ? el("span", { class: "tag good" }, "spires pay half again") : null), button(`Sell for ${credits(trade.dataPrice)}`, this.act(() => trade.sellData()), { main: true, small: true, key: "data" })),
      el("table", { class: "market" },
        el("thead", {}, el("tr", {}, ...["Commodity", "Aboard", "They pay", "Against usual", "", "They ask", "Stock", ""].map((t) => el("th", { scope: "col" }, t)))),
        el("tbody", {}, ...rows.map(line))),
      el("h3", {}, "Also wanted here"),
      el("ul", { class: "wants" }, ...rest.sort((a, b) => swing(b) - swing(a)).slice(0, 12).map((c) => el("li", {}, chip(css(COMMODITIES[c].color)), el("span", { class: "grow" }, COMMODITIES[c].name), num(trade.price(c, 1, "sell")), el("span", { class: swing(c) > 0.08 ? "good" : swing(c) < -0.15 ? "bad" : "note" }, num(`${swing(c) >= 0 ? "+" : ""}${Math.round(swing(c) * 100)}%`))))),
    ];
  }

  private work(): Child[] {
    const { state, sys } = this.game;
    const { trade } = sys;
    const mine = state.contracts.filter((c) => c.to === state.station || c.from === state.station);
    const board = trade.board();
    return [
      mine.length > 0 && el("h3", {}, "Yours, to do with this station"),
      ...mine.map((c) => el("div", { class: "card" },
        el("div", { class: "row" }, el("strong", { class: "grow" }, describe(c).title), num(credits(c.reward), "cr")),
        c.kind !== "delivery" && meter(c.done / c.count, c.done >= c.count ? "ore" : ""),
        el("p", { class: trade.ready(c) ? "good" : "note" }, trade.ready(c) ? "Done. Collect your pay." : describe(c).detail))),
      mine.some((c) => trade.ready(c)) && el("div", { class: "row end" }, button("Hand in what is done", this.act(() => trade.handIn()), { main: true, key: "hand" })),
      el("h3", {}, "On the board"),
      board.length === 0 && el("p", { class: "note" }, "Nothing pinned up. New work goes up every few days."),
      ...board.map((c) => {
        const no = trade.contractRefusal(c);
        return el("div", { class: "card" },
          el("div", { class: "row" }, el("strong", { class: "grow" }, describe(c).title), num(credits(c.reward), "cr")),
          el("p", { class: "note" }, describe(c).detail),
          el("div", { class: "row" }, el("span", { class: "grow note" }, no ?? `${span(c.deadline - state.time)} to do it`), button("Take it", this.act(() => trade.accept(c)), { small: true, no, key: `c-${c.id}`, label: `Take: ${describe(c).title}` })));
      }),
    ];
  }

  private dock(): Child[] {
    const { state, sys, ship } = this.game;
    const { trade } = sys;
    const st = shipStats(state);
    const fuel = st.tank - state.ship.fuel;
    const row = (title: string, share: number, says: string, text: string, act: () => void, no: string | null, key: string) =>
      el("div", { class: "card" }, el("div", { class: "row" }, el("strong", { class: "grow" }, title), num(says)), meter(share), el("div", { class: "row end" }, button(text, this.act(act), { small: true, main: !no, no, key })));
    const airy = state.ship.supplies > ship.def.supplies - 0.5;
    const poor = (n: number) => (n > state.credits ? "Not enough credits" : null);
    return [
      el("p", { class: "note" }, this.def.blurb),
      row("Drive fuel", state.ship.fuel / st.tank, `${state.ship.fuel.toFixed(1)} of ${st.tank.toFixed(0)} t`, fuel < 0.05 ? "Full" : `Fill up, ${credits(Math.min(state.credits, fuel * trade.fuelPrice))} cr`, () => trade.refuel(), fuel < 0.05 ? "Full" : state.credits < 1 ? "Not enough credits" : null, "fuel"),
      row("Air and food", state.ship.supplies / ship.def.supplies, `${state.ship.supplies.toFixed(0)} of ${ship.def.supplies} days`, airy ? "Full" : `Restock, ${credits(trade.airPrice)} cr`, () => trade.resupply(), airy ? "Full" : poor(trade.airPrice), "air"),
      row("Hull and systems", state.ship.hull / st.hull, `${Math.ceil(state.ship.hull)} of ${Math.round(st.hull)}${state.ship.faults.length ? `, ${state.ship.faults.length} faults` : ""}`, trade.repairPrice ? `Repair, ${credits(trade.repairPrice)} cr` : "Nothing to mend", () => trade.repair(), trade.repairPrice ? poor(trade.repairPrice) : "Nothing to mend", "fix"),
      el("div", { class: "card" }, el("div", { class: "row" }, el("strong", { class: "grow" }, "Berth"), num(trade.berth, "cr a day")), el("p", { class: "note" }, "Wait for prices to move, for new work, or for a better day to leave."), el("div", { class: "row end" }, ...[1, 5].map((d) => button(d === 1 ? "Wait a day" : `Wait ${d} days`, this.act(() => trade.wait(d)), { small: true, no: poor(d * trade.berth), key: `w${d}` })))),
    ];
  }

  private shop(): Child[] {
    const { state, sys } = this.game;
    return [
      el("div", { class: "grid" }, ...this.def.upgrades.map((id) => {
        const u = UPGRADES[id];
        const l = levelOf(state, id);
        const cost = sys.trade.upgradeCost(id);
        const no = cost === null ? "As good as it gets" : cost > state.credits ? "Not enough credits" : null;
        return el("div", { class: "card" },
          el("div", { class: "row" }, el("strong", { class: "grow" }, u.name), el("span", { class: "level", role: "img", "aria-label": `Level ${l} of ${MAX_LEVEL}` }, ...[1, 2, 3].map((i) => el("i", { class: i <= l ? "on" : "" })))),
          el("p", { class: "note" }, u.note, u.on === "pilot" ? " Stays with you when you change ships." : ""),
          el("div", { class: "row" }, el("span", { class: "grow num" }, cost === null ? `x${u.steps[l]}` : `x${u.steps[l]} to x${u.steps[l + 1]}`), button(cost === null ? "Fitted" : `Fit, ${credits(cost)} cr`, this.act(() => sys.trade.upgrade(id)), { small: true, main: !no, no, key: `u-${id}`, label: `Fit ${u.name}` })));
      })),
    ];
  }

  private yard(): Child[] {
    const { state, sys } = this.game;
    const { trade } = sys;
    const look = this.look ?? this.def.ships.find((s) => s !== state.ship.id) ?? this.def.ships[0]!;
    const d = SHIPS[look];
    const mine = SHIPS[state.ship.id];
    const price = d.price - trade.tradeIn;
    const forSale = this.def.ships.includes(look);
    const no = !forSale ? "Not sold here" : trade.shipRefusal(look);
    const row = (t: string, get: (s: typeof d) => number, unit: string, digits = 0) => {
      const a = get(mine);
      const b = get(d);
      return el("tr", {}, el("th", { scope: "row" }, t), el("td", {}, num(a.toFixed(digits), unit)), el("td", { class: b > a ? "good" : b < a ? "bad" : "" }, num(b.toFixed(digits), unit)));
    };
    return [
      el("div", { class: "picks" }, ...SHIP_IDS.map((s) => el("button", { type: "button", class: `pick${s === look ? " on" : ""}`, "aria-pressed": String(s === look), "data-key": `y-${s}`, on: { click: this.act(() => { this.look = s; }) } }, SHIPS[s].name, el("span", { class: "note" }, s === state.ship.id ? "yours" : this.def.ships.includes(s) ? credits(SHIPS[s].price) : "not here")))),
      el("h3", {}, `${d.name}, ${d.role.toLowerCase()}`),
      el("p", {}, d.blurb),
      el("table", { class: "compare" },
        el("thead", {}, el("tr", {}, ...["", "Yours", d.name].map((t) => el("th", { scope: "col" }, t)))),
        el("tbody", {},
          row("Cargo", (s) => s.crates, "crates"), row("Fuel", (s) => s.tank, "t"), row("Air", (s) => s.supplies, "days"), row("Torch", (s) => s.torch, "m/s²", 2), row("Top speed", (s) => s.top, "m/s"), row("Hull", (s) => s.hull, ""), row("Shield", (s) => s.shield, ""), row("Mining laser", (s) => s.mining.power, "x", 1), row("Scan height", (s) => s.scanner.range / 1000, "km"),
          el("tr", {}, el("th", { scope: "row" }, "Guns"), el("td", {}, WEAPONS[mine.weapon].name), el("td", {}, WEAPONS[d.weapon].name)),
          el("tr", {}, el("th", { scope: "row" }, "Aboard"), el("td", {}, aboard(mine)), el("td", {}, aboard(d))))),
      look !== state.ship.id && el("dl", { class: "facts" }, fact("Price", num(credits(d.price), "cr")), fact(`Your ${mine.name} fetches`, num(credits(trade.tradeIn), "cr")), fact(price >= 0 ? "To pay" : "You get back", num(credits(Math.abs(price)), "cr"))),
      el("div", { class: "row end" }, no && look !== state.ship.id && el("span", { class: "warn grow" }, no), look !== state.ship.id && button(`Trade in for the ${d.name}`, this.act(() => trade.buyShip(look)), { main: true, no, key: "buyship" })),
    ];
  }
}

const aboard = (s: (typeof SHIPS)[ShipId]): string => [s.refinery && "refinery", s.rover && "rover", `${Object.keys(s.interior.rooms).length} rooms`].filter(Boolean).join(", ");
