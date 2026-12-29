import { App } from "./app/app.ts";
import "./ui/style.css";

const query = new URLSearchParams(location.search);
const seed = Number.parseInt(query.get("seed") ?? "", 10);
const app = new App(
  document.querySelector<HTMLCanvasElement>("#view")!,
  document.querySelector<HTMLElement>("#ui")!,
  Number.isFinite(seed) ? seed : 1,
);

if (import.meta.env.DEV || query.get("qa") === "1") {
  void import("./qa/hooks.ts").then((m) => m.installHooks(app));
}
