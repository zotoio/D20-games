import { clamp01, lerp } from "@demos/core";
import { ENEMIES, NEXUS_WAVES } from "../../content/enemies.ts";
import { FINAL_RELAY } from "../../content/relays.ts";
import { RADIO } from "../../content/story/index.ts";
import type { Game } from "../game.ts";
import { System } from "../system.ts";

const RADIUS = 30;
/** Seconds for the shutdown to undo itself while nobody is there. */
const UNDO = 45;

export interface Hold {
  progress: number;
  inside: boolean;
}

/** The last stand: stay close to the final relay until it shuts down. */
export class Nexus extends System {
  /** Null unless a shutdown is running. */
  hold: Hold | null = null;
  private untilWave = 0;

  constructor(game: Game) {
    super(game);
    game.bus.on("playerDown", () => {
      if (!this.hold) return;
      this.hold = null;
      game.ui.toast("Shutdown aborted", "warn");
    });
    game.bus.on("silenced", () => {
      this.hold = null;
    });
  }

  start(): void {
    if (this.hold) return;
    this.hold = { progress: 0, inside: true };
    this.untilWave = 2;
    this.game.ui.radio(RADIO.nexusStart);
  }

  override survey(dt: number): void {
    const h = this.hold;
    if (!h) return;
    const { sys, settings, player, ui, bus } = this.game;
    const n = sys.scenery.relay(FINAL_RELAY);
    const before = h.progress;
    h.inside = this.game.distance(n.site) < RADIUS && Math.abs(player.y - n.site.y) < 14;
    h.progress = clamp01(h.progress + (h.inside ? dt / settings.holdSeconds : -dt / UNDO));
    n.overload = h.progress;
    if (before < 0.5 && h.progress >= 0.5) ui.radio(RADIO.nexusHalf);
    this.untilWave -= dt;
    if (this.untilWave <= 0 && sys.director.active < Math.max(2, settings.enemyCap - 4)) this.wave(h.progress);
    if (h.progress < 1) return;
    bus.emit("relayHacked", { id: FINAL_RELAY });
    sys.progress.cut(FINAL_RELAY, null);
  }

  private wave(progress: number): void {
    const { sys, stage } = this.game;
    const { site } = sys.scenery.relay(FINAL_RELAY);
    this.untilWave = lerp(15, 9, progress);
    const { squad } = NEXUS_WAVES.find((w) => progress > w.above)!;
    squad.forEach((type, i) => {
      if (!sys.machines.mayDispatch(type, true)) return;
      const a = Math.random() * 6.28 + i;
      const r = ENEMIES[type].arrival;
      const x = site.x + Math.cos(a) * r;
      const z = site.z + Math.sin(a) * r;
      stage.fx.explosion({ x, y: site.y + 1, z }, 2, "emp");
      sys.machines.dispatch(type, { x, y: site.y + 0.5, z }, true);
    });
    this.game.sound("alarm", site);
  }
}
