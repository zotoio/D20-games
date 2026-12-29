import "@fontsource/barlow-condensed/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/unbounded/700.css";
import "./ui/style.css";

import { FacetfallApp } from "./app/index.ts";

const canvas = document.getElementById("view") as HTMLCanvasElement | null;
const ui = document.getElementById("ui");
if (canvas && ui) {
  const params = new URLSearchParams(window.location.search);
  const seed = Number(params.get("seed"));
  const app = new FacetfallApp(canvas, ui, Number.isInteger(seed) && seed > 0 ? seed : 1977);
  const qaMode = import.meta.env.DEV || params.get("qa") === "1";
  if (params.get("film") === "1") {
    document.body.classList.add("film");
    app.setFilmMode(true, params.get("cinematic") === "1");
  }
  if (qaMode) {
    void import("./qa/hooks.ts").then(({ attachTestHooks }) => attachTestHooks(app));
  }
}
