import { publicAssetUrl } from "@demos/render";
import { SPECIES } from "../content/species/index.ts";
import { VOCAL_EVENTS, vocalSound } from "./wildlife-vocals.ts";

interface VoiceManifest {
  clips: { file: string; voice: string; event: string; variant: number }[];
}

/** Loads the CC0 wildlife calls and registers them under each species event. */
export async function loadWildlifeBank(ctx: BaseAudioContext, cache: Map<string, AudioBuffer[]>): Promise<number> {
  const root = publicAssetUrl("assets/wildlife/voice/");
  const res = await fetch(`${root}manifest.json`);
  if (!res.ok) return 0;
  const manifest = (await res.json()) as VoiceManifest;
  const decoded = new Map<string, AudioBuffer>();
  await Promise.all(
    manifest.clips.map(async (clip) => {
      const bytes = await fetch(`${root}${clip.file}`).then((r) => r.arrayBuffer());
      const buf = await ctx.decodeAudioData(bytes.slice(0));
      decoded.set(clip.file, buf);
    }),
  );
  let registered = 0;
  for (const species of SPECIES) {
    for (const event of VOCAL_EVENTS) {
      const list: AudioBuffer[] = [];
      for (let n = 0; n < 3; n++) {
        const buf = decoded.get(`${species.voice}-${event}-${n}.ogg`);
        if (buf) list.push(buf);
      }
      if (list.length) {
        cache.set(vocalSound(species.id, event), list);
        registered++;
      }
    }
  }
  return registered;
}
