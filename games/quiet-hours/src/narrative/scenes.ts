import type { MechanicId } from "../content/index.ts";
import type { DialogueLine } from "./voices.ts";

export interface ChoiceCopy {
  readonly label: string;
  readonly detail: string;
  readonly npcNote: string;
  readonly journalLine: string;
}

export interface SceneNarrative {
  readonly verb: string;
  readonly opening: string;
  readonly splitOpening?: string;
  readonly dialogue: readonly DialogueLine[];
  readonly splitDialogue?: readonly DialogueLine[];
  readonly objective: string;
  readonly controlsHint: string;
  readonly choices: Readonly<Record<string, ChoiceCopy>>;
}

export const SCENE_NARRATIVE: Readonly<Record<MechanicId, SceneNarrative>> = {
  booked_floor: {
    verb: "Reserve or release dining-floor tiles",
    opening:
      "The Harbour Diner smells of fried onions and wet wool. Tomas keeps his linoleum airborne by double-booking every booth; wherever a slot goes blank, the floorboards drop into grey sea-air.",
    dialogue: [
      {
        speaker: "tomas",
        text: "Don't step near booth six, Mara. The Hendersons cancelled at seven and the salt draught took two chairs straight through the joists.",
      },
      {
        speaker: "mara",
        text: "You've got my initials pencilled into four booths at once, Tomas. I only ordered toast.",
      },
      {
        speaker: "tomas",
        text: "Your handwriting holds weight better than most. Just tell me which squares you're putting your name under.",
      },
    ],
    objective:
      "Click floor tiles (or Arrows + Space) to cancel or hold reservations. Decide whether to leave honest open air in the lino or pack every square solid.",
    controlsHint: "Click floor tiles or Arrows + Space · Then sign Tomas's sheet below",
    choices: {
      honest_gaps: {
        label: "Strike three phantom bookings and leave the air open",
        detail: "Cross your own initials off the empty booths and let Tomas sweep around the drops.",
        npcNote: "Tomas roped off three square holes in the lino and stopped double-filling the urn.",
        journalLine: "Harbour Diner: struck three false bookings; the lino held where people actually sat.",
      },
      cram_every_seat: {
        label: "Initial every blank square so nobody drops",
        detail: "Fill the whole sheet in tight block capitals until the floorboards stop creaking.",
        npcNote: "Tomas slid a fresh ledger across the counter while Mara's fingers cramped round the pencil.",
        journalLine: "Harbour Diner: signed Mara's name across all twelve booths to keep the floor unbroken.",
      },
    },
  },

  split_shift: {
    verb: "Work two rooms at 21:00 or cancel the clash",
    opening:
      "Two pink carbon slips sit clipped to the clerk's desk, both stamped 21:00: front counter and boiler safe. Because Mara hasn't refused a docket in four years, her coat divides neatly at the seam.",
    dialogue: [
      {
        speaker: "voice_mara",
        text: "Front desk can handle Tomas's licence renewal. Just nod when the bell rings and keep the ledger straight.",
      },
      {
        speaker: "hands_mara",
        text: "Boiler valve's weeping rust again. If nobody turns the brass wheel, the whole archive smells like wet iron by midnight.",
      },
      {
        speaker: "tomas",
        text: "Excuse me — did you just answer me from the counter while walking past the glass door with a wrench?",
      },
    ],
    objective:
      "Move the active half (WASD/Arrows or click room targets; Tab switches Voice-Mara & Hands-Mara). Work both rooms separately or click 'Cancel 21:00 Clash' to step back into one coat.",
    controlsHint: "WASD/Arrows or click rooms · Tab switches halves · Space interacts or cancels clash",
    choices: {
      reunite_shift: {
        label: "Cross out the second 21:00 slip and reunite",
        detail: "Leave one docket for the morning clerk and walk out in a single pair of boots.",
        npcNote: "Tomas watched Mara draw one thick graphite line through the duplicate slip.",
        journalLine: "Clerk's Office: cancelled the duplicate 21:00 shift; Voice-Mara and Hands-Mara rejoined.",
      },
      keep_split: {
        label: "Keep both slips clipped — let both halves stay out",
        detail: "Voice-Mara keeps the town polite while Hands-Mara handles bolts, cords, and latches in later acts.",
        npcNote: "Tomas swore he saw Mara turn left toward the terrace and right toward the quay at the same instant.",
        journalLine: "Clerk's Office: left the 21:00 clash open; two halves walked off down Harbour Road.",
      },
    },
  },

  drifting_stop: {
    verb: "Set the printed bus timetable at Stop 7",
    opening:
      "Stop 7's cast-iron shelter has scraped three yards of tarmac raw. Whenever the county prints an optimistic departure time, the bench and roof slide down Harbour Road to meet the lie halfway.",
    splitOpening:
      "Voice-Mara reads the polite 21:40 print aloud to Mrs. Hale while Hands-Mara leans a shoulder against the iron post as it inches over the hydrangea bed.",
    dialogue: [
      {
        speaker: "hale",
        text: "That cast-iron bench is four inches from my blue hydrangeas, Mara Solis. County printed 21:40 on Tuesday and the whole shelter came through my gate.",
      },
      {
        speaker: "mara",
        text: "The coastal bus hasn't made 21:40 since the viaduct cracked, Mrs. Hale. Real timetable's 22:10.",
      },
      {
        speaker: "hale",
        text: "People hate waiting thirty minutes in drizzle. Almost as much as I hate digging bus shelters out of my mulch.",
      },
    ],
    objective:
      "Adjust the brass timetable rollers (click +/- or Left/Right + Space). Set the true 22:10 schedule to anchor Stop 7 on the kerb, or push the comforting 21:40 fiction into Mrs. Hale's garden.",
    controlsHint: "Click timetable rollers or Left/Right + Space · Watch Stop 7 slide along Harbour Road",
    choices: {
      honest_timetable: {
        label: "Lock the honest 22:10 departure on the board",
        detail: "Return Stop 7 squarely to the kerb, even if commuters grumble at the extra twenty minutes.",
        npcNote: "Mrs. Hale tied back a bruised hydrangea stem and handed Mara a dry peppermint from her coat.",
        journalLine: "Stop 7: posted the true 22:10 coastal time; the shelter scraped back onto the kerb.",
      },
      comforting_lie: {
        label: "Leave the soothing 21:40 board clipped in place",
        detail: "Keep commuters hopeful while the iron bench creeps quietly into the flowerbed.",
        npcNote: "Mrs. Hale stood on her porch with a garden fork, timing every minute past 21:40.",
        journalLine: "Stop 7: left the comforting 21:40 board up; the shelter drifted into Mrs. Hale's hydrangeas.",
      },
    },
  },

  choir_of_machines: {
    verb: "Conduct the 4-lane night printworks ensemble",
    opening:
      "Hector's presses rattle the timber floor whenever winter notices run late. Here, a missed beat never jams the iron — every slip sprouts a stray brass horn, reed pipe, or buoy bell inside the machinery.",
    splitOpening:
      "Hands-Mara pulls the ink lever while Voice-Mara keeps time beside Hector, humming under the stray horn notes.",
    dialogue: [
      {
        speaker: "hector",
        text: "Four hundred harbour notices before midnight, Mara. Don't drop a bar on the guillotine or the whole floor starts singing flat.",
      },
      {
        speaker: "mara",
        text: "That wasn't flat, Hector. The paper folder just played a clean fifth against the ink roller.",
      },
      {
        speaker: "hector",
        text: "Machinery isn't paid to improvise. Though God knows the town hall circulars could use a tune.",
      },
    ],
    objective:
      "Tap the 4 machine lanes (click pads or press A/S/D/F or Space) as markers cross the ink rule. Missed beats spawn new counter-instruments instead of stopping the run.",
    controlsHint: "Click the 4 press lanes or press A / S / D / F (or Space) at the bar",
    choices: {
      embrace_choir: {
        label: "Let the accidental instruments finish the print run",
        detail: "Keep the stray brass and buoy-bells playing alongside the rollers until the last sheet drops.",
        npcNote: "Hector wiped black ink off his thumb and didn't throw away the odd-sounding proof sheet.",
        journalLine: "Night Printworks: let the missed beats become new instruments until the presses wound down.",
      },
      drill_perfection: {
        label: "Damp the stray reeds and hold strict press cadence",
        detail: "Clamp every roller back to 4/4 iron time until the stack sits ruler-flat.",
        npcNote: "Hector tied the clean stack in twine, though the floorboards shivered under his boots.",
        journalLine: "Night Printworks: clamped down every stray horn and forced strict cadence through midnight.",
      },
    },
  },

  misheard_street: {
    verb: "Toggle Salt Terrace between Misheard and Real lyrics",
    opening:
      "Salt Terrace arranges its brickwork around an old harbour ballad nobody has read off paper since 1978. Under the misheard chorus, rusted railings look gilded; under the real words, the mortar cracks show.",
    dialogue: [
      {
        speaker: "nora",
        text: "Don't sing the tourist verse on this hill, Mara. Every time someone hums 'lantern by the pier', my front drainpipe turns into decorative brass and stops carrying rain.",
      },
      {
        speaker: "mara",
        text: "Father used to whistle it that way on Sundays.",
      },
      {
        speaker: "nora",
        text: "He whistled it that way because he forgot the line about the unpaid ledger on the stair.",
      },
    ],
    objective:
      "Toggle each of the 3 terrace verses (click lyric banners or press Space) to flip landmarks and doorways between the misheard song and the real verse.",
    controlsHint: "Click the 3 lyric banners or press Space · Watch Salt Terrace shift between both songs",
    choices: {
      sing_real_street: {
        label: "Hold the real lyrics across all three terrace blocks",
        detail: "Strip the gilded buoy-lamps back down to salt-pitted stone and real drainpipes.",
        npcNote: "Nora stepped out of the doorway shadow the instant the painted brass turned back to cast iron.",
        journalLine: "Lower Salt Terrace: held the real ballad verses; the street stopped gilding its own cracks.",
      },
      keep_misheard_charm: {
        label: "Leave the softer misheard chorus draped over the lane",
        detail: "Keep the harbour lamps warm and blurry until you're past the front steps.",
        npcNote: "Nora stayed behind the porch glass, arms folded under the prettier version of the street.",
        journalLine: "Lower Salt Terrace: kept the misheard verse playing over the brickwork.",
      },
    },
  },

  wrong_lyric_weather: {
    verb: "Shift the terrace chorus to steer rain and floodwater",
    opening:
      "The sky above Salt Terrace listens to whatever chorus rises off the chimney pots. Correct the lines to thin the iron-indigo downpour — or teach a darker mishearing to flood the gutter and float the locked cellar key.",
    dialogue: [
      {
        speaker: "nora",
        text: "If you're going to mumble the third verse wrong, at least warn me so I can move the coal sacks off the cellar grate.",
      },
      {
        speaker: "mara",
        text: "The cellar padlock's been seized since November. Rainwater's the only thing that reaches under the coal chute.",
      },
      {
        speaker: "nora",
        text: "So you'd rather drown the whole gutter than ask me where I put the spare bolt-cutters. Classic Mara.",
      },
    ],
    objective:
      "Click the 3 sky-chorus bars (or Arrows + Space) to cycle Clear, Misheard, and Flood verses. Watch the barometer, ochre rain wash, and rising gutter water react live.",
    controlsHint: "Click chorus lines or Arrows + Space · Clear the squall or flood the lane for the cellar key",
    choices: {
      clear_the_squall: {
        label: "Correct the three chorus lines to break the downpour",
        detail: "Quiet the ochre squall into pale sea-mist so the terrace drains clear.",
        npcNote: "Nora shook out her umbrella on the step and left the porch light burning.",
        journalLine: "Upper Salt Terrace: corrected the terrace chorus; the rain thinned off the slates.",
      },
      flood_for_cellar: {
        label: "Teach a worse mishearing to float the cellar key up",
        detail: "Flood the lower gutter on purpose until Father's brass cellar tag bobs against your boot.",
        npcNote: "Nora watched brown rainwater float the brass tag past the grate and said nothing at all.",
        journalLine: "Upper Salt Terrace: taught the sky a darker verse and fished Father's cellar key out of the gutter.",
      },
    },
  },

  peeled_number: {
    verb: "Peel and swap brass door numerals (14, 15, 16)",
    opening:
      "Salt damp has loosened the brass numerals along Salt Terrace until they lift like wet labels. Swap 14 and 15, and the two houses quietly trade parlours, tea tins, and seven years of household friction.",
    splitOpening:
      "Hands-Mara eases the cold brass '14' off the green paint while Voice-Mara rehearses a polite nod for whoever owns No. 15's hallway.",
    dialogue: [
      {
        speaker: "nora",
        text: "Don't you dare stick Mrs. Kemp's 15 on our door, Mara. Her hallway smells of lavender polish and she doesn't have three boxes of harbour receipts moulding under the coat stand.",
      },
      {
        speaker: "mara",
        text: "Just checking whether the screw holes still bite.",
      },
      {
        speaker: "nora",
        text: "You've been 'just checking' other people's doorways since you bought that inland flat.",
      },
    ],
    objective:
      "Click any two brass door plates (or Arrows + Space) to peel and swap `14`, `15`, and `16`. Inspect each house's interior & ledger shift before leaving the porch.",
    controlsHint: "Click two door plates (or Arrows + Space) to peel & swap brass numerals",
    choices: {
      restore_fourteen: {
        label: "Press brass 14 back onto the Solis door",
        detail: "Thumb the original screws tight and walk into the actual hallway behind the green paint.",
        npcNote: "Nora heard brass 14 click back into its old dimples and slipped the chain off the door.",
        journalLine: "Salt Terrace: pressed brass 14 back onto the family door instead of borrowing No. 15.",
      },
      swap_homes: {
        label: "Leave 14 and 15 traded for the night",
        detail: "Borrow Mrs. Kemp's tidy parlour wallpaper and leave the heavy hallway one door down.",
        npcNote: "Nora stared at an unfamiliar umbrella stand while Mara sat quietly behind No. 15's brass.",
        journalLine: "Salt Terrace: left 14 and 15 swapped, borrowing a neighbour's quiet rooms until morning.",
      },
    },
  },

  one_digit: {
    verb: "Roll one tumbler of the terrace postcode (4182)",
    opening:
      "On Saltmere's coastal register, a postcode is structural masonry. Change one digit of `4182` and the terrace slides inland toward the warm bakery wall or outward over the crumbling tide-drop.",
    dialogue: [
      {
        speaker: "mara",
        text: "One digit east puts the gable against the bakery ovens. One digit west puts the coal shed over twenty feet of grey surf.",
      },
      {
        speaker: "nora",
        text: "County clerks always think geography is a clerical error. Watch the last tumbler — anything past seven and the front step loses its gravel.",
      },
    ],
    objective:
      "Click any of the 4 postcode tumblers (or Left/Right + Up/Down/Space) to shift one digit of `4182`. Watch the terrace slide between the bakery lane and the crumbling sea-wall.",
    controlsHint: "Click postcode tumblers or Arrows to adjust one digit · Watch the cliff margin",
    choices: {
      steady_postcode: {
        label: "Settle the terrace inland beside the bakery (4162)",
        detail: "Move one modest digit away from the drop so warm flour air hits the parlour brick.",
        npcNote: "Nora cracked the front sash and smelled rye crusts instead of damp chalk.",
        journalLine: "Terrace Postbox: nudged one digit inland to 4162, pulling the lane back from the cliff.",
      },
      edge_of_sea: {
        label: "Leave the tumbler near the sea-wall (4189)",
        detail: "Hang the terrace over cold brine so neighbours have to shout to reach the porch.",
        npcNote: "Nora caught a teacup sliding off the sill as surf slapped the retaining wall.",
        journalLine: "Terrace Postbox: left the postcode perched near the sea-wall with salt spray on the glass.",
      },
    },
  },

  missing_stair: {
    verb: "Inhabit the gap on the fourth step of No. 14",
    opening:
      "Everyone raised in No. 14 clears the missing fourth stair without breaking stride. Only visitors tumble through. Tonight Mara becomes the quiet drop between steps three and five.",
    dialogue: [
      {
        speaker: "clerk",
        text: "Good heavens — is there supposed to be a riser here? My briefcase just went straight into some sort of loft!",
      },
      {
        speaker: "nora",
        text: "Fourth step's been out since 2019. You step third to fifth. Even Mara used to clear it in the dark carrying laundry.",
      },
      {
        speaker: "mara",
        text: "Only because nobody wanted to pull the attic latch underneath it.",
      },
    ],
    objective:
      "Shift your creak across the fourth step (Left/Right or click zones; Space creaks aloud) as Nora and the county inspector climb. Choose whose boot finally catches the gap to drop into the forgotten attic.",
    controlsHint: "Click step zones or Left/Right + Space to creak beneath Nora or the inspector",
    choices: {
      let_nora_notice: {
        label: "Creak squarely under Nora's heel",
        detail: "Break the ten-year stride habit so Nora looks down and drops the attic ladder with you.",
        npcNote: "Nora caught the banister, stared into the dark riser, and pulled a box of Father's charts off the rafters.",
        journalLine: "No. 14 Staircase: creaked beneath Nora's heel; she stopped stepping over the gap and opened the attic.",
      },
      only_strangers_fall: {
        label: "Stay silent for Nora; catch the county inspector",
        detail: "Let family muscle memory glide right over you while an outsider falls into the attic alone.",
        npcNote: "Nora stepped third-to-fifth without glancing down while the inspector dusted cobwebs off his collar.",
        journalLine: "No. 14 Staircase: stayed invisible for Nora and dropped the valuation inspector into the attic.",
      },
    },
  },

  switchboard_city: {
    verb: "Plug braided cords into Elinor's coastal switchboard",
    opening:
      "Above the fogged bay, Elinor's mahogany exchange still uses cloth-braided patch cords. Cross-wire two jacks and the street visible through the frosted window rearranges its shopfronts in real time.",
    splitOpening:
      "Voice-Mara wears Elinor's spare bakelite headset while Hands-Mara pulls brass plugs across the board without asking permission.",
    dialogue: [
      {
        speaker: "elinor",
        text: "Plug Baker's Row into the Clinic if you want a quieter street, dear. Half of Saltmere prefers hearing a waiting-room bell over their own sister.",
      },
      {
        speaker: "mara",
        text: "People can still tell when the voice on the wire isn't who they dialled, Elinor.",
      },
      {
        speaker: "elinor",
        text: "Oh, they can tell. They just rarely hang up first.",
      },
    ],
    objective:
      "Click a top jack then a bottom jack (or Arrows + Space) to connect or pull braided cords. Watch the street outside morph (Bakery↔Clinic, Stranger↔Neighbour) before committing.",
    controlsHint: "Click top & bottom brass jacks (or Arrows + Space) to patch or unplug cords",
    choices: {
      honest_patch: {
        label: "Patch every line straight to its own doorstep",
        detail: "Unplug the detours so Bakery, Harbour, Terrace, and Home ring where they belong.",
        npcNote: "Elinor flicked the brass key down: 'No static left to hide behind, Mara. Good luck on the stairs.'",
        journalLine: "Coastal Exchange: restored every straight line on Elinor's board; the street stopped disguising itself.",
      },
      detour_patch: {
        label: "Leave the muffled mis-pairings plugged in",
        detail: "Turn the busy bakery into a quiet clinic and keep the terrace lines routed through fog.",
        npcNote: "Elinor poured herself a second cup of strong black tea and watched the shopfronts blur behind frosted glass.",
        journalLine: "Coastal Exchange: left the switchboard cross-wired so the street stayed muted outside.",
      },
    },
  },

  you_are_the_smell: {
    verb: "Drift on coastal wind currents & cling to wet wool",
    opening:
      "Knocking on Nora's scullery door feels heavier than a cast-iron anchor. Instead Mara thins to cedar shavings and coal-smoke, riding alley drafts and clinging to a wet sheepdog's ribs to pass closed sashes.",
    dialogue: [
      {
        speaker: "elinor",
        text: "Window's latched tight at No. 14, Mara. You'll only make it past the sill if you ride Tomas's wool coat or Calum's wet collie — and stay clear of the gutter rain.",
      },
      {
        speaker: "mara",
        text: "If I just check whether the stove's lit, I won't have to explain why I'm late.",
      },
      {
        speaker: "elinor",
        text: "Smoke still leaves soot on the curtains, love.",
      },
    ],
    objective:
      "Steer your scent drift with WASD/Arrows or pointer drag. Cling to passing wool coats or the wet dog to slip past closed windows, dodge rain curtains, and reach Nora's warm kitchen sill.",
    controlsHint: "WASD/Arrows or drag to ride wind currents · Cling to coats/dog · Dodge rain curtains",
    choices: {
      enter_kitchen_seen: {
        label: "Slip under Nora's scullery sash and linger by the kettle",
        detail: "Reach the warm stove indoors and let the smell of cedar stay until she looks up.",
        npcNote: "Elinor saw the kitchen curtain twitch as Mara's cedar drift settled beside the teapot.",
        journalLine: "Harbour Alley: rode wet wool beneath Nora's window and stayed in the kitchen until the kettle boiled.",
      },
      fade_in_rain: {
        label: "Thin out in the alley drizzle before the sill",
        detail: "Dissolve into wet slate air so nobody inside has to wonder who just passed.",
        npcNote: "Elinor latched the exchange window as the alley rain washed the scent back toward the quay.",
        journalLine: "Harbour Alley: let the rain dissolve the trail outside Nora's closed window.",
      },
    },
  },

  ink_ground: {
    verb: "Walk to lay charcoal floor; erase to pass brick walls",
    opening:
      "Down in the municipal archive basement, floor planks exist only where Mara's boots sketch charcoal lines. Erasing opens soft doorways through brick — while pale paper-moths chew any unmarked margin.",
    dialogue: [
      {
        speaker: "elinor",
        text: "Your father's harbour box is behind the second brick partition. Walk slow so the charcoal holds, and don't rub out your own heels.",
      },
      {
        speaker: "mara",
        text: "The archive clerk told me that wall was load-bearing.",
      },
      {
        speaker: "elinor",
        text: "Only until someone brings an india-rubber.",
      },
    ],
    objective:
      "Move with WASD/Arrows or drag on canvas to draw solid charcoal ground. Press Space to toggle Erase mode to rub passages through walls while dodging margin moths on the way to Father's study.",
    controlsHint: "WASD/Arrows or drag to sketch floor · Space toggles Erase to pass walls",
    choices: {
      draw_to_study: {
        label: "Sketch the charcoal threshold into Father's study",
        detail: "Step through the erased brick and lift the salt-warped harbour ledger off his desk.",
        npcNote: "Elinor noticed black charcoal smudged along Mara's wrist — proof she had crossed into the back room.",
        journalLine: "Archive Basement: sketched a charcoal bridge into Father's study and retrieved his November notebook.",
      },
      erase_around_it: {
        label: "Rub out the study doorway and keep walking the margin",
        detail: "Leave the back desk neatly sealed behind clean white paper.",
        npcNote: "Elinor squinted at the archive blueprint where a back room used to be pencilled in.",
        journalLine: "Archive Basement: erased the doorway to Father's study and stayed on the outer corridor.",
      },
    },
  },

  symmetry_thief: {
    verb: "Steal reflections from harbour water to rebuild the quay",
    opening:
      "At slack tide, the inner basin mirrors the quay stone for stone. Reach below the waterline to pull a lamp, bridge plank, or mooring post up onto dry land — whichever half you rob stays permanently ragged.",
    dialogue: [
      {
        speaker: "calum",
        text: "That footbridge lost three timbers in the January gale, Mara. Pull the water's copy up if you want dry boots — just don't act surprised when the bay stops giving you a tidy picture back.",
      },
      {
        speaker: "mara",
        text: "Can't I put the reflection back once I'm across?",
      },
      {
        speaker: "calum",
        text: "Water remembers what you pinched out of it. Same as people.",
      },
    ],
    objective:
      "Click reflected objects below the waterline (or Arrows + Space) to steal them onto the dry quay. Decide whether to cross on the borrowed bridge or keep the mirror unmarked.",
    controlsHint: "Click reflections below the waterline (or Arrows + Space) to pull across symmetry",
    choices: {
      accept_flawed_reflection: {
        label: "Keep the bridge walkable and leave the water scarred",
        detail: "Cross the real timbers and accept the jagged white blank left in the basin mirror.",
        npcNote: "Calum spat into the rippled gap: 'Rather a crooked plank I can walk on than a pretty picture.'",
        journalLine: "Inner Basin: kept the real footbridge standing and left an honest blank in the reflection.",
      },
      protect_the_mirror: {
        label: "Put the reflections back and leave the quay broken",
        detail: "Keep the basin's mirror surface unbroken even though the footbridge stays unusable.",
        npcNote: "Calum coiled his painter line and rowed around the broken pier, leaving a lantern tied to the outer bollard in case she came back.",
        journalLine: "Inner Basin: returned every reflection to the water and left the stone bridge uncrossed.",
      },
    },
  },

  salt_and_silence: {
    verb: "Spend a finite jar of voice across the moonlit salt flats",
    opening:
      "Crossing the outer brine takes words — Mara carries exactly 100 units of voice in a glass stopper. Each spoken syllable soaks into wet salt to sprout stepping reeds; shout too much and the Quiet-Drinker wakes.",
    dialogue: [
      {
        speaker: "calum",
        text: "Don't waste your jar explaining yourself to the mud, Mara. Two quiet words grow enough reeds to reach my boathouse. Empty the bottle and the brine pulls back.",
      },
      {
        speaker: "mara",
        text: "You've got a lantern lit for half the county and you're lecturing me on noise?",
      },
      {
        speaker: "calum",
        text: "Oil's cheap. Breath isn't.",
      },
    ],
    objective:
      "Walk east with WASD/Arrows or click ahead. Press Space to spend a measured syllable (grows salt-reeds underfoot; loud bursts wake the Quiet-Drinker) and reach Calum's lantern.",
    controlsHint: "WASD/Arrows or click path to cross · Space spends voice to grow salt-reeds",
    choices: {
      measured_voice: {
        label: "Cross on quiet salt-reeds with breath left in the jar",
        detail: "Spend only the words needed to reach the boathouse door without waking the flats.",
        npcNote: "Calum hung his lantern lower and poured two fingers of rum into the tea without asking.",
        journalLine: "Outer Salt Flats: rationed the jar of voice and reached Calum's boathouse quietly.",
      },
      empty_the_well: {
        label: "Spend the whole jar shouting across the dark flats",
        detail: "Wake the Quiet-Drinker behind your boots and slam the boathouse latch breathless.",
        npcNote: "Calum wedged an oak chock under the door while brine rattled the boards outside.",
        journalLine: "Outer Salt Flats: poured the whole jar of voice into the dark and woke the Quiet-Drinker.",
      },
    },
  },

  echo_cartographer: {
    verb: "Shout to draw charcoal cave walls while dodging hunters",
    opening:
      "Under Saltmere Head, drowned chalk chambers stay blank until Mara calls out. Returning echoes sketch trembling charcoal walls — and pull pale echo-hunters straight toward wherever her voice broke.",
    dialogue: [
      {
        speaker: "calum",
        text: "Three marker cairns in there from when your father surveyed the skiff channel. Shout once, step sideways twice — those blind things swim straight for where your voice used to stand.",
      },
      {
        speaker: "mara",
        text: "And if I stay completely quiet?",
      },
      {
        speaker: "calum",
        text: "Then you won't get bitten, and you won't know where the rock ends either.",
      },
    ],
    objective:
      "Move with WASD/Arrows or click in the cave. Press Space to emit a sonar shout that draws charcoal contours & reveals the 3 cairns, then step clear before echo-hunters converge on your shout ring.",
    controlsHint: "WASD/Arrows or click to move · Space shouts to map charcoal contours · Evade hunters",
    choices: {
      map_every_cairn: {
        label: "Chart all three drowned cairns and carry the map out",
        detail: "Risk being heard in the chalk dark so the skiff channel finally sits on paper.",
        npcNote: "Calum pinned Mara's damp charcoal sketch over the harbour chart without changing a mark.",
        journalLine: "Sea-Caves: risked being heard to map all three drowned cairns beneath Saltmere Head.",
      },
      hug_the_dark: {
        label: "Go mute and feel your way back along wet chalk",
        detail: "Slip out untouched by echo-hunters, leaving the sunken channel blank.",
        npcNote: "Calum rolled up the blank chart tube and tucked it behind the oars.",
        journalLine: "Sea-Caves: stayed silent past the echo-hunters and walked back out with an empty chart.",
      },
    },
  },

  tide_ledger: {
    verb: "Balance Saltmere's fish, salt & salvage account with the bay",
    opening:
      "Calum's oilcloth ledger tallies every herring crate, salt pan, and drift timber Saltmere pulled out of the bay. Draw past zero and red ochre seeps into the paper while the harbour surge climbs the slipway.",
    dialogue: [
      {
        speaker: "calum",
        text: "County likes positive columns, Mara. Bay doesn't care what county likes. Every winter we over-draw herring, the sea takes a dinghy or a seawall tooth by March.",
      },
      {
        speaker: "mara",
        text: "If we return two crates of salvage tonight, Hector's printworks is short on pine tar.",
      },
      {
        speaker: "calum",
        text: "Better short on tar than short a pier. Your pen, clerk.",
      },
    ],
    objective:
      "Adjust Fish, Salt, and Salvage columns (click +/- or Arrows + Space). Bring the sea's net balance to 0 or above to drop the storm surge, or over-harvest and carry the red deficit ashore.",
    controlsHint: "Click +/- columns (or Arrows + Space) to balance Fish, Salt & Salvage",
    choices: {
      settle_the_ledger: {
        label: "Return the surplus and rule a clean black balance",
        detail: "Pay back what Saltmere over-drew so the surge drops off the harbour stones.",
        npcNote: "Calum blotted the black rule carefully: 'First square page since your father's pen dried.'",
        journalLine: "Counting Shed: balanced the Tide Ledger with Old Calum; the harbour surge slackened.",
      },
      defer_the_debt: {
        label: "Carry the red deficit onto next winter's folio",
        detail: "Keep the extra harvest tonight while red ochre bleeds through the paper and a hawser snaps.",
        npcNote: "Calum closed the clasp without arguing as a loose dinghy bumped the pilings outside.",
        journalLine: "Counting Shed: rolled Saltmere's ocean deficit into next winter while the tide climbed.",
      },
    },
  },

  unreliable_lighthouse: {
    verb: "Sweep the Fresnel beam — ships exist only while lit",
    opening:
      "From Saltmere Head's glass gallery, fog rubs out every hull the instant the lantern swings away. Boats literally stay solid only under Mara's beam — forcing an unsentimental choice about one pair of eyes.",
    splitOpening:
      "Hands-Mara cranks the heavy brass gear while Voice-Mara calls vessel names over the rail so none of the crews vanish mid-sentence.",
    dialogue: [
      {
        speaker: "calum",
        text: "Three hulls out there in soup-thick fog, Mara, and one oil lamp. Keep the narrow lens on the mail ferry and she'll make the stone pier. Widen the reflector to hold all three and the mantle burns white-hot.",
      },
      {
        speaker: "mara",
        text: "What happens to the other two trawlers if I swing away?",
      },
      {
        speaker: "calum",
        text: "They wait in the mist till morning light. Trying to light the whole sea at once is how keepers crack the glass.",
      },
    ],
    objective:
      "Aim the beam with Left/Right or pointer movement. Press Space to switch Narrow Steady Beam (guides one ferry safely to pier) vs Wide Fragile Sweep (briefly holds all three vessels real at heavy lamp strain).",
    controlsHint: "Pointer or Left/Right aims beam · Space toggles Narrow Focus vs Wide Fragile Sweep",
    choices: {
      bring_one_home: {
        label: "Hold the narrow beam on one ferry until her bowline hits stone",
        detail: "Guide one vessel cleanly to the pier instead of cracking the Fresnel glass across the whole bay.",
        npcNote: "Calum caught the ferry's wet hawser: 'Clean steering, Mara. Glass didn't even hair-crack.'",
        journalLine: "Saltmere Lantern: held one ferry steady to the pier rather than straining the glass across the whole bay.",
      },
      hold_whole_harbour: {
        label: "Widen the reflector to hold all three ships real at once",
        detail: "Keep the entire bay solid for a few blistered, exhausting seconds before the mantle dims.",
        npcNote: "Calum wrapped a rag round the scorched brass crank: 'Whole bay stayed lit for six seconds. Nearly cooked us both.'",
        journalLine: "Saltmere Lantern: widened the lens until the brass scorched, holding every ship real for six fragile seconds.",
      },
    },
  },

  borrowed_hours: {
    verb: "Sit across from Nora — spend Mara's clock to rewind (she remembers)",
    opening:
      "No. 14's kitchen table still has the crescent burn from a 1996 saucepan. Between two chipped mugs ticks Mara's pocket watch. You may rewind any answer for 15 borrowed minutes — yet Nora remembers every draft.",
    splitOpening:
      "Nora sets three mugs on the oilcloth before catching herself — one for herself, one for Voice-Mara at the chair, and one for Hands-Mara lingering by the coat hooks.",
    dialogue: [
      {
        speaker: "nora",
        text: "Tea's steep enough to strip varnish. Sit down before the radiator clanks off.",
      },
      {
        speaker: "mara",
        text: "I brought Father's November book back from the archive. And Tomas's docket.",
      },
      {
        speaker: "nora",
        text: "Of course you brought dockets. Leave the brass watch off the oilcloth if you don't plan on using it.",
      },
    ],
    objective:
      "Answer Nora's three beats (click dialogue cards or press 1/2). Press Space or click 'Rewind (-15m)' at any time to borrow minutes from Mara's watch — watch Nora remember and call out your earlier draft.",
    controlsHint: "Click dialogue replies (or 1 / 2) · Space or 'Rewind (-15m)' rewinds (Nora remembers)",
    choices: {
      stay_in_present_talk: {
        label: "Set the pocket watch face-down and let your answers stand",
        detail: "Stop rewinding the kitchen clock; leave the unrehearsed words between the two mugs.",
        npcNote: "Nora pushed the sugar bowl across the oilcloth once Mara stopped touching the brass crown.",
        journalLine: "No. 14 Kitchen: turned the pocket watch face-down and finished the conversation without another draft.",
      },
      leave_words_unfinished: {
        label: "Push back from the table and climb to the roof unmended",
        detail: "Leave the watch alone, leave the cold tea where it sits, and keep the distance intact.",
        npcNote: "Nora didn't stand up when Mara reached for the roof-hatch latch, though she left the hall light burning below.",
        journalLine: "No. 14 Kitchen: left the mugs half-full without rewinding, carrying the split upstairs.",
      },
      rewind_until_safe: {
        label: "Keep spending borrowed minutes to sand down every rough edge",
        detail: "Wind the watch back until the room sounds calm — even as Nora counts every ring on the oilcloth.",
        npcNote: "Nora watched the kitchen clock stick at 02:30: 'Four passes at one mug of tea, Mara.'",
        journalLine: "No. 14 Kitchen: kept borrowing minutes to rehearse the conversation while Nora remembered every pass.",
      },
    },
  },

  local_gravity_garden: {
    verb: "Place beach stone, rainwater & winter thyme into roof orbits",
    opening:
      "Up on No. 14's flat slate roof stands Father's old clay lantern-sun, where small coastal things obey gentle gravity. Launch stones, rainwater drops, and thyme seeds into steady orbits — crowded or rushed drops spiral into the flame.",
    dialogue: [
      {
        speaker: "nora",
        text: "He built that clay lantern the autumn the roof felt was patched. Swore salt air kept small pebbles circling if you didn't throw them in a hurry.",
      },
      {
        speaker: "mara",
        text: "One stone too close and it drops straight into the wick.",
      },
      {
        speaker: "nora",
        text: "Then don't crowd it. Give three things room to turn and let's see what morning looks like from up here.",
      },
    ],
    objective:
      "Select Stone, Rainwater, or Seed (1/2/3 or buttons), then click an orbital ring (or press Space) to launch. Hold 3 stable orbits to harvest your ending from everything Saltmere remembered.",
    controlsHint: "1/2/3 selects Stone / Rain / Seed · Click orbit ring or Space to launch · Harvest when stable",
    choices: {
      harvest_constellation: {
        label: "Harvest the rooftop orbit and meet first light",
        detail: "Step down from the parapet into the ending shaped by every ledger, stair, and hour you carried.",
        npcNote: "Nora leaned her elbows on the cold parapet as the first ferry horn crossed Saltmere Bay.",
        journalLine: "No. 14 Rooftop: balanced stone, rainwater, and winter thyme into a quiet orbit at dawn.",
      },
    },
  },
};
