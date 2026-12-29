#!/usr/bin/env node
/**
 * Runs D20's 40-seed 3-bot balance gates directly against src/game/sim.ts.
 * Usage: pnpm --filter fury-fluff bots [seeds]
 */
import path from "node:path";
import { pathToFileURL } from "node:url";

const DT = 1 / 60;
const BOTS = ["idle", "careful", "greedy"];
const seeds = Number(process.argv[2] ?? 40);
const maxSeconds = Number(process.argv[3] ?? 240);
const maxSteps = Math.ceil(maxSeconds / DT);

const simPath = path.resolve(import.meta.dirname, "../src/game/sim.ts");
const rules = await import(pathToFileURL(simPath).href);

function play(botName, seed) {
  const sim = rules.createSim(seed);
  let steps = 0;
  while (!sim.over && steps < maxSteps) {
    sim.step(DT, rules.bots[botName](sim));
    steps++;
  }
  return {
    over: sim.over || "timeout",
    score: Number(sim.score) || 0,
    hits: Number(sim.hits) || 0,
    seconds: Number((steps * DT).toFixed(1)),
  };
}

function summarize(runs) {
  const scores = runs.map((r) => r.score);
  const secs = runs.map((r) => r.seconds);
  return {
    wins: runs.filter((r) => r.over === "win").length,
    timeouts: runs.filter((r) => r.over === "timeout").length,
    hitsPerRun: Number((runs.reduce((a, r) => a + r.hits, 0) / runs.length).toFixed(2)),
    worstScore: Math.min(...scores),
    bestScore: Math.max(...scores),
    meanScore: Number((scores.reduce((a, b) => a + b, 0) / runs.length).toFixed(1)),
    meanSec: Number((secs.reduce((a, b) => a + b, 0) / runs.length).toFixed(1)),
  };
}

let deterministic = true;
const played = {};
const summary = {};
for (const name of BOTS) {
  const runs = (played[name] = []);
  for (let s = 1; s <= seeds; s++) runs.push(play(name, s));
  summary[name] = summarize(runs);
  if (JSON.stringify(play(name, 1)) !== JSON.stringify(runs[0])) deterministic = false;
}

const greedyWinsWithMore = played.greedy.filter((run, i) => run.over === "win" && run.score > played.careful[i].score).length;

const { idle, careful, greedy } = summary;
const gates = [
  { id: "deterministic", pass: deterministic },
  { id: "no-endless-runs", pass: idle.timeouts + careful.timeouts + greedy.timeouts === 0 },
  { id: "idle-loses", pass: idle.wins <= seeds * 0.05 },
  { id: "careful-wins", pass: careful.wins >= seeds * 0.95 },
  { id: "risk-pays-sometimes", pass: greedyWinsWithMore > 0 },
  {
    id: "risk-costs-sometimes",
    pass: greedy.wins < careful.wins || greedy.hitsPerRun > careful.hitsPerRun || greedy.worstScore < careful.worstScore,
  },
];

console.table(summary);
console.log(`greedyWinsWithMore: ${greedyWinsWithMore}/${seeds}`);
for (const g of gates) console.log(g.pass ? `PASS  ${g.id}` : `FAIL  ${g.id}`);
process.exit(gates.every((g) => g.pass) ? 0 : 1);
