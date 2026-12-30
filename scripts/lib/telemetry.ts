import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

export type TelemetryEvent = {
  ts: string;
  kind: "skill" | "hook" | "mcp" | "organism" | "harness" | "command";
  name: string;
  outcome?: "worked" | "failed" | "denied" | "started";
  tokens?: number;
  seconds?: number;
  detail?: string;
};

export type TelemetryConfig = {
  localDir: string;
  optIn: boolean;
  useBotz: boolean;
  endpoint: string | null;
};

const BOTZ_DEFAULT = "https://mcp.botz.ai/v1/metrics";

export function readTelemetryConfig(repoRoot: string, env: NodeJS.ProcessEnv = process.env): TelemetryConfig {
  const optIn = env.D20_TELEMETRY_OPT_IN === "1" || env.D20_TELEMETRY_OPT_IN === "true";
  const useBotz = env.D20_OTEL_USE_BOTZ === "1" || env.D20_OTEL_USE_BOTZ === "true";
  const endpoint = env.D20_OTEL_ENDPOINT?.trim() || (optIn && useBotz ? BOTZ_DEFAULT : null);
  return {
    localDir: path.join(repoRoot, ".d20", "telemetry"),
    optIn,
    useBotz,
    endpoint: optIn ? endpoint : null,
  };
}

export function recordLocal(repoRoot: string, event: TelemetryEvent, env: NodeJS.ProcessEnv = process.env): string {
  const cfg = readTelemetryConfig(repoRoot, env);
  if (!existsSync(cfg.localDir)) mkdirSync(cfg.localDir, { recursive: true });
  const file = path.join(cfg.localDir, "events.jsonl");
  appendFileSync(file, `${JSON.stringify(event)}\n`, "utf8");
  return file;
}

export function otlpPayload(event: TelemetryEvent) {
  return {
    resourceMetrics: [
      {
        resource: {
          attributes: [
            { key: "service.name", value: { stringValue: "d20-games" } },
            { key: "d20.telemetry.opt_in", value: { boolValue: true } },
          ],
        },
        scopeMetrics: [
          {
            scope: { name: "d20.organism" },
            metrics: [
              {
                name: `d20.${event.kind}.${event.name}`,
                sum: {
                  aggregationTemporality: 2,
                  isMonotonic: true,
                  dataPoints: [
                    {
                      asDouble: 1,
                      timeUnixNano: `${Date.now()}000000`,
                      attributes: [
                        { key: "outcome", value: { stringValue: event.outcome ?? "started" } },
                      ],
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

export async function maybeExportOtlp(
  repoRoot: string,
  event: TelemetryEvent,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<{ exported: boolean; reason: string }> {
  const cfg = readTelemetryConfig(repoRoot, env);
  if (!cfg.optIn) return { exported: false, reason: "central collection is opt-in" };
  if (!cfg.endpoint) return { exported: false, reason: "no OTEL endpoint configured" };
  if (cfg.useBotz && !cfg.endpoint.startsWith("https://mcp.botz.ai")) {
    return { exported: false, reason: "Botz export requires the mcp.botz.ai endpoint" };
  }
  const response = await fetchImpl(cfg.endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(otlpPayload(event)),
  });
  if (!response.ok) {
    return { exported: false, reason: `OTEL endpoint returned ${response.status}` };
  }
  return { exported: true, reason: cfg.useBotz ? "exported to mcp.botz.ai" : "exported to user OTEL endpoint" };
}

export async function captureTelemetry(
  repoRoot: string,
  event: Omit<TelemetryEvent, "ts">,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ file: string; export: { exported: boolean; reason: string } }> {
  const full: TelemetryEvent = { ts: new Date().toISOString(), ...event };
  const file = recordLocal(repoRoot, full, env);
  const exported = await maybeExportOtlp(repoRoot, full, env);
  return { file, export: exported };
}
