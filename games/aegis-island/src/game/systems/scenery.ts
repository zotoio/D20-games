import { CACHES } from "../../content/caches.ts";
import { CRATES } from "../../content/crates.ts";
import { OUTER_RELAYS, type RelayId } from "../../content/relays.ts";
import type { Target } from "../combat.ts";
import { WeaponCache } from "../props/cache.ts";
import type { Game } from "../game.ts";
import type { Offer, Prompt } from "../interaction.ts";
import { Npc } from "../npcs.ts";
import { Canister } from "../props/canister.ts";
import { Crate } from "../props/crate.ts";
import { Pane } from "../props/pane.ts";
import { RelayProp } from "../props/relay.ts";
import { TerminalProp } from "../props/terminal.ts";
import type { SaveData } from "../save.ts";
import { System } from "../system.ts";

/** Everything that stands where the world put it: people, crates, canisters, relays and terminals. */
export class Scenery extends System {
  readonly npcs: readonly Npc[];
  readonly crates: readonly Crate[];
  readonly caches: readonly WeaponCache[];
  readonly canisters: readonly Canister[];
  readonly panes: readonly Pane[];
  readonly relays: readonly RelayProp[];
  readonly terminals: readonly TerminalProp[];

  constructor(game: Game) {
    super(game);
    const { stage, combat } = game;
    const w = stage.world;
    this.npcs = w.npcs.map((n) => new Npc(n, stage));
    this.crates = w.crates.map((c) => new Crate(c, stage, combat));
    this.canisters = w.canisters.map((c) => new Canister(c, stage, combat));
    this.panes = [
      ...(w.cityData?.shops ?? []).map((s, i) => new Pane(`window-${i}`, s.x + Math.sin(s.yaw) * 1.05, s.y + 1.15, s.z + Math.cos(s.yaw) * 1.05, s.yaw, Math.min(2.2, s.width * 0.7), 1.5, true, stage, combat)),
      ...(w.cityData?.neonSigns ?? []).map((s, i) => new Pane(`sign-${i}`, s.x, s.y, s.z, s.yaw, s.vertical ? 0.45 : 1.3, s.vertical ? 1.8 : 0.7, false, stage, combat)),
    ];
    this.relays = w.relays.map((r) => new RelayProp(r, stage));
    this.terminals = w.terminals.map((t) => new TerminalProp(t, stage));
    this.caches = w.caches.flatMap((c) => CACHES.filter((d) => d.id === c.id).map((d) => new WeaponCache(c, d, stage)));
  }

  relay(id: RelayId): RelayProp {
    return this.relays.find((r) => r.id === id)!;
  }

  override targets(out: Target[]): void {
    for (const c of this.canisters) if (c.alive) out.push(c);
    for (const c of this.crates) if (c.alive && !c.opened) out.push(c);
    for (const p of this.panes) if (p.alive) out.push(p);
  }

  override settle(dt: number): void {
    for (const c of this.canisters) c.update(dt);
    for (const c of this.crates) if (c.shattered && !c.opened) this.game.sys.looting.open(c);
  }

  override animate(dt: number): void {
    for (const n of this.npcs) n.update(dt, this.game.player);
    for (const c of this.crates) c.update(dt);
    for (const c of this.caches) c.update(dt);
    for (const r of this.relays) r.update(dt, this.game.time);
  }

  override survey(): void {
    const { story, ui, inventory, player } = this.game;
    for (const c of this.caches) {
      if (c.seen || inventory.weapons.includes(c.def.weapon)) continue;
      const d = this.game.distance(c.site);
      const { call } = c.def;
      const flag = `heard-${c.def.id}`;
      if (call && d < call.range && d > 30 && story.flags.has(call.after) && !story.flags.has(flag)) {
        story.flags.add(flag);
        ui.radio([call.line]);
      }
      if (d < 12 && Math.abs(player.y - c.site.y) < 6) {
        c.seen = true;
        ui.toast(c.def.reveal, "loot");
        this.game.sound("discover", null, 0.7);
      }
    }
  }

  override offers(offer: Offer): void {
    const { ui, sys } = this.game;
    const key = this.game.key("interact");
    for (const n of this.npcs) offer(n.x, n.y, n.z, 3.2, () => ({ key, text: `Talk to ${n.def.name}`, use: () => ui.dialogue(n) }));
    for (const t of this.terminals) offer(t.site.x, t.site.y, t.site.z, 2.6, () => ({ key, text: t.read ? "Read terminal again" : "Read terminal", use: () => ui.terminal(t.site.id) }));
    for (const c of this.crates) if (!c.opened && !c.shattered) offer(c.site.x, c.site.y, c.site.z, 2.6, () => ({ key, text: CRATES[c.site.tier].prompt, use: () => sys.looting.open(c) }));
    for (const c of this.caches) {
      if (c.taken) continue;
      offer(c.site.x, c.site.y, c.site.z, 2.8, () => ({
        key,
        text: c.def.prompt,
        use: () => {
          c.open();
          this.game.sound("crate", c.site);
          sys.pack.grant({ kind: "weapon", id: c.def.weapon });
        },
      }));
    }
    for (const r of this.relays) {
      if (r.severed || (r.def.role === "final" && sys.nexus.hold)) continue;
      const q = r.panel;
      offer(q.x, q.y, q.z, 3, () => this.panel(r, key));
    }
  }

  private panel(r: RelayProp, key: string): Prompt {
    const locked = (text: string): Prompt => ({ key: "", text, use: () => this.game.sound("denied") });
    const { needs, role } = r.def;
    if (needs && this.game.inventory.items[needs.item] === 0) return locked(needs.locked);
    const left = OUTER_RELAYS.length - this.game.story.relays.size;
    if (role === "final" && left > 0) return locked(`Locked until ${left} more relay${left === 1 ? " is" : "s are"} severed`);
    return { key, text: `Hack the ${r.def.name}`, use: () => this.game.ui.hack(r) };
  }

  override load(s: SaveData): void {
    for (const c of this.crates) if (s.world.crates.includes(c.site.id)) c.open(this.game.stage, true);
    for (const c of this.caches) if (s.world.caches?.includes(c.def.id)) c.open(true);
    for (const c of this.canisters) if (s.world.canisters.includes(c.id)) c.clear();
    for (const t of this.terminals) if (s.story.logs.includes(t.site.id)) t.markRead();
    for (const r of this.relays) if (s.story.relays.includes(r.id)) r.sever();
  }

  override save(out: SaveData): void {
    out.world.crates = this.crates.filter((c) => c.opened).map((c) => c.site.id);
    out.world.caches = this.caches.filter((c) => c.taken).map((c) => c.def.id);
    out.world.canisters = this.canisters.filter((c) => !c.alive).map((c) => c.id);
  }

  override dispose(): void {
    for (const n of this.npcs) n.dispose();
    for (const c of this.caches) c.dispose();
  }
}
