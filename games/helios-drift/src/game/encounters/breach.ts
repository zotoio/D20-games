import { SUBSYSTEMS } from "../../content/faults.ts";
import type { EncounterFactory } from "./types.ts";

/** Nothing to shoot at. Something is broken and the pilot has to go and mend it. */
export const breach: EncounterFactory = (game) => {
  const { state, sys, bus, ship } = game;
  bus.emit("shake", 1);
  bus.emit("sound", { name: "hull-hit" });
  state.ship.hull = Math.max(ship.def.hull * 0.2, state.ship.hull - ship.def.hull * 0.12);
  sys.damage.fault("life");
  sys.damage.breakSomething();
  const broken = () => state.ship.faults.map((f) => SUBSYSTEMS[f].name.toLowerCase());
  return {
    get task() {
      const b = broken();
      return b.length ? `Unstrap and repair: ${b.join(", ")}.` : "Patched. Press J to light the torch.";
    },
    hold: () => (state.ship.faults.includes("life") ? "Fix life support before anything else." : null),
  };
};
