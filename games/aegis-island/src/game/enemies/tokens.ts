import type { Enemy } from "./enemy.ts";

/** Limits how many machines may attack one target at the same moment, so crowds stay readable. */
export class AttackTokens {
  private readonly held = new Map<Enemy, string>();
  limit = 3;

  request(e: Enemy, targetId: string): boolean {
    let n = 0;
    for (const [k, v] of this.held) {
      if (!k.alive) this.held.delete(k);
      else if (v === targetId && k !== e) n++;
    }
    if (n >= this.limit) return false;
    this.held.set(e, targetId);
    return true;
  }

  release(e: Enemy): void {
    this.held.delete(e);
  }
}
