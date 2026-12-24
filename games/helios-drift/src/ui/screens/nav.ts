import { BODIES, PORTS_OF_CALL, type BodyId } from "../../content/bodies.ts";
import { BIOMES } from "../../content/biomes/index.ts";
import { STATIONS, STATION_IDS, STATION_KINDS } from "../../content/stations.ts";
import { PROFILE_IDS, PROFILES, type ProfileId } from "../../content/travel.ts";
import { driveOf, shipStats } from "../../game/stats.ts";
import { date, metres, span, speed } from "../../view/screens/format.ts";
import { bestWindow, type Journey } from "../../world/orbits.ts";
import { SystemChart } from "../charts.ts";
import { button, el, fact, meter, num, type Child } from "../dom.ts";
import { Screen, type Host } from "./screen.ts";

const RISK = ["Quiet", "Some trouble", "Risky", "Dangerous"] as const;
const risk = (a: BodyId, b: BodyId) => RISK[Math.min(3, Math.floor(Math.max(BODIES[a].risk, BODIES[b].risk) * 6))]!;

/** Where to go, when to leave, how hard to burn, and what it will cost. */
export class NavScreen extends Screen {
  private to: BodyId | null;
  private profile: ProfileId = "cruise";
  private chart: SystemChart | null = null;

  constructor(host: Host) {
    super(host, "Route planner", "wide");
    const { state } = this.game;
    this.to = state.voyage?.to ?? PORTS_OF_CALL.filter((b) => b !== state.body).sort((a, b) => this.plan(a, "cruise").distance - this.plan(b, "cruise").distance)[0]!;
  }

  private plan(to: BodyId, profile: ProfileId): Journey {
    return this.game.sys.transit.plan(to, profile);
  }

  protected body(): Child[] {
    const { state } = this.game;
    const canvas = el("canvas", { class: "chart", role: "img", "aria-label": "Map of the system", on: { click: (e: MouseEvent) => this.click(e) } });
    this.chart = new SystemChart(canvas);
    return [
      this.head("Route planner", num(date(state.time))),
      el("div", { class: "split" }, el("div", { class: "pane chartbox" }, canvas), el("div", { class: "pane scroll", "data-scroll": "" }, ...(state.voyage ? this.under() : this.choose()))),
      !state.voyage && this.leave(),
    ];
  }

  override paint(): void {
    const { state, sys } = this.game;
    this.chart?.draw(this.game, state.voyage ? state.voyage.to : this.to, state.voyage ?? (this.to ? this.plan(this.to, this.profile) : null), sys.transit.now?.pos ?? null);
  }

  private click(e: MouseEvent): void {
    const id = this.chart?.pick(e);
    if (!id || this.game.state.voyage || id === this.game.state.body) return;
    this.to = id;
    this.host.play("tick");
    this.draw();
  }

  private under(): Child[] {
    const { state, sys } = this.game;
    const v = state.voyage!;
    const n = sys.transit.now!;
    const need = n.remaining / 86400;
    return [
      el("h3", {}, `Bound for ${BODIES[v.to].name}`),
      el("p", { class: "note" }, sys.transit.halted ? "Holding position in the lane. Resume when you are done here." : { burn: "Under thrust.", coast: "Engines off, coasting.", flip: "Turning to brake.", brake: "Braking burn.", arrived: "Arriving." }[n.leg]),
      meter(n.along),
      el("dl", { class: "facts" }, fact("Arrives in", num(span(n.remaining))), fact("Speed", num(speed(n.speed))), fact("Left to go", num(metres(v.distance * (1 - n.along)))), fact("Profile", PROFILES[v.profile].name), fact("Air aboard", num(state.ship.supplies.toFixed(1), "days")), fact("Air needed awake", num(need.toFixed(1), "days"))),
      need > state.ship.supplies && el("p", { class: "bad" }, "You will run out of air awake. Use the cryo-pod."),
      sys.transit.halted && button("Resume the crossing", () => {
        sys.transit.resume();
        this.host.resume();
      }, { main: true, no: sys.encounters.refusal() }),
    ];
  }

