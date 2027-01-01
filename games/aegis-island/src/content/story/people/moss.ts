import { BYE, type NpcDef } from "../types.ts";

export const MOSS: NpcDef = {
  name: "Dr. Sefa Moss",
  role: "Archaeologist, Drowned Terraces",
  look: { suit: 0x5f6647, armor: 0x8b7a55, bare: 0x8a5a3c, pack: true, hood: true },
  rescue: 0.4,
  start: [{ if: ["relay-rainforest"], node: "done" }, { if: ["moss-met"], node: "again" }, { node: "intro" }],
  nodes: {
    intro: {
      text: "Mind the step. That one is a thousand years old, and you are standing on a face. The relay is on the top terrace. They bolted it down. Into carved stone. I have written several letters.",
      options: [{ label: "What guards it?", next: "guards", set: ["moss-met"] }, { label: "Why stay here?", next: "why", set: ["moss-met"] }, { label: "I will get it off your ruins.", next: null, set: ["moss-met"] }],
    },
    guards: {
      text: "A mech that cannot manage the stairs and two stalkers that can. Crouch, and they lose you between the pillars. If one crouches back, jump sideways.",
      options: [{ label: "Anything for the road?", next: "gift", if: ["!moss-gift"] }, BYE],
    },
    why: {
      text: "Because every civilisation that lived here left something worth reading, and AEGIS left terminals. Read those too. Okafor will tell you the island was emptied. The stones disagree.",
      options: [{ label: "What guards the relay?", next: "guards" }, { label: "Anything for the road?", next: "gift", if: ["!moss-gift"] }, BYE],
    },
    gift: { text: "Stims, and shield cells from a drone that fell in my trench. Both are out of date. So am I.", options: [{ label: "Take them.", next: null, if: ["!moss-gift"], give: { med: 2, cell: 2 }, set: ["moss-gift"] }] },
    again: { text: "It is still up there, humming in B flat.", options: [{ label: "What guards it?", next: "guards" }, BYE] },
    done: { text: "Quiet. You can hear the water moving under the stones again. I marked something on your map that I think you have earned.", options: [{ label: "Thank you, doctor.", next: null, reveal: ["lookout", "vault"], if: ["!moss-thanks"], give: { shard: 2 }, set: ["moss-thanks"] }, BYE] },
  },
};
