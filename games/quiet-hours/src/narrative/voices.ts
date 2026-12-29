import type { ActId, NpcId } from "../content/index.ts";

export type SpeakerId = NpcId | "mara" | "voice_mara" | "hands_mara" | "clerk";

export interface SpeakerProfile {
  readonly id: SpeakerId;
  readonly name: string;
  readonly role: string;
}

export const SPEAKERS: Readonly<Record<SpeakerId, SpeakerProfile>> = {
  mara: { id: "mara", name: "Mara", role: "Late-shift municipal clerk" },
  voice_mara: { id: "voice_mara", name: "Voice-Mara", role: "Front-counter half" },
  hands_mara: { id: "hands_mara", name: "Hands-Mara", role: "Boiler-room half" },
  tomas: { id: "tomas", name: "Tomas Brenner", role: "Harbour Diner proprietor" },
  hale: { id: "hale", name: "Mrs. Hale", role: "No. 9 Harbour Road" },
  hector: { id: "hector", name: "Hector", role: "Night Printworks foreman" },
  nora: { id: "nora", name: "Nora", role: "Mara's sister, No. 14 Salt Terrace" },
  elinor: { id: "elinor", name: "Elinor Vane", role: "Coastal Exchange operator" },
  calum: { id: "calum", name: "Old Calum", role: "Salt Flats ferryman & tide-ledger keeper" },
  clerk: { id: "clerk", name: "Audit Inspector", role: "County Valuation Office" },
};

export interface DialogueLine {
  readonly speaker: SpeakerId;
  readonly text: string;
}

export interface ActCopy {
  readonly theme: string;
  readonly introLine: string;
}

export const ACT_COPY: Readonly<Record<ActId, ActCopy>> = {
  act1: {
    theme: "Shift slips, empty booths, and timetables nobody trusts",
    introLine:
      "Down on Harbour Road, concrete only stays underfoot while someone's initials are pencilled beside the hour.",
  },
  act2: {
    theme: "Half-remembered choruses, loose brass numerals, and a fourth step nobody names",
    introLine:
      "Salt Terrace remembers the old harbour ballad slightly off-key, and nobody on the lane wants to be the first to stop humming.",
  },
  act3: {
    theme: "Braided switchboard cords, alley drafts, charcoal margins, and basin glass",
    introLine:
      "When a hallway gets too narrow to stand in, Mara knows four quieter ways around the front door.",
  },
  act4: {
    theme: "Rationed breath, drowned cairns, red-ink tides, and one lantern over thick water",
    introLine:
      "Every high tide leaves a wet invoice on the shingle. Out past the breakwater, silence weighs more than salt.",
  },
  act5: {
    theme: "A ticking kitchen table and a flat slate roof at dawn",
    introLine:
      "Two hours before first ferry, Mara has a pocket watch that charges interest and a clay roof lantern that keeps small stones aloft.",
  },
};