  private choose(): Child[] {
    const { state, orbits, sys } = this.game;
    const to = this.to!;
    const j = this.plan(to, this.profile);
    const st = shipStats(state);
    const window = bestWindow(orbits, state.body, to, state.time, this.profile, driveOf(state));
    const saves = j.fuel - window.journey.fuel;
    const caches = state.caches.filter((c) => c.body === to);
    const here = STATION_IDS.filter((s) => STATIONS[s].body === to);
    const need = sys.transit.supplies(j);
    return [
      el("div", { class: "picks", role: "group", "aria-label": "Destination" }, ...PORTS_OF_CALL.filter((b) => b !== state.body).map((b) => el("button", { type: "button", class: `pick${b === to ? " on" : ""}`, "aria-pressed": String(b === to), "data-key": `to-${b}`, on: { click: this.act(() => { this.to = b; }) } }, BODIES[b].name, num(metres(this.plan(b, this.profile).distance))))),
      el("h3", {}, BODIES[to].name),
      el("p", { class: "note" }, `${BIOMES[BODIES[to].biome!].name}. ${BODIES[to].blurb}`),
      el("p", { class: "note" }, here.map((s) => `${STATIONS[s].name}, ${STATION_KINDS[STATIONS[s].kind].name.toLowerCase()}. Fuel ${STATIONS[s].fuel} a tonne.`).join(" ") || "No station."),
      caches.length > 0 && el("p", { class: "good" }, `You left ${caches.length === 1 ? "a cache" : `${caches.length} caches`} here: ${caches.reduce((n, c) => n + c.fuel, 0).toFixed(1)} t of fuel, ${caches.reduce((n, c) => n + c.supplies, 0).toFixed(0)} days of air.`),
      el("table", { class: "profiles" },
        el("thead", {}, el("tr", {}, ...["Burn", "Time", "Delta-v", "Fuel", "Air awake", "Asleep"].map((t) => el("th", { scope: "col" }, t)))),
        el("tbody", {}, ...PROFILE_IDS.map((p) => {
          const k = this.plan(to, p);
          const s = sys.transit.supplies(k);
          const on = p === this.profile;
          return el("tr", { class: on ? "on" : "" },
            el("th", { scope: "row" }, el("button", { type: "button", class: `pick${on ? " on" : ""}`, "aria-pressed": String(on), "data-key": `p-${p}`, on: { click: this.act(() => { this.profile = p; }) } }, PROFILES[p].name)),
            el("td", {}, num(span(k.duration))), el("td", {}, num(Math.round(k.dv / 1000), "km/s")),
            el("td", { class: k.fuel > state.ship.fuel ? "bad" : "" }, num(k.fuel.toFixed(1), "t")),
            el("td", { class: s.awake > state.ship.supplies ? "bad" : "" }, num(s.awake.toFixed(0), "d")),
            el("td", { class: s.asleep > state.ship.supplies ? "bad" : "" }, num(s.asleep.toFixed(1), "d")));
        }))),
      el("p", { class: "note" }, PROFILES[this.profile].note),
      el("dl", { class: "facts" }, fact("Fuel after", num(Math.max(0, state.ship.fuel - j.fuel).toFixed(1), `of ${st.tank.toFixed(0)} t`)), fact("Air aboard", num(state.ship.supplies.toFixed(0), "days")), fact("Lane", risk(state.body, to)), fact("Distance", num(metres(j.distance)))),
      need.awake > state.ship.supplies && need.asleep <= state.ship.supplies && el("p", { class: "warn" }, "You can only make this one asleep."),
      window.wait > 0 && saves > 0.05
        ? el("div", { class: "row" }, el("p", { class: "note grow" }, `Waiting ${window.wait} days saves ${saves.toFixed(1)} t.${state.docked ? ` A berth is ${sys.trade.berth} credits a day.` : " The ship's own air is used."}`), button(`Wait ${window.wait} days`, this.act(() => sys.trade.wait(window.wait)), { small: true, key: "wait" }))
        : el("p", { class: "note" }, "Today is the cheapest day to leave this season."),
    ];
  }

  private leave(): HTMLElement {
    const { state, sys } = this.game;
    const refusal = sys.transit.refusal(this.plan(this.to!, this.profile));
    return el("footer", {}, el("span", { class: `grow ${refusal ? "warn" : "note"}`, role: "status" }, refusal ? (state.docked && refusal === "Undock first." ? "Undock first, then light the torch from open space." : refusal) : "The autopilot flies the whole crossing. You are free to unstrap."), button(`Light the torch for ${BODIES[this.to!].name}`, () => {
      const no = sys.transit.launch(this.to!, this.profile);
      if (no) this.draw();
      else this.host.resume();
    }, { main: true, no: refusal, key: "launch" }));
  }
}
