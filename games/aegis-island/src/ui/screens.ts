import { ITEMS, ITEM_ORDER, MAX_UPGRADE, WEAPONS, WEAPON_ORDER, upgradeCost } from "../game/defs.ts";
import type { Game } from "../game/game.ts";
import type { Npc } from "../game/npcs.ts";
import type { SaveData, Settings } from "../game/save.ts";
import { LOGS } from "../game/story.ts";
import { parseSeed } from "../world/worldgen.ts";
import { el, time } from "./dom.ts";

export interface MultiplayerForm {
  name: string;
  room: string;
  seed: number;
  pvp: boolean;
  chaos: boolean;
}

/** What the screens can ask the app to do. */
export interface Actions {
  resume(): void;
  continueSaved(): void;
  newIsland(seed: number, mode: "story" | "skirmish", chaos: boolean): void;
  multiplayer(form: MultiplayerForm): Promise<string | null>;
  exportSave(): void;
  importSave(file: File): Promise<string | null>;
  saveNow(): void;
  quit(): void;
  open(screen: string): void;
  back(): void;
  settings(): Settings;
  change(s: Settings, commit: boolean): void;
}

const button = (label: string, act: () => void, cls = "", note = "") => el("button", { type: "button", class: `btn ${cls}`, on: { click: act } }, el("span", {}, label), note ? el("small", {}, note) : null);

export const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

const CONTROLS: readonly (readonly [string, string])[] = [
  ["W A S D", "Move, drive"], ["Mouse", "Look, aim the turret"], ["Left / right click", "Fire / aim"], ["Shift", "Sprint, vehicle boost"], ["Space", "Jump, again to jet. Handbrake"], ["C or Ctrl", "Crouch"], ["R", "Reload"], ["1 to 4, wheel", "Weapons"],
  ["E", "Talk, hack, open, drive"], ["F", "Enter or leave a vehicle"], ["V", "Chase or cockpit view"], ["L", "Flashlight, headlights"], ["G", "Throw an EMP charge"], ["H", "Med-stim. Horn when driving"], ["I or Tab", "Inventory"], ["M", "Map"], ["Esc or P", "Pause"],
];

export function controlsList(): HTMLElement {
  return el("dl", { class: "controls" }, ...CONTROLS.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)]));
}

export function titleScreen(a: Actions, save: SaveData | null, seed: number, notice: string): HTMLElement {
  const resume = save ? button("Resume Saved Run", () => a.continueSaved(), "main", `Island ${save.seed}, ${save.story.relays.length} of 4 relays, ${time(save.playSeconds)}`) : null;
  return el(
    "div",
    { class: "title" },
    el("div", { class: "title-in" }, el("h1", {}, "Isle of Aegis"), el("p", { class: "tag" }, "Four relays keep the island awake. Put it to sleep."), notice ? el("p", { class: "notice", role: "alert" }, notice) : null, el("nav", {}, resume, button("New Island", () => a.open("new"), save ? "" : "main"), button("Live Skirmish", () => a.newIsland(seed, "skirmish", true), "", "Chaos Bots, no story"), button("Multiplayer", () => a.open("multiplayer")), button("Settings", () => a.open("settings")))),
    el("p", { class: "seedline" }, "Island seed ", el("b", {}, String(seed))),
  );
}

export function newScreen(a: Actions, seed: number, hasSave: boolean): HTMLElement {
  const input = el("input", { type: "text", id: "seed", value: String(seed), maxLength: 40, autocomplete: "off", spellcheck: false });
  const chaos = el("input", { type: "checkbox", id: "chaos" });
  return el(
    "form",
    {
      class: "panel narrow",
      on: {
        submit: (e: Event) => {
          e.preventDefault();
          a.newIsland(input.value.trim() ? parseSeed(input.value) : randomSeed(), "story", chaos.checked);
        },
      },
    },
    el("h2", {}, "New Island"),
    el("label", { for: "seed" }, "Seed"),
    el("div", { class: "line" }, input, button("Random", () => (input.value = String(randomSeed())))),
    el("p", { class: "hint" }, "A number or any words. The same seed always builds the same island."),
    el("label", { class: "check" }, chaos, el("span", {}, "Chaos Bots", el("small", {}, "Allied and corsair crews roam the island and fight everyone"))),
    hasSave ? el("p", { class: "hint warn" }, "Your saved run will be replaced at the next autosave. Export it first if you want to keep it.") : null,
    el("div", { class: "line end" }, button("Back", () => a.back()), el("button", { type: "submit", class: "btn main" }, el("span", {}, "Land"))),
  );
}

