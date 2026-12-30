import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { forceLayout, loadOrganism, neighbors, rankHarnesses, validateOrganism } from "./lib/organism.ts";
import { captureTelemetry, readTelemetryConfig } from "./lib/telemetry.ts";

const repoRoot = path.resolve(import.meta.dirname, "..");

test("organism graph loads and validates", () => {
  const graph = loadOrganism(repoRoot);
  assert.equal(validateOrganism(graph).length, 0);
  assert.ok(graph.nodes.length >= 60);
  assert.ok(graph.edges.length >= 38);
});

test("neighbors returns inbound and outbound edges", () => {
  const graph = loadOrganism(repoRoot);
  const around = neighbors(graph, "D.intent");
  assert.equal(around.node?.id, "D.intent");
  assert.ok(around.outbound.length > 0);
});

test("trifoil ranking prefers cheaper harnesses on the cost objective", () => {
  const graph = loadOrganism(repoRoot);
  const cost = rankHarnesses(graph, "cost");
  const quality = rankHarnesses(graph, "quality");
  assert.equal(cost[0].id, "H.memory");
  assert.ok(quality[0].trifoil.quality >= cost[0].trifoil.quality);
});

test("force layout places every node in the requested view", () => {
  const graph = loadOrganism(repoRoot);
  const layout = forceLayout(graph, { view: "harness", iterations: 40 });
  assert.ok(layout.length > 10);
  for (const node of layout) {
    assert.equal(typeof node.x, "number");
    assert.equal(typeof node.y, "number");
  }
});

test("telemetry stays local unless the user opts in", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "d20-telemetry-"));
  const local = await captureTelemetry(dir, { kind: "skill", name: "game-director", outcome: "worked" }, {});
  assert.equal(local.export.exported, false);
  const lines = readFileSync(local.file, "utf8").trim().split("\n");
  assert.equal(lines.length, 1);
  const cfg = readTelemetryConfig(dir, { D20_TELEMETRY_OPT_IN: "1", D20_OTEL_USE_BOTZ: "1" });
  assert.equal(cfg.optIn, true);
  assert.equal(cfg.endpoint, "https://mcp.botz.ai/v1/metrics");
});
