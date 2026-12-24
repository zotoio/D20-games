import { Vector3 } from "three";
import type { EnemyId } from "../../content/enemies.ts";
import type { Game } from "../game.ts";
import type { Encounter } from "./types.ts";

/** Far enough that the torch can be lit again. */
export const ESCAPE = 4200;

/** Hostiles closing from ahead and to the sides. */
export function ambush(game: Game, kinds: readonly EnemyId[], far: number): void {
  const { ship, sys } = game;
  kinds.forEach((k, i) => {
    const a = (i - (kinds.length - 1) / 2) * 0.5;
    const dir = ship.forward.multiplyScalar(Math.cos(a)).addScaledVector(ship.right, Math.sin(a)).addScaledVector(ship.up, 0.12 * (i % 2 ? 1 : -1)).normalize();
    sys.enemies.spawn(k, new Vector3().copy(ship.pos).addScaledVector(dir, far + i * 140), null, true);
  });
}

/** Done when they are all dead or left behind. */
export function fight(game: Game, task: string): Encounter {
  const left = () => game.sys.enemies.list.filter((f) => f.pos.distanceTo(game.ship.pos) < ESCAPE).length;
  return {
    get task() {
      return left() ? `${task} ${left()} left. Destroy them or get ${ESCAPE / 1000} km clear.` : "Clear. Press J to light the torch.";
    },
    hold: () => (left() ? "They are too close to light the torch." : null),
  };
}
