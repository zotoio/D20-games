import { readFileSync } from "node:fs";
import path from "node:path";

export type Trifoil = { cost: number; quality: number; time: number };
export type Weights = { cost: number; quality: number; time: number };
export type Objective = "balanced" | "quality" | "cost" | "time";

export type OrganismNode = {
  id: string;
  kind: string;
  label: string;
  layer: number;
  view: string;
  status: string;
  summary: string;
  rationale: string;
  trifoil?: Trifoil;
  skill?: string;
  command?: string;
  mcp?: string;
  harnessId?: string;
};

export type OrganismEdge = {
  id: string;
  from: string;
  to: string;
  label: string;
  determinism: string;
  criteria: string;
  rationale: string;
};

export type OrganismGraph = {
  schemaVersion: number;
  id: string;
  title: string;
  revision: string;
  source: string;
  lens: {
    name: string;
    defaultObjective: Objective;
    objectives: Record<Objective, Weights>;
    score: string;
  };
  nodes: OrganismNode[];
  edges: OrganismEdge[];
  harnesses: Array<{ id: string; label: string; trifoil: Trifoil; when: string; rationale: string }>;
};

export type LayoutNode = { id: string; x: number; y: number };

const GRAPH_REL = "docs/decision-organism.graph.json";

export function graphPath(repoRoot: string): string {
  return path.join(repoRoot, GRAPH_REL);
}

export function loadOrganism(repoRoot: string): OrganismGraph {
  const raw = JSON.parse(readFileSync(graphPath(repoRoot), "utf8")) as OrganismGraph;
  const errors = validateOrganism(raw);
  if (errors.length > 0) {
    throw new Error(`Invalid decision organism: ${errors.join("; ")}`);
  }
  return raw;
}

export function validateOrganism(graph: OrganismGraph): string[] {
  const errors: string[] = [];
  if (graph.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (!Array.isArray(graph.nodes) || graph.nodes.length === 0) errors.push("nodes must be a non-empty array");
  if (!Array.isArray(graph.edges) || graph.edges.length === 0) errors.push("edges must be a non-empty array");
  const ids = new Set<string>();
  for (const node of graph.nodes ?? []) {
    if (!node.id) errors.push("node missing id");
    else if (ids.has(node.id)) errors.push(`duplicate node id ${node.id}`);
    else ids.add(node.id);
  }
  const edgeIds = new Set<string>();
  for (const edge of graph.edges ?? []) {
    if (!edge.id) errors.push("edge missing id");
    else if (edgeIds.has(edge.id)) errors.push(`duplicate edge id ${edge.id}`);
    else edgeIds.add(edge.id);
    if (!ids.has(edge.from)) errors.push(`edge ${edge.id} from unknown node ${edge.from}`);
    if (!ids.has(edge.to)) errors.push(`edge ${edge.id} to unknown node ${edge.to}`);
  }
  return errors;
}

export function getNode(graph: OrganismGraph, id: string): OrganismNode | undefined {
  return graph.nodes.find((node) => node.id === id);
}

export function neighbors(graph: OrganismGraph, id: string): {
  node: OrganismNode | undefined;
  inbound: OrganismEdge[];
  outbound: OrganismEdge[];
} {
  return {
    node: getNode(graph, id),
    inbound: graph.edges.filter((edge) => edge.to === id),
    outbound: graph.edges.filter((edge) => edge.from === id),
  };
}

export function scoreTrifoil(trifoil: Trifoil, weights: Weights): number {
  return trifoil.quality * weights.quality - trifoil.cost * weights.cost - trifoil.time * weights.time;
}

export function rankHarnesses(graph: OrganismGraph, objective: Objective = "balanced") {
  const weights = graph.lens.objectives[objective] ?? graph.lens.objectives.balanced;
  return graph.harnesses
    .map((harness) => ({ ...harness, score: scoreTrifoil(harness.trifoil, weights) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

function hashId(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function forceLayout(
  graph: OrganismGraph,
  options: { width?: number; height?: number; iterations?: number; view?: string } = {},
): LayoutNode[] {
  const width = options.width ?? 920;
  const height = options.height ?? 640;
  const iterations = options.iterations ?? 180;
  const nodes = graph.nodes.filter((node) => !options.view || options.view === "all" || node.view === options.view || node.layer <= 1);
  const ids = new Set(nodes.map((node) => node.id));
  const edges = graph.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to));
  const sim = nodes.map((node) => {
    const hash = hashId(node.id);
    const angle = ((hash % 360) * Math.PI) / 180;
    const radius = 80 + (hash % 160);
    return {
      id: node.id,
      x: width / 2 + Math.cos(angle) * radius,
      y: height / 2 + Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
    };
  });
  const index = new Map(sim.map((node, i) => [node.id, i]));

  for (let step = 0; step < iterations; step++) {
    const cool = 1 - step / iterations;
    for (let i = 0; i < sim.length; i++) {
      for (let j = i + 1; j < sim.length; j++) {
        let dx = sim[i].x - sim[j].x;
        let dy = sim[i].y - sim[j].y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const force = (4200 / (dist * dist)) * cool;
        dx = (dx / dist) * force;
        dy = (dy / dist) * force;
        sim[i].vx += dx;
        sim[i].vy += dy;
        sim[j].vx -= dx;
        sim[j].vy -= dy;
      }
    }
    for (const edge of edges) {
      const a = sim[index.get(edge.from) ?? -1];
      const b = sim[index.get(edge.to) ?? -1];
      if (!a || !b) continue;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.01;
      const force = ((dist - 92) / dist) * 0.045 * cool;
      dx *= force;
      dy *= force;
      a.vx += dx;
      a.vy += dy;
      b.vx -= dx;
      b.vy -= dy;
    }
    for (const node of sim) {
      node.vx += (width / 2 - node.x) * 0.01;
      node.vy += (height / 2 - node.y) * 0.01;
      node.vx *= 0.82;
      node.vy *= 0.82;
      node.x = Math.min(width - 24, Math.max(24, node.x + node.vx));
      node.y = Math.min(height - 24, Math.max(24, node.y + node.vy));
    }
  }

  return sim.map((node) => ({ id: node.id, x: Number(node.x.toFixed(2)), y: Number(node.y.toFixed(2)) }));
}
