import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/700.css";
import "@fontsource/unbounded/700.css";
import "./ui/style.css";

import { App } from "./app/app.ts";

const canvas = document.getElementById("view") as HTMLCanvasElement;
const ui = document.getElementById("ui") as HTMLElement;
const params = new URLSearchParams(window.location.search);
const qa = import.meta.env.DEV || params.get("qa") === "1";

const app = new App(canvas, ui);
if (qa) {
  const { installHooks } = await import("./qa/hooks.ts");
  installHooks(app);
}
