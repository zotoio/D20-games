import { clamp01, damp } from "@demos/core";
import { shared } from "../../render/materials.ts";
import { type Frame, System } from "../system.ts";

/** Hands the stage what it needs to draw the frame: pain, static, city power and alert lights. */
export class Screen extends System {
  override frame({ dt, paused }: Frame): void {
    const { stage, player: p, settings, story, won, sys } = this.game;
    // Portrait touch hides the viewmodel: the narrow FOV parked the rifle under the
    // action buttons. Muzzle flash and crosshair kick still read the shot.
    const portraitTouch = this.game.input.touchMode && stage.viewCamera.aspect < 1;
    stage.showView = p.alive && !sys.garage.riding && !p.swimming && !portraitTouch;
    stage.hurt = damp(stage.hurt, p.alive ? (p.hp < 30 ? 0.35 : 0) * settings.hurtEffect : 0.9, 3, dt);
    stage.glitch = damp(stage.glitch, p.alive ? 0 : 0.6, 4, dt);
    // Cutting the Citadel relay takes the city grid with it.
    shared.uPower.value = damp(shared.uPower.value, story.relays.has("city") || won ? 0 : 1, 3, dt);
    stage.update(paused ? 0 : dt, won ? 0 : clamp01(story.alert / 5));
  }
}
