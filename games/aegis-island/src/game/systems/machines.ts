import { ENEMIES, type EnemyKind } from "../../content/enemies.ts";
import type { P3, Target } from "../combat.ts";
import { Enemy, type EnemyEvents } from "../enemies/enemy.ts";
import { SpawnLimits } from "../enemies/limits.ts";
import { AttackTokens } from "../enemies/tokens.ts";
import type { Game } from "../game.ts";
import type { SaveData } from "../save.ts";
import { System } from "../system.ts";
import type { Garrison } from "../../world/types.ts";

/** Every AEGIS machine this computer is running, and which posts have been thinned out. */
export class Machines extends System {
  /** Machines that share a target take turns, using these. */
  readonly tokens = new AttackTokens();
  readonly events: EnemyEvents;
  list: Enemy[] = [];
  /** Garrison id to the slots already destroyed there, and when that last changed. */
  private readonly cleared = new Map<string, Set<number>>();
  private readonly clearedAt = new Map<string, number>();
  private readonly posted = new Set<string>();
  private hunters = 0;
  private readonly limits = new SpawnLimits();

  constructor(game: Game) {
    super(game);
    this.events = {
      sound: game.sound,
      bolt: (from, to) => game.bus.emit("bolt", { from, to }),
      spotted: (e, t) => {
        game.sound("alert", e, 0.8);
        if (t === game.player) game.sys.progress.raise(0.04);
      },
      killed: (machine, by) => {
        this.markDead(machine.id);
        this.limits.rest(machine.type);
        game.sound("explosion", machine, machine.def.wreck.loudness);
        game.bus.emit("machineDown", { machine, by });
      },
    };
    game.bus.on("silenced", () => {
      for (const e of [...this.list]) if (!e.puppet) e.hit(9999, null, "blast", e);
    });
    game.bus.on("playerBack", () => this.dismiss(90));
  }

  override targets(out: Target[]): void {
    for (const e of this.list) if (e.alive) out.push(e);
  }

  override tick(dt: number): void {
    this.limits.tick(dt);
    for (const e of this.list) e.step(dt, this.game.story.alert);
  }

  // ---- Hunters: sent after the player ------------------------------------

  hunt(type: EnemyKind, at: P3): void {
    const { player: p, net, stage, combat } = this.game;
    const n = this.hunters++;
    const e = new Enemy({ id: `h-${net ? net.client.id.slice(1, 5) : "x"}-${n}`, type, x: at.x, y: at.y, z: at.z, radius: 6, garrison: null, slot: n % 12 }, stage, combat, this.tokens, this.events);
    e.hunter = true;
    e.awareness = 1;
    e.target = p;
    e.memory = { x: p.x, y: p.y, z: p.z };
    e.enter("chase");
    this.list.push(e);
  }

  /** Whether the rules may send one more of this kind now. `hunt` itself ignores limits. */
  mayDispatch(type: EnemyKind, wave = false): boolean {
    return this.limits.allows(type, this.alive(type), wave);
  }

  /** Sends a hunter when its kind has room and is off cooldown. */
  dispatch(type: EnemyKind, at: P3, wave = false): boolean {
    if (!this.mayDispatch(type, wave)) return false;
    this.hunt(type, at);
    this.limits.rest(type);
    return true;
  }

  private alive(type: EnemyKind): number {
    let n = 0;
    for (const e of this.list) if (e.alive && e.type === type) n++;
    return n;
  }

  /** How many have ever been sent. */
  get sent(): number {
    return this.hunters;
  }

  /** Forgets hunters further away than this. */
  dismiss(beyond: number): void {
    for (const e of [...this.list]) if (!e.puppet && e.hunter && this.game.distance(e) > beyond) this.drop(e);
  }

  // ---- Garrisons: posted where the world put them ------------------------

  isPosted(g: Garrison): boolean {
    return this.posted.has(g.id);
  }

  post(g: Garrison): void {
    const { settings, playSeconds, stage, combat } = this.game;
    const back = settings.garrisonReturn * 60;
    if (back > 0 && this.cleared.has(g.id)) {
      // Posts cleared before this session count from when it was loaded.
      const since = this.clearedAt.get(g.id) ?? playSeconds;
      this.clearedAt.set(g.id, since);
      if (playSeconds - since > back) this.cleared.delete(g.id);
    }
    const dead = this.cleared.get(g.id);
    this.posted.add(g.id);
    g.units.forEach((type, slot) => {
      const limit = ENEMIES[type].limit;
      // Count destroyed slots too, so a cleared post does not hand out a spare.
      if (limit && (g.units.slice(0, slot).filter((u) => u === type).length >= limit.perPost || this.alive(type) >= limit.alive)) return;
      if (!dead?.has(slot)) this.list.push(new Enemy({ id: `${g.id}-u${slot}`, type, x: g.x, y: g.y, z: g.z, radius: g.radius, garrison: g.id, slot }, stage, combat, this.tokens, this.events));
    });
  }

  standDown(g: Garrison): void {
    if (this.posted.delete(g.id)) for (const e of [...this.list]) if (e.garrison === g.id) this.drop(e);
  }

  /** Remembers a garrison machine as destroyed, wherever it died. */
  markDead(id: string): void {
    const m = /^(.+)-u(\d+)$/.exec(id);
    if (!m) return;
    const set = this.cleared.get(m[1]!) ?? new Set<number>();
    set.add(Number(m[2]));
    this.cleared.set(m[1]!, set);
    this.clearedAt.set(m[1]!, this.game.playSeconds);
  }

  /** Takes one away without a wreck. */
  drop(e: Enemy): void {
    e.remove();
    this.list = this.list.filter((q) => q !== e);
  }

  sweep(): void {
    if (this.list.some((e) => !e.alive)) this.list = this.list.filter((e) => e.alive);
  }

  override load(s: SaveData): void {
    for (const [id, slots] of Object.entries(s.world.cleared)) this.cleared.set(id, new Set(slots));
  }

  override save(out: SaveData): void {
    out.world.cleared = Object.fromEntries([...this.cleared].map(([k, v]) => [k, [...v]]));
  }

  override dispose(): void {
    for (const e of this.list) e.remove();
  }
}
