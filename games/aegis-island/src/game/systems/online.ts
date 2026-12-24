import type { NetClient, Welcome } from "../../net/client.ts";
import { sharedTime } from "../../render/sky.ts";
import type { Target } from "../combat.ts";
import type { Game } from "../game.ts";
import { Netplay } from "../netplay/netplay.ts";
import { System } from "../system.ts";

/** Tells the room what happened here, and brings in what happened elsewhere. Does nothing when playing alone. */
export class Online extends System {
  constructor(game: Game) {
    super(game);
    const { bus } = game;
    bus.on("shot", (e) => game.net?.shot(e.weapon, e.from, e.to));
    bus.on("bolt", (e) => game.net?.bolt(e.from, e.to));
    bus.on("explosion", (e) => e.local && game.net?.boom(e.at, e.radius, e.kind));
    bus.on("machineDown", (e) => game.net?.died(e.machine));
    bus.on("boarded", (e) => game.net?.seat(e.vehicle, true));
    bus.on("left", (e) => game.net?.seat(e.vehicle, false));
    bus.on("relayHacked", (e) => game.net?.client.send({ t: "relay", id: e.id }));
    bus.on("playerBack", (p) => game.net?.client.send({ t: "respawn", p: [p.x, p.y, p.z] }));
  }

  connect(client: NetClient, welcome: Welcome): void {
    this.game.net = new Netplay(this.game, client, welcome);
  }

  override targets(out: Target[]): void {
    const { net } = this.game;
    if (!net) return;
    for (const r of net.remotes.values()) if (r.alive) out.push(r);
    for (const m of net.mirrors.values()) if (m.unit.alive) out.push(m.unit);
  }

  override tick(dt: number): void {
    this.game.net?.step(dt);
  }

  /** A room keeps real time, so everyone sees the same sky. */
  override frame(): void {
    if (!this.game.net) return;
    const { stage } = this.game;
    const s = sharedTime(Date.now());
    stage.sky.time = s.time;
    stage.sky.day = s.day;
    stage.wall = Date.now() / 1000;
  }

  override dispose(): void {
    this.game.net?.dispose();
    this.game.net = null;
  }
}
