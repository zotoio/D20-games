import type { RelayId } from "../relays.ts";
import type { RadioLine } from "./types.ts";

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
  bunkHeard: [{ from: "AEGIS", text: "Occupancy recount complete. One bunk remains in service.", hostile: true }],
  cityPath: [{ from: "AEGIS", text: "Path restored. Thank you for returning the circuit to service.", hostile: true }],
  cityQuiet: [{ from: "Rourke", text: "Trams stopped. Some lights did not. Ask it why, if you like wasting breath." }],
} satisfies Record<string, RadioLine[]>;
