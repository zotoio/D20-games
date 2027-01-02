import { STARTER, WEAPON_IDS, type WeaponId } from "../../content/weapons.ts";
import type { Game } from "../game.ts";
import { type Frame, System } from "../system.ts";
import { WeaponView } from "../weapons.ts";

/** The weapons in the player's hands. */
export class Arsenal extends System {
  readonly weapons: WeaponView;

  constructor(game: Game) {
    super(game);
    this.weapons = new WeaponView(game.stage, game.combat, game.player, game.inventory, {
      sound: game.sound,
      shot: (weapon, from, to) => game.bus.emit("shot", { weapon, from, to }),
      empty: () => game.ui.toast("No ammunition for this weapon", "warn"),
      shake: (k) => game.sys.camera.shake(k),
      patchSettings: (patch) => game.ui.patchSettings(patch),
      haptics: () => game.settings.touchHaptics,
      spray: (...a) => game.sys.wildfire.spray(...a),
    });
    game.bus.on("playerBack", () => {
      const top: Partial<Record<WeaponId, number>> = STARTER.respawnReserve;
      for (const w of WEAPON_IDS) {
        const spare = game.inventory.ammo[w];
        spare.reserve = Math.max(spare.reserve, top[w] ?? 0);
      }
    });
  }

  override frame({ dt, paused, control, look }: Frame): void {
    if (!paused) this.weapons.animate(dt, control ? look.x : 0, control ? look.y : 0);
  }

  override dispose(): void {
    this.weapons.dispose();
  }
}
