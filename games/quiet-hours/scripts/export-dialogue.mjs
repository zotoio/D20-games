#!/usr/bin/env node
// Exports games/quiet-hours/DIALOGUE_SCRIPT.md directly from src/narrative/ so editorial review stays 100% in sync.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { renderDialogueScriptMarkdown } from "../src/narrative/audit.ts";

const out = path.resolve(import.meta.dirname, "../DIALOGUE_SCRIPT.md");
writeFileSync(out, renderDialogueScriptMarkdown());
console.log(`Wrote ${path.relative(process.cwd(), out)}`);
