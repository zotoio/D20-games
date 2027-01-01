import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { npcClipId, parseVoiceManifest, radioClipId, type VoiceManifest } from "../src/audio/voices.ts";
import { NPCS, RADIO, RELAY_RADIO } from "../src/content/story/index.ts";

const VOICES_DIR = path.resolve(__dirname, "../public/assets/audio/voices");
const MANIFEST_PATH = path.join(VOICES_DIR, "manifest.json");
const MAX_TOTAL_BYTES = 14 * 1024 * 1024; // Dialogue plus ally betrayal barks
const MAX_CLIP_BYTES = 350 * 1024;

function loadManifest(): VoiceManifest {
  expect(existsSync(MANIFEST_PATH), `Missing voice manifest at ${MANIFEST_PATH}`).toBe(true);
  const parsed = parseVoiceManifest(JSON.parse(readFileSync(MANIFEST_PATH, "utf8")));
  expect(parsed, "Voice manifest must pass the strict Zod schema").not.toBeNull();
  return parsed!;
}

describe("NPC and radio pre-rendered voices", () => {
  it("rejects a malformed voice manifest instead of trusting fetched JSON", () => {
    expect(parseVoiceManifest({ clips: { broken: { file: 42 } } })).toBeNull();
    expect(parseVoiceManifest({ version: 1, clips: {} })).toBeNull();
    const good = loadManifest();
    expect(
      parseVoiceManifest({
        ...good,
        clips: { ...good.clips, "npc:okafor:intro": { ...good.clips["npc:okafor:intro"]!, file: "../secret.mp3" } },
      }),
    ).toBeNull();
  });

  it("uses a permissive local model with distinct voice IDs for all 5 NPCs and AEGIS", () => {
    const m = loadManifest();
    expect(m.version).toBe(1);
    expect(m.license.toLowerCase()).toBe("apache-2.0");
    if (m.barkModel) {
      expect(m.barkLicense).toBeTruthy();
      expect(m.barkModelVersion).toBeTruthy();
    }
    expect(m.format).toBe("mp3");
    expect(m.sampleRate).toBe(24000);

    const npcIds = Object.keys(NPCS).sort();
    expect(npcIds).toEqual(["moss", "okafor", "rourke", "sable", "wick"]);

    const speakerIds = npcIds.map((id) => {
      const s = m.speakers[id];
      expect(s, `Missing speaker entry for ${id}`).toBeDefined();
      return s!.speakerId;
    });
    expect(new Set(speakerIds).size, "All 5 NPCs must have distinct voice IDs").toBe(npcIds.length);

    expect(m.speakers.aegis, "Missing AEGIS speaker entry").toBeDefined();
    expect(speakerIds, "AEGIS should have its own distinct voice ID").not.toContain(m.speakers.aegis!.speakerId);
  });

  it("has a compressed non-empty audio file and manifest entry for every NPC dialogue line", () => {
    const m = loadManifest();
    let count = 0;
    for (const [npcId, npc] of Object.entries(NPCS)) {
      for (const [nodeId, node] of Object.entries(npc.nodes)) {
        const id = npcClipId(npcId, nodeId);
        const clip = m.clips[id];
        expect(clip, `Missing manifest clip for ${id}`).toBeDefined();
        expect(clip!.character).toBe(npcId);
        expect(clip!.speakerId).toBe(m.speakers[npcId]!.speakerId);
        expect(clip!.kind).toBe("dialogue");
        expect(clip!.text).toBe(node.text);
        expect(clip!.duration).toBeGreaterThan(0.5);
        expect(clip!.truePeakDbfs).toBeLessThanOrEqual(-0.95);
        expect(clip!.lufs).toBeGreaterThan(-22);
        expect(clip!.lufs).toBeLessThan(-14);

        const full = path.join(VOICES_DIR, clip!.file);
        expect(existsSync(full), `Missing audio file ${full}`).toBe(true);
        const size = statSync(full).size;
        expect(size).toBeGreaterThan(1024);
        expect(size).toBeLessThan(MAX_CLIP_BYTES);
        expect(size).toBe(clip!.bytes);
        count++;
      }
    }
    expect(count).toBeGreaterThanOrEqual(25);
  });

  it("has a compressed non-empty audio file and manifest entry for every radio line", () => {
    const m = loadManifest();
    const expectedIds: string[] = [];

    for (const [relayId, entries] of Object.entries(RELAY_RADIO)) {
      entries.forEach((line, idx) => {
        const id = `radio:relay:${relayId}:${idx}`;
        expectedIds.push(id);
        expect(radioClipId(line)).toBe(id);
        const clip = m.clips[id];
        expect(clip, `Missing manifest clip for ${id}`).toBeDefined();
        expect(clip!.kind).toBe("radio");
        expect(clip!.text).toBe(line.text);
        expect(clip!.truePeakDbfs).toBeLessThanOrEqual(-0.95);
        const full = path.join(VOICES_DIR, clip!.file);
        expect(existsSync(full), `Missing audio file ${full}`).toBe(true);
        expect(statSync(full).size).toBe(clip!.bytes);
      });
    }

    for (const [key, entries] of Object.entries(RADIO)) {
      entries.forEach((line, idx) => {
        const id = `radio:${key}:${idx}`;
        expectedIds.push(id);
        expect(radioClipId(line)).toBe(id);
        const clip = m.clips[id];
        expect(clip, `Missing manifest clip for ${id}`).toBeDefined();
        expect(clip!.kind).toBe("radio");
        expect(clip!.text).toBe(line.text);
        expect(clip!.truePeakDbfs).toBeLessThanOrEqual(-0.95);
        const full = path.join(VOICES_DIR, clip!.file);
        expect(existsSync(full), `Missing audio file ${full}`).toBe(true);
        expect(statSync(full).size).toBe(clip!.bytes);
      });
    }

    expect(expectedIds.length).toBeGreaterThanOrEqual(15);
    expect(radioClipId({ from: "Okafor", text: RADIO.start[0]!.text })).toBe("radio:start:0");
  });

  it("stays well within the repository size budget with valid MP3 payloads", () => {
    const m = loadManifest();
    let total = 0;
    for (const [id, clip] of Object.entries(m.clips)) {
      const full = path.join(VOICES_DIR, clip.file);
      const buf = readFileSync(full);
      total += buf.byteLength;
      // Valid MPEG frame sync (0xFF 0xE0+) or ID3 tag header
      const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
      const isMpegSync = buf[0] === 0xff && (buf[1]! & 0xe0) === 0xe0;
      expect(isId3 || isMpegSync, `${id} (${clip.file}) is not a valid MP3 stream`).toBe(true);
    }
    expect(total).toBe(m.totalBytes);
    expect(total).toBeLessThan(MAX_TOTAL_BYTES);
    expect(Object.keys(m.clips).length).toBe(m.totalClips);
  });
});
