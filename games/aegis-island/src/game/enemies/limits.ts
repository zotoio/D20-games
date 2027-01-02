import { ENEMIES, type EnemyKind } from "../../content/enemies.ts";

/** Holds back scarce kinds of machine: a cap on how many live at once and a rest between arrivals. */
export class SpawnLimits {
  /** Seconds since one of each kind last arrived or was destroyed. */
  private readonly since = new Map<EnemyKind, number>();

  tick(dt: number): void {
    for (const [kind, s] of this.since) this.since.set(kind, s + dt);
  }

  rest(kind: EnemyKind): void {
    if (ENEMIES[kind].limit) this.since.set(kind, 0);
  }

  allows(kind: EnemyKind, alive: number, wave = false): boolean {
    const limit = ENEMIES[kind].limit;
    if (!limit) return true;
    const wait = wave ? limit.waveCooldown : limit.cooldown;
    return alive < limit.alive && (this.since.get(kind) ?? Infinity) >= wait;
  }
}
