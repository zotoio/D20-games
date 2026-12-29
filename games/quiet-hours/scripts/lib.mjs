import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const HOST = "127.0.0.1";
export const PORT = 5207;
export const BASE_URL = `http://${HOST}:${PORT}/play/?qa=1`;

export const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/usr/local/bin/google-chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/opt/homebrew/bin/chromium",
].filter(Boolean);

export function findChrome() {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

export async function startPreviewServer() {
  const proc = spawn("pnpm", ["exec", "vite", "preview", "--host", HOST, "--port", String(PORT), "--strictPort"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });

  const logs = [];
  proc.stdout.on("data", (d) => logs.push(String(d)));
  proc.stderr.on("data", (d) => logs.push(String(d)));

  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://${HOST}:${PORT}/play/`);
      if (res.ok) {
        return {
          proc,
          stop: () =>
            new Promise((resolve) => {
              proc.once("exit", () => resolve());
              proc.kill("SIGTERM");
              setTimeout(() => {
                proc.kill("SIGKILL");
                resolve();
              }, 2000);
            }),
        };
      }
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  proc.kill("SIGKILL");
  throw new Error(`Preview server failed to start on ${HOST}:${PORT}:\n${logs.join("")}`);
}

export const CHROME_ARGS = [
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-webgl",
  "--ignore-gpu-blocklist",
  "--window-size=1280,800",
];
