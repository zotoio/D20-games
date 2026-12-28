import type { EndingId } from "../content/index.ts";

export interface EndingCopy {
  readonly title: string;
  readonly subtitle: string;
  readonly summary: string;
  readonly paragraphs: readonly string[];
  readonly closingLine: string;
}

export const ENDING_COPY: Readonly<Record<EndingId, EndingCopy>> = {
  shared_harbour: {
    title: "The Shared Harbour",
    subtitle: "Ending I of IV · Both Hands on the Line",
    summary:
      "Mara answered without doctoring the sheets, settled Saltmere's open accounts, cancelled the split shift, and left the pocket watch face-down on Nora's table.",
    paragraphs: [
      "At six o'clock the harbour fog lifts cleanly off the slate roofs. The fourth stair at No. 14 still creaks — Nora marked the riser in carpenter's pencil — and neither sister hops over it on the way down for milk.",
      "Along Harbour Road, Stop 7 sits square against the kerb under an unvarnished 22:10 board. Tomas leaves three booths unbooked on Tuesday nights, sweeps around the empty lino, and discovers the joists hold just fine.",
      "Up on the flat roof, three small rings of beach stone, rainwater, and winter thyme turn at their own quiet pace around the clay lantern. Mara does not stay to mend Saltmere; she stays because two people are finally sharing the heavy end of the table.",
    ],
    closingLine: "“Bring the oilcan down when you're done on the roof, Mara. The kettle's on.”",
  },

  honest_morning: {
    title: "The Honest Morning",
    subtitle: "Ending II of IV · Clear Hours",
    summary:
      "Not every cracked slate on Salt Terrace was fixed by sunrise, yet Mara stopped forging reservations under her own feet and met the ferry bell on plain terms.",
    paragraphs: [
      "Pale sun dries the salt rime along Saltmere Head. Calum's counting shed still has two dog-eared columns waiting for spring, and half the terrace doors still show pale brass shadows where numbers shifted overnight.",
      "Even so, Mara packs one small canvas bag without writing excuses in the margin. Nora walks her down to Stop 7 with two waxed cups of strong tea, neither sister rushing to paper over the quiet blocks between lampposts.",
      "Behind them the clay roof lantern cools in daylight, holding three steady stones in low orbit. When the 06:15 horn crosses the basin, Mara checks her watch and lets the minute stand.",
    ],
    closingLine: "“Thursday at seven, then. Don't send a county memo if the bus runs late.”",
  },

  borrowed_loop: {
    title: "The Borrowed Loop",
    subtitle: "Ending III of IV · Nine O'Clock Again",
    summary:
      "Too many rewound minutes wound Saltmere's mainspring past its stop. Dawn folds neatly back toward 21:00 — warm, rehearsed, and remembered by everyone on the lane.",
    paragraphs: [
      "Above the parapet, the rooftop orbits slow, hesitate on the rim of sunrise, and click gently backwards like an inked date-stamp. Blue dusk returns to the shingle before the first gull lands.",
      "At The Harbour Diner, Tomas pours fresh coffee beside a booking sheet filled margin to margin in Mara's tidy block capitals. Up at No. 14, Nora glances through the scullery glass with dry déjà vu before Mara's knuckles reach the wood.",
      "Nobody slips through a stair here and no sentence lands sharper than intended — every rough edge has been sanded down across three prior drafts. The brass crown in Mara's pocket still turns, waiting for the night she lets an answer stick.",
    ],
    closingLine: "“You started that sentence at nine o'clock, Mara. Whenever you're ready, we'll hear how it finishes.”",
  },

  quiet_fracture: {
    title: "The Quiet Fracture",
    subtitle: "Ending IV of IV · Two Rooms, One Coat",
    summary:
      "Left split across uncancelled shifts and unspelled ledgers, Voice-Mara stays polite behind the municipal counter while Hands-Mara boards the early ferry alone.",
    paragraphs: [
      "Wet daylight settles into the lime mortar of Salt Terrace. Stop 7 still creeps half a garden-length whenever someone pencils an easier arrival time, and the inner basin keeps its spotless reflection beside an uncrossed stone quay.",
      "At the clerk's front window, Voice-Mara stamps winter dockets cleanly and greets Mrs. Hale by name. Down at the creosote pier, Hands-Mara collars her coat against the spray and steps onto the 06:15 deck without glancing up the hill.",
      "Nobody in Saltmere shouts after her. The town simply holds its crooked physics in reserve — attic landing unlatched, fourth step still missing — for whatever winter one coat feels wide enough for both halves.",
    ],
    closingLine: "“Sign for the harbour docket at the desk. The other half of you already took the early boat.”",
  },
};

export interface EndingMemorySummaryInput {
  readonly truthsSpoken: number;
  readonly debtsSettled: number;
  readonly halvesReunited: boolean;
  readonly hoursBorrowed: number;
  readonly roomsRemembered: readonly string[];
  readonly noraRewinds: number;
}

const ROOM_LABELS: Readonly<Record<string, string>> = {
  attic_landing: "the attic landing below the fourth step",
  flooded_cellar: "the flooded cellar under Salt Terrace",
  nora_kitchen: "Nora's scullery before the kettle boiled",
  fathers_study: "Father's charcoal-drawn archive study",
  harbour_room: "the scarred inner-basin footbridge",
};

export function buildEndingMemoryNotes(input: EndingMemorySummaryInput): string[] {
  const notes: string[] = [];
  notes.push(
    input.halvesReunited
      ? "Voice-Mara and Hands-Mara walked out of the night in a single pair of boots."
      : "Voice-Mara and Hands-Mara never cancelled the 21:00 clash — each kept her own side of town.",
  );
  if (input.noraRewinds > 0) {
    notes.push(
      `Nora remembered ${input.noraRewinds} rewound pass${input.noraRewinds === 1 ? "" : "es"} at the kitchen table — every draft left a ring on the oilcloth.`,
    );
  } else {
    notes.push("At the kitchen table, Mara left the pocket watch untouched and let every answer stand on the first pass.");
  }
  if (input.roomsRemembered.length > 0) {
    const names = input.roomsRemembered.map((r) => ROOM_LABELS[r] ?? r);
    notes.push(`Places entered before dawn: ${names.join("; ")}.`);
  } else {
    notes.push("Mara walked the edges of Saltmere's locked rooms without unbolting a single one.");
  }
  notes.push(
    `Ledger tally: ${input.truthsSpoken} plain truths spoken · ${input.debtsSettled} accounts balanced · ${input.hoursBorrowed} borrowed hour${input.hoursBorrowed === 1 ? "" : "s"} on the watch.`,
  );
  return notes;
}
