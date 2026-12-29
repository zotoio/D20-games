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
      "Too many rewound minutes wound Saltmere's mainspring past its stop. Dawn folds gently back toward 21:00 — yet the porch lamp stays lit, and repeating a night never seals the door on tomorrow.",
    paragraphs: [
      "Above the parapet, the rooftop orbits slow, hesitate on the rim of sunrise, and click gently backwards like an inked date-stamp. Blue dusk returns to the shingle before the first gull lands.",
      "At The Harbour Diner, Tomas pours fresh coffee beside a booking sheet filled margin to margin in Mara's tidy block capitals. Up at No. 14, Nora glances through the scullery glass with quiet recognition before Mara's knuckles reach the wood.",
      "Repeating a night does not make Mara the loop she hid inside. Down the hill Tomas still keeps an unbooked stool wiped dry, and Nora leaves the porch latch unbolted with fresh water in the kettle. Inside Mara's coat pocket the brass crown sits warm against her knuckles — hers to stop turning the very next time she feels steady enough to let an honest sentence stand.",
    ],
    closingLine:
      "“You started that sentence at nine o'clock, Mara. Take a breath — whenever you're ready, the porch light's on and we'll hear how it finishes.”",
  },

  quiet_fracture: {
    title: "The Quiet Fracture",
    subtitle: "Ending IV of IV · Two Rooms, One Coat",
    summary:
      "Still stretched thin across uncancelled shifts and unfinished rooms, Voice-Mara keeps the front desk polite while Hands-Mara boards the early ferry — yet neither half loses the way back up the hill.",
    paragraphs: [
      "Wet daylight settles into the lime mortar of Salt Terrace. Stop 7 still creeps half a garden-length whenever someone pencils an easier arrival time, and the inner basin keeps its spotless reflection beside an uncrossed stone quay.",
      "At the clerk's front window, Voice-Mara stamps winter dockets cleanly and accepts a dry peppermint from Mrs. Hale. Down at the creosote pier, Hands-Mara collars her coat against the spray, steps onto the 06:15 deck, and feels her breathing finally loosen as salt air crosses the rail.",
      "Cracking under a heavy winter is not the end of who Mara is. Up on Salt Terrace, Nora leaves the scullery lamp burning behind the glass and Tomas keeps a mug upside down beside the urn. The return ferry runs every morning at seven, and the town holds its quiet rooms open — unhurried, unjudging — for the day both halves walk back up Harbour Road in one coat.",
    ],
    closingLine:
      "“Keep the return stub in your breast pocket, Mara. The porch light at No. 14 stays on past dark.”",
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
      : "Voice-Mara and Hands-Mara kept separate shifts tonight, though the morning return boat still links both sides of the bay.",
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
    notes.push("Some of Saltmere's locked rooms stayed shut tonight — still waiting patiently for another morning.");
  }
  notes.push(
    `Ledger tally: ${input.truthsSpoken} plain truths spoken · ${input.debtsSettled} accounts balanced · ${input.hoursBorrowed} borrowed hour${input.hoursBorrowed === 1 ? "" : "s"} on the watch.`,
  );
  return notes;
}
