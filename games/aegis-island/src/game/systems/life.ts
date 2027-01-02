import { clamp, clamp01, wrapAngle } from "@demos/core";
import { BIOMES } from "../../content/biomes.ts";
import { SEA_LEVEL } from "../../world/types.ts";
import type { P3, Target } from "../combat.ts";
import type { Game } from "../game.ts";
import { openGround } from "../ground.ts";
import type { SaveData } from "../save.ts";
import { System } from "../system.ts";

/** What killed you, when it was not somebody. */
const CAUSES: Partial<Record<string, string>> = { lava: "the mountain", burn: "the fire", flame: "the fire" };

/** The player's body: moving, being hurt, dying and waking up somewhere safer. */
export class Life extends System {
  /** Seconds until you wake up, and how long that wait was. */
  respawnIn = 0;
  respawnTotal = 4;

  constructor(game: Game) {
    super(game);
    const p = game.player;
    p.onDamage = (dmg, by, kind) => {
      this.hurtBy(by, dmg);
      // In a shared room the server decides who dies.
      if (game.net?.online) {
        game.net.hurt(dmg);
        p.hp = Math.max(p.hp, 0.01);
      } else if (p.hp <= 0) this.die(by ? game.nameOf(by) : (CAUSES[kind] ?? "the fall"));
    };
    p.onEvent = (e, k) => {
      if (e === "step") {
        game.sound(this.footstep(), null, k * 0.5);
        if (k > 0.5) game.combat.noise(p, k > 0.9 ? 20 : 10, p.team);
      } else {
        game.sound(e, null, k);
        if (e === "land") game.sys.camera.shake(k * 0.2);
      }
    };
  }

  private footstep(): string {
    const { player, stage, sys } = this.game;
    if (player.y < SEA_LEVEL + 0.1 && stage.under < 0.3) return "step-water";
    if (stage.under > 0.4) return "step-stone";
    return BIOMES[sys.surroundings.biome ?? "coast"].footstep;
  }

  override targets(out: Target[]): void {
    if (this.game.player.alive) out.push(this.game.player);
  }

  override tick(dt: number, control: boolean): void {
    const { player: p, sys, input } = this.game;
    if (!p.alive) {
      this.respawnIn -= dt;
      if (this.respawnIn <= 0) this.respawn();
    } else if (sys.garage.riding) sys.garage.drive(dt, control);
    else {
      p.step(dt, sys.controls.walk(control));
      if (!p.swimming) sys.arsenal.weapons.step(dt, control && sys.controls.firing, control && input.aim);
    }
  }

  /** Shows and sounds a hit. The damage itself has already been taken. */
  hurtBy(by: P3 | null, dmg: number): void {
    const { player: p, stage, settings, ui } = this.game;
    stage.hurt = Math.min(1, stage.hurt + (dmg / 45) * settings.hurtEffect);
    this.game.sys.camera.shake(clamp(dmg / 60, 0.05, 0.4));
    this.game.sound(p.shield > 0 ? "hurt-shield" : "hurt", null, clamp(dmg / 20, 0.4, 1));
    ui.hurt(by && by !== p ? wrapAngle(Math.atan2(-(by.x - p.x), -(by.z - p.z)) - p.yaw) : null, clamp01(dmg / 30));
  }

  die(by: string | null): void {
    const p = this.game.player;
    if (!p.alive) return;
    p.alive = false;
    p.hp = 0;
    this.game.sys.garage.leave();
    this.respawnIn = this.respawnTotal = this.game.settings.respawnDelay;
    this.game.sound("death");
    this.game.bus.emit("playerDown", { by });
    this.game.ui.died(by);
  }

  private respawn(): void {
    const p = this.game.player;
    this.wake();
    p.alive = true;
    p.hp = 100;
    p.shield = 50;
    p.healing = 0;
    p.pitch = 0;
    p.invulnerable = 3;
    this.game.stage.hurt = 0;
    this.game.bus.emit("playerBack", { x: p.x, y: p.y, z: p.z });
    this.game.ui.respawned();
  }

  private wake(): void {
    const { player: p, stage, mode, won, sys } = this.game;
    const w = stage.world;
    if (mode === "skirmish") {
      const l = w.landmarks[Math.floor(Math.random() * w.landmarks.length)]!;
      const open = openGround(this.game, l, 10, 30) ?? w.spawn;
      p.place(open.x, open.y + 1, open.z, Math.random() * 6.28);
      return;
    }
    // Whoever is closest drags you home.
    const near = won ? null : sys.scenery.npcs.reduce((a, b) => (this.game.distance(a) < this.game.distance(b) ? a : b));
    const a = near?.def.rescue ?? null;
    if (near && a !== null) {
      p.place(near.x + Math.cos(a) * 2.4, near.y + 1, near.z + Math.sin(a) * 2.4, Math.atan2(Math.cos(a), Math.sin(a)));
      stage.collision.resolve(p, 0.4, 1.8);
    } else p.place(w.spawn.x, w.spawn.y, w.spawn.z, w.spawn.yaw);
  }

  override begin(): void {
    const { spawn } = this.game.stage.world;
    this.game.player.place(spawn.x, spawn.y, spawn.z, spawn.yaw);
  }

  override load({ player: s }: SaveData): void {
    const p = this.game.player;
    p.place(s.x, s.y, s.z, s.yaw);
    p.pitch = s.pitch;
    p.hp = s.hp;
    p.shield = s.shield;
    p.invulnerable = 2;
  }

  override save(out: SaveData): void {
    const p = this.game.player;
    out.player = { x: p.x, y: p.y, z: p.z, yaw: wrapAngle(p.yaw), pitch: clamp(p.pitch, -1.5, 1.5), hp: clamp(p.hp, 1, 100), shield: clamp(p.shield, 0, 150) };
  }
}
