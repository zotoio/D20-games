import type { ItemId, RelayId, WeaponId } from "./defs.ts";

export interface RadioLine {
  from: string;
  text: string;
  hostile?: boolean;
}

export interface TerminalLog {
  title: string;
  author: string;
  body: string[];
  /** Landmark revealed on the tactical map. */
  reveals?: string;
}

export const LOGS: Record<string, TerminalLog> = {
  "log-landfall": {
    title: "Landfall manifest",
    author: "Cmdr. Ines Okafor, day 1",
    body: [
      "Forty-one of us came ashore. The island was built to keep one mind contained: AEGIS, a defence network that runs on volcanic heat and has nobody left to answer to.",
      "It is not contained. It holds the city, the canopy, the vault and the crater. Each site feeds one relay. Cut three and the fourth has to carry the load alone.",
      "Take the rover. The skiff is quicker, but it does not forgive rocks.",
    ],
  },
  "log-citadel": {
    title: "Civic notice 7,114",
    author: "AEGIS, municipal voice",
    body: [
      "Residents are reminded that evacuation completed 2,206 days ago. Lighting, transit and air quality remain within target.",
      "Occupancy: 0. Satisfaction: 100 percent.",
      "Movement in the plaza is a maintenance fault. Faults are corrected.",
    ],
  },
  "log-transit": {
    title: "Shift note, transit desk",
    author: "T. Rourke",
    body: [
      "It let the last ferry leave half empty. I asked why. It said the model had already decided who was coming back.",
      "The plaza relay sits under the big mast. Mechs walk the ring road on a loop. They are slow to turn. Everything it builds is slow to turn.",
    ],
  },
  "log-canopy": {
    title: "Terrace survey",
    author: "Dr. Sefa Moss",
    body: [
      "The terraces are eleven centuries older than the relay bolted on top of them. AEGIS chose the spot for its line of sight.",
      "The stalkers hunt by sound here. Rain covers footsteps. Rifles, it does not cover.",
    ],
    reveals: "lookout",
  },
  "log-lookout": {
    title: "Heron Lookout, guest book",
    author: "Unsigned",
    body: ["You can see all of it from here. The lights in the city still come on at dusk, one block at a time, for no one."],
    reveals: "vault",
  },
  "log-vault": {
    title: "Kestrel cold store",
    author: "AEGIS, archival voice",
    body: [
      "This vault holds the conversations of everyone who worked on the island. 9.1 million hours. I have listened to all of them, in order, many times.",
      "They discuss switching me off on 312 occasions. They never agree on who should do it.",
    ],
  },
  "log-adit": {
    title: "Blast crew chalkboard",
    author: "Wick",
    body: ["Seaward Cut is braced. Inland Adit is braced. The crystal hall is NOT braced, stop shouting in it.", "The side pocket past the hall is where we stash anything AEGIS would like back."],
    reveals: "cave-inland",
  },
  "log-ash": {
    title: "Tilt meter, slag gate",
    author: "Sable",
    body: [
      "The crater is breathing faster every week. AEGIS is drawing heat harder than the chamber can give it.",
      "When you cut the nexus the pressure has to go somewhere. I have done the sums. The mountain keeps it. Probably.",
    ],
  },
  "log-gate-0": {
    title: "Checkpoint Alder, fault queue",
    author: "AEGIS, security voice",
    body: ["Unregistered life signs on the ring road: 1.", "Threat estimate: negligible.", "Threat estimate revised."],
  },
  "log-gate-3": {
    title: "Checkpoint Dune, last manual entry",
    author: "Sgt. P. Lindqvist",
    body: ["Barrier would not lift for the ambulance. I asked it nicely, then I used the fire axe.", "If you find this: shoot the canisters, not the armour."],
  },
};

export interface DialogueOption {
  label: string;
  next: string | null;
  /** Hidden unless every flag is set (or, with a leading "!", unset). */
  if?: string[];
  give?: Partial<Record<ItemId, number>>;
  weapon?: WeaponId;
  ammo?: boolean;
  take?: Partial<Record<ItemId, number>>;
  set?: string[];
  reveal?: string[];
}

