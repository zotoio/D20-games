import { SPECIES, SPECIES_BY_ID } from "../../content/species/index.ts";
import type { Game } from "../game.ts";
import type { SaveData } from "../save.ts";
import { System } from "../system.ts";
import type { Creature } from "../wildlife/creature.ts";

/** The field guide: creatures go in once they have been watched for a moment. */
export class Guide extends System {
  /** Everything recorded, as species-variant. */
  readonly entries = new Set<string>();
  /** The creature being looked at, if any. */
  watching: Creature | null = null;

  constructor(game: Game) {
    super(game);
    game.bus.on("creatureDown", ({ creature }) => {
      if (this.watching === creature) this.watching = null;
    });
  }

  get speciesSeen(): number {
    return new Set([...this.entries].map((k) => k.replace(/-\d+$/, "")).filter((k) => SPECIES_BY_ID.has(k))).size;
  }

  override survey(): void {
    const { player, sys, settings } = this.game;
    const seen = player.alive ? sys.fauna.wildlife.inView(settings.guideRange) : null;
    const steady = seen === this.watching;
    this.watching = seen;
    if (seen && steady && !this.entries.has(seen.genome.key)) this.record(seen);
  }

  private record({ species: s, genome: g }: Creature): void {
    const { ui, sys } = this.game;
    const known = [...this.entries].some((k) => k.startsWith(`${s.id}-`));
    this.entries.add(g.key);
    if (known) {
      ui.toast(`New variant: ${g.name}`);
      return;
    }
    this.game.sound("discover", null, 0.7);
    ui.toast(`Field guide: ${s.name}. ${this.speciesSeen} of ${SPECIES.length} species`, "loot");
    sys.pack.grant({ kind: "item", id: "shard", n: 1 });
  }

  override load(s: SaveData): void {
    for (const g of s.guide ?? []) this.entries.add(g);
  }

  override save(out: SaveData): void {
    out.guide = [...this.entries];
  }
}
