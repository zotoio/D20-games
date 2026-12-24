import { SeededRng } from "@demos/core";
import { Vector3 } from "three";
import { shipName } from "../../world/names.ts";
import { ambush, ESCAPE } from "./ambush.ts";
import type { EncounterFactory } from "./types.ts";

const NEAR = 170;
const WORK = 9;

/** A hauler asking for air. One caller in three is lying. */
export const distress: EncounterFactory = (game) => {
  const { ship, sys, place, state, bus } = game;
  const rng = new SeededRng(state.seed).fork(`distress-${state.log.crossings}-${Math.round(state.time)}`);
  const pos = ship.pos.clone().addScaledVector(ship.forward, 900).addScaledVector(ship.right, -240);
  const hulk = { id: `call${Math.round(state.time)}`, pos, up: new Vector3(0, 1, 0), yaw: rng.range(0, 6), length: 46, name: shipName(rng) };
  place.hulks.push(hulk);
  const trap = rng.chance(0.34) && state.log.kills > 0;
  const reward = 380 + rng.int(0, 9) * 60;
  let passed = 0;
  let sprung = false;
  let paid = false;
  const foes = () => sys.enemies.list.filter((f) => f.pos.distanceTo(ship.pos) < ESCAPE).length;
  return {
    get task() {
      if (sprung) return foes() ? "It was bait. Destroy them or run." : "Clear. Press J to light the torch.";
      if (paid) return `The ${hulk.name} is breathing. Press J to light the torch.`;
      return passed > 0 ? `Passing air to the ${hulk.name}: ${Math.round((passed / WORK) * 100)}%` : `Come within ${NEAR} m of the ${hulk.name} and hold still. J ignores the call.`;
    },
    hold: () => (sprung && foes() ? "They are too close to light the torch." : null),
    update(dt) {
      if (paid || sprung) return;
      const gap = ship.pos.distanceTo(pos);
      if (trap && gap < 420) {
        sprung = true;
        game.say("No life signs. It is bait.", "alarm");
        bus.emit("sound", { name: "alarm" });
        ambush(game, ["raider", "raider"], 1100);
        return;
      }
      if (gap > NEAR || ship.vel.length() > 14) return void (passed = Math.max(0, passed - dt * 0.5));
      passed += dt;
      if (passed < WORK) return;
      paid = true;
      state.credits += reward;
      state.ship.supplies = Math.max(1, state.ship.supplies - 1.5);
      state.log.earned += reward;
      game.say(`They will live. ${reward} credits, and a story about you.`, "good");
      bus.emit("sound", { name: "cash" });
    },
  };
};
