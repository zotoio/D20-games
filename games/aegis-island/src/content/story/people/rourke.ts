import { BYE, type NpcDef } from "../types.ts";

export const ROURKE: NpcDef = {
  name: "Tam Rourke",
  role: "Transit engineer, city edge",
  look: { suit: 0x6b5138, armor: 0x4a5256, bare: 0xb98560, coat: true },
  rescue: 0.4,
  start: [
    { if: ["relay-city"], node: "done" },
    { if: ["c-rourke", "k-bunk"], node: "ledger" },
    { if: ["rourke-met"], node: "again" },
    { node: "intro" },
  ],
  nodes: {
    intro: {
      text: "Keep your voice down. I ran the trams here. It still runs them, empty, on time. The relay is under the tall mast on the plaza. One mech, two drones, and a stalker that sleeps in the underpass. Okafor will tell you forty-one came ashore. Count the bunks.",
      options: [
        { label: "Any way in that is not the front?", next: "tip", set: ["rourke-met"] },
        { label: "Got anything I can use?", next: "gift", set: ["rourke-met"] },
        { label: "I will manage.", next: null, set: ["rourke-met"] },
      ],
    },
    tip: {
      text: "Shoot the red canisters. They are coolant, and the machines park next to them because that is where the chargers are. And an EMP opens a mech for five whole seconds.",
      options: [{ label: "Got anything I can use?", next: "gift", if: ["!rourke-gift"] }, { label: "Thanks.", next: null }],
    },
    gift: {
      text: "Took this off a security desk. I am an engineer. I would only hurt myself.",
      options: [{ label: "Take the Kiln Arc Launcher.", next: null, if: ["!rourke-gift"], weapon: "arc", set: ["rourke-gift"] }, { label: "You already gave it to me.", next: null, if: ["rourke-gift"] }],
    },
    ledger: {
      text: "You brought me a blank tag with your feet. Fine. The ferry left empty because the people were already filed. Cut the relay if you want. Just do not pretend that is the whole job.",
      options: [{ label: "About that gift.", next: "gift", if: ["!rourke-gift"] }, { label: "Going in.", next: null }],
    },
    again: { text: "Still here. Still quiet. Mast, plaza, red canisters. And if Okafor asks, I said nothing about tags.", options: [{ label: "About that gift.", next: "gift", if: ["!rourke-gift"] }, { label: "Going in.", next: null }] },
    done: { text: "The trams stopped. All of them, at once. Some lights did not. I cried, if you can believe it. Take these, I pulled them out of the ticket machines.", options: [{ label: "Take three data shards.", next: null, if: ["!rourke-thanks"], give: { shard: 3 }, set: ["rourke-thanks"] }, BYE] },
  },
};
