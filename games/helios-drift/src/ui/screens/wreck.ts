import { STATIONS } from "../../content/stations.ts";
import { credits } from "../../view/screens/format.ts";
import { button, el, fact, num, type Child } from "../dom.ts";
import { Screen, type Host } from "./screen.ts";

/** What was lost, and where you wake up. */
export class WreckScreen extends Screen {
  override readonly closes = false;

  constructor(host: Host) {
    super(host, "Lost", "narrow grim");
  }

  protected body(): Child[] {
    const { state, sys } = this.game;
    const { lost } = sys.damage;
    if (!lost) return [];
    return [
      this.head(lost.ship ? `The ${state.ship.name} is gone` : "You did not make it back"),
      el("p", {}, lost.ship ? `Lost to ${lost.cause}. The pod got you out, and the underwriters have towed what was left.` : `Killed by ${lost.cause}. The suit put you under before the end, and somebody found the beacon.`),
      el("dl", { class: "facts" }, fact(lost.ship ? "Salvage and towing" : "Recovery and medical", num(credits(lost.fee), "cr")), fact(lost.ship ? "Cargo lost" : "Dropped with the suit", num(lost.units, "units")), fact("Left in the account", num(credits(state.credits), "cr"))),
      el("p", { class: "note" }, "The ship, its upgrades, your contracts and everything you have scanned are still yours."),
      el("div", { class: "row end" }, button(`Wake up at ${STATIONS[state.station].name}`, () => sys.damage.recover(), { main: true })),
    ];
  }
}
