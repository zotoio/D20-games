#!/usr/bin/env node
import path from "node:path";
import { runHostCli } from "../packages/hosting/src/cli.ts";

await runHostCli({ repoRoot: path.resolve(import.meta.dirname, "..") });
