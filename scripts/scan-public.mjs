#!/usr/bin/env node
// Scans all public build artifacts (apps/landing/dist and games/*/dist) for secrets, private paths, or forbidden files.
import { access } from "node:fs/promises";
import path from "node:path";
import { discoverGames, scanPublicDirectory } from "../packages/hosting/src/index.ts";

const root = path.resolve(import.meta.dirname, "..");
const exists = (p) => access(p).then(() => true, () => false);

const targets = [path.join(root, "apps/landing/dist")];
for (const game of await discoverGames(root)) {
  targets.push(game.distDir);
}

let totalFiles = 0;
let totalFindings = 0;

for (const dir of targets) {
  if (!(await exists(dir))) {
    console.error(`Missing build directory to scan: ${path.relative(root, dir)} (run pnpm build first)`);
    process.exit(1);
  }
  const { filesScanned, findings } = await scanPublicDirectory(dir);
  totalFiles += filesScanned;
  if (findings.length > 0) {
    totalFindings += findings.length;
    for (const f of findings) {
      console.error(`LEAK [${f.rule}] ${path.relative(root, dir)}/${f.file}: ${f.snippet}`);
    }
  }
}

if (totalFindings > 0) {
  console.error(`Public build scan FAILED: ${totalFindings} finding(s) across ${totalFiles} file(s).`);
  process.exit(1);
}

console.log(`Public build scan PASSED: ${totalFiles} file(s) scanned across ${targets.length} build output(s), 0 findings.`);
