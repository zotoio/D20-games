import type { GameManifest } from "@demos/hosting/browser";
import { GameManifestSchema } from "@demos/hosting/browser";
import { applyMunsellPalette } from "./content/palette.ts";
import { renderGameLandingPage, type GameShowcaseView } from "./render-game-landing.ts";
import { el } from "./ui/dom.ts";

export function bootGameShowcase(rawManifest: unknown, pluginVersion = "1.1.0", baseDomain = "d20.zoto.io"): void {
  applyMunsellPalette(document.documentElement);
  const root = document.getElementById("app");
  if (!root) return;
  try {
    const parsed: GameManifest = GameManifestSchema.parse(rawManifest);
    const view: GameShowcaseView = { manifest: parsed, pluginVersion, baseDomain };
    renderGameLandingPage(root, view);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    root.replaceChildren(el("div", { class: "boot-shell" }, el("p", {}, `Could not render showcase (${message}).`)));
  }
}
