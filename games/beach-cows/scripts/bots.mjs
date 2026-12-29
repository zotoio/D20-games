#!/usr/bin/env node
// Runs the D20 greybox 3-bot balance gate (idle, careful, greedy) across 40 seeds.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const gameRoot = path.resolve(import.meta.dirname, "..");
const modulePath = path.join(gameRoot, "src/game/sim-bots.ts");
const seeds = Number(process.argv[2] ?? "40");

// Use the installed user-level D20 `run_bots.mjs` when available, otherwise run the same 6 gates inline.
const d20Runner = path.join(
  process.env.D20_PLUGIN_ROOT ?? path.join(os.homedir(), ".cursor/plugins/local/open-game-studio"),
  "skills/greybox-and-feel/scripts/run_bots.mjs",
);

if (existsSync(d20Runner)) {
  const res = spawnSync(process.execPath, [d20Runner, modulePath, "--seeds", String(seeds)], { stdio: "inherit" });
  process.exit(res.status ?? 1);
}

const DT = 1 / 60;
const MAX_STEPS = Math.ceil(240 / DT);
const BOTS = ["idle", "careful", "greedy"];
const rules = await import(pathToFileURL(modulePath).href);

function play(botName, seed) {
  const sim = rules.createSim(seed);
  let steps = 0;
  while (!sim.over && steps < MAX_STEPS) {
    sim.step(DT, rules.bots[botName](sim));
    steps++;
  }
  return { over: sim.over || "timeout", score: Number(sim.score) || 0, hits: Number(sim.hits) || 0, steps };
}

function summarize(runs) {
  const scores = runs.map((r) => r.score);
  return {
    wins: runs.filter((r) => r.over === "win").length,
    timeouts: runs.filter((r) => r.over === "timeout").length,
    hitsPerRun: Number((runs.reduce((a, r) => a + r.hits, 0) / runs.length).toFixed(2)),
    worstScore: Math.min(...scores),
    bestScore: Math.max(...scores),
    meanScore: Number((scores.reduce((a, b) => a + b, 0) / runs.length).toFixed(2)),
  };
}

const played = {};
const summary = {};
let deterministic = true;
for (const name of BOTS) {
  const runs = (played[name] = []);
  for (let seed = 1; seed <= seeds; seed++) runs.push(play(name, seed));
  summary[name] = summarize(runs);
  if (JSON.stringify(play(name, 1)) !== JSON.stringify(runs[0])) deterministic = false;
}

const greedyWinsWithMore = played.greedy.filter((run, i) => run.over === "win" && run.score > played.careful[i].score).length;
const gates = [
  ["deterministic", deterministic],
  ["no-endless-runs", summary.idle.timeouts + summary.careful.timeouts + summary.greedy.timeouts === 0],
  ["idle-loses", summary.idle.wins <= seeds * 0.05],
  ["careful-wins", summary.careful.wins >= seeds * 0.95],
  ["risk-pays-sometimes", greedyWinsWithMore > 0],
  [
    "risk-costs-sometimes",
    summary.greedy.wins < summary.careful.wins ||
      summary.greedy.hitsPerRun > summary.careful.hitsPerRun ||
      summary.greedy.worstScore < summary.careful.worstScore,
  ],
];

console.table(summary);
for (const [id, pass] of gates) console.log(`${pass ? "PASS " : "FAIL "} ${id}`);
process.exit(gates.every(([, pass]) => pass) ? 0 : 1);
