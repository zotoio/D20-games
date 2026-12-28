import { ACT_IDS, ACTS, ENDING_IDS, MECHANICS, type MechanicId } from "../content/index.ts";
import { BORROWED_BEATS } from "./borrowed-hours.ts";
import { SCENE_DENSITY_COPY } from "./density.ts";
import { ENDING_COPY } from "./endings.ts";
import { SCENE_NARRATIVE } from "./scenes.ts";
import { ACT_COPY, SPEAKERS } from "./voices.ts";

/**
 * Editorial guard patterns: therapy-speak, clinical clichés, and Hallmark self-help phrasing
 * that must never appear in Quiet Hours dialogue, prose, journal lines, or endings.
 */
export const BANNED_CLICHE_PATTERNS: readonly { readonly label: string; readonly pattern: RegExp }[] = [
  { label: "trauma", pattern: /\btrauma(?:tic|tized|tised)?\b/i },
  { label: "healing journey", pattern: /\bhealing\s+journey\b/i },
  { label: "boundaries", pattern: /\bboundar(?:y|ies)\b/i },
  { label: "valid / validate", pattern: /\b(?:your\s+feelings\s+are\s+valid|is\s+valid|validate\s+your)\b/i },
  { label: "self-care", pattern: /\bself[- ]care\b/i },
  { label: "it's okay to", pattern: /\bit'?s\s+okay\s+to\b/i },
  { label: "you are enough / that's enough", pattern: /\b(?:you\s+are|that'?s)\s+enough\b/i },
  { label: "let go of the past", pattern: /\blet\s+go\s+of\s+the\s+past\b/i },
  { label: "safe space", pattern: /\bsafe\s+space\b/i },
  { label: "unpack / process your feelings", pattern: /\b(?:unpack|process)\s+(?:your|the)\s+(?:feelings|emotions)\b/i },
];

export interface NarrativeEntry {
  readonly source: string;
  readonly text: string;
}

/** Collects every narrative & dialogue string shipped in the game for editorial auditing. */
export function collectAllNarrativeStrings(): NarrativeEntry[] {
  const entries: NarrativeEntry[] = [];
  for (const actId of ACT_IDS) {
    const act = ACT_COPY[actId];
    entries.push({ source: `${actId}.theme`, text: act.theme });
    entries.push({ source: `${actId}.introLine`, text: act.introLine });
  }
  for (const actId of ACT_IDS) {
    for (const id of ACTS[actId].scenes) {
      const s = SCENE_NARRATIVE[id];
      entries.push({ source: `${id}.verb`, text: s.verb });
      entries.push({ source: `${id}.opening`, text: s.opening });
      if (s.splitOpening) entries.push({ source: `${id}.splitOpening`, text: s.splitOpening });
      s.dialogue.forEach((d, i) => entries.push({ source: `${id}.dialogue[${i}]`, text: d.text }));
      s.splitDialogue?.forEach((d, i) => entries.push({ source: `${id}.splitDialogue[${i}]`, text: d.text }));
      entries.push({ source: `${id}.objective`, text: s.objective });
      entries.push({ source: `${id}.controlsHint`, text: s.controlsHint });
      for (const [cid, c] of Object.entries(s.choices)) {
        entries.push({ source: `${id}.choice.${cid}.label`, text: c.label });
        entries.push({ source: `${id}.choice.${cid}.detail`, text: c.detail });
        entries.push({ source: `${id}.choice.${cid}.npcNote`, text: c.npcNote });
        entries.push({ source: `${id}.choice.${cid}.journalLine`, text: c.journalLine });
      }
      const d = SCENE_DENSITY_COPY[id];
      entries.push({ source: `${id}.minimalCaption`, text: d.minimalCaption });
      entries.push({ source: `${id}.marginWhisper`, text: d.marginWhisper });
      for (const [cid, shortLabel] of Object.entries(d.shortChoices)) {
        entries.push({ source: `${id}.shortChoice.${cid}`, text: shortLabel });
      }
    }
  }
  for (const beat of BORROWED_BEATS) {
    entries.push({ source: `borrowed_hours.beat[${beat.index}].prompt`, text: beat.prompt });
    beat.noraOpening.forEach((line, r) =>
      entries.push({ source: `borrowed_hours.beat[${beat.index}].noraOpening[${r}]`, text: line }),
    );
    for (const opt of beat.options) {
      entries.push({ source: `borrowed_hours.beat[${beat.index}].${opt.id}.label`, text: opt.label });
      entries.push({ source: `borrowed_hours.beat[${beat.index}].${opt.id}.maraLine`, text: opt.maraLine });
      entries.push({ source: `borrowed_hours.beat[${beat.index}].${opt.id}.noraReplyFirst`, text: opt.noraReplyFirst });
      entries.push({ source: `borrowed_hours.beat[${beat.index}].${opt.id}.noraReplyRewound`, text: opt.noraReplyRewound });
      entries.push({ source: `borrowed_hours.beat[${beat.index}].${opt.id}.noraReplyDeepLoop`, text: opt.noraReplyDeepLoop });
    }
  }
  for (const endingId of ENDING_IDS) {
    const e = ENDING_COPY[endingId];
    entries.push({ source: `ending.${endingId}.title`, text: e.title });
    entries.push({ source: `ending.${endingId}.subtitle`, text: e.subtitle });
    entries.push({ source: `ending.${endingId}.summary`, text: e.summary });
    e.paragraphs.forEach((p, i) => entries.push({ source: `ending.${endingId}.paragraphs[${i}]`, text: p }));
    entries.push({ source: `ending.${endingId}.closingLine`, text: e.closingLine });
  }
  return entries;
}

/** Renders the complete editorial script markdown directly from `src/narrative/` sources. */
export function renderDialogueScriptMarkdown(): string {
  const lines: string[] = [
    "# Quiet Hours — Complete Dialogue & Narrative Script",
    "",
    "Generated directly from `src/narrative/` for line-by-line editorial review. Every opening, dialogue exchange, split-shift variant, *Borrowed Hours* rewind callout, choice branch, journal line, and ending is indexed below.",
    "",
    "## Cast & Voice Register",
    "",
    "| Speaker | Role |",
    "| --- | --- |",
    ...Object.values(SPEAKERS).map((s) => `| **${s.name}** | ${s.role} |`),
    "",
  ];

  for (const actId of ACT_IDS) {
    const act = ACTS[actId];
    const copy = ACT_COPY[actId];
    lines.push(`---`, "", `## ${act.roman} — ${act.title}`, "", `*${act.district}* — ${copy.theme}`, "", `> ${copy.introLine}`, "");

    for (const id of act.scenes as readonly MechanicId[]) {
      const meta = MECHANICS[id];
      const scene = SCENE_NARRATIVE[id];
      lines.push(`### ${meta.number}. ${meta.title} (\`${id}\`)`, "", `**Location:** ${meta.location} · **Default Atmosphere:** \`${meta.emotion}\``, "");
      lines.push(scene.opening, "");
      if (scene.splitOpening) {
        lines.push(`*If Split Shift remained open:* ${scene.splitOpening}`, "");
      }
      lines.push("**Dialogue:**", "");
      for (const d of scene.dialogue) {
        lines.push(`- **${SPEAKERS[d.speaker].name}:** “${d.text}”`);
      }
      lines.push("");

      if (id === "borrowed_hours") {
        lines.push("#### Borrowed Hours — Rewind-Reactive Kitchen Table Beats", "");
        for (const beat of BORROWED_BEATS) {
          lines.push(`**Beat ${beat.index + 1}:** *${beat.prompt}*`, "");
          beat.noraOpening.forEach((o, r) => {
            const label = r === 0 ? "Pass 0 (First try)" : r === 1 ? "Pass 1 (1 Rewind)" : r === 2 ? "Pass 2 (2 Rewinds)" : "Pass 3+ (Deep Loop)";
            lines.push(`- **Nora [${label}]:** “${o}”`);
          });
          lines.push("");
          for (const opt of beat.options) {
            lines.push(`- **Option (\`${opt.id}\`):** ${opt.label}`);
            lines.push(`  - **Mara:** “${opt.maraLine}”`);
            lines.push(`  - **Nora (First pass):** “${opt.noraReplyFirst}”`);
            lines.push(`  - **Nora (After 1 rewind):** “${opt.noraReplyRewound}”`);
            lines.push(`  - **Nora (2+ rewinds):** “${opt.noraReplyDeepLoop}”`);
          }
          lines.push("");
        }
      }

      lines.push("**Choices & Branch Consequences:**", "");
      for (const eff of meta.effects) {
        const c = scene.choices[eff.id];
        if (!c) continue;
        lines.push(`- **${c.label}** (\`${eff.stance}\`, emotion → \`${eff.emotionAfter}\`)`);
        lines.push(`  - *Detail:* ${c.detail}`);
        lines.push(`  - *NPC Memory (${SPEAKERS[eff.npcId].name}):* ${c.npcNote}`);
        lines.push(`  - *Journal:* ${c.journalLine}`);
      }
      lines.push("");
    }
  }

  lines.push("---", "", "## All Four Endings", "");
  for (const endingId of ENDING_IDS) {
    const e = ENDING_COPY[endingId];
    lines.push(`### ${e.title} (\`${endingId}\`)`, "", `*${e.subtitle}*`, "", `**Summary:** ${e.summary}`, "");
    for (const p of e.paragraphs) {
      lines.push(p, "");
    }
    lines.push(`> ${e.closingLine}`, "");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}
