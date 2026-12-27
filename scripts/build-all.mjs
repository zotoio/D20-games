#!/usr/bin/env node
// Builds the D20 landing page and every game under games/*, writes landing/dist/catalog.json,
// and copies the flagship dist to root dist/ for backwards compatibility.
import { spawnSync } from "node:child_process";
import { access, cp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildPublicCatalog, discoverGames } from "../packages/hosting/src/index.ts";

const root = path.resolve(import.meta.dirname, "..");
const has = (file) => access(file).then(() => true, () => false);

function runPnpm(args) {
  const result = spawnSync("pnpm", args, {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const flagship = pkg.flagship;
const baseDomain = process.env.BASE_DOMAIN ?? "d20.zoto.io";
const games = await discoverGames(root);

if (games.length === 0) {
  console.error("No playable games discovered under games/.");
  process.exit(1);
}

console.log(`Building @demos/landing and ${games.length} game(s): ${games.map((g) => g.slug).join(", ")}`);

runPnpm(["--filter", "@demos/landing", "build"]);

for (const game of games) {
  if (game.slug === flagship && game.hubModulePath) {
    const hubRef = `../games/${flagship}/server/hub.mjs`;
    const hosted = await readFile(path.join(root, "api/ws.mjs"), "utf8");
    if (!hosted.includes(`"${hubRef}"`)) {
      console.error(`api/ws.mjs must import "${hubRef}".`);
      process.exit(1);
    }
  }
  runPnpm(["--filter", game.slug, "build"]);
  await access(path.join(game.distDir, "index.html"));
  await access(path.join(game.distDir, "play", "index.html"));
}

const { catalog, mediaFiles } = await buildPublicCatalog(games, baseDomain);
const landingDist = path.join(root, "apps/landing/dist");
await access(path.join(landingDist, "index.html"));
await writeFile(path.join(landingDist, "catalog.json"), `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`Wrote apps/landing/dist/catalog.json (${catalog.games.length} games, ${mediaFiles.size} curated media assets)`);

const flagshipGame = games.find((g) => g.slug === flagship);
if (flagshipGame && (await has(path.join(flagshipGame.distDir, "index.html")))) {
  const rootDist = path.join(root, "dist");
  await rm(rootDist, { recursive: true, force: true });
  await cp(flagshipGame.distDir, rootDist, { recursive: true });
  console.log(`${flagship} -> dist/`);
}
