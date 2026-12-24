import "./ui/style.css";
import { App } from "./app/app.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const app = new App(canvas);
if (import.meta.env.DEV || new URLSearchParams(location.search).get("qa") === "1") {
  const { installHooks } = await import("./qa/hooks.ts");
  installHooks(app);
}
