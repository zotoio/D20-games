import { BIOMES, type Hazards } from "../../content/biomes/index.ts";
import { BODIES, type BodyId } from "../../content/bodies.ts";
import { COMMODITIES, type CommodityId } from "../../content/commodities.ts";
import { ENEMIES } from "../../content/enemies.ts";
import { css } from "../../content/palette.ts";
import { STATIONS, STATION_IDS } from "../../content/stations.ts";
import { metres, span } from "../../view/screens/format.ts";
import { rate } from "../../world/market.ts";
import type { Site } from "../../world/sites.ts";
import { SurfaceChart } from "../charts.ts";
import { button, chip, el, fact, meter, num, type Child } from "../dom.ts";
import { Screen, type Host } from "./screen.ts";

const DANGERS: Readonly<Record<keyof Hazards, string>> = { heat: "Heat", cold: "Cold", radiation: "Radiation", lightning: "Lightning", wind: "Crosswind", iceLimit: "Ice that cracks under a heavy ship", geysers: "Geysers", scramble: "Fallout that blinds radar" };

/** What the scan found, what is guarding it, and who pays best for it. */
export class ScanScreen extends Screen {
  private chosen: Site | null;
  private chart: SurfaceChart | null = null;

  constructor(host: Host) {
    super(host, "Surface scan", "wide");
    this.chosen = this.sites[0] ?? null;
    const id = this.game.state.target?.split("/")[1];
    this.chosen = this.sites.find((s) => s.id === id) ?? this.chosen;
  }

  private get sites(): Site[] {
    return this.game.sys.scanner.known.filter((s) => s.kind === "deposit" || s.kind === "wreck").sort((a, b) => this.far(a) - this.far(b));
  }

  private far(s: Site): number {
    const { crew, ship, place } = this.game;
    const p = (crew.outside ? crew.pos : ship.pos).clone().normalize();
    return Math.acos(Math.min(1, p.x * s.dir.x + p.y * s.dir.y + p.z * s.dir.z)) * place.planet!.radius;
  }

  protected body(): Child[] {
    const { place, state, sys } = this.game;
    const biome = BIOMES[BODIES[state.body].biome!];
    const canvas = el("canvas", { class: "surface", role: "img", "aria-label": "Map of the surface", on: { click: (e: MouseEvent) => this.click(e) } });
    this.chart = new SurfaceChart(canvas);
    const dangers = (Object.keys(DANGERS) as (keyof Hazards)[]).filter((k) => biome.hazards[k] > 0).map((k) => DANGERS[k]);
    return [
      this.head(`${BODIES[state.body].name}, surface scan`, sys.scanner.fresh() ? el("span", { class: "note" }, "A better sensor would find more") : null, num(sys.scanner.known.length, "sites")),
      el("div", { class: "split" },
        el("div", { class: "pane" }, canvas,
          el("ul", { class: "legend" }, ...([["ore", "Deposit, larger is richer"], ["wreck", "Wreck"], ["guard", "Guarded"], ["hazard", "Hazard"], ["flat", "Safe flat"]] as const).map(([k, t]) => el("li", {}, el("i", { class: `mark ${k}` }), t))),
          el("dl", { class: "facts" }, fact("Gravity", num(biome.gravity.toFixed(1), "m/s²")), fact("Air", num(biome.air.density.toFixed(2), "of Earth's")), fact("Data to sell", num(Math.round(state.data), "cr")), fact("Dangers", dangers.join(", ") || "None to speak of"))),
        el("div", { class: "pane scroll", "data-scroll": "" }, ...this.list(), this.chosen && place.planet && this.detail(this.chosen))),
    ];
  }

  override paint(): void {
    this.chart?.draw(this.game, this.chosen);
  }

  private click(e: MouseEvent): void {
    const s = this.chart?.pick(e);
    if (!s) return;
    this.chosen = s;
    this.host.play("tick");
    this.draw();
  }

  private best(c: CommodityId): number {
    const { state } = this.game;
    return Math.max(...STATION_IDS.map((s) => rate(s, c, state.seed, state.time, state.shelves[s][c].glut) * 0.95));
  }

  private list(): Child[] {
    const { sites } = this;
    if (!sites.length) return [el("p", { class: "note" }, "Nothing found yet. Scan from orbit with T.")];
    return [
      el("table", { class: "sites" },
        el("thead", {}, el("tr", {}, ...["Site", "Richness", "Distance", "Best price"].map((t) => el("th", { scope: "col" }, t)))),
        el("tbody", {}, ...sites.map((s) => el("tr", { class: s === this.chosen ? "on" : "" },
          el("th", { scope: "row" }, el("button", { type: "button", class: `pick${s === this.chosen ? " on" : ""}`, "data-key": `s-${s.id}`, on: { click: this.act(() => { this.chosen = s; }) } }, chip(s.item ? css(COMMODITIES[s.item].color) : "var(--text)"), s.kind === "wreck" ? "Wreck" : COMMODITIES[s.item!].name, s.guards.length > 0 && el("span", { class: "tag bad" }, "guarded"))),
          el("td", {}, meter(s.richness, "ore")),
          el("td", {}, num(metres(this.far(s)))),
          el("td", {}, s.item ? num(Math.round(this.best(s.item))) : "")))))
    ];
  }

  private detail(s: Site): HTMLElement {
    const { state } = this.game;
    const mark = `${this.game.place.body}/${s.id}`;
    const item: CommodityId = s.item ?? "salvage";
    const j = (b: BodyId) => (b === state.body ? null : this.game.sys.transit.plan(b, "cruise"));
    const rows = STATION_IDS.map((id) => ({ id, price: rate(id, item, state.seed, state.time, state.shelves[id][item].glut) * 0.95 })).sort((a, b) => b.price - a.price);
    return el("div", { class: "detail" },
      el("h3", {}, s.kind === "wreck" ? "Downed hull" : `${COMMODITIES[item].name} deposit`),
      s.guards.length > 0 && el("p", { class: "bad" }, `Guarded by ${[...new Set(s.guards)].map((g) => `${s.guards.filter((x) => x === g).length} ${ENEMIES[g].name.toLowerCase()}`).join(" and ")}.`),
      el("div", { class: "row end" }, state.target === mark ? el("span", { class: "good" }, "Marker set") : button("Set the marker here", this.act(() => {
        state.target = mark;
        this.host.play("switch");
      }), { main: true, key: "mark" })),
      el("table", { class: "prices" },
        el("caption", {}, `What stations pay for ${COMMODITIES[item].name.toLowerCase()} today`),
        el("tbody", {}, ...rows.map(({ id, price }) => {
          const k = j(STATIONS[id].body);
          return el("tr", {}, el("th", { scope: "row" }, STATIONS[id].name), el("td", {}, num(Math.round(price), "cr")), el("td", {}, k ? num(span(k.duration)) : "Here"));
        }))));
  }
}
