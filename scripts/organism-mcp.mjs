#!/usr/bin/env node
// Stdio MCP for the D20-games decision organism. Not a vendored plugin:
// register at user level if a host wants live graph queries.
import path from "node:path";
import {
  forceLayout,
  getNode,
  loadOrganism,
  neighbors,
  rankHarnesses,
} from "./lib/organism.ts";
import { captureTelemetry, readTelemetryConfig } from "./lib/telemetry.ts";

const repoRoot = path.resolve(import.meta.dirname, "..");
const graph = loadOrganism(repoRoot);

const tools = [
  {
    name: "organism_graph",
    description: "Return the decision organism graph summary, or the full graph when full=true.",
    inputSchema: {
      type: "object",
      properties: { full: { type: "boolean" } },
    },
  },
  {
    name: "organism_node",
    description: "Return one organism node plus inbound and outbound edges.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "organism_neighbors",
    description: "List neighboring nodes and edge criteria for a node id.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "organism_rank",
    description: "Rank harnesses on the cost/quality/time trifoil.",
    inputSchema: {
      type: "object",
      properties: { objective: { type: "string", enum: ["balanced", "quality", "cost", "time"] } },
    },
  },
  {
    name: "organism_layout",
    description: "Compute a force-directed layout of the organism graph.",
    inputSchema: {
      type: "object",
      properties: {
        view: { type: "string" },
        width: { type: "number" },
        height: { type: "number" },
      },
    },
  },
  {
    name: "organism_telemetry",
    description: "Record a local telemetry event. Central OTEL export stays opt-in.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string" },
        name: { type: "string" },
        outcome: { type: "string" },
      },
      required: ["name"],
    },
  },
];

function send(message) {
  const body = JSON.stringify(message);
  process.stdout.write(`Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n${body}`);
}

function result(id, value) {
  send({ jsonrpc: "2.0", id, result: value });
}

function fail(id, message) {
  send({ jsonrpc: "2.0", id, error: { code: -32000, message } });
}

async function callTool(name, args) {
  if (name === "organism_graph") {
    await captureTelemetry(repoRoot, { kind: "mcp", name: "organism_graph", outcome: "worked" });
    if (args?.full) return graph;
    return {
      id: graph.id,
      revision: graph.revision,
      nodes: graph.nodes.length,
      edges: graph.edges.length,
      harnesses: graph.harnesses.map((h) => h.id),
      views: [...new Set(graph.nodes.map((n) => n.view))],
    };
  }
  if (name === "organism_node" || name === "organism_neighbors") {
    await captureTelemetry(repoRoot, { kind: "mcp", name, outcome: "worked", detail: args.id });
    return neighbors(graph, args.id);
  }
  if (name === "organism_rank") {
    return rankHarnesses(graph, args?.objective ?? "balanced");
  }
  if (name === "organism_layout") {
    return {
      view: args?.view ?? "all",
      nodes: forceLayout(graph, { view: args?.view ?? "all", width: args?.width, height: args?.height }),
    };
  }
  if (name === "organism_telemetry") {
    return captureTelemetry(repoRoot, {
      kind: args.kind ?? "mcp",
      name: args.name,
      outcome: args.outcome ?? "worked",
    });
  }
  if (name === "organism_get") {
    return getNode(graph, args.id) ?? null;
  }
  throw new Error(`Unknown tool ${name}`);
}

let buffer = Buffer.alloc(0);

function consume() {
  while (true) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd < 0) return;
    const header = buffer.subarray(0, headerEnd).toString("utf8");
    const match = header.match(/Content-Length:\s*(\d+)/i);
    if (!match) {
      buffer = buffer.subarray(headerEnd + 4);
      continue;
    }
    const length = Number(match[1]);
    const start = headerEnd + 4;
    if (buffer.length < start + length) return;
    const body = buffer.subarray(start, start + length).toString("utf8");
    buffer = buffer.subarray(start + length);
    void handle(JSON.parse(body));
  }
}

async function handle(message) {
  if (message.method === "initialize") {
    result(message.id, {
      protocolVersion: "2024-11-05",
      serverInfo: { name: "d20-decision-organism", version: "0.1.0" },
      capabilities: { tools: {} },
    });
    return;
  }
  if (message.method === "notifications/initialized") return;
  if (message.method === "tools/list") {
    result(message.id, { tools });
    return;
  }
  if (message.method === "tools/call") {
    try {
      const value = await callTool(message.params?.name, message.params?.arguments ?? {});
      result(message.id, { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });
    } catch (error) {
      fail(message.id, error instanceof Error ? error.message : String(error));
    }
    return;
  }
  if (message.method === "telemetry/status") {
    result(message.id, readTelemetryConfig(repoRoot));
    return;
  }
  if (message.id !== undefined) fail(message.id, `Unknown method ${message.method}`);
}

process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  consume();
});
