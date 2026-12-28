import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/unbounded/700.css";
import "./ui/style.css";

import { QuietHoursApp } from "./app/index.ts";

const glCanvas = document.getElementById("paper-gl") as HTMLCanvasElement | null;
const inkCanvas = document.getElementById("scene-ink") as HTMLCanvasElement | null;
const uiRoot = document.getElementById("ui");

if (glCanvas && inkCanvas && uiRoot) {
  const qaMode = import.meta.env.DEV || new URLSearchParams(window.location.search).get("qa") === "1";
  const app = new QuietHoursApp(glCanvas, inkCanvas, uiRoot, !qaMode);
  if (qaMode) {
    void import("./qa/hooks.ts").then(({ attachTestHooks }) => {
      attachTestHooks(app);
      app.start();
    });
  }
}
