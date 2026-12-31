import { ACTIONS, ACTION_NAMES, isBindable, keyName, type Action } from "../../content/keys.ts";
import { ROOM_TABS, SETTING_IDS, TABS, defOf, type SettingId, type Settings, type TabId } from "../../content/settings/index.ts";
import { PRESETS } from "../../content/settings/presets.ts";
import { WEAPONS, WEAPON_IDS } from "../../content/weapons.ts";
import type { Input } from "../../game/input.ts";
import { applyPreset, bindKey, defaultSettings, matchPreset, resetTab } from "../../game/settings.ts";
import { el } from "../dom.ts";
import { button } from "../widgets.ts";
import type { Actions, Context, View } from "./view.ts";

let lastTab: TabId = "difficulty";

const GROUPS: readonly (readonly [string, readonly Action[]])[] = [
  ["Moving", ["forward", "back", "left", "right", "jump", "sprint", "crouch"]],
  ["Acting", ["interact", "vehicle", "camera", "lights", "laser", "reload", "emp", "med"]],
  ["Weapons", WEAPON_IDS.map((w) => WEAPONS[w].slot)],
  ["Screens", ["inventory", "map", "guide", "pause"]],
];

/** The settings screen. Every row is generated from the settings table, so a new entry there shows up here by itself. */
export class SettingsScreen implements View {
  readonly root: HTMLElement;
  private readonly app: Actions;
  private readonly input: Input;
  private readonly tabs = el("div", { class: "tabs", role: "tablist", "aria-label": "Settings", "aria-orientation": "vertical" });
  private readonly sheet = el("div", { class: "sheet" });
  private readonly note = el("p", { class: "hint", role: "status" });
  private readonly search = el("input", { type: "search", placeholder: "Find a setting", "aria-label": "Find a setting", autocomplete: "off", spellcheck: false });
  private readonly buttons = new Map<TabId, HTMLElement>();
  private readonly inRun: boolean;
  private tab = lastTab;
  private waiting = false;

  constructor({ app, input, seed, game }: Context) {
    this.app = app;
    this.input = input;
    this.inRun = !!game;
    this.search.addEventListener("input", () => this.fill());
    this.tabs.append(el("h2", {}, "Settings"), this.search);
    for (const [id, name] of TABS) {
      const b = el("button", { type: "button", class: "tab", role: "tab", on: { click: () => this.go(id) } }, name);
      this.buttons.set(id, b);
      this.tabs.append(b);
    }
    this.tabs.append(el("p", { class: "seedline" }, "Island seed ", el("b", {}, String(seed))));
    const file = el("input", { type: "file", accept: "application/json,.json", hidden: true, on: { change: async () => {
      const f = file.files?.[0];
      file.value = "";
      if (!f) return;
      const bad = await app.importSettings(f);
      this.say(bad ?? "Settings loaded from the file.", !!bad);
      this.fill();
    } } });
    this.root = el(
      "div",
      { class: "panel settings" },
      this.tabs,
      this.sheet,
      el("div", { class: "foot" }, button("Export", () => app.exportSettings(), "sm"), button("Import", () => file.click(), "sm"), button("Reset this page", () => this.reset(false), "sm"), button("Reset everything", () => this.reset(true), "sm"), file, this.note, button("Done", () => app.back(), "main")),
    );
    this.fill();
  }

  private get now(): Settings {
    return this.app.settings();
  }

  private say(text: string, bad = false): void {
    this.note.textContent = text;
    this.note.classList.toggle("warn", bad);
  }

  private go(id: TabId): void {
    lastTab = this.tab = id;
    this.search.value = "";
    this.say("");
    this.fill();
    this.sheet.scrollTop = 0;
  }

  private reset(all: boolean): void {
    this.app.change(all ? defaultSettings() : resetTab(this.now, this.tab), true);
    this.say(all ? "Everything is back to its default." : `${TABS.find((t) => t[0] === this.tab)![1]} is back to its defaults.`);
    this.fill();
  }

  private set(id: SettingId, v: unknown, commit = true): void {
    this.app.change({ ...this.now, [id]: v } as Settings, commit);
  }

  private fill(): void {
    this.input.captureKey(null);
    this.waiting = false;
    const query = this.search.value.trim().toLowerCase();
    for (const [id, b] of this.buttons) b.setAttribute("aria-selected", String(!query && id === this.tab));
    const out: (Node | null)[] = [];
    if (query) {
      const words = query.split(/\s+/);
      for (const [tab, name] of TABS) {
        const hits = SETTING_IDS.filter((id) => {
          const d = defOf(id);
          const text = `${name} ${d.section} ${d.label} ${d.note ?? ""}`.toLowerCase();
          return d.tab === tab && words.every((w) => text.includes(w));
        });
        if (hits.length) out.push(el("h3", {}, name), ...hits.map((id) => this.row(id)));
      }
      const keys = ACTIONS.filter((a) => words.every((w) => `keys ${ACTION_NAMES[a]}`.toLowerCase().includes(w)));
      if (keys.length) out.push(el("h3", {}, "Keys"), ...keys.map((a) => this.keyRow(a)));
      if (!out.length) out.push(el("p", { class: "hint" }, `Nothing matches "${this.search.value.trim()}".`));
    } else {
      out.push(el("p", { class: "hint" }, TABS.find((t) => t[0] === this.tab)![2]));
      if (this.app.inRoom() && ROOM_TABS.has(this.tab)) out.push(el("p", { class: "hint warn" }, "Shared rooms run this page at its defaults, so everyone plays the same island. Your choices come back when you play solo."));
      const presets = PRESETS.filter((p) => p.tab === this.tab);
      if (presets.length) {
        const row = el("div", { class: "presets", role: "group", "aria-label": "Presets" });
        for (const p of presets) row.append(el("button", { type: "button", class: "btn sm", "data-preset": p.id, on: { click: () => {
          this.app.change(applyPreset(this.now, p), true);
          this.fill();
        } } }, p.name));
        out.push(row);
      }
      if (this.tab === "keys") for (const [name, actions] of GROUPS) out.push(el("h3", {}, name), ...actions.map((a) => this.keyRow(a)));
      let section = "";
      for (const id of SETTING_IDS) {
        const d = defOf(id);
        if (d.tab !== this.tab) continue;
        if (d.section !== section) out.push(el("h3", {}, (section = d.section)));
        out.push(this.row(id));
      }
    }
    this.sheet.replaceChildren(...out.filter((n): n is Node => !!n));
    this.mark();
  }

