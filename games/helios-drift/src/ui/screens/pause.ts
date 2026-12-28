import { ACTIONS, KEYS } from "../../content/keys.ts";
import { SETTINGS, SETTING_IDS, type SettingId, type Settings } from "../../content/settings.ts";
import { metres } from "../../view/screens/format.ts";
import { BODIES } from "../../content/bodies.ts";
import { button, el, fact, key, num, type Child } from "../dom.ts";
import { Screen, type Host } from "./screen.ts";

/** One row for each setting, whatever kind it is. */
export function settingRows(host: Host, redraw: () => void): HTMLElement[] {
  return SETTING_IDS.map((id) => {
    const d = SETTINGS[id];
    const value = host.settings[id];
    const set = (v: unknown, done = true) => {
      host.change(id, v as Settings[SettingId]);
      if (done) redraw();
    };
    let control: HTMLElement;
    if (d.kind === "range") {
      const out = el("output", { class: "num" }, d.show(value as number));
      control = el("span", { class: "range" }, el("input", { type: "range", id: `set-${id}`, "data-key": `set-${id}`, min: String(d.min), max: String(d.max), step: String(d.step), value: String(value), on: { input: (e: Event) => {
        const v = Number((e.target as HTMLInputElement).value);
        out.textContent = d.show(v);
        set(v, false);
      } } }), out);
    } else if (d.kind === "toggle") control = el("input", { type: "checkbox", id: `set-${id}`, "data-key": `set-${id}`, checked: value as boolean, on: { change: (e: Event) => set((e.target as HTMLInputElement).checked) } });
    else control = el("span", { class: "choice", role: "group", "aria-label": d.label }, ...d.options.map(([v, label]) => el("button", { type: "button", class: `pick${v === value ? " on" : ""}`, "aria-pressed": String(v === value), "data-key": `set-${id}-${v}`, on: { click: () => set(v) } }, label)));
    return el("div", { class: "setting" }, el("label", { for: `set-${id}` }, d.label, "note" in d && el("span", { class: "note" }, d.note)), control);
  });
}

export const keyList = (): HTMLElement =>
  el("dl", { class: "keys" }, ...[["Mouse", "Steer, look"], ["Left button", "Fire, cut, mine"], ["Right button", "Look around from the seat, tractor"], ...ACTIONS.map((a) => [KEYS[a].show, KEYS[a].label])].flatMap(([k, t]) => [el("dt", {}, key(k!)), el("dd", {}, t)]));

type Side = "log" | "settings" | "keys";
const SIDES: Readonly<Record<Side, string>> = { log: "Logbook", settings: "Settings", keys: "Controls" };

export class PauseScreen extends Screen {
  private side: Side = "log";
  private said = "";

  constructor(host: Host) {
    super(host, "Paused", "wide");
  }

  protected body(): Child[] {
    const file = el("input", { type: "file", accept: "application/json,.json", hidden: true, on: { change: () => void this.load(file) } });
    return [
      this.head("Paused"),
      el("div", { class: "split side" },
        el("div", { class: "pane menu" },
          button("Back to the ship", () => this.host.resume(), { main: true }),
          button("Save", this.act(() => { this.said = this.host.save() ? "Saved." : "This browser would not store the save."; })),
          button("Export save to a file", () => this.host.exportSave()),
          button("Load a save from a file", () => file.click()),
          file,
          button("Save and leave", () => this.host.quit()),
          el("p", { class: "note", role: "status" }, this.said || "Your career also saves itself at every dock, landing and departure.")),
        el("div", { class: "pane" },
          el("nav", { class: "tabs", role: "tablist" }, ...(Object.keys(SIDES) as Side[]).map((s) => el("button", { type: "button", role: "tab", "aria-selected": String(s === this.side), "data-key": `side-${s}`, class: s === this.side ? "on" : "", on: { click: this.act(() => { this.side = s; }) } }, SIDES[s]))),
          el("div", { class: "scroll grow", "data-scroll": "" }, ...this.sides[this.side]()))),
    ];
  }

  private readonly sides: Readonly<Record<Side, () => Child[]>> = {
    log: () => {
      const { log, credits, played } = this.game.state;
      return [
        el("dl", { class: "facts" }, fact("Credits", num(Math.round(credits).toLocaleString("en-US"))), fact("Earned", num(log.earned.toLocaleString("en-US"))), fact("Crossings", num(log.crossings)), fact("Flown between worlds", num(metres(log.metres))), fact("Ore cut", num(log.mined, "units")), fact("Hostiles destroyed", num(log.kills)), fact("Rescues", num(log.rescues)), fact("At the controls", num(Math.round(played / 60), "min"))),
        el("p", { class: "note" }, `Visited: ${log.visited.map((b) => BODIES[b].name).join(", ")}.`),
      ];
    },
    settings: () => settingRows(this.host, () => this.draw()),
    keys: () => [
      keyList(),
      el("h3", {}, "Foraging"),
      el("p", { class: "note" }, `Edible plants glow faintly on planetary surfaces. On foot with the cutter beam, hold the left mouse button on one to gather provisions or organics into your suit. They regrow after a while. If your suit is full, the plant stays and you must walk aboard to stow cargo first.`),
      el("h3", {}, "Hunting"),
      el("p", { class: "note" }, `Wildlife grazes, glides or wanders on habitable worlds. On foot, press ${KEYS.mode.show} to switch the cutter to pulse and hunt or defend; ship guns also work in flight. Walk over dropped resources and provisions to collect them. Eat provisions from the manifest (${KEYS.cargo.show}) to restore health and ship supplies. Crouching (${KEYS.down.show}) makes you harder to notice. You are safe aboard your ship and at surface stations.`),
    ],
  };

  private async load(f: HTMLInputElement): Promise<void> {
    const file = f.files?.[0];
    if (!file) return;
    const no = await this.host.importSave(file);
    if (!no) return;
    this.said = no;
    this.draw();
  }
}
