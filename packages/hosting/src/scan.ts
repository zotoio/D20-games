import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

export interface ScanFinding {
  file: string;
  rule: string;
  snippet: string;
}

const TEXT_EXTENSIONS = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".map", ".yml", ".yaml", ".conf", ".md"]);

const FORBIDDEN_FILENAMES = new Set([".env", ".env.local", ".env.production", "game-progress.md", "game-brief.md", "id_rsa", "id_ed25519", "privkey.pem"]);

const SECRET_RULES: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  { name: "private-key-block", pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/ },
  { name: "openai-key", pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b/ },
  { name: "github-pat", pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/ },
  { name: "github-fine-grained-pat", pattern: /\bgithub_pat_[A-Za-z0-9_]{40,}\b/ },
  { name: "aws-access-key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "slack-token", pattern: /\bxox[baprs]-[0-9A-Za-z-]{20,}\b/ },
  { name: "local-vm-path", pattern: /\/agent\/repos\/|\/home\/ubuntu\/|\/home\/andrewv\/git\/D20\b/ },
  { name: "private-d20-internal-token", pattern: /Saved\/MCP\/capability-token/ },
];

/**
 * Recursively scans a directory of public build artifacts or public config files
 * for accidental secret leaks, private paths, or disallowed files.
 */
export async function scanPublicDirectory(rootDir: string): Promise<{ filesScanned: number; findings: ScanFinding[] }> {
  const findings: ScanFinding[] = [];
  let filesScanned = 0;

  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        await walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      const rel = path.relative(rootDir, full);
      filesScanned++;

      if (FORBIDDEN_FILENAMES.has(entry.name) || entry.name.endsWith(".pem") || entry.name.endsWith(".key")) {
        findings.push({ file: rel, rule: "forbidden-filename", snippet: entry.name });
        continue;
      }

      const ext = path.extname(entry.name).toLowerCase();
      if (!TEXT_EXTENSIONS.has(ext)) continue;

      const content = await readFile(full, "utf8");
      for (const rule of SECRET_RULES) {
        const match = rule.pattern.exec(content);
        if (match) {
          findings.push({ file: rel, rule: rule.name, snippet: match[0].slice(0, 60) });
        }
      }
    }
  }

  await walk(rootDir);
  return { filesScanned, findings };
}
