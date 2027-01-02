import { STARTER } from "../../content/weapons.ts";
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
      spray: (from, dir) => {
        const wind = game.stage.climate.now.wind;
        game.sys.wildfire.spray(from, dir, Math.sin(game.player.yaw) * wind * 0.2, Math.cos(game.player.yaw) * wind * 0.2);
      },
    });
    game.bus.on("playerBack", () => {
      const pistol = game.inventory.ammo.pistol;
      pistol.reserve = Math.max(pistol.reserve, STARTER.respawnReserve);
      const rifle = game.inventory.ammo.rifle;
      rifle.reserve = Math.max(rifle.reserve, STARTER.rifleReserve);
    });
  }

  override frame({ dt, paused, control, look }: Frame): void {
    if (!paused) this.weapons.animate(dt, control ? look.x : 0, control ? look.y : 0);
  }

  override dispose(): void {
    this.weapons.dispose();
  }
}
