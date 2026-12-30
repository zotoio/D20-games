# Cow-game consolidation into Highland Fury

Andrew Vaughan (2026-12-30): consolidate the best bits of the three cow games into Highland Fury and delete Beach Cows and Fury Fluff.

Highland Fury stays the keeper. Identity: a woolly, fluffy, surrealist diorama with cute Highland cows. Beach Cows and Fury Fluff contribute mechanics, moments, visuals, audio, and systems that fit that identity. The result is one progression, not three games stacked on top of each other.

## Planned steps

| Step | Work | Estimate |
| --- | --- | --- |
| 1 | Inspect D20 plugin conventions, the three games, landing, hosting, CI, and zoto-sites routing | 25 min |
| 2 | Write this file, commit, push, open a draft PR | 10 min |
| 3 | Merge Beach Cows glamour tiers, fair moments, lineage persistence, and judge verdicts into Highland Fury | 45 min |
| 4 | Merge Fury Fluff puff physics, wave pacing, and anger-driven fluff scale into Highland Fury | 35 min |
| 5 | Wire `@demos/quality`, mobile draw-distance preset, show-how for every new mechanic | 30 min |
| 6 | Remove `games/beach-cows` and `games/fury-fluff`; update catalog, workspace, CI, hosting redirects | 25 min |
| 7 | State-based tests, mobile touch suite, lint, typecheck, test, build, public scan | 30 min |
| 8 | Desktop and mobile screenshots, short gameplay clip, README MP4 on zoto, mark PR ready | 35 min |

## Already in Highland Fury (kept)

These systems already live in the keeper and stay as the spine of the game:

- First-person wool-felt stop-motion diorama, Highland silhouettes, fringe brushing, Gen 1 → Gen 2 → Gen 3 lineage
- Calm seed-planting vs Anger Rage Charge (seed scatter), rival-bull baiting into mowers
- Five-stage campaign, weird mutations, three brushes, herd moo shockwave, Judge-o-Matic, Golden Bell
- Touch thumbstick / drag-to-look, `@demos/guidance` show-how and help codex
- Adaptive `@demos/audio` soundtrack and formant cow moos, no TTS

## Taken from Beach Cows

| Bit | Why it belongs |
| --- | --- |
| Seaside Fair arrival beats (timber arch, bunting, sun-catcher, cattle-truck gate) | Gives the fair a readable place and a ceremony, recast as wool-felt props rather than glossy plastic |
| Coat-grade glamour tiers: coastal shades at Show-Fluffed, show-ring crown at Golden Fleece | Makes brushing visibly pay off on the cow, mapped onto Highland Fury's existing Tangled → Golden Fleece grades |
| Golden runway glow under peak-groomed cows | A readable champion silhouette in the diorama without photo-gloss PBR |
| Groom Groove combo stamps and musical pitch lift while brushing | Turns repeated brushing into a satisfying rhythm that feeds the adaptive soundtrack |
| Persistent multi-generation lineage across rounds, with inherited friendship and coat | Beach Cows' bloodline carry-forward fills a gap: Highland Fury's named herd should remember last round's grooming |
| Witty Seaside Fair judge verdicts on the Golden Bell card | A short, specific payoff line that fits the deadpan fair tone |
| Tartan pedigree bandanas on Gen 2+ heirs | A cheap, cute lineage tell that reads at a glance |
| Tide-washed seaweed vs safe hay/grass feeding choice | Keeps the beach forage risk that Highland Fury already hints at, with clearer hunger/value feedback |
| Defensive cows chasing feed-stealing gulls | Already present; tighten the chase so a brushed cow's gull-range perk is obvious |

## Taken from Fury Fluff

