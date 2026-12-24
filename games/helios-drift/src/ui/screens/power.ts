import { POWERED, SUBSYSTEMS, SUBSYSTEM_IDS } from "../../content/faults.ts";
import { RULES } from "../../content/rules.ts";
import { shipStats } from "../../game/stats.ts";
import { button, el, num, type Child } from "../dom.ts";
import { Screen, type Host } from "./screen.ts";

/** The junction board. The fight goes on while it is open. */
export class PowerScreen extends Screen {
  override readonly pauses = false;

  constructor(host: Host) {
    super(host, "Power distribution", "narrow");
  }

  protected body(): Child[] {
    const { state, sys } = this.game;
    const st = shipStats(state);
    const says = { engines: `Top speed ${Math.round(st.top)} m/s`, shields: `${st.regen.toFixed(1)} a second back`, weapons: `${Math.round(st.damage * 100)}% damage` };
    const used = POWERED.reduce((n, k) => n + state.ship.power[k], 0);
    return [
      this.head("Power distribution", num(`${used} of ${sys.boarding.budget}`)),
      el("div", { class: "pips" }, ...POWERED.map((k) =>
        el("div", { class: "rail" },
          el("div", { class: "stack", role: "img", "aria-label": `${SUBSYSTEMS[k].name}: ${state.ship.power[k]} of ${RULES.power.perSystem}` }, ...Array.from({ length: RULES.power.perSystem }, (_, i) => el("i", { class: RULES.power.perSystem - i <= state.ship.power[k] ? "on" : "" }))),
          el("strong", { class: state.ship.faults.includes(k) ? "bad" : "" }, SUBSYSTEMS[k].name),
          el("span", { class: "note" }, says[k]),
          el("div", { class: "row" }, button("−", this.act(() => sys.boarding.route(k, -1)), { small: true, key: `${k}-`, label: `Less to ${SUBSYSTEMS[k].name}` }), button("+", this.act(() => sys.boarding.route(k, 1)), { small: true, key: `${k}+`, label: `More to ${SUBSYSTEMS[k].name}` }))))),
      el("p", { class: "note" }, state.ship.faults.length ? `Broken: ${SUBSYSTEM_IDS.filter((f) => state.ship.faults.includes(f)).map((f) => SUBSYSTEMS[f].name.toLowerCase()).join(", ")}. Find the panel and hold E.` : "Everything is in order. The world does not wait while this is open."),
    ];
  }
}
