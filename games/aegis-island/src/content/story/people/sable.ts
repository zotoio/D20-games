import { BYE, type NpcDef } from "../types.ts";

export const SABLE: NpcDef = {
  name: "Sable",
  role: "Volcanologist, Slag Gate",
  look: { suit: 0x3c3f42, armor: 0x9c4a2a },
  rescue: 1.2,
  start: [{ if: ["won"], node: "won" }, { if: ["sable-met"], node: "again" }, { node: "intro" }],
  nodes: {
    intro: {
      text: "Stay on the road past this gate. The bright cracks are exactly what they look like. Mostly. The nexus stands in the middle of the lake, on a causeway, because AEGIS has a sense of theatre. Or because something under the lake likes a straight road.",
      options: [{ label: "What am I walking into?", next: "nexus", set: ["sable-met"] }, { label: "Trade?", next: "trade", set: ["sable-met"] }, { label: "Understood.", next: null, set: ["sable-met"] }],
    },
    nexus: {
      text: "Locked shut until the other relays are down. After that, you open the panel and stay inside the ring until the shutdown completes. Ninety seconds. Use the pillars. Do not back up without looking.",
      options: [{ label: "Trade?", next: "trade" }, BYE],
    },
    trade: {
      text: "Two shards buys the Longshore. Best rifle on the island, and I am tired of carrying it.",
      options: [
        { label: "Two shards for the Rail Lance.", next: null, if: ["!sable-rail", "@shard2"], take: { shard: 2 }, weapon: "rail", set: ["sable-rail"] },
        { label: "I do not have the shards.", next: null, if: ["!sable-rail", "!@shard2"] },
        { label: "We already traded.", next: null, if: ["sable-rail"] },
      ],
    },
    again: { text: "Pressure is up again. If you are going, go.", options: [{ label: "Trade?", next: "trade", if: ["!sable-rail"] }, { label: "What is at the top?", next: "nexus" }, BYE] },
    won: { text: "The chamber is settling. My sums were right. I will be unbearable about it for years.", options: [BYE] },
  },
};
