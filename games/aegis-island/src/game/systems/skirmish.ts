import type { BotTeam } from "../../content/bots.ts";
import { Bot, type BotEvents } from "../bots.ts";
import type { Target } from "../combat.ts";
import type { Game } from "../game.ts";
import { openGround } from "../ground.ts";
import { System } from "../system.ts";

/** How far from the player each crew comes ashore. */
const LANDING = { resistance: [14, 40], corsair: [55, 110] } as const satisfies Record<BotTeam, readonly [number, number]>;

/** Chaos Bots, and the score they and everyone else run up. */
export class Skirmish extends System {
  readonly events: BotEvents;
  readonly tally = { resistance: 0, corsair: 0, aegis: 0 };
  bots: Bot[] = [];
  /** The crew sizes the current bots were made for. */
  private plan = "";

  constructor(game: Game) {
    super(game);
    this.events = {
      sound: game.sound,
      killed: (bot, by, kind) => {
        game.sound("bot-down", bot);
        if (by instanceof Bot) by.kills++;
        if (by) this.tally[by.team === "neutral" ? "resistance" : by.team]++;
        const cause = kind === "blast" ? "Bad luck" : "The island";
        const who = !by ? cause : game.isMine(by) ? "You" : by.kind === "enemy" ? "AEGIS" : game.nameOf(by);
        game.ui.feed(`${who}  >  ${bot.name}`);
        game.bus.emit("botDown", { bot, by, kind });
      },
    };
    game.bus.on("machineDown", ({ by }) => {
      if (by) this.tally[by.team === "corsair" ? "corsair" : "resistance"]++;
    });
    game.bus.on("playerDown", ({ by }) => {
      if (game.chaos && !game.net) game.ui.feed(`${by ?? "AEGIS"}  >  you`);
    });
  }

  override targets(out: Target[]): void {
    for (const b of this.bots) if (b.alive) out.push(b);
  }

  override tick(dt: number): void {
    const { chaos, net, settings, stage, combat, sys } = this.game;
    const want = chaos && (net?.host ?? true);
    const plan = want ? `${settings.allyBots}:${settings.corsairBots}` : "";
    if (plan !== this.plan) {
      this.plan = plan;
      for (const b of [...this.bots]) this.drop(b);
    }
    if (want && this.bots.length === 0) {
      for (let i = 0; i < settings.allyBots + settings.corsairBots; i++) {
        const b = new Bot(i, i < settings.allyBots ? "resistance" : "corsair", stage, combat, this.events);
        this.land(b);
        this.bots.push(b);
      }
    }
    for (const b of this.bots) {
      if (!b.alive) {
        b.respawnIn -= dt;
        if (b.respawnIn <= 0) this.land(b);
      } else if (!b.betrayed && this.game.distance(b) > 230 && !b.vehicle) this.land(b);
      b.step(dt, sys.garage.vehicles);
    }
  }

  private land(b: Bot): void {
    const [near, far] = LANDING[b.homeTeam];
    const at = openGround(this.game, this.game.player, near, far) ?? this.game.stage.world.spawn;
    b.spawn(at.x, at.z);
  }

  drop(b: Bot): void {
    b.dispose();
    this.bots = this.bots.filter((q) => q !== b);
  }

  override dispose(): void {
    for (const b of this.bots) b.dispose();
  }
}