  /** Lights up the preset that matches, if one still does. */
  private mark(): void {
    const on = matchPreset(this.now, this.tab);
    for (const b of this.sheet.querySelectorAll<HTMLElement>("[data-preset]")) b.setAttribute("aria-pressed", String(b.dataset.preset === on));
  }

  private row(id: SettingId): HTMLElement {
    const d = defOf(id);
    const key = `s-${id}`;
    const row = el("div", { class: "set", "data-setting": id });
    const value = () => this.now[id] as number | boolean | string;
    const touch = () => {
      row.classList.toggle("changed", value() !== d.def);
      this.mark();
    };
    const undo = el("button", { type: "button", class: "undo", "aria-label": `Reset ${d.label}`, title: "Reset", on: { click: () => {
      this.set(id, d.def);
      row.replaceWith(this.row(id));
      this.mark();
    } } }, "\u21ba");
    const note = id === "quality" && !this.inRun ? "Rebuilds the island when you leave settings" : d.note;
    const small = note ? el("small", { id: `${key}-n` }, note) : null;
    const about = note ? `${key}-n` : undefined;
    if (d.kind === "range") {
      const out = el("output", { for: key }, d.show(value() as number));
      const input = el("input", { type: "range", id: key, min: String(d.min), max: String(d.max), step: String(d.step), "aria-describedby": about, on: {
        input: () => {
          out.textContent = d.show(Number(input.value));
          input.setAttribute("aria-valuetext", out.textContent);
          this.set(id, Number(input.value), false);
          touch();
        },
        change: () => this.set(id, Number(input.value)),
      } });
      input.value = String(value());
      input.setAttribute("aria-valuetext", d.show(value() as number));
      row.append(el("label", { for: key }, d.label, small), input, out, undo);
    } else if (d.kind === "toggle") {
      const input = el("input", { type: "checkbox", id: key, checked: value() as boolean, "aria-describedby": about, on: { change: () => {
        this.set(id, input.checked);
        touch();
      } } });
      row.append(el("label", { for: key }, d.label, small), input, el("span"), undo);
    } else {
      const seg = el("div", { class: `seg ${d.options.length > 4 ? "many" : ""}`, role: "radiogroup", "aria-label": d.label });
      for (const [v, name] of d.options) {
        const b = el("button", { type: "button", role: "radio", "aria-checked": String(value() === v), on: { click: () => {
          for (const o of seg.children) o.setAttribute("aria-checked", String(o === b));
          this.set(id, v);
          touch();
        } } }, name);
        seg.append(b);
      }
      row.append(el("span", { class: "lab" }, d.label, small), seg, undo);
    }
    row.classList.toggle("changed", value() !== d.def);
    return row;
  }

  private keyRow(a: Action): HTMLElement {
    const bind = el("div", { class: "bind" });
    for (const i of [0, 1] as const) {
      const code = this.now.keys[a][i];
      const b = el("button", { type: "button", "aria-label": `${ACTION_NAMES[a]}, ${i ? "second" : "first"} key: ${keyName(code) || "not set"}`, on: { click: () => this.listen(a, i, b) } }, keyName(code) || "\u2013");
      bind.append(b);
    }
    const def = defaultSettings().keys[a];
    const same = def.every((c, i) => c === this.now.keys[a][i]);
    const undo = el("button", { type: "button", class: "undo", "aria-label": `Reset ${ACTION_NAMES[a]}`, title: "Reset", on: { click: () => {
      let s = this.now;
      for (const i of [0, 1] as const) s = bindKey(s, a, i, def[i]).settings;
      this.app.change(s, true);
      this.fill();
    } } }, "\u21ba");
    return el("div", { class: `set ${same ? "" : "changed"}`, "data-key": a }, el("span", { class: "lab" }, ACTION_NAMES[a]), bind, undo);
  }

  private listen(a: Action, i: 0 | 1, b: HTMLButtonElement): void {
    if (this.waiting) {
      this.fill();
      return;
    }
    this.waiting = true;
    b.classList.add("wait");
    b.textContent = "Press a key";
    this.say("Esc cancels. Delete clears it.");
    this.input.captureKey((code) => {
      const cancel = code === "Escape" && a !== "pause";
      if (cancel) this.say("");
      else if (code !== "Delete" && !isBindable(code)) this.say("The browser keeps that key for itself.", true);
      else {
        const clear = code === "Delete";
        const r = bindKey(this.now, a, i, clear ? null : code);
        this.app.change(r.settings, true);
        this.say(r.lost ? `${keyName(code)} was taken from "${ACTION_NAMES[r.lost]}".` : clear ? "Cleared." : `${ACTION_NAMES[a]} is now ${keyName(code)}.`, !!r.lost);
      }
      this.fill();
    });
  }
}