export function multiplayerScreen(a: Actions, seed: number): HTMLElement {
  let stored = "";
  try {
    stored = localStorage.getItem("isle-of-aegis.name") ?? "";
  } catch {
    // Blocked storage only means the name is not remembered.
  }
  const name = el("input", { type: "text", id: "name", value: stored || `Drifter ${Math.floor(Math.random() * 90 + 10)}`, maxLength: 16, required: true, autocomplete: "off" });
  const room = el("input", { type: "text", id: "room", value: new URLSearchParams(location.search).get("room")?.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "AEGIS", maxLength: 8, minLength: 3, pattern: "[A-Za-z0-9]{3,8}", required: true, autocomplete: "off", spellcheck: false });
  const pvp = el("input", { type: "checkbox", id: "pvp" });
  const chaos = el("input", { type: "checkbox", id: "mchaos", checked: true });
  const error = el("p", { class: "hint warn", role: "alert", hidden: true });
  const go = el("button", { type: "submit", class: "btn main" }, el("span", {}, "Join room"));
  return el(
    "form",
    {
      class: "panel narrow",
      on: {
        submit: async (e: Event) => {
          e.preventDefault();
          const clean = name.value.replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 16) || "Drifter";
          try {
            localStorage.setItem("isle-of-aegis.name", clean);
          } catch {
            // See above.
          }
          go.disabled = true;
          error.hidden = true;
          const fail = await a.multiplayer({ name: clean, room: room.value.toUpperCase(), seed, pvp: pvp.checked, chaos: chaos.checked });
          go.disabled = false;
          if (fail) {
            error.textContent = `${fail} You can still play solo with Chaos Bots.`;
            error.hidden = false;
            solo.hidden = false;
          }
        },
      },
    },
    el("h2", {}, "Multiplayer"),
    el("label", { for: "name" }, "Your name"),
    name,
    el("label", { for: "room" }, "Room code"),
    room,
    el("p", { class: "hint" }, "Everyone with the same code shares one island. The first player in picks the island and the rules."),
    el("label", { class: "check" }, pvp, el("span", {}, "Player versus player", el("small", {}, "Off means co-op. Relays count for everyone either way"))),
    el("label", { class: "check" }, chaos, el("span", {}, "Chaos Bots")),
    error,
    el("div", { class: "line end" }, button("Back", () => a.back()), solo, go),
  );
}
const solo = el("button", { type: "button", class: "btn", hidden: true }, el("span", {}, "Play solo"));
export const onSolo = (f: () => void): void => {
  solo.onclick = f;
};

function slider(label: string, value: number, min: number, max: number, step: number, show: (v: number) => string, set: (v: number, commit: boolean) => void): HTMLElement {
  const id = `s-${label.toLowerCase().replaceAll(" ", "-")}`;
  const out = el("output", {}, show(value));
  const input = el("input", {
    type: "range",
    id,
    min: String(min),
    max: String(max),
    step: String(step),
    on: {
      input: () => {
        out.textContent = show(Number(input.value));
        set(Number(input.value), false);
      },
      change: () => set(Number(input.value), true),
    },
  });
  input.value = String(value);
  return el("div", { class: "field" }, el("label", { for: id }, label), input, out);
}

export function settingsScreen(a: Actions, seed: number, inRun: boolean): HTMLElement {
  const s = { ...a.settings() };
  const set = (patch: Partial<Settings>, commit = true) => {
    Object.assign(s, patch);
    a.change({ ...s }, commit);
  };
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const quality = el("div", { class: "seg", role: "radiogroup", "aria-label": "Graphics" });
  for (const q of ["low", "medium", "high"] as const) {
    const b = el("button", {
      type: "button",
      role: "radio",
      "aria-checked": String(s.quality === q),
      on: {
        click: () => {
          for (const o of quality.children) o.setAttribute("aria-checked", String(o === b));
          set({ quality: q });
        },
      },
    }, q[0]!.toUpperCase() + q.slice(1));
    quality.append(b);
  }
  const check = (label: string, note: string, key: "shadows" | "shake") => {
    const c = el("input", { type: "checkbox", checked: s[key], on: { change: () => set({ [key]: c.checked }) } });
    return el("label", { class: "check" }, c, el("span", {}, label, note ? el("small", {}, note) : null));
  };
  return el(
    "div",
    { class: "panel narrow" },
    el("h2", {}, "Settings"),
    el("div", { class: "field" }, el("span", { class: "lab" }, "Graphics"), quality, el("output")),
    inRun ? el("p", { class: "hint" }, "Changing graphics rebuilds the island when you close this. It takes a few seconds and keeps your run.") : null,
    slider("Render scale", s.renderScale, 0.5, 1.25, 0.05, pct, (v, c) => set({ renderScale: v }, c)),
    check("Shadows", "", "shadows"),
    slider("Look sensitivity", s.sensitivity, 0.2, 3, 0.05, (v) => v.toFixed(2), (v, c) => set({ sensitivity: v }, c)),
    slider("Field of view", s.fov, 60, 105, 1, (v) => String(v), (v, c) => set({ fov: v }, c)),
    check("Camera shake and head bob", "", "shake"),
    slider("Master volume", s.master, 0, 1, 0.05, pct, (v, c) => set({ master: v }, c)),
    slider("Effects volume", s.sfx, 0, 1, 0.05, pct, (v, c) => set({ sfx: v }, c)),
    slider("Music volume", s.music, 0, 1, 0.05, pct, (v, c) => set({ music: v }, c)),
    el("p", { class: "seedline" }, "Island seed ", el("b", {}, String(seed))),
    el("div", { class: "line end" }, button("Done", () => a.back(), "main")),
  );
}

