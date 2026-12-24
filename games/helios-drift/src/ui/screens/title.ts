import { credits } from "../../view/screens/format.ts";
import { button, el, type Child } from "../dom.ts";
import { keyList, settingRows } from "./pause.ts";
import { Screen, type Host } from "./screen.ts";

type Page = "home" | "new" | "settings" | "keys";

export class TitleScreen extends Screen {
  override readonly closes = false;
  private page: Page = "home";
  private said: string;
  private seed: string;

  constructor(host: Host, said = "") {
    super(host, "Helios Drift", "title");
    this.said = said;
    this.seed = String(host.suggested);
  }

  protected body(): Child[] {
    return [el("div", { class: "masthead" }, el("h1", {}, "Helios Drift"), el("p", {}, "One star, eight worlds, no shortcuts. You live aboard.")), el("div", { class: "column" }, ...this.pages[this.page]())];
  }

  private go(p: Page): () => void {
    return this.act(() => {
      this.page = p;
      this.said = "";
    });
  }

  private readonly pages: Readonly<Record<Page, () => Child[]>> = {
    home: () => {
      const { saved } = this.host;
      const file = el("input", { type: "file", accept: "application/json,.json", hidden: true, on: { change: () => void this.load(file) } });
      return [
        saved && el("button", { type: "button", class: "button main resume", "data-key": "carry", on: { click: () => this.host.carryOn() } }, "Carry on", el("span", {}, `The ${saved.ship}, ${saved.place}. Day ${saved.day}, ${credits(saved.credits)} credits.`)),
        button("New career", saved ? this.go("new") : () => this.host.begin(Number(this.seed)), { main: !saved }),
        button("Load a save from a file", () => file.click()),
        file,
        button("Settings", this.go("settings")),
        button("Controls", this.go("keys")),
        button("Watch the intro", () => this.host.watch()),
        this.said && el("p", { class: "warn", role: "status" }, this.said),
        matchMedia("(hover: none) and (pointer: coarse)").matches && el("p", { class: "warn" }, "This needs a keyboard and a mouse. You can look around here, but not fly."),
      ];
    },
    new: () => [
      el("p", {}, "A new career replaces the one saved on this machine. Export it first if you want to keep it."),
      el("label", { class: "slide" }, el("span", {}, "System number"), el("input", { type: "number", min: "0", max: "99999", value: this.seed, on: { input: (e: Event) => { this.seed = (e.target as HTMLInputElement).value; } } })),
      el("p", { class: "note" }, "The same number always makes the same worlds, orbits and markets."),
      el("div", { class: "row" }, button("Start", () => this.host.begin(Math.min(99999, Math.max(0, Math.floor(Number(this.seed)) || 0))), { main: true }), button("Export the old one", () => this.host.exportSave()), button("Back", this.go("home"))),
    ],
    settings: () => [el("div", { class: "scroll", "data-scroll": "" }, ...settingRows(this.host, () => this.draw())), button("Back", this.go("home"))],
    keys: () => [el("div", { class: "scroll", "data-scroll": "" }, keyList()), button("Back", this.go("home"))],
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
