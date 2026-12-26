#!/usr/bin/env node
// Starts a new game from templates/game. Usage: pnpm new-game <slug> ["Title"]
import { spawnSync } from "node:child_process";
import { access, cp, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const [slug, title = slug?.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase())] = process.argv.slice(2).filter((a) => a !== "--");
if (!slug || !/^[a-z][a-z0-9-]*$/.test(slug)) fail('Usage: pnpm new-game <slug> ["Title"]. A slug has lower-case letters, digits and hyphens.');
if (!/^[^<>&"'`\\]+$/.test(title)) fail("A title cannot contain quotes, backslashes or HTML.");
const to = path.join(root, "games", slug);
if (await access(to).then(() => true, () => false)) fail(`games/${slug} already exists.`);

/** Each game has a dev port and the one above it for its build, so several can run together. */
const used = [];
for (const game of await readdir(path.join(root, "games"))) {
  const pkg = await readFile(path.join(root, "games", game, "package.json"), "utf8").catch(() => "");
  used.push(...[...pkg.matchAll(/--port (\d+)/g)].map((m) => Number(m[1])));
}
const port = Math.max(5198, ...used) + 2;
const words = { __SLUG__: slug, __TITLE__: title, __PORT__: String(port), __START_PORT__: String(port + 1) };

await cp(path.join(root, "templates/game"), to, { recursive: true });
for (const entry of await readdir(to, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = path.join(entry.parentPath, entry.name);
  await writeFile(file, (await readFile(file, "utf8")).replace(/__(SLUG|TITLE|PORT|START_PORT)__/g, (w) => words[w]));
}

const install = spawnSync("pnpm", ["install", "--no-frozen-lockfile"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
if (install.status !== 0) fail("The game was created, but pnpm install failed.");
console.log(
  `\ngames/${slug} is ready.\n\n  pnpm --filter ${slug} dev     http://127.0.0.1:${port}\n  pnpm --filter ${slug} test\n  Edit games/${slug}/d20-game.json to publish its landing card, media, and prompt.\n  On the next \`pnpm build && pnpm host\`, it serves at https://${slug}.d20.zoto.io (local: http://${slug}.localhost:5190).\n\nTo make it the default flagship, set "flagship" in package.json to "${slug}".`,
);

function fail(message) {
  console.error(message);
  process.exit(1);
}
