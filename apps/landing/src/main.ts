import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/unbounded/700.css";
import "@fontsource/unbounded/800.css";
import "@demos/showcase-ui/styles/showcase.css";

import { SiteCatalogSchema } from "@demos/hosting/browser";
import { applyMunsellPalette, el } from "@demos/showcase-ui";
import { mountBloodBench } from "./ui/blood-bench.ts";
import { mountBloodshotReel } from "./ui/bloodshot-reel.ts";
import { renderLandingPage } from "./ui/render.ts";
import { mountTreeGenDemo } from "./ui/treegen-demo.ts";

async function boot(): Promise<void> {
  applyMunsellPalette(document.documentElement);
  const root = document.getElementById("app");
  if (!root) return;

  try {
    const response = await fetch("./catalog.json", { headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const raw: unknown = await response.json();
    const catalog = SiteCatalogSchema.parse(raw);
    renderLandingPage(root, catalog);
    mountTreeGenDemo(root);
    mountBloodBench(root);
    mountBloodshotReel(root);
    if (window.location.hash.length > 1) {
      const target = document.getElementById(window.location.hash.slice(1));
      target?.scrollIntoView();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    root.replaceChildren(
      el(
        "div",
        { class: "boot-shell" },
        el("p", {}, `Could not load the D20 showcase catalog (${message}).`),
      ),
    );
  }
}

void boot();
