import { BYE, type NpcDef } from "../types.ts";

export const OKAFOR: NpcDef = {
  name: "Ines Okafor",
  role: "Resistance commander",
  look: { suit: 0x4f5a45, armor: 0x2c6f6a, bare: 0x5a3a2a, armed: true },
  mapped: true,
  rescue: null,
  start: [
    { if: ["won"], node: "won" },
    { if: ["relay-city", "relay-rainforest", "relay-caves"], node: "final" },
    { if: ["briefed", "k-bunk", "!c-told", "!c-hid", "!c-rourke"], node: "bunk" },
    { if: ["briefed", "c-hid"], node: "hid" },
    { if: ["briefed", "c-told"], node: "told" },
    { if: ["briefed"], node: "again" },
    { node: "intro" },
  ],
  nodes: {
    intro: {
      text: "You made the beach. Good. AEGIS runs this island through four relays: one in the city, one on the old terraces, one down in the vault, and the big one in the crater. Cut the first three in any order. Then we climb.",
      options: [
        { label: "What happens when I cut one?", next: "alert", set: ["briefed"] },
        { label: "Where should I start?", next: "where", set: ["briefed"] },
        { label: "Give me what you can spare.", next: "kit", set: ["briefed"] },
      ],
    },
    alert: {
      text: "It notices. Every relay you take, it sends more after you, and it sends them sooner. So finish the fight you are in before you start the next one.",
      options: [{ label: "Where should I start?", next: "where" }, { label: "Give me what you can spare.", next: "kit" }, BYE],
    },
    where: {
      text: "City is closest and loudest. The terraces are quiet if you are. For the vault, find Wick at the Seaward Cut first. The relay cage down there takes a keycard. I have marked all three.",
      options: [{ label: "Give me what you can spare.", next: "kit" }, { label: "On my way.", next: null }],
    },
    kit: {
      text: "Stims, a charge that will drop anything with a circuit, and rifle cells. The crates by the containers are yours too.",
      options: [{ label: "Take the supplies.", next: null, if: ["!okafor-kit"], give: { med: 2, emp: 2 }, ammo: true, set: ["okafor-kit"] }, { label: "I already have them.", next: null, if: ["okafor-kit"] }],
    },
    again: {
      text: "Still breathing. What do you need?",
      options: [
        { label: "Remind me of the plan.", next: "where" },
        { label: "The tent ledger. Forty-two tags.", next: "bunk", if: ["k-bunk", "!c-told", "!c-hid", "!c-rourke"] },
        { label: "Supplies, if there are any.", next: "kit", if: ["!okafor-kit"] },
        { label: "Top up my ammunition.", next: null, ammo: true },
        BYE,
      ],
    },
    bunk: {
      text: "You read the quartermaster sheet. Good. Then you know we count carefully. Forty-one came ashore. Leave the blank tag alone and take the city relay.",
      options: [
        { label: "The blank tag is mine.", next: "told", set: ["c-told"] },
        { label: "I will leave it.", next: null, set: ["c-hid"] },
        { label: "I will ask Rourke.", next: null, set: ["c-rourke"] },
      ],
    },
    told: {
      text: "Then you are tired, and the island is loud. Names get mixed. Cut the Citadel Relay. We can talk about tags when the lights are ours.",
      options: [{ label: "Remind me of the plan.", next: "where" }, { label: "Top up my ammunition.", next: null, ammo: true }, BYE],
    },
    hid: {
      text: "Good. Curiosity gets people written up. The city relay is still waiting.",
      options: [{ label: "Remind me of the plan.", next: "where" }, { label: "Top up my ammunition.", next: null, ammo: true }, BYE],
    },
    final: {
      text: "Three down. It is feeding everything through the crater now. Take the volcano road to the top, open the nexus, and hold it until the shutdown finishes. It will throw everything it has left.",
      options: [{ label: "Top up my ammunition.", next: null, ammo: true }, { label: "See you after.", next: null }],
    },
    won: {
      text: "Listen. No rotors. Six years, and I had forgotten what the surf sounds like. Stay as long as you want. There are strays to clean up, and nobody to stop you driving.",
      options: [BYE],
    },
  },
};
