import { table } from "@demos/core";
import type { MechanicId } from "./acts.ts";

/**
 * Defines why each chapter's mechanic exists, the everyday mental-health experience it models,
 * the hopeful message it offers the player, and the visual before -> coping -> after contrast
 * embodied directly in the 3D charcoal sketch (zero heavy text needed during play).
 */
export interface ChapterMeaningMeta {
  readonly experience: string;
  readonly whyMechanic: string;
  readonly hopefulMessage: string;
  /** Short charcoal-drawn line (<= 6 words) sketched onto the air after completion. */
  readonly completionLine: string;
  readonly sketchContrast: {
    readonly beforeFeel: string;
    readonly copingAction: string;
    readonly afterReframe: string;
  };
}

export const CHAPTER_MEANINGS = table<MechanicId, ChapterMeaningMeta>({
  booked_floor: {
    experience: "An over-full schedule leaving no room to rest",
    whyMechanic: "Crowded café tables physically press inward around you; clearing reservations opens breathing space.",
    hopefulMessage: "Leaving blank hours is not failure — it is how you stay here.",
    completionLine: "Empty chairs let you breathe.",
    sketchContrast: {
      beforeFeel: "Twelve reserved tables crowd tightly inward in cold slate.",
      copingAction: "Tap tables to cancel and physically clear space.",
      afterReframe: "Cleared tables part outward in warm golden light with steaming tea.",
    },
  },
  split_shift: {
    experience: "Masking and splitting yourself to survive conflicting roles",
    whyMechanic: "Two separate doorways pull apart while you try to stand in both at once; merging restores wholeness.",
    hopefulMessage: "You do not have to be two different people to be welcome.",
    completionLine: "One coat fits both rooms.",
    sketchContrast: {
      beforeFeel: "Two separate lit rooms drift apart across a jagged crack.",
      copingAction: "Touch both halves or ring the central merge arch.",
      afterReframe: "Both doorways slide together into one warm arched hearth.",
    },
  },
  drifting_stop: {
    experience: "Moving the goalposts on yourself until nothing feels on time",
    whyMechanic: "The bus stop literally slides away from its true kerb until anchored back to reality (22:10).",
    hopefulMessage: "Honest timing is kinder than chasing a stop that keeps moving.",
    completionLine: "The honest hour stands still.",
    sketchContrast: {
      beforeFeel: "The shelter skids uneasily away from the dashed kerb mark.",
      copingAction: "Anchor the stop at 22:10 or dial the pocket watch.",
      afterReframe: "The shelter settles squarely onto the lit kerb beside the lantern.",
    },
  },
  choir_of_machines: {
    experience: "Perfectionism drowning out the softer human rhythm underneath",
    whyMechanic: "Rigid print drums hammer strict time; touching them welcomes unexpected harmonic voices into the beat.",
    hopefulMessage: "Even imperfect, stray notes belong in the song.",
    completionLine: "Stray notes still make harmony.",
    sketchContrast: {
      beforeFeel: "Stiff graphite drums slam mechanically in tight rows.",
      copingAction: "Tap the four drums as brass notes descend toward the bar.",
      afterReframe: "Warm harmonic halos float upward around the slowed drums.",
    },
  },
  misheard_street: {
    experience: "Assumptions and misheard stories twisting how we see people",
    whyMechanic: "Three leaning street signs carry garbled words; flipping each straightens the house beneath it.",
    hopefulMessage: "Checking what was actually said clears the fog between us.",
    completionLine: "Plain words steady the street.",
    sketchContrast: {
      beforeFeel: "Three terrace signs hang crookedly beneath rattling laundry.",
      copingAction: "Flip each individual hanging sign to its plain truth.",
      afterReframe: "All three cottages straighten with glowing amber windows.",
    },
  },
  wrong_lyric_weather: {
    experience: "Rumination turning a small misunderstanding into a storm",
    whyMechanic: "Each misread cloud literally rains on the lane beneath; shifting the clouds calms the flood.",
    hopefulMessage: "Naming the real lyric softens the weather inside the room.",
    completionLine: "Clear words quiet the rain.",
    sketchContrast: {
      beforeFeel: "Three heavy slate clouds dump charcoal rain into a rising gutter.",
      copingAction: "Tap each cloud directly to cycle its weather toward clear.",
      afterReframe: "Clouds lift white and bright while warm sun settles on the lane.",
    },
  },
  peeled_number: {
    experience: "Losing track of where you actually belong during family upheaval",
    whyMechanic: "A brass house number is stuck on the wrong cottage; peeling and returning 14 restores home.",
    hopefulMessage: "What is true about where you come from stays yours.",
    completionLine: "Home wears its own number.",
    sketchContrast: {
      beforeFeel: "Doorplates sit mismatched in fog, hiding the real threshold.",
      copingAction: "Peel the misplaced brass 14 and set it back on its door.",
      afterReframe: "Door 14 warms gold with a gentle welcome lantern.",
    },
  },
  one_digit: {
    experience: "A tiny unspoken detail quietly sending your whole life off course",
    whyMechanic: "Four brass tumbler wheels hold one wrong digit; turning that single dial steers home safely inland.",
    hopefulMessage: "You rarely need to rebuild everything — one honest turn helps.",
    completionLine: "One honest turn steers home.",
    sketchContrast: {
      beforeFeel: "Heavy brass drums tilt uneasily toward the sea-cliff edge.",
      copingAction: "Tap top or bottom of a tumbler wheel to dial 4162.",
      afterReframe: "All four drums align level in bright sage and gold.",
    },
  },
  missing_stair: {
    experience: "Everyone tiptoeing around a known hurt instead of naming it",
    whyMechanic: "Step 4 creaks silently while everyone jumps over it; stepping on it aloud lets Nora see it too.",
    hopefulMessage: "Shared truth is steadier than a quiet hazard nobody names.",
    completionLine: "Named hazards lose their power.",
    sketchContrast: {
      beforeFeel: "One cracked stair glows faint in a dim ascending staircase.",
      copingAction: "Touch step 4 directly to let it creak aloud.",
      afterReframe: "The attic doorway opens wide with warm golden light.",
    },
  },
  switchboard_city: {
    experience: "Dissociation and emotional detours keeping feelings disconnected",
    whyMechanic: "Patch cords cross into wrong sockets; plugging top jacks straight to their true matches restores signal.",
    hopefulMessage: "Feelings calm down when they reach the right listener.",
    completionLine: "Straight lines carry warmth again.",
    sketchContrast: {
      beforeFeel: "Tangled dark cords droop chaotically across the exchange board.",
      copingAction: "Connect each glowing upper jack directly to its matching socket.",
      afterReframe: "Four parallel gold cords hum peacefully across the wood.",
    },
  },
  you_are_the_smell: {
    experience: "Feeling invisible, like a trace drifting outside everyone's life",
    whyMechanic: "You move as a fading scent wisp past rain toward a warm kitchen; staying close to warmth brings you inside.",
    hopefulMessage: "You still leave warmth behind — you belong inside out of the rain.",
    completionLine: "You belong inside the warmth.",
    sketchContrast: {
      beforeFeel: "A thin wisp drifts outside a sharp rain curtain facing a closed sill.",
      copingAction: "Guide the wisp past the dog and coat toward the steaming window.",
      afterReframe: "The kitchen window opens amber around the whistling kettle.",
    },
  },
  ink_ground: {
    experience: "Feeling groundless and having to sketch safety one step at a time",
    whyMechanic: "There is no floor until you draw flagstones across the void and clear the blocking walls.",
    hopefulMessage: "Steady ground grows beneath you one small stroke at a time.",
    completionLine: "One stroke builds solid ground.",
    sketchContrast: {
      beforeFeel: "Empty paper void separates Mara from the glowing study lamp.",
      copingAction: "Sketch flagstones tile-by-tile and erase brick blocks if needed.",
      afterReframe: "A warm bridged path leads cleanly to the moth-lit study.",
    },
  },
  symmetry_thief: {
    experience: "Protecting appearances at the cost of something real beneath",
    whyMechanic: "The calm water holds intact reflections while the dry quay is blank; lifting reflections trades perfection for use.",
    hopefulMessage: "Real bridges matter more than spotless reflections.",
    completionLine: "Real bridges beat spotless mirrors.",
    sketchContrast: {
      beforeFeel: "Faint dashed blanks sit on the dry quay above crisp water copies.",
      copingAction: "Lift the lamp, footbridge, or mooring post up from the mirror.",
      afterReframe: "The quay stands solid and warm above gently rippled water.",
    },
  },
  salt_and_silence: {
    experience: "Hoarding scarce energy and choosing carefully where to spend your voice",
    whyMechanic: "Each quiet word grows one golden reed across the salt flat; measured steps carry you across without emptying out.",
    hopefulMessage: "Saving your strength makes your voice steady when it counts.",
    completionLine: "Quiet words still cross salt.",
    sketchContrast: {
      beforeFeel: "Vast pale salt pan stretches flat toward a distant boathouse.",
      copingAction: "Tap ahead to plant gentle golden reeds across the gap.",
      afterReframe: "A glowing reed path curves calmly right to the harbour door.",
    },
  },
  echo_cartographer: {
    experience: "Finding bearings in grief or numbness by listening for what answers back",
    whyMechanic: "Dark sea-cave cairns only appear when your echo rings strike them, turning emptiness into a map.",
    hopefulMessage: "Sending out a small sound helps you find what is still standing.",
    completionLine: "Echoes reveal the solid ground.",
    sketchContrast: {
      beforeFeel: "Dim shrouded cave hides three unlit stone cairns in mist.",
      copingAction: "Tap to send expanding chalk echo rings through the fog.",
      afterReframe: "All three cairns glow warmly with lanterns sketching the cave.",
    },
  },
  tide_ledger: {
    experience: "Carrying invisible guilt and feeling endlessly in emotional debt",
    whyMechanic: "Heavy red tally crates weigh the sea tide upward; returning units calms the rising water.",
    hopefulMessage: "Debts shrink when you look at them honestly instead of hiding them.",
    completionLine: "Balanced ledgers calm the tide.",
    sketchContrast: {
      beforeFeel: "Red tally crates pile heavy above dark swelling water.",
      copingAction: "Tap the minus peg on each rack to set counts gently back.",
      afterReframe: "Water sinks serene and gold racks balance side by side.",
    },
  },
  unreliable_lighthouse: {
    experience: "Trying to watch out for everyone at once until your light flickers out",
    whyMechanic: "Widening the lens strains the lamp across three boats; focusing a steady beam brings one ferry safely home.",
    hopefulMessage: "A steady narrow beam saves more than a frantic blinding sweep.",
    completionLine: "One steady beam is enough.",
    sketchContrast: {
      beforeFeel: "Dark choppy sea surrounds three drifting boats under a tense cone.",
      copingAction: "Aim the beam toward a ferry or toggle the brass lens lever.",
      afterReframe: "The lit ferry glides calmly into a golden harbour wake.",
    },
  },
  borrowed_hours: {
    experience: "Replaying hard conversations in your head wishing for a safer take",
    whyMechanic: "Rewinding the pocket watch pulls back 15 minutes — but Nora remembers every take; staying present heals.",
    hopefulMessage: "Staying for an imperfect moment is braver than endlessly editing it.",
    completionLine: "Staying present heals more than rewinds.",
    sketchContrast: {
      beforeFeel: "Two tea cups wait beneath a giant watch straining backward.",
      copingAction: "Choose plain honesty, guarded words, or rewind 15 minutes.",
      afterReframe: "Steam curls softly between Mara and Nora as the watch ticks calm.",
    },
  },
  local_gravity_garden: {
    experience: "Recovery: building small daily habits that keep you gently anchored",
    whyMechanic: "Stones, rain, and thyme fall away until placed into steady orbits around your own warm lantern.",
    hopefulMessage: "Care takes practice, and small steady orbits hold a whole dawn.",
    completionLine: "Small steady orbits hold dawn.",
    sketchContrast: {
      beforeFeel: "Empty dashed rings wait around a lonely glowing clay lantern.",
      copingAction: "Pick stone, rain, or thyme and tap rings to set steady orbits.",
      afterReframe: "A living constellation spins calmly as dawn warms Saltmere.",
    },
  },
});
