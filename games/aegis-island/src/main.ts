import "./ui/style.css";
import { App } from "./app/app.ts";
import { el } from "./ui/dom.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const ui = document.querySelector<HTMLElement>("#ui")!;

try {
  const app = new App(canvas, ui);
  if (import.meta.env.DEV || new URLSearchParams(location.search).get("qa") === "1") {
    const { installHooks } = await import("./qa/hooks.ts");
    installHooks(app);
  }
  await app.boot();
} catch (e) {
  console.error(e);
  ui.replaceChildren(el("div", { class: "screens solid" }, el("div", { class: "panel narrow" }, el("h2", {}, "Isle of Aegis could not start"), el("p", { class: "hint" }, "This browser did not provide WebGL 2. Turn on hardware acceleration, or try a current version of Chrome, Edge, Firefox or Safari."))));
}
