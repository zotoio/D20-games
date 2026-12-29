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
    theme: "A restless bedroom and the first hint of outside",
    introLine: "The night starts in a room that will not settle.",
  },
  act2: {
    theme: "An overfull table and a shelf for what can wait",
    introLine: "The day is still sitting in the kitchen.",
  },
  act3: {
    theme: "A dark hall and windows that can answer",
    introLine: "Someone else is awake across the lane.",
  },
  act4: {
    theme: "Rain on one pane and a slow breath",
    introLine: "The same worry keeps striking the glass.",
  },
  act5: {
    theme: "An open door and morning on the step",
    introLine: "Dawn is already in the doorway.",
  },
};
