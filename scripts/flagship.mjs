#!/usr/bin/env node
// Runs a script of the game named by "flagship" in package.json. A build is also copied to dist/, which is what hosts serve.
import { spawnSync } from "node:child_process";
import { cp, readFile, rm, access } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const [script, ...rest] = process.argv.slice(2);
const { flagship } = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
if (!script) fail("Usage: node scripts/flagship.mjs <script> [args]");
if (!/^[a-z][a-z0-9-]*$/.test(flagship ?? "")) fail('package.json needs a "flagship" field naming a folder in games/.');

const game = path.join(root, "games", flagship);
const has = (file) => access(file).then(() => true, () => false);
if (!(await has(path.join(game, "package.json")))) fail(`There is no game in games/${flagship}.`);

if (script === "build") {
  const hub = `../games/${flagship}/server/hub.mjs`;
  const hosted = await readFile(path.join(root, "api/ws.mjs"), "utf8");
  // Hosts bundle api/ws.mjs by following its imports, so the path in it cannot be computed.
  if ((await has(path.join(game, "server/hub.mjs"))) && !hosted.includes(`"${hub}"`)) fail(`api/ws.mjs must import "${hub}".`);
}

const run = spawnSync("pnpm", ["--filter", flagship, script, ...rest], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
if (run.status !== 0) process.exit(run.status ?? 1);

if (script === "build") {
  const [from, to] = [path.join(game, "dist"), path.join(root, "dist")];
  await access(path.join(from, "index.html"));
  await rm(to, { recursive: true, force: true });
  await cp(from, to, { recursive: true });
  console.log(`${flagship} -> dist/`);
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
