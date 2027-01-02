import { BYE, type NpcDef } from "../types.ts";

export const WICK: NpcDef = {
  name: "Wick",
  role: "Blast foreman, Seaward Cut",
  look: { suit: 0x7a4a2c, armor: 0x8f8a3a, bare: 0xc79a78 },
  mapped: "briefed",
  rescue: 0.4,
  start: [{ if: ["relay-caves"], node: "done" }, { if: ["wick-card"], node: "again" }, { node: "intro" }],
  nodes: {
    intro: {
      text: "Hold it. Nobody walks into my mountain without a lamp and a reason. You have a lamp. What is the reason?",
      options: [
        { label: "The relay in Vault Kestrel.", next: "card" },
        { label: "I like crystals.", next: "crystals" },
      ],
    },
    crystals: { text: "Everyone likes crystals. They sing when the relay pulses. Like a room talking in its sleep. Do not lick them. What is the real reason?", options: [{ label: "The relay in Vault Kestrel.", next: "card" }] },
    card: {
      text: "Good reason. The relay sits in a cage and the cage wants a card. I took one off a guard in the first week. First chamber, then bear right. The left pocket past the crystal hall is my stash. Help yourself.",
      options: [{ label: "Take the Kestrel keycard.", next: null, give: { keycard: 1 }, set: ["wick-card"], reveal: ["vault", "cave-inland"] }],
    },
    again: { text: "First chamber, bear right. Light on L. Press {lights} if you like seeing things.", options: [{ label: "Going in.", next: null }] },
    done: { text: "Felt that in my teeth. Whole mountain went quiet. Go and do the big one, and drive slowly on the hairpins. I want that rover back.", options: [{ label: "No promises.", next: null, if: ["!wick-thanks"], give: { emp: 2 }, set: ["wick-thanks"] }, BYE] },
  },
};
