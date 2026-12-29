import { clamp, damp, dampAngle, wrapAngle } from "@demos/core";
import * as THREE from "three";
import { Bot } from "../bots.ts";
import type { Target } from "../combat.ts";
import type { Game } from "../game.ts";
import type { Offer } from "../interaction.ts";
import type { SaveData } from "../save.ts";
import { System } from "../system.ts";
import { resolveCapsuleVsVehicle } from "../../world/physics.ts";
import { RADIUS } from "../player.ts";
import { Vehicle } from "../vehicles/vehicle.ts";

/** Where to step out, as metres right and back of the seat. The last one is used even if something is in the way. */
const EXITS = [[-2, 0], [2, 0], [0, 3.4], [0, -3.4], [-3, 3]] as const;

/** Every vehicle on the island, and the one the player is in. */
export class Garage extends System {
  readonly vehicles: readonly Vehicle[];
  riding: Vehicle | null = null;
  cockpit = false;
  private lastYaw = 0;
  /** Seconds since the mouse last moved the view. */
  private idle = 0;

  constructor(game: Game) {
    super(game);
    this.vehicles = game.stage.world.vehicles.map(
      (site) =>
        new Vehicle(site, game.stage, game.combat, {
          sound: game.sound,
          shot: (from, to) => {
            if (this.riding?.id === site.id) game.bus.emit("shot", { weapon: "turret", from, to });
          },
          crash: (v, k) => {
            const sound = k > 0.65 ? "crash-heavy" : k < 0.25 ? "crash-light" : "crash";
            game.sound(sound, v, clamp(0.45 + k * 0.75, 0.35, 1.2));
            if (v === this.riding) game.sys.camera.shake(k * 0.7);
          },
          wrecked: (v) => v === this.riding && this.thrownOut(),
        }),
    );
  }

  private thrownOut(): void {
    const { player, settings, ui } = this.game;
    this.leave();
    if (!settings.godMode) player.hp = Math.max(8, player.hp - 35);
    player.invulnerable = 0.6;
    ui.toast("Vehicle destroyed", "warn");
  }

  override targets(out: Target[]): void {
    for (const v of this.vehicles) if (v.alive) out.push(v);
  }

  override tick(dt: number): void {
    const p = this.game.player;
    for (const v of this.vehicles) {
      if (v !== this.riding && !(v.driver instanceof Bot && v.alive)) v.step(dt, null);
      // Push on-foot player cleanly out of moving or parked vehicle hulls.
      if (!this.riding && v.alive && p.alive) {
        resolveCapsuleVsVehicle(p, RADIUS, p.h, {
          x: v.x,
          y: v.y,
          z: v.z,
          yaw: v.yaw,
          vx: v.vx,
          vz: v.vz,
          halfW: v.def.radius * 0.92,
          halfL: v.def.half + 0.55,
          height: v.def.height,
        });
      }
    }
  }

  override animate(dt: number, alpha: number): void {
    for (const v of this.vehicles) {
      const angles = this.game.sys.motion.easeAngles(v, alpha);
      v.pose(dt, angles);
      this.game.sys.motion.ease(v, v.rig.root.position, alpha);
    }
  }

  override offers(offer: Offer): void {
    const key = this.game.key("interact");
    for (const v of this.vehicles) if (this.free(v)) offer(v.x, v.y, v.z, 4.2, () => ({ key, text: `Drive ${v.def.name}`, use: () => this.enter(v) }));
  }

  private free(v: Vehicle): boolean {
    return v.alive && !v.driver && !v.remote;
  }

  enter(v: Vehicle): void {
    const p = this.game.player;
    if (!v.alive || (v.driver && v.driver !== p)) return;
    this.riding = v;
    this.cockpit = this.cockpit || this.game.settings.startCockpit;
    v.driver = p;
    v.team = p.team;
    v.remote = false;
    v.lights = this.game.sys.lamp.on;
    this.lastYaw = v.yaw;
    p.yaw = v.yaw;
    p.pitch = -0.1;
    this.game.sound("mount");
    this.game.bus.emit("boarded", { vehicle: v });
  }

  enterNearest(): void {
    const { player: p } = this.game;
    const close = this.vehicles.filter((v) => this.free(v) && this.game.distance(v) < 5.5 && Math.abs(v.y - p.y) < 3);
    const v = close.sort((a, b) => this.game.distance(a) - this.game.distance(b))[0];
    if (v) this.enter(v);
  }

