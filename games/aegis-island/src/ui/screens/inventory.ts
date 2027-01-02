import { ITEMS, ITEM_IDS } from "../../content/items.ts";
import { LOGS } from "../../content/story/index.ts";
import { MAX_UPGRADE, WEAPONS, WEAPON_HELP, WEAPON_IDS, upgradeCost } from "../../content/weapons.ts";
import { el } from "../dom.ts";
import { button } from "../widgets.ts";
import type { RunContext, View } from "./view.ts";

export function inventoryScreen({ app: a, game: g }: RunContext): View {
  const redraw = () => a.open("inventory");
  const inv = g.inventory;
  const weapons = WEAPON_IDS.map((w) => {
    const d = WEAPONS[w];
    const own = inv.weapons.includes(w);
    if (!own) return el("li", { class: "gunrow none" }, el("div", { class: "who" }, el("b", {}, d.name), el("small", {}, d.hint)));
    const lv = inv.upgrades[w];
    const cost = upgradeCost(lv);
    const held = g.sys.arsenal.weapons.current === w;
    const help = WEAPON_HELP[w];
    return el(
      "li",
      { class: `gunrow ${held ? "held" : ""}` },
      el("div", { class: "who" }, el("b", {}, d.name), el("small", {}, `${d.blurb} ${help.fire} ${help.ads} ${help.reload} ${help.special}`)),
      el("div", { class: "stat" }, el("span", {}, `${inv.ammo[w].mag} / ${inv.ammo[w].reserve}`), el("span", { class: "lv", "aria-label": `Tuning ${lv} of ${MAX_UPGRADE}` }, ...Array.from({ length: MAX_UPGRADE }, (_, i) => el("i", { class: i < lv ? "on" : "" })))),
      el(
        "div",
        { class: "line" },
        el("button", { type: "button", class: "btn sm", disabled: held, on: { click: () => { g.sys.arsenal.weapons.equip(w); a.resume(); } } }, el("span", {}, held ? "Held" : "Equip")),
        el("button", { type: "button", class: "btn sm", disabled: lv >= MAX_UPGRADE || inv.items.shard < cost, on: { click: () => { if (g.sys.pack.upgrade(w)) redraw(); } } }, el("span", {}, lv >= MAX_UPGRADE ? "Fully tuned" : `Tune +15% (${cost} shards)`)),
      ),
    );
  });
  const items = ITEM_IDS.map((id) => {
    const it = ITEMS[id];
    const n = inv.items[id];
    return el(
      "li",
      { class: `itemrow ${n ? "" : "none"}` },
      el("b", { class: "count" }, String(n)),
      el("div", { class: "who" }, el("b", {}, it.name, it.key ? el("span", { class: "key" }, g.key(it.key)) : null), el("small", {}, it.blurb)),
      it.use ? el("button", { type: "button", class: "btn sm", disabled: n === 0, on: { click: () => { const used = g.sys.pack.use(id); if (used && it.closes) a.resume(); else redraw(); } } }, el("span", {}, it.use)) : null,
    );
  });
  const logs = [...g.story.logs].filter((l) => LOGS[l]);
  const root = el(
    "div",
    { class: "panel inv" },
    el("section", {}, el("h2", {}, "Weapons"), el("ul", {}, ...weapons)),
    el("section", {}, el("h2", {}, "Field kit"), el("ul", {}, ...items), el("h3", {}, `Recovered logs, ${logs.length} of ${Object.keys(LOGS).length}`), el("div", { class: "logs" }, ...(logs.length ? logs.map((l) => el("button", { type: "button", class: "link", on: { click: () => a.open(`log:${l}`) } }, LOGS[l]!.title)) : [el("p", { class: "hint" }, "Read the terminals you find across the island.")])), el("div", { class: "line" }, button("Field journal", () => a.open("journal")))),
    el("div", { class: "line end full" }, button("Close", () => a.resume(), "main")),
  );
  return { root };
}
