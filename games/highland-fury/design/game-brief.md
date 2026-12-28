# Highland Fury — Game Brief

## Andrew's Direction (Verbatim)

- `"Merge them. 1 game"` / `"Beast of each"` (best of Beach Cows & Fury Fluff)
- `"Another key mechanic is brushing cows to make them more friendly and therefore much more valuable. And for their lineage"`
- `"Also, all cows must have highland style shape including horns and hair over eyes ready for brushing."`
- `"Make it animatable and not glossy vapour ware"`
- `"Organic, hq wierd"` (organic, high-quality weird)

## Player Promise

Step into a misty, salt-bleached, memorably offbeat northern coastal pasture in first person. Brush tangled hair out of your shaggy horned Highland cows' eyes to reveal their deadpan stares and multiply their family lineage value for the **Seaside Fair Golden Bell**, while juggling calm seed-planting on mower-scarred turf against explosive **Highland Rage Charges** and luring a furious rival bull straight into robotic lawn mowers.

## Creative Tone: "Organic, hq wierd" — Approved Wool-Felt / Stop-Motion Direction (`org1.jpg`)

- **Materials & Lighting:** Tactile handcrafted needle-felted wool, knit sweaters, tweed caps, weathered driftwood fences, shingle-roofed coastal shacks, riveted galvanized-tin mowers, mossy wildflower turf, torn peat scars, and warm coastal sand (`roughness 0.78–0.96`, zero glossy plastic or sterile CG sheen) lit by soft overcast-coastal daylight, muted slate-blue ocean & sea-mist horizon, and a gentle warm rim light.
- **Animatable Highland Silhouettes:** Chunky woolly felted silhouettes in ginger (`Mairi`), roasted cinnamon (`Torquil`), burnt-sienna (`Bramble`), and honey-blonde (`Peatling`) lineage coats — curved ivory horns darkening to charcoal tips, soft blush-beige muzzles, stubby dark-charcoal hooves, **wide expressive white eyes with dark pupils peeking out under thick shaggy fringe**, subtle stop-motion-friendly bounce, ear/fringe sway, charging dust puffs, and **multi-lock hanging eye fringe that physically parts open to the sides when brushed with a wooden bristle brush**.
- **Scrappy Tin Mowers & Handcrafted Rivals:** Compact weathered-tin robotic mowers with glowing red LED eyes, rust-orange wheels, and spindly push handles; knit-sweater/tweed rival farmers (`Rival Jed` & `Rival Mae`); grumpy horned rival bull (`Barnacle`); white seagulls snatching tufts of grass/hay.
- **Organic Adaptive Audio (`@demos/audio` + Tone.js):** Windswept coastal noise bed, earthy Mixolydian/Dorian plucked strings & warm drone pad while brushing/feeding, rhythmic wooden brush-swishes and snorts, building into an offbeat punchy groove with chord-locked mower bass (`HarmonicEngine`), live 2-bar `LoopVoice`, and a tactile `DropRig` sub-bass drop on Highland Rage Charge.

## Core Loop Contract

1. **Playable Intro (~35–60s):** Farmyard breakfast (`farm_groom`: pick up hay, feed & brush a Highland cow so her eye fringe parts) → Seagull & rogue-trimmer raid (`farm_raid`) → Windswept coastal path (`coastal_path`: dash with `Space`, grab kelp & a golden seed pod) → Arrival at the **Coastal Beach Pasture** (`beach_contest`).
2. **Brushing & Family Lineage:** Brush (`B` / Right Click) and feed (`E`) Gen 1 matriarch **Mairi** & sire **Torquil** and their Gen 2 calves **Bramble** & **Peatling**. Grooming parts their eye fringe, boosts friendliness, and multiplies Seaside Fair Value up to 2.5x. Improving Gen 1 parents dynamically flows a **Pedigree Bonus** into Gen 2 calves (visible in the HUD & `[L]` Lineage Panel).
3. **Meadow Restoration vs. Highland Rage Charge:** Robotic mowers shred coastal pasture patches into brown scarred earth and chew the **Central Pasture**. Stay calm (`Shift` Deep Breath) to carry and plant **Golden Seed Pods** onto scarred patches (`0 → 8` restored). Build **Anger** from close dodges (`Space`), taunts (`Q`), hits, or witnessed shredding; spend `>= 35` Anger (`F` / Left Click) to unleash a **Highland Rage Charge** blasting mowers, smashing mulch crates, and scattering gulls — at the cost of scattering any held seeds!
4. **Luring Rivals into Mowers:** Press `Q` (Angry Bellow) near furious Rival Bull **Barnacle** to trigger a clear red dashed charge lane, then sidestep so he crashes straight into a robotic mower or crate for huge bonus value and spilled seeds. Dodge Rival Jed & Mae's telegraphed cartoonish shotgun cones.
5. **Win & Lose:**
   - **Win:** Restore all 8 coastal meadow patches, raise Herd Fair Value above the Rival Farmers' score (with at least 2 cows brushed and fair value >= 140), clear the **Final Mower Wave**, and escort at least 2 Highland cows through the glowing **North Gate** to the Fair Truck before high tide.
   - **Lose:** Central Pasture hits 0%, herd drops below 2 cows, player hearts hit 0, or high tide arrives before departure.

## Deferred Post-Playtest

- Creative `zoto`-rendered intro MP4 and showcase poster (deferred until after playtesting; `zoto` GPU is reserved for an urgent pitch video).
