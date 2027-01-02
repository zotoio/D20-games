import type { ItemId } from "../../content/items.ts";
import { FINAL_RELAY, OUTER_RELAYS, RELAYS, RELAY_IDS, type RelayId } from "../../content/relays.ts";
import { LOGS, LOG_KNOW, ON_FLAG, RADIO, RELAY_RADIO, type DialogueOption } from "../../content/story/index.ts";
import { clamp } from "@demos/core";
import type { Game } from "../game.ts";
import type { RelayProp } from "../props/relay.ts";
import type { SaveData } from "../save.ts";
import { System } from "../system.ts";

/** The story: flags, conversations, discoveries, relays, and how alert AEGIS is. */
export class Progress extends System {
  constructor(game: Game) {
    super(game);
    const { bus, story } = game;
    bus.on("machineDown", ({ machine, by }) => {
      if (!game.isMine(by)) return;
      story.kills++;
      this.raise(machine.def.alarm);
      if (story.kills === 1 && game.mode === "story") game.ui.radio(RADIO.firstBlood);
    });
    bus.on("botDown", ({ bot, by }) => {
      if (!game.isMine(by)) return;
      story.kills++;
      if (bot.homeTeam === game.player.team && !bot.betrayed) game.ui.toast("That was one of ours", "warn");
    });
    bus.on("playerBack", () => {
      story.alert = Math.max(story.relays.size, story.alert - 1);
    });
  }

  /** Whether every condition holds. "!" negates, "@shard3" needs that many shards, "relay-city" needs it cut. */
  check(conditions: readonly string[] | undefined): boolean {
    return (conditions ?? []).every((c) => (c.startsWith("!") ? !this.holds(c.slice(1)) : this.holds(c)));
  }

  private holds(c: string): boolean {
    const { story, inventory, won } = this.game;
    if (c.startsWith("@shard")) return inventory.items.shard >= Number(c.slice(6));
    if (c.startsWith("relay-")) return story.relays.has(c.slice(6) as RelayId);
    return c === "won" ? won : story.flags.has(c);
  }

  /** Applies everything a line of dialogue does. */
  choose(o: DialogueOption): void {
    const { inventory, sys } = this.game;
    for (const f of o.set ?? []) this.flag(f);
    for (const [id, n] of Object.entries(o.take ?? {})) inventory.items[id as ItemId] = Math.max(0, inventory.items[id as ItemId] - n);
    for (const [id, n] of Object.entries(o.give ?? {})) sys.pack.grant({ kind: "item", id: id as ItemId, n });
    if (o.weapon) sys.pack.grant({ kind: "weapon", id: o.weapon });
    if (o.ammo) sys.pack.restock();
    for (const r of o.reveal ?? []) this.discover(r, true);
  }

  private flag(f: string): void {
    const { story, ui } = this.game;
    const first = ON_FLAG[f];
    if (first && !story.flags.has(f)) {
      for (const id of first.reveals) if (this.game.stage.world.landmarks.some((l) => l.id === id)) story.landmarks.add(id);
      ui.radio(RADIO[first.radio]);
    }
    story.flags.add(f);
  }

  discover(id: string, told = false): void {
    const { story, ui, stage } = this.game;
    const l = stage.world.landmarks.find((q) => q.id === id);
    if (!l || story.landmarks.has(id)) return;
    story.landmarks.add(id);
    ui.toast(told ? `Marked on your map: ${l.name}` : `Discovered ${l.name}`);
    this.game.sound("discover", null, 0.8);
  }

  readTerminal(id: string): void {
    const { story, sys } = this.game;
    const first = !story.logs.has(id);
    story.logs.add(id);
    sys.scenery.terminals.find((t) => t.site.id === id)?.markRead();
    if (!first) return;
    const know = LOG_KNOW[id];
    if (know) this.flag(know);
    if (id === "log-bunk") this.game.ui.radio(RADIO.bunkHeard);
    const reveals = LOGS[id]?.reveals;
    if (reveals) this.discover(reveals, true);
    sys.pack.grant({ kind: "item", id: "shard", n: 1 });
  }

  /** Called when the hacking overlay finishes. */
  hacked(r: RelayProp, ok: boolean): void {
    if (!ok) {
      this.raise(0.5);
      this.game.sound("alarm", r.site);
      this.game.ui.toast("Lockout tripped. AEGIS heard that.", "warn");
    } else if (r.def.role === "final") this.game.sys.nexus.start();
    else {
      this.cut(r.id, null);
      this.game.bus.emit("relayHacked", { id: r.id });
    }
  }

  /** `by` names another player, or is null when it was this one. */
  cut(id: RelayId, by: string | null): void {
    const { story, ui, sys } = this.game;
    if (story.relays.has(id)) return;
    if (id === FINAL_RELAY) {
      this.finish();
      return;
    }
    const { site } = sys.scenery.relay(id);
    story.relays.add(id);
    sys.scenery.relay(id).sever();
    this.game.stage.fx.explosion({ x: site.x, y: site.y + 3, z: site.z }, 9, "emp");
    this.game.sound("relay-down");
    sys.camera.shake(0.5);
    const down = story.relays.size;
    ui.banner(`${RELAYS[id].name} severed`, by ? `Cut by ${by}` : `${down} of ${RELAY_IDS.length} relays down`);
    ui.radio(RELAY_RADIO[id]);
    if (id === "city") {
      ui.radio(RADIO.cityQuiet);
      if (story.flags.has("k-bunk") || story.flags.has("k-cover")) ui.radio(RADIO.cityPath);
    }
    if (down === OUTER_RELAYS.length) ui.radio(RADIO.threeDown);
    story.alert = Math.max(story.alert, down + 0.4);
    this.game.bus.emit("relayCut", { id });
  }

  private finish(): void {
    const { story, ui, sys } = this.game;
    for (const id of RELAY_IDS) story.relays.add(id);
    for (const r of sys.scenery.relays) r.sever();
    story.alert = 0;
    const { site } = sys.scenery.relay(FINAL_RELAY);
    this.game.sound("relay-down");
    sys.camera.shake(1);
    this.game.stage.fx.explosion({ x: site.x, y: site.y + 5, z: site.z }, 16, "emp");
    this.game.bus.emit("silenced", { at: site });
    ui.radio(RELAY_RADIO[FINAL_RELAY]);
    ui.won();
  }

  raise(k: number): void {
    if (!this.game.won) this.game.story.alert = Math.min(5, this.game.story.alert + k * this.game.settings.alertGain);
  }

  override begin(): void {
    this.game.story.landmarks.add("camp");
    this.game.ui.radio(this.game.mode === "story" ? RADIO.start : RADIO.skirmish);
  }

  override load({ story: s }: SaveData): void {
    const { story } = this.game;
    for (const r of s.relays) story.relays.add(r);
    for (const l of s.logs) story.logs.add(l);
    for (const f of s.flags) story.flags.add(f);
    for (const l of s.landmarks) story.landmarks.add(l);
    story.alert = s.alert;
    story.kills = s.kills;
    story.waypoint = s.waypoint;
  }

  override save(out: SaveData): void {
    const s = this.game.story;
    out.story = { relays: [...s.relays], logs: [...s.logs], flags: [...s.flags], landmarks: [...s.landmarks], alert: clamp(s.alert, 0, 5), kills: s.kills, waypoint: s.waypoint };
  }
}