export function pauseScreen(a: Actions, g: Game): HTMLElement {
  const note = el("p", { class: "hint", role: "status" });
  const file = el("input", {
    type: "file",
    accept: "application/json,.json",
    hidden: true,
    on: {
      change: async () => {
        const f = file.files?.[0];
        file.value = "";
        if (!f) return;
        note.textContent = (await a.importSave(f)) ?? "";
        note.classList.add("warn");
      },
    },
  });
  return el(
    "div",
    { class: "panel pause" },
    el(
      "div",
      { class: "pause-menu" },
      el("h2", {}, "Paused"),
      el("nav", {}, button("Resume", () => a.resume(), "main"), button("Settings", () => a.open("settings")), g.net ? null : button("Save now", () => { a.saveNow(); note.classList.remove("warn"); note.textContent = "Run saved in this browser."; }), button("Export save", () => a.exportSave()), g.net ? null : button("Import save", () => file.click()), g.net ? null : button("New Island", () => a.open("new")), button("Quit to title", () => a.quit())),
      file,
      note,
      el("p", { class: "seedline" }, g.net ? `Room ${g.net.room}, island ` : "Island seed ", el("b", {}, String(g.stage.world.seed))),
    ),
    el("div", {}, el("h3", {}, "Controls"), controlsList()),
  );
}

export function inventoryScreen(a: Actions, g: Game, redraw: () => void): HTMLElement {
  const inv = g.inventory;
  const weapons = WEAPON_ORDER.map((w) => {
    const d = WEAPONS[w];
    const own = inv.weapons.includes(w);
    if (!own) return el("li", { class: "gunrow none" }, el("div", { class: "who" }, el("b", {}, d.name), el("small", {}, { rifle: "", scatter: "In the camp crates", rail: "Sable trades for it at the Slag Gate", arc: "Rourke has one, on the city edge" }[w])));
    const lv = inv.upgrades[w];
    const cost = upgradeCost(lv);
    const held = g.weapons.current === w;
    return el(
      "li",
      { class: `gunrow ${held ? "held" : ""}` },
      el("div", { class: "who" }, el("b", {}, d.name), el("small", {}, d.blurb)),
      el("div", { class: "stat" }, el("span", {}, `${inv.ammo[w].mag} / ${inv.ammo[w].reserve}`), el("span", { class: "lv", "aria-label": `Tuning ${lv} of ${MAX_UPGRADE}` }, ...Array.from({ length: MAX_UPGRADE }, (_, i) => el("i", { class: i < lv ? "on" : "" })))),
      el(
        "div",
        { class: "line" },
        el("button", { type: "button", class: "btn sm", disabled: held, on: { click: () => { g.weapons.equip(w); a.resume(); } } }, el("span", {}, held ? "Held" : "Equip")),
        el("button", { type: "button", class: "btn sm", disabled: lv >= MAX_UPGRADE || inv.items.shard < cost, on: { click: () => { if (g.upgrade(w)) redraw(); } } }, el("span", {}, lv >= MAX_UPGRADE ? "Fully tuned" : `Tune +15% (${cost} shards)`)),
      ),
    );
  });
  const items = ITEM_ORDER.map((id) => {
    const it = ITEMS[id];
    const n = inv.items[id];
    return el(
      "li",
      { class: `itemrow ${n ? "" : "none"}` },
      el("b", { class: "count" }, String(n)),
      el("div", { class: "who" }, el("b", {}, it.name, it.key ? el("span", { class: "key" }, it.key) : null), el("small", {}, it.blurb)),
      it.use ? el("button", { type: "button", class: "btn sm", disabled: n === 0, on: { click: () => { const used = g.useItem(id); if (used && id === "emp") a.resume(); else redraw(); } } }, el("span", {}, it.use)) : null,
    );
  });
  const logs = [...g.story.logs].filter((l) => LOGS[l]);
  return el(
    "div",
    { class: "panel inv" },
    el("section", {}, el("h2", {}, "Weapons"), el("ul", {}, ...weapons)),
    el("section", {}, el("h2", {}, "Field kit"), el("ul", {}, ...items), el("h3", {}, `Recovered logs, ${logs.length} of ${Object.keys(LOGS).length}`), el("div", { class: "logs" }, ...(logs.length ? logs.map((l) => el("button", { type: "button", class: "link", on: { click: () => a.open(`log:${l}`) } }, LOGS[l]!.title)) : [el("p", { class: "hint" }, "Read the terminals you find across the island.")]))),
    el("div", { class: "line end full" }, button("Close", () => a.resume(), "main")),
  );
}

