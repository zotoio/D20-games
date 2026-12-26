import "@fontsource/barlow-condensed/latin-500.css";
import "@fontsource/barlow-condensed/latin-600.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/unbounded/latin-700.css";
import "@fontsource/unbounded/latin-800.css";
import "@fontsource/unbounded/latin-900.css";
import "./ui/style.css";
import { App } from "./app/app.ts";
import { loadPhysics } from "./game/chart.ts";
import { el } from "./ui/dom.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const ui = document.querySelector<HTMLElement>("#ui")!;

try {
  // The hologram is drawn on a canvas, which does not wait for a font by itself.
  const fonts = ["700 20px 'Barlow Condensed'", "800 20px Unbounded", "900 20px Unbounded"].map((f) => document.fonts.load(f));
  await Promise.all([loadPhysics(), Promise.race([Promise.all(fonts), new Promise((r) => setTimeout(r, 1500))])]);
  const app = new App(canvas, ui);
  document.querySelector("#boot")?.remove();
  if (import.meta.env.DEV || new URLSearchParams(location.search).get("qa") === "1") {
    const { installHooks } = await import("./qa/hooks.ts");
    installHooks(app);
  }
} catch (e) {
  console.error(e);
  ui.replaceChildren(el("section", { class: "panel", role: "alert" }, el("h2", {}, "Prism Overdrive could not start"), el("p", {}, "This browser did not provide WebGL 2. Turn on hardware acceleration, or try a current version of Chrome, Edge, Firefox or Safari.")));
}
