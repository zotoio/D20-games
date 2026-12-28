/** One line of help at a time. Each step waits for something to have happened, and any order works. */
export type GuideFact = "scanned" | "landed" | "outside" | "mined" | "hunted" | "docked" | "sold" | "upgraded" | "plotted" | "slept" | "arrived";

export const GUIDE: readonly { fact: GuideFact; text: string; /** Only makes sense between worlds. */ lane?: true }[] = [
  { fact: "scanned", text: "Press T to scan the moon below. It shows what is worth landing for." },
  { fact: "landed", text: "Pick a deposit in the scan, fly to its marker and press L near the ground to set her down." },
  { fact: "outside", text: "Press F to unstrap, walk aft, and press E at the airlock panel to lower the ramp." },
  { fact: "hunted", text: "On the surface: hold the cutter beam on edible plants to forage, and press B for pulse to hunt or defend. Walk over drops. Eat provisions from the manifest (I) for health and ship air." },
  { fact: "mined", text: "Hold the left mouse button on glowing ore to cut it. Your suit carries 24 units. Walk aboard to stow them." },
  { fact: "docked", text: "Lift off and fly to a station. Press E when the docking light comes on." },
  { fact: "sold", text: "Sell what you cut. Prices fall as you sell, and differ between stations." },
  { fact: "upgraded", text: "Buy one upgrade in the workshop. Sensors and the cutter pay for themselves first." },
  { fact: "plotted", text: "Press N in the pilot's seat to plan a crossing to another world." },
  { fact: "slept", lane: true, text: "Unstrap during a crossing. Fix, refine, wander, or use the cryo-pod to sleep through it." },
  { fact: "arrived", text: "Reach another world. The far ones pay better, and the caches you leave on the way get you home." },
];
