import { clamp01, lerp } from "@demos/core";
import { PURSUIT } from "../../content/enemies.ts";
import { RADIO } from "../../content/story/index.ts";
import type { Game } from "../game.ts";
import { openGround } from "../ground.ts";
import { System } from "../system.ts";

/** Sends squads after the player once AEGIS is alert enough. */
export class Pursuit extends System {
  private due = 45;

  constructor(game: Game) {
    super(game);
    game.bus.on("relayCut", () => {
      this.due = 14;
    });
    game.bus.on("playerBack", () => {
      this.due = Math.max(this.due, 40);
    });
  }

  override survey(dt: number): void {
    const { sys, story, mode, player: p, stage, settings, won } = this.game;
    const level = Math.max(story.alert, mode === "skirmish" ? 1.6 : 0);
    const camp = stage.world.landmarks.find((l) => l.id === "camp")!;
    if (sys.nexus.hold || won || level < 1 || !p.alive || stage.under > 0.3 || this.game.distance(camp) < 75) return;
    this.due -= dt * settings.pursuit;
    if (this.due > 0 || sys.director.active >= settings.enemyCap - 2) return;
    const { squad } = PURSUIT.find((s) => level >= s.level)!;
    if (!squad.some((type) => sys.machines.mayDispatch(type))) {
      this.due = 5;
      return;
    }
    this.due = lerp(95, 38, clamp01((level - 1) / 4)) * (0.85 + Math.random() * 0.3);
    const at = openGround(this.game, p, 70, 110);
    if (at) this.send(level, at);
  }

  private send(level: number, at: { x: number; y: number; z: number }): void {
    const { sys, mode, ui } = this.game;
    const { squad } = PURSUIT.find((s) => level >= s.level)!;
    squad.forEach((type, i) => sys.machines.dispatch(type, { x: at.x + (i % 2) * 3, y: at.y, z: at.z + i * 2 }));
    this.game.sound("alarm", at, 0.8);
    if (mode === "story") ui.radio([RADIO.pursuit[sys.machines.sent % RADIO.pursuit.length]!]);
    else ui.toast("AEGIS pursuit squad inbound", "warn");
  }
}