export function mapScreen(a: Actions, canvas: HTMLCanvasElement, clear: () => void): HTMLElement {
  const key = (cls: string, text: string) => el("li", {}, el("i", { class: cls }), text);
  return el(
    "div",
    { class: "panel map" },
    canvas,
    el("aside", {}, el("h2", {}, "Island map"), el("ul", { class: "legend" }, key("me", "You"), key("npc", "People"), key("veh", "Vehicle"), key("relay", "Relay"), key("foe", "AEGIS machine"), key("way", "Waypoint"), key("cave", "Tunnel")), el("p", { class: "hint" }, "Click to set a waypoint. Click it again to clear it. Scroll to zoom, drag to pan."), button("Clear waypoint", clear), button("Close", () => a.resume(), "main")),
  );
}

export function terminalScreen(a: Actions, id: string): HTMLElement {
  const l = LOGS[id]!;
  return el("div", { class: "panel narrow term" }, el("h2", {}, l.title), el("p", { class: "by" }, l.author), ...l.body.map((t) => el("p", {}, t)), el("div", { class: "line end" }, button("Close", () => a.back(), "main")));
}

/** Conversation panel. Number keys pick options. */
export class DialoguePanel {
  readonly root: HTMLElement;
  private readonly npc: Npc;
  private readonly game: Game;
  private readonly close: () => void;
  private picks: (() => void)[] = [];

  constructor(npc: Npc, game: Game, close: () => void) {
    this.npc = npc;
    this.game = game;
    this.close = close;
    this.root = el("div", { class: "talk" });
    this.go((npc.def.start.find((s) => game.check(s.if)) ?? npc.def.start.at(-1)!).node);
  }

  private go(node: string): void {
    const n = this.npc.def.nodes[node];
    if (!n) {
      this.close();
      return;
    }
    const options = n.options.filter((o) => this.game.check(o.if));
    this.picks = options.map((o) => () => {
      this.game.choose(o);
      if (o.next) this.go(o.next);
      else this.close();
    });
    this.root.replaceChildren(
      el("div", { class: "talk-in" }, el("p", { class: "who" }, el("b", {}, this.npc.def.name), el("small", {}, this.npc.def.role)), el("p", { class: "line-text" }, n.text), el("ol", {}, ...options.map((o, i) => el("li", {}, el("button", { type: "button", on: { click: () => this.picks[i]!() } }, el("span", { class: "key" }, String(i + 1)), o.label))))),
    );
    (this.root.querySelector("button") as HTMLButtonElement | null)?.focus({ preventScroll: true });
  }

  pick(i: number): void {
    this.picks[i]?.();
  }
}

export function victoryScreen(a: Actions, g: Game): HTMLElement {
  return el(
    "div",
    { class: "panel narrow win" },
    el("h2", {}, "AEGIS is silent"),
    el("p", {}, "The rotors stop first. Then the lights, one block at a time. For the first time in six years the loudest thing on the island is the sea."),
    el("dl", { class: "controls" }, el("dt", {}, "Time ashore"), el("dd", {}, time(g.playSeconds)), el("dt", {}, "Machines destroyed"), el("dd", {}, String(g.story.kills)), el("dt", {}, "Logs recovered"), el("dd", {}, `${g.story.logs.size} of ${Object.keys(LOGS).length}`), el("dt", {}, "Island seed"), el("dd", {}, String(g.stage.world.seed))),
    el("div", { class: "line end" }, g.net ? null : button("New Island", () => a.open("new")), button("Stay a while", () => a.resume(), "main")),
  );
}
