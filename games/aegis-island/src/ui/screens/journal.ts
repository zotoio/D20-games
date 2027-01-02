import { LOGS } from "../../content/story/index.ts";
import { activeQuest, finishedQuests } from "../../game/quest.ts";
import { el } from "../dom.ts";
import { button } from "../widgets.ts";
import type { RunContext, View } from "./view.ts";

/** Local goals and recovered logs. Never lists knowledge flags or ending names. */
export function journalScreen({ app: a, game: g }: RunContext): View {
  const step = activeQuest(g);
  const done = finishedQuests(g);
  const logs = [...g.story.logs].filter((l) => LOGS[l]);
  const root = el(
    "div",
    { class: "panel narrow journal" },
    el("h2", {}, "Field journal"),
    el("h3", {}, "Current job"),
    el("p", {}, step ? step.title : "No open job."),
    el("p", { class: "hint" }, step ? step.detail : "Roam, or start a new island."),
    el("h3", {}, "Done"),
    done.length ? el("ul", { class: "logs" }, ...done.map((s) => el("li", {}, s.title))) : el("p", { class: "hint" }, "Nothing logged yet."),
    el("h3", {}, `Recovered logs, ${logs.length} of ${Object.keys(LOGS).length}`),
    el("div", { class: "logs" }, ...(logs.length ? logs.map((l) => el("button", { type: "button", class: "link", on: { click: () => a.open(`log:${l}`) } }, LOGS[l]!.title)) : [el("p", { class: "hint" }, "Read the terminals you find. The journal does not mark them.")])),
    el("p", { class: "hint" }, "Help and the field guide explain controls and wildlife. They do not explain the island."),
    el("div", { class: "line end" }, button("Close", () => a.back(), "main")),
  );
  return { root };
}
