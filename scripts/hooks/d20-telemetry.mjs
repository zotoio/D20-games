#!/usr/bin/env node
// User-level hook helper: capture D20 skill/MCP/command metrics locally.
// Central OTEL export happens only when D20_TELEMETRY_OPT_IN=1.
import path from "node:path";
import { captureTelemetry } from "../lib/telemetry.ts";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const args = process.argv.slice(2);

function flag(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
}

const event = {
  kind: flag("--kind", "hook"),
  name: flag("--name", "d20"),
  outcome: flag("--outcome", "started"),
  detail: flag("--detail", ""),
};

const result = await captureTelemetry(repoRoot, event);
process.stdout.write(`${JSON.stringify(result)}\n`);
