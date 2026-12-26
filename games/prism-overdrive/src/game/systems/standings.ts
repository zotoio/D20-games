import type { Craft } from "../craft.ts";
import { Recorder } from "../ghost.ts";
import { System } from "../system.ts";

/** Laps, places, and the recording of the player's best lap. */
export class Standings extends System {
  /** The player's best lap in this race, with the way it was driven. */
  best: { time: number; path: number[] } | null = null;
  private readonly seen = new Map<Craft, number>();
  private readonly recorder = new Recorder();
  private home = 0;

  /** Everyone starts counting again. Whoever has not reached the line yet is on the grid as far as this goes. */
  override shift(): void {
    this.seen.clear();
    for (const c of this.race.crafts) this.seen.set(c, Math.max(-1, c.lap));
    this.home = 0;
    this.recorder.start();
  }

  tick(): void {
    const { race } = this;
    const { crafts, bus, player, time } = race;
    for (const c of crafts) {
      const seen = this.seen.get(c) ?? -1;
      if (c.lap <= seen) continue;
      this.seen.set(c, c.lap);
      if (c.lap > 0 && c.finished === null) {
        const lap = time - c.lapStart;
        const best = c.laps.every((l) => lap < l);
        c.laps.push(lap);
        if (c === player && (!this.best || lap < this.best.time)) this.best = { time: lap, path: this.recorder.take() };
        bus.emit("lap", { craft: c, lap: c.lap, time: lap, best });
        if (c.lap >= race.laps) {
          c.finished = time;
          c.place = ++this.home;
          bus.emit("finish", { craft: c, place: c.place, time });
          if (c === player) {
            if (c.place > race.stage.goal || race.index + 1 >= race.stages.length) race.phase = "over";
            else {
              race.advance(c.place);
              return;
            }
          }
        }
      }
      c.lapStart = c.lap === 0 ? 0 : time;
      if (c === player) this.recorder.start();
    }
    if (player.lap >= 0 && player.finished === null) this.recorder.note(time - player.lapStart, player.s, player.pose.x, player.pose.y, player.pose.yaw);

    const was = player.place;
    const running = crafts.filter((c) => c.finished === null).sort((a, b) => b.pose.run - a.pose.run);
    running.forEach((c, i) => {
      c.place = this.home + i + 1;
    });
    if (race.phase === "run" && time > 2 && player.place !== was) bus.emit("overtake", { place: player.place, up: player.place < was });
  }
}
