import "@fontsource/martian-mono/latin-400.css";
import "@fontsource/martian-mono/latin-500.css";
import "@fontsource/saira-semi-condensed/latin-400.css";
import "@fontsource/saira-semi-condensed/latin-500.css";
import "@fontsource/saira-semi-condensed/latin-600.css";
import "./ui/style.css";
import { App } from "./app/app.ts";
import { el } from "./ui/dom.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const ui = document.querySelector<HTMLElement>("#ui")!;

try {
  // The instruments are drawn on canvases, which do not wait for a font by themselves.
  await Promise.race([Promise.all(["500 14px 'Martian Mono'", "500 14px 'Saira Semi Condensed'", "600 14px 'Saira Semi Condensed'"].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 1500))]);
  const app = new App(canvas, ui);
  document.querySelector("#boot")?.remove();
  if (import.meta.env.DEV || new URLSearchParams(location.search).get("qa") === "1") {
    const { installHooks } = await import("./qa/hooks.ts");
    installHooks(app);
  }
} catch (e) {
  console.error(e);
  ui.replaceChildren(el("section", { class: "screen narrow", role: "alert" }, el("header", {}, el("h2", {}, "Helios Drift could not start")), el("p", {}, "This browser did not provide WebGL 2. Turn on hardware acceleration, or try a current version of Chrome, Edge, Firefox or Safari.")));
}