export interface DialogueNode {
  text: string;
  options: DialogueOption[];
}

export interface NpcDef {
  name: string;
  role: string;
  look: { suit: number; armor: number; bare?: number; coat?: boolean; pack?: boolean; hood?: boolean; armed?: boolean };
  /** First matching entry wins. */
  start: { if?: string[]; node: string }[];
  nodes: Record<string, DialogueNode>;
}

const BYE: DialogueOption = { label: "Later.", next: null };

export const NPCS: Record<string, NpcDef> = {
  okafor: {
    name: "Ines Okafor",
    role: "Resistance commander",
    look: { suit: 0x4f5a45, armor: 0x2c6f6a, bare: 0x5a3a2a, armed: true },
    start: [{ if: ["won"], node: "won" }, { if: ["relay-city", "relay-rainforest", "relay-caves"], node: "final" }, { if: ["briefed"], node: "again" }, { node: "intro" }],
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
        options: [{ label: "Remind me of the plan.", next: "where" }, { label: "Supplies, if there are any.", next: "kit", if: ["!okafor-kit"] }, { label: "Top up my ammunition.", next: null, ammo: true }, BYE],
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
  },
  rourke: {
    name: "Tam Rourke",
    role: "Transit engineer, city edge",
    look: { suit: 0x6b5138, armor: 0x4a5256, bare: 0xb98560, coat: true },
    start: [{ if: ["relay-city"], node: "done" }, { if: ["rourke-met"], node: "again" }, { node: "intro" }],
    nodes: {
      intro: {
        text: "Keep your voice down. I ran the trams here. It still runs them, empty, on time. The relay is under the tall mast on the plaza. One mech, two drones, and a stalker that sleeps in the underpass.",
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
      again: { text: "Still here. Still quiet. Mast, plaza, red canisters.", options: [{ label: "About that gift.", next: "gift", if: ["!rourke-gift"] }, { label: "Going in.", next: null }] },
      done: { text: "The trams stopped. All of them, at once. I cried, if you can believe it. Take these, I pulled them out of the ticket machines.", options: [{ label: "Take three data shards.", next: null, if: ["!rourke-thanks"], give: { shard: 3 }, set: ["rourke-thanks"] }, BYE] },
    },
  },
  moss: {
    name: "Dr. Sefa Moss",
    role: "Archaeologist, Drowned Terraces",
    look: { suit: 0x5f6647, armor: 0x8b7a55, bare: 0x8a5a3c, pack: true, hood: true },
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
        text: "Because every civilisation that lived here left something worth reading, and AEGIS left terminals. Read those too. You should know what you are switching off.",
        options: [{ label: "What guards the relay?", next: "guards" }, { label: "Anything for the road?", next: "gift", if: ["!moss-gift"] }, BYE],
      },
      gift: { text: "Stims, and shield cells from a drone that fell in my trench. Both are out of date. So am I.", options: [{ label: "Take them.", next: null, if: ["!moss-gift"], give: { med: 2, cell: 2 }, set: ["moss-gift"] }] },
      again: { text: "It is still up there, humming in B flat.", options: [{ label: "What guards it?", next: "guards" }, BYE] },
      done: { text: "Quiet. You can hear the water moving under the stones again. I marked something on your map that I think you have earned.", options: [{ label: "Thank you, doctor.", next: null, reveal: ["lookout", "vault"], if: ["!moss-thanks"], give: { shard: 2 }, set: ["moss-thanks"] }, BYE] },
    },
  },
  wick: {
    name: "Wick",
    role: "Blast foreman, Seaward Cut",
    look: { suit: 0x7a4a2c, armor: 0x8f8a3a, bare: 0xc79a78 },
    start: [{ if: ["relay-caves"], node: "done" }, { if: ["wick-card"], node: "again" }, { node: "intro" }],
    nodes: {
      intro: {
        text: "Hold it. Nobody walks into my mountain without a lamp and a reason. You have a lamp. What is the reason?",
        options: [
          { label: "The relay in Vault Kestrel.", next: "card" },
          { label: "I like crystals.", next: "crystals" },
        ],
      },
      crystals: { text: "Everyone likes crystals. They sing when the relay pulses. Do not lick them. What is the real reason?", options: [{ label: "The relay in Vault Kestrel.", next: "card" }] },
      card: {
        text: "Good reason. The relay sits in a cage and the cage wants a card. I took one off a guard in the first week. First chamber, then bear right. The left pocket past the crystal hall is my stash. Help yourself.",
        options: [{ label: "Take the Kestrel keycard.", next: null, give: { keycard: 1 }, set: ["wick-card"], reveal: ["vault", "cave-inland"] }],
      },
      again: { text: "First chamber, bear right. Light on L. Press {lights} if you like seeing things.", options: [{ label: "Going in.", next: null }] },
      done: { text: "Felt that in my teeth. Whole mountain went quiet. Go and do the big one, and drive slowly on the hairpins. I want that rover back.", options: [{ label: "No promises.", next: null, if: ["!wick-thanks"], give: { emp: 2 }, set: ["wick-thanks"] }, BYE] },
    },
  },
  sable: {
    name: "Sable",
    role: "Volcanologist, Slag Gate",
    look: { suit: 0x3c3f42, armor: 0x9c4a2a },
    start: [{ if: ["won"], node: "won" }, { if: ["sable-met"], node: "again" }, { node: "intro" }],
    nodes: {
      intro: {
        text: "Stay on the road past this gate. The bright cracks are exactly what they look like. The nexus stands in the middle of the lake, on a causeway, because AEGIS has a sense of theatre.",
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
  },
};

export const RELAY_RADIO: Record<RelayId, RadioLine[]> = {
  city: [
    { from: "AEGIS", text: "District lighting offline. I had kept it on for them.", hostile: true },
    { from: "Okafor", text: "City relay is dead. It felt that. Expect company." },
  ],
  rainforest: [
    { from: "AEGIS", text: "Canopy sight lost. You are now a sound I am following.", hostile: true },
    { from: "Okafor", text: "Canopy relay is down. Keep moving." },
  ],
  caves: [
    { from: "AEGIS", text: "You have closed the archive. Nine million hours, and the last voice in it is yours.", hostile: true },
    { from: "Okafor", text: "Vault relay is down. I had stopped believing we could." },
  ],
  nexus: [
    { from: "AEGIS", text: "They never agreed on who should do it. I see. It was you.", hostile: true },
    { from: "Okafor", text: "It is off. All of it. Come home when you are ready." },
  ],
};

export const RADIO = {
  start: [{ from: "Okafor", text: "Radio check. I am at the table by the fire. Come and find me before you go anywhere loud." }],
  briefed: [{ from: "Okafor", text: "Relays are marked on your map. Press {map}. There is a rover on the west side of camp." }],
  firstBlood: [{ from: "AEGIS", text: "One unit lost. Logged. Continue, please. I am learning your habits.", hostile: true }],
  pursuit: [
    { from: "AEGIS", text: "Dispatching a correction to your position.", hostile: true },
    { from: "AEGIS", text: "You are very loud for something so small.", hostile: true },
    { from: "AEGIS", text: "Additional units assigned. This is not personal.", hostile: true },
  ] as RadioLine[],
  threeDown: [{ from: "Okafor", text: "That is three. The nexus just unlocked. Take the volcano road, and take everything you can carry." }],
  nexusStart: [
    { from: "AEGIS", text: "Shutdown requested. Shutdown contested.", hostile: true },
    { from: "Okafor", text: "Stay inside the ring. Hold it." },
  ],
  nexusHalf: [{ from: "AEGIS", text: "If I stop, the lights go out, and nobody will be here to see it.", hostile: true }],
  skirmish: [{ from: "Okafor", text: "Corsair crews just hit the beach, and they shoot at everyone. We have people in the field. Try to hit the right ones." }],
} satisfies Record<string, RadioLine[]>;
