import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/unbounded/700.css";
import "@fontsource/unbounded/800.css";
import "@demos/guidance/styles.css";
import "./ui/style.css";
import "./ui/guidance-theme.css";

import { HighlandFuryApp } from "./app/app.ts";

const params = new URLSearchParams(window.location.search);
const parsedSeed = Number.parseInt(params.get("seed") ?? "1977", 10);
const seed = Number.isFinite(parsedSeed) && parsedSeed > 0 ? parsedSeed : 1977;

const canvas = document.getElementById("view") as HTMLCanvasElement;
const ui = document.getElementById("ui") as HTMLElement;
const app = new HighlandFuryApp(canvas, ui, seed);

// Test hooks load only in development or with `?qa=1`.
if (import.meta.env.DEV || params.get("qa") === "1") {
  void import("./qa/hooks.ts").then(({ installTestHooks }) => installTestHooks(app));
}
