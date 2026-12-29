#!/usr/bin/env node
// Stages a clean, minimal production runtime directory containing ONLY built public dists,
// curated showcase media declared in d20-game.json, and multiplayer hub server modules.
// Scans the staged directory for private source leaks or secrets before exiting.
import { access, cp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  buildPublicCatalog,
  discoverGames,
  listedGames,
  scanPublicDirectory,
  stagePublicMedia,
} from "../packages/hosting/src/index.ts";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.resolve(root, process.argv[2] ?? "dist-runtime");
const baseDomain = process.env.BASE_DOMAIN ?? "d20.zoto.io";

const games = listedGames(await discoverGames(root));
const { catalog, mediaFiles } = await buildPublicCatalog(games, baseDomain);

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

// 1. Landing dist
const landingSrc = path.join(root, "apps/landing/dist");
await access(path.join(landingSrc, "index.html"));
await cp(landingSrc, path.join(outDir, "landing"), { recursive: true });
await writeFile(path.join(outDir, "landing/catalog.json"), `${JSON.stringify(catalog, null, 2)}\n`);

// 2. Game dists + multiplayer hub modules (only hub/protocol runtime files, never source/tests/briefs)
const runtimeGames = [];
for (const game of games) {
  await access(path.join(game.distDir, "index.html"));
  await access(path.join(game.distDir, "play", "index.html"));
  await cp(game.distDir, path.join(outDir, "games", game.slug, "dist"), { recursive: true });

  if (game.hubModulePath) {
    const serverSrc = path.dirname(game.hubModulePath);
    const serverDest = path.join(outDir, "games", game.slug, "server");
    await mkdir(serverDest, { recursive: true });
    for (const file of await readdir(serverSrc)) {
      if (file === "hub.mjs" || file === "protocol.mjs") {
        await cp(path.join(serverSrc, file), path.join(serverDest, file));
      }
    }
  }

  runtimeGames.push({
    slug: game.slug,
    title: game.manifest.title,
    wsPath: game.wsPath,
  });
}

// 3. Curated showcase media
const stagedMediaCount = await stagePublicMedia(mediaFiles, outDir);

// 4. Runtime manifest
await writeFile(
  path.join(outDir, "runtime-manifest.json"),
  `${JSON.stringify({ schemaVersion: 1, baseDomain, games: runtimeGames, catalog }, null, 2)}\n`,
);

// 5. Security & privacy scan before allowing publication
const scan = await scanPublicDirectory(outDir);
if (scan.findings.length > 0) {
  console.error("Public runtime scan FAILED with findings:");
  for (const f of scan.findings) console.error(`  [${f.rule}] ${f.file}: ${f.snippet}`);
  process.exit(1);
}

console.log(
  `Staged clean public runtime at ${outDir}: landing + ${runtimeGames.length} games + ${stagedMediaCount} media files (${scan.filesScanned} files scanned, 0 leaks).`,
);
