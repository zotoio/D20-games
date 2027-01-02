import { BIOMES, BIOME_IDS, type BiomeId } from "../../content/biomes.ts";
import { ACTIVE_WORDS, HABITAT_WORDS, SPECIES, SPECIES_BY_ID, TEMPER_WORDS, speciesOf, type Species } from "../../content/species/index.ts";
import type { Game } from "../../game/game.ts";
import type { Genome } from "../../world/breeding.ts";
import { el } from "../dom.ts";
import { button } from "../widgets.ts";
import type { RunContext, View } from "./view.ts";


/** Everything recorded so far, one page per biome. Species you have not met show as outlines. */
export class GuideScreen implements View {
  readonly root: HTMLElement;
  private readonly game: Game;
  private readonly sheet = el("div", { class: "sheet" });
  private readonly tabs = new Map<BiomeId, HTMLElement>();
  private readonly shots = new Map<string, HTMLCanvasElement>();
  private readonly seen = new Map<string, number[]>();
  private page = 0;

  constructor({ app, game }: RunContext) {
    this.game = game;
    for (const key of game.sys.guide.entries) {
      const cut = key.lastIndexOf("-");
      const id = key.slice(0, cut);
      if (SPECIES_BY_ID.has(id)) this.seen.set(id, [...(this.seen.get(id) ?? []), Number(key.slice(cut + 1))].sort((a, b) => a - b));
    }
    const list = el("div", { class: "tabs", role: "tablist", "aria-label": "Field guide", "aria-orientation": "vertical" }, el("h2", {}, "Field guide"));
    for (const b of BIOME_IDS) {
      const all = speciesOf(b);
      const t = el("button", { type: "button", class: "tab", role: "tab", on: { click: () => this.go(b) } }, BIOMES[b].name, el("small", {}, `${all.filter((s) => this.seen.has(s.id)).length}/${all.length}`));
      this.tabs.set(b, t);
      list.append(t);
    }
    list.append(el("p", { class: "seedline" }, `${game.sys.guide.speciesSeen} of ${SPECIES.length} species, ${game.sys.guide.entries.size} variants`), el("p", { class: "hint" }, "Look at a creature for a moment to record it. Each new species is worth a data shard. Animals call when idle, alarmed, fleeing or hurt, and a herd answers when one of them is hit."));
    this.root = el("div", { class: "panel guide" }, list, this.sheet, el("div", { class: "foot" }, el("p", { class: "hint" }, `Variants are bred from the island seed, so island ${game.stage.world.seed} has its own.`), button("Close", () => app.back(), "main")));
    this.go(game.sys.surroundings.biome ?? "coast");
  }

  private go(b: BiomeId): void {
    for (const [id, t] of this.tabs) t.setAttribute("aria-selected", String(id === b));
    const grid = el("div", { class: "beasts" });
    this.sheet.replaceChildren(grid);
    this.sheet.scrollTop = 0;
    const page = ++this.page;
    const todo = speciesOf(b).map((s) => this.card(s, grid));
    // One portrait at a time, so opening the page never stalls.
    const next = () => {
      if (page !== this.page || !this.sheet.isConnected) return;
      todo.shift()?.();
      if (todo.length) setTimeout(next, 0);
    };
    setTimeout(next, 0);
  }

  private shot(g: Genome): HTMLCanvasElement {
    let c = this.shots.get(g.key);
    if (!c) this.shots.set(g.key, (c = this.game.stage.portrait(g, 300, 200)));
    return c;
  }

  private card(s: Species, grid: HTMLElement): () => void {
    const known = this.seen.get(s.id) ?? [];
    const frame = el("div", { class: "shot" });
    const name = el("b", {}, known.length ? s.name : "Not recorded");
    const kin = el("div", { class: "kin" });
    const which = el("p", { class: "facts" });
    const facts = `${HABITAT_WORDS[s.habitat]}. ${ACTIVE_WORDS[s.active]}. ${TEMPER_WORDS[s.temper]}.`;
    grid.append(el("article", { class: `card ${known.length ? "" : "unknown"}`, "data-species": s.id }, frame, name, known.length ? which : null, el("p", {}, known.length ? s.note : `${HABITAT_WORDS[s.habitat]}. ${ACTIVE_WORDS[s.active]}.`), known.length ? el("p", {}, facts) : null, kin));
    const pick = (v: number) => {
      const g = this.game.sys.fauna.wildlife.genome(s, v);
      const c = this.shot(g);
      c.setAttribute("role", "img");
      c.setAttribute("aria-label", known.length ? g.name : "Outline of an unrecorded creature");
      frame.replaceChildren(c);
      which.textContent = `${g.name}${g.rare ? ", rare" : ""}. ${known.length} of ${Math.max(known.length, this.game.settings.variants)} variants`;
      [...kin.children].forEach((b, i) => b.setAttribute("aria-pressed", String(known[i] === v)));
    };
    return () => {
      if (known.length > 1) for (const v of known) {
        const g = this.game.sys.fauna.wildlife.genome(s, v);
        const thumb = el("canvas", { width: 114, height: 80 });
        thumb.getContext("2d")!.drawImage(this.shot(g), 0, 0, 114, 80);
        kin.append(el("button", { type: "button", "aria-label": g.name, title: g.name, on: { click: () => pick(v) } }, thumb));
      }
      pick(known[0] ?? 0);
    };
  }
}