  leave(): void {
    const v = this.riding;
    if (!v) return;
    this.riding = null;
    v.driver = null;
    v.team = "neutral";
    const p = this.game.player;
    const c = this.game.stage.collision;
    for (const exit of EXITS) {
      const [side, back] = exit;
      const x = v.x + Math.cos(v.yaw) * side + Math.sin(v.yaw) * back;
      const z = v.z - Math.sin(v.yaw) * side + Math.cos(v.yaw) * back;
      const gY = c.groundAt(x, z, v.y + 1.5, 1.2);
      const isLast = exit === EXITS.at(-1);
      if (!isLast && !c.lineOfSight(v.x, v.y + 1.2, v.z, x, gY + 1.2, z)) continue;
      if (!isLast && Math.abs(gY - v.y) > 2.4) continue;
      const body = { x, y: Math.max(gY, v.y - 0.5), z, vx: 0, vy: 0, vz: 0 };
      c.resolve(body, RADIUS, p.h, 0.55);
      p.place(body.x, body.y + 0.12, body.z, p.yaw);
      resolveCapsuleVsVehicle(p, RADIUS, p.h, {
        x: v.x,
        y: v.y,
        z: v.z,
        yaw: v.yaw,
        vx: v.vx,
        vz: v.vz,
        halfW: v.def.radius * 0.92,
        halfL: v.def.half + 0.55,
        height: v.def.height,
      });
      break;
    }
    p.vx = v.vx * 0.5;
    p.vz = v.vz * 0.5;
    this.game.sound("mount");
    this.game.bus.emit("left", { vehicle: v });
  }

  toggleCockpit(): void {
    if (this.riding) this.cockpit = !this.cockpit;
  }

  horn(): void {
    if (!this.riding) return;
    this.game.sound(this.riding.def.horn, this.riding);
    this.game.combat.noise(this.riding, 70, this.game.player.team);
  }

  /** The player moved the view, so it should not drift back behind the vehicle yet. */
  looked(): void {
    this.idle = 0;
  }

  drive(dt: number, control: boolean): void {
    const v = this.riding!;
    const { player: p, sys, settings, combat, input } = this.game;
    v.step(dt, sys.controls.drive(control));
    // A crash may have just thrown the player out.
    if (this.riding !== v) return;
    v.ram(combat.targets, (t, dmg) => {
      t.hit(dmg * settings.playerDamage, p, "ram", { x: t.x, y: t.y + 0.8, z: t.z });
      if (t.alive) this.game.ui.hitmarker("hit");
      this.game.sound("crash", t, 0.8);
      sys.camera.shake(0.3);
    });
    const s = v.seat(new THREE.Vector3());
    p.x = s.x;
    p.y = s.y - 1.15;
    p.z = s.z;
    p.vx = v.vx;
    p.vy = v.vy;
    p.vz = v.vz;
    p.invulnerable = Math.max(p.invulnerable, 0.1);
    p.sinceHit += dt;
    p.recover(dt);
    // The view turns with the hull, then drifts back behind it when the mouse rests.
    p.yaw += wrapAngle(v.yaw - this.lastYaw);
    this.lastYaw = v.yaw;
    this.idle += dt;
    const wait = settings.driveCentre;
    if (wait > 0 && this.idle > wait && !input.fire && v.speed > 4) {
      p.yaw = dampAngle(p.yaw, v.forwardSpeed < -2 && !this.cockpit ? v.yaw + Math.PI : v.yaw, 2.2, dt);
      p.pitch = damp(p.pitch, this.cockpit ? 0 : -0.12, 2, dt);
    }
  }

  override load(s: SaveData): void {
    for (const v of s.vehicles) this.vehicles.find((q) => q.id === v.id)?.place(v.x, v.y, v.z, v.yaw, Math.max(1, v.hp));
    const ride = this.vehicles.find((v) => v.id === s.riding);
    if (ride) this.enter(ride);
  }

  override save(out: SaveData): void {
    out.vehicles = this.vehicles.filter((v) => v.alive).map((v) => ({ id: v.id, x: v.x, y: v.y, z: v.z, yaw: wrapAngle(v.yaw), hp: Math.max(1, v.hp) }));
    out.riding = this.riding?.id ?? null;
  }

  override dispose(): void {
    for (const v of this.vehicles) v.dispose();
  }
}