| Bit | Why it belongs |
| --- | --- |
| Anger-driven fluff puff scale on cows and the Rage Charge silhouette | Makes Anger visible in the wool, which is the keeper's whole look |
| Spring-damped puff and hop recovery | Gives Rage Charge and dodge a tactile bounce that matches stop-motion fluff |
| Calm-carry vs high-Anger scatter as a readable body state | Fury Fluff's puff-up telegraph makes the seed-scatter trade-off obvious before you press Rage |
| Data-driven wave bursts for the Final Mower Wave | Cleaner escalation than ad-hoc spawns; Highland Fury already has a final wave, this tightens its pacing |
| Anger- and threat-scaled adaptive band intensity | Fury Fluff's HarmonicEngine / DropRig coupling is the strongest audio read of the calm-vs-rage loop |
| Three-beat micro-tutorial pacing (calm plant, dodge-to-anger, bait a rival) | Complements Highland Fury's show-how; keep the interactive `@demos/guidance` path, borrow the beat order |
| Dizzy-star / tumble slapstick on mower and rival crashes | Non-graphic comedy that already matches Highland Fury's tone |

## Left out, and why

| Bit | Why it stays out |
| --- | --- |
| Beach Cows photo-gloss PBR, ACES clearcoat sheen, glossy wet sand | Andrew asked for wool-felt, matte, organic weird. Gloss fights the keeper identity |
| Beach Cows red-barn farmyard and Buttercup / Clover / Barnaby names | Highland Fury already has Croft Dawn and the Mairi lineage; swapping names would split the herd |
| Beach Cows third founder as a fourth starting cow | Highland Fury's Gen 1 pair plus calves is the lineage the campaign is built on |
| Beach Cows photo-gloss confetti motes | Too carnival-plastic; wool tufts and glamour stamps carry the same beat |
| Fury Fluff player-as-puffball and third-person follow camera | Highland Fury is a first-person cow-care game; the player is the farmer, not a fluff creature |
| Fury Fluff grey-box Munsell flats and lavender rival puffs | Stage 2 placeholder art; Highland Fury already has finished wool-felt rivals and Barnacle |
| Fury Fluff 16-patch meadow and 2–3 minute single-round structure | Highland Fury's five-stage campaign is the progression; a second round length would fight it |
| Fury Fluff Angry Squeak as the only taunt | Highland Fury's bellow and herd moo already cover taunt and shockwave |
| Separate Beach Cows / Fury Fluff showcases, trailers, and ports | Andrew asked to delete the other two games; old URLs 301 to Highland Fury |
| TTS, voiceover, Stable Audio 3 | Standing D20 rule: adaptive WebAudio and moos only |

## Progression after the merge

1. **Croft Dawn** — feed, brush, learn shades as the first glamour tell.
2. **Coastal Pasture** — calm planting vs Rage Charge; fluff puff shows Anger; bait Barnacle.
3. **Tidal Beach** — tide forage, gull chases, groom groove, crown and runway glow on Golden Fleece cows.
4. **Seaside Fair Championship** — fair arch, Judge-o-Matic, judge verdict, Golden Bell.
5. **Endless Weird** — inherited lineage and glamour persist; waves escalate from the Fury Fluff burst table.

## Redirects

Old hosts `beach-cows.d20.zoto.io` and `fury-fluff.d20.zoto.io`, plus landing paths `/beach-cows` and `/fury-fluff`, 301 to `https://highland-fury.d20.zoto.io/play/`. The redirect lives in this repo: `packages/hosting/src/routing.ts` (`retiredCowRedirectUrl`) and `packages/hosting/src/server.ts`. `zoto-sites` nginx only proxies `*.d20.zoto.io` to that container, so no separate zoto-sites PR is required unless the edge later 404s before the Node host sees the request.

## Standing D20 bars this consolidation must still pass

- Ultra 60 fps default, `@demos/quality` Auto preset, quality-first fps lock on mobile (60 → 40 → 30), hysteresis, remembered settled level, manual override
- Mobile draw-distance / detail preset, touch turn and act
- Show-how on every new mechanic, help always available
- Adaptive WebAudio, no TTS
- First-person hands stay low-right, close to the body, hands and brush only
- Reusable code in `packages/*`; no new unscanned library
- README keeps the initial prompts and an embedded MP4 of the consolidated game
