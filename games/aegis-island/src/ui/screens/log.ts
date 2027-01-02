import { LOG_AGAIN, LOGS } from "../../content/story/index.ts";
import { el } from "../dom.ts";
import { button } from "../widgets.ts";
import type { Context, View } from "./view.ts";

export function logScreen({ app: a, game }: Context, id: string): View {
  const l = LOGS[id]!;
  const extra = LOG_AGAIN[id];
  const more = extra && game?.story.flags.has(extra.need) ? extra.line : null;
  const root = el("div", { class: "panel narrow term" }, el("h2", {}, l.title), el("p", { class: "by" }, l.author), ...l.body.map((t) => el("p", {}, t)), more ? el("p", {}, more) : null, el("div", { class: "line end" }, button("Close", () => a.back(), "main")));
  return { root };
}
