#!/usr/bin/env node
// Query, validate, lay out, and activate the D20-games decision organism.
import path from "node:path";
import {
  forceLayout,
  getNode,
  loadOrganism,
  neighbors,
  rankHarnesses,
  validateOrganism,
} from "./lib/organism.ts";
import { captureTelemetry } from "./lib/telemetry.ts";

const repoRoot = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);

function flag(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

function has(name) {
  return args.includes(name);
}

function print(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

const graph = loadOrganism(repoRoot);

if (has("--check") || args.length === 0) {
  const errors = validateOrganism(graph);
  print({
    ok: errors.length === 0,
    id: graph.id,
    revision: graph.revision,
    nodes: graph.nodes.length,
    edges: graph.edges.length,
    harnesses: graph.harnesses.length,
    errors,
  });
  if (errors.length > 0) process.exit(1);
  if (args.length === 0) process.exit(0);
}

if (has("--node")) {
  const id = flag("--node");
  print(neighbors(graph, id));
}

if (has("--rank")) {
  const objective = flag("--rank") || "balanced";
  print(rankHarnesses(graph, objective));
}

if (has("--layout")) {
  print({
    view: flag("--layout") || "all",
    nodes: forceLayout(graph, { view: flag("--layout") || "all" }),
  });
}

if (has("--skill")) {
  const name = flag("--skill");
  const hits = graph.nodes.filter((node) => node.skill === name || node.command === name || node.id === name);
  print({ name, hits });
}

if (has("--telemetry")) {
  const name = flag("--telemetry") || "organism";
  const result = await captureTelemetry(repoRoot, {
    kind: "organism",
    name,
    outcome: "worked",
    detail: "cli",
  });
  print(result);
}

if (has("--get")) {
  print(getNode(graph, flag("--get")) ?? null);
}
