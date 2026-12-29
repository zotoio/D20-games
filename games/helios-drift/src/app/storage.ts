import { z } from "zod";
import { extractGpuRenderer, probeQualityPreset } from "@demos/quality";
import { DEFAULTS, SETTINGS, SETTING_IDS, type Settings } from "../content/settings.ts";
import { parseSave, type SaveFile } from "../game/save.ts";

const SAVE = "helios-drift/career";
const OPTIONS = "helios-drift/settings";

const rule = (id: (typeof SETTING_IDS)[number]): z.ZodType => {
  const d = SETTINGS[id];
  const s = d.kind === "range" ? z.number().min(d.min).max(d.max) : d.kind === "toggle" ? z.boolean() : z.enum(d.options.map(([v]) => v) as [string, ...string[]]);
  return (s as z.ZodType).default(d.def);
};
/** Made from the settings table. A stored value the table would not allow puts every setting back to its default. */
const SettingsSchema = z.strictObject(Object.fromEntries(SETTING_IDS.map((id) => [id, rule(id)])));

function read(name: string): string | null {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
}
function write(name: string, text: string): boolean {
  try {
    localStorage.setItem(name, text);
    return true;
  } catch {
    return false;
  }
}

export function parseSettings(text: string): Settings | null {
  try {
    const r = SettingsSchema.safeParse(JSON.parse(text));
    return r.success ? (r.data as Settings) : null;
  } catch {
    return null;
  }
}
/** Null when this machine has none, or none that can be used. */
export const readSettings = (): Settings | null => parseSettings(read(OPTIONS) ?? "");
export const writeSettings = (s: Settings): boolean => write(OPTIONS, JSON.stringify(s));

export function readCareer(): { file: SaveFile; text: string } | { reason: string } | null {
  const text = read(SAVE);
  if (text === null) return null;
  const r = parseSave(text);
  return r.ok ? { file: r.file, text } : { reason: r.reason };
}
/** Refuses anything that could not be read back, so a good save is never replaced by a bad one. */
export const writeCareer = (text: string): boolean => parseSave(text).ok && write(SAVE, text);

/** Software GPUs start on Low, phones start on Auto -> Mobile, desktop stays Auto -> Ultra. */
export function firstSettings(): Settings {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) throw new Error("WebGL 2 is not available");
  const gpu = extractGpuRenderer(gl);
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  const { preset, profile } = probeQualityPreset("auto", gpu, "ultra");
  if (profile.isSoftwareRenderer) return { ...DEFAULTS, quality: "low" };
  return preset === "mobile" ? { ...DEFAULTS, quality: "mobile", bloom: 0 } : { ...DEFAULTS, quality: "auto" };
}
