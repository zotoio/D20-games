import { readFile } from "node:fs/promises";
import path from "node:path";
import { GameManifestSchema, stageGameShowcaseMedia } from "@demos/hosting";
import type { Plugin } from "vite";

/** Vite plugin: multi-page showcase + play build and copies declared showcase media into dist. */
export function gameShowcasePages(gameDir: string): Plugin {
  const manifestPath = path.join(gameDir, "d20-game.json");
  return {
    name: "d20-game-showcase",
    async closeBundle() {
      const distDir = path.join(gameDir, "dist");
      const raw = JSON.parse(await readFile(manifestPath, "utf8")) as unknown;
      const manifest = GameManifestSchema.parse(raw);
      const copied = await stageGameShowcaseMedia(gameDir, distDir, manifest);
      if (copied > 0) {
        this.info(`Staged ${copied} showcase media file(s) for ${manifest.slug}`);
      }
    },
  };
}
