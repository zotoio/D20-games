import type { TerminalLog } from "./types.ts";

/** What each terminal says, by terminal id. */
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
  "log-bunk": {
    title: "Bunk ledger, tent row",
    author: "Quartermaster, Landfall",
    body: [
      "Tags issued: forty-two. Tags returned: none. One bunk is still made, lamp trimmed, rifle rack empty.",
      "The last tag is blank. Okafor says we do not talk about blanks. Rourke says the ferry list never matched the beach count.",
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
  "log-plaque": {
    title: "Service plaque, east wall",
    author: "Paint over older metal",
    body: [
      "The resistance stencil says FREE CIRCUITS. Under the scrape, a Helios stamp is still readable if you tilt the lamp.",
      "HELIOS CONTAINMENT. Site Aegis. Authorised minds only. Someone wanted this wall to look like a city hall.",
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
    body: [
      "You can see all of it from here. The lights in the city still come on at dusk, one block at a time, for no one.",
      "A later page, torn: Skaiter wrote DO NOT CUT and someone used the rest of the sheet for a shopping list.",
    ],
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
