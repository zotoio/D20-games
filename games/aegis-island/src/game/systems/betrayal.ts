import { barkLine, barkLines } from "../../content/ally-barks.ts";
import { GRUDGE, speakerOfAlly, barkClipId, type BarkCategory } from "../../content/betrayal.ts";
import type { Bot } from "../bots.ts";
import type { Target } from "../combat.ts";
import type { Game } from "../game.ts";
import { applyFriendlyHit, decayGrudge, freshGrudge, type GrudgeState } from "../grudge.ts";
import { System } from "../system.ts";

interface AllyMind {
  grudge: GrudgeState;
  barkAt: number;
  huntBark: number;
  seenPlayer: boolean;
  escapeFor: number;
  painCool: number;
}

/** Per-ally friendly-fire grudges, warnings, and the hunt that follows a betrayal. */
export class Betrayal extends System {
  readonly minds = new Map<string, AllyMind>();
  taught = false;
  private barkSerial = 0;

  constructor(game: Game) {
    super(game);
    game.bus.on("landed", ({ target, damage, by, kind }) => this.onLanded(target, damage, by, kind === "blast" || kind === "emp"));
    game.bus.on("botDown", ({ bot }) => {
      if (bot.betrayed || bot.homeTeam === "resistance") this.speak(bot, bot.betrayed ? "death" : "pain");
      this.minds.delete(bot.id);
    });
  }

  mind(bot: Bot): AllyMind {
    let m = this.minds.get(bot.id);
    if (!m) {
      m = { grudge: freshGrudge(), barkAt: 0, huntBark: 0, seenPlayer: false, escapeFor: 0, painCool: 0 };
      this.minds.set(bot.id, m);
    }
    return m;
  }

  private onLanded(target: Target, damage: number, by: Target | null, splash: boolean): void {
    if (target.kind !== "bot" || !this.game.isMine(by) || damage <= 0) return;
    const bot = this.game.sys.skirmish.bots.find((b) => b.id === target.id) ?? (this.game.net ? ([...this.game.net.mirrors.values()].map((m) => m.unit).find((u) => u.id === target.id && u.kind === "bot") as Bot | undefined) : undefined);
    if (!bot) return;
    if (bot.homeTeam !== "resistance" || bot.puppet) return;
    this.noteHit(bot, damage, splash);
  }

  /** Guest shots arrive on the host through aihit, which does not emit landed. */
  noteRemoteHit(bot: Bot, damage: number, by: Target | null): void {
    if (bot.homeTeam !== "resistance" || bot.puppet || damage <= 0) return;
    if (!by || (by.kind !== "player" && by.kind !== "remote" && by.kind !== "vehicle")) return;
    this.noteHit(bot, damage, false);
  }

  private noteHit(bot: Bot, damage: number, splash: boolean): void {
    const mind = this.mind(bot);
    const result = applyFriendlyHit(mind.grudge, { now: this.game.time, damage, splash });
    mind.grudge = result.state;
    if (result.ignored) return;
    if (result.escalated) {
      if (mind.grudge.stage === "warn") this.warn(bot);
      else if (mind.grudge.stage === "threat") this.threaten(bot);
      else if (mind.grudge.stage === "hostile") this.betray(bot);
      return;
    }
    if (mind.painCool <= 0) {
      this.speak(bot, "pain");
      mind.painCool = 1.6;
    }
  }

  private warn(bot: Bot): void {
    this.speak(bot, "warning");
    this.game.ui.toast(`${bot.name} is angry about friendly fire`, "warn");
    if (!this.taught) {
      this.taught = true;
      this.game.ui.banner("Allies remember friendly fire", "A second hit draws a threat. A third turns them against you.");
      this.game.ui.toast("Allies remember friendly fire", "warn");
      this.game.bus.emit("allyWarned", { name: bot.name });
    }
  }

  private threaten(bot: Bot): void {
    this.speak(bot, "threat");
    bot.holdAim(GRUDGE.warnAimSec);
    this.game.ui.toast(`${bot.name} is aiming at you. Last warning.`, "warn");
  }

  private betray(bot: Bot): void {
    if (bot.betrayed) return;
    bot.turnHostile();
    this.speak(bot, "turn");
    this.game.ui.feed(`${bot.name}  >  betrayed`);
    this.game.ui.banner(`${bot.name} turned`, "Betrayed. They will hunt you.");
    this.witness(bot);
  }

  private witness(traitor: Bot): void {
    for (const other of this.game.sys.skirmish.bots) {
      if (other === traitor || !other.alive || other.homeTeam !== "resistance" || other.betrayed) continue;
      if (Math.hypot(other.x - traitor.x, other.z - traitor.z) > GRUDGE.witnessRange) continue;
      this.speak(other, "shock");
    }
  }

  speak(bot: Bot, category: BarkCategory): void {
    const speaker = speakerOfAlly(bot.name);
    const index = this.barkSerial++ % barkLines(speaker, category).length;
    const text = barkLine(speaker, category, index);
    const clip = barkClipId(speaker, category, index);
    this.game.ui.radio([{ from: bot.name, text, hostile: category !== "shock", clip, at: { x: bot.x, y: bot.y + 1.5, z: bot.z } }]);
  }

  override tick(dt: number): void {
    const host = this.game.net?.host ?? true;
    if (!host) return;
    for (const bot of this.game.sys.skirmish.bots) {
      if (bot.homeTeam !== "resistance") continue;
      const mind = this.mind(bot);
      mind.painCool = Math.max(0, mind.painCool - dt);
      if (!bot.alive) continue;
      if (!bot.betrayed) {
        if (this.game.time - mind.grudge.lastHitAt >= GRUDGE.decayDelay) mind.grudge = decayGrudge(mind.grudge, dt);
        continue;
      }
      const dist = this.game.distance(bot);
      mind.escapeFor = dist > GRUDGE.escapeDist ? mind.escapeFor + dt : 0;
      if (mind.escapeFor >= GRUDGE.escapeSec) {
        bot.standDown();
        mind.grudge = freshGrudge();
        mind.escapeFor = 0;
        this.game.ui.toast(`${bot.name} lost you and stood down`, "warn");
        continue;
      }
      const sees = bot.lastKnown && this.game.player.alive && Math.hypot(bot.lastKnown.x - this.game.player.x, bot.lastKnown.z - this.game.player.z) < 8;
      mind.huntBark -= dt;
      if (mind.huntBark <= 0) {
        mind.huntBark = 3.4 + (this.barkSerial % 3);
        if (sees && !mind.seenPlayer) this.speak(bot, "spotted");
        else if (!sees) this.speak(bot, "lost");
        else this.speak(bot, "hunt");
      }
      mind.seenPlayer = !!sees;
    }
  }
}
