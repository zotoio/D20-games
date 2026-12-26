# Prism Overdrive: game brief

## Player promise

You throw a hovercraft sideways through a road that is dancing to the same music you are, and the better you drive, the stranger and louder it gets.

## Core loop contract

The player **holds a drift** to **charge a boost and fill the Overdrive gauge**, while **the wall on the outside of the bend and six rivals** create risk. Success gives **speed, places and a wilder world**. Failure costs **speed and the charge**, both won back at the next bend. Nothing ends the run early.

1. **Drift.** Hold it longer for a better colour: Cyan, Magenta, Solar Gold, Prismatic.
2. **Let go.** The colour becomes a boost and part of the gauge.
3. **Take risks for more.** Sit in a rival's slipstream, roll over a jump, aim for crystals, break the pane to the shortcut.
4. **Spend it.** Overdrive tears open a continuous fractal rift with procedurally seeded twists, gates, pads and dimensions; threading gates keeps the zoom alive, and deep rifts or drops split your craft into a responsive kaleidoscopic formation.
5. **Play the track.** Surges, brakes, boosts and shots become a loop. The better the loop, the faster it fills the gauge. The music winds up as both climb, and spending the gauge is the drop.
6. **Attack and defend.** Spend Mind energy to hurl rivals off-track (`Q`) or cast them into themed portals (`E`) that you can follow into shifted physics laws. Wronged rivals can return stronger and retaliate after a clear warning; answer with kinetic fire (`F`) or a boosted ram.

## Rules

- Single races run three laps against six rivals; **Tour** runs multi-phase campaigns of three stages per phase (`Opening`, `Hunt`, `Crown`), advancing seamlessly between stages with continuous music and opening a between-phase upgrade shop after each phase.
- Doing well means meeting the stage goal or finishing first, earning points and bonus stars for ship and psychic upgrades, and beating the ghost of your own best lap on that road.
- Rivals that fall behind get up to 7.5% more pace, and ones far ahead lose up to 7%. The player gets neither.
- Standing still must lose. Driving tidily without drifting must finish. Drifting must be faster. `pnpm bots` checks this.

## Art and audio direction

Posters from 1968 to 1973, seen at 400 km/h. Echo lines, oil-slide colour and cut glass, over dark shapes that keep the road readable.

- **The middle is for driving.** Every effect fades out towards the point the road runs to. The deck is dark and nearly plain.
- **Rails are the brightest edge** in every palette, across the wheel from the ground.
- **Drift colours mean charge** and nothing else on a craft uses them: `#3df0ff`, `#ff3fc0`, `#ffc02e`, then white with every colour in it.
- **Each zone has ten colours** in Munsell notation: neighbours for sky, ground and rock, and opposites for rail, contour and accent. Each lap turns them all by the same step.
- **Music:** acid house in Canyon, a softer major key in Mirage, broken beats in Astral. The filter is the speedometer. Noises are tuned to the key.
- **The engine is the bass player.** It plays notes of the chord on the track's sixteenths, more of them with more throttle. It never drones or glides.
- **Type:** Unbounded for the name and the numbers, Barlow Condensed for the rest.

## Safety

- Balanced is the default. Low Flash passes no light that follows the beat or a burst.
- Mean brightness must not swing by a tenth on a beat in any preset. QA measures it.
- The camera is asked for by a button, and its pictures stay in the page.

## Non-goals

- No multiplayer.
- No permanent hull destruction for the player. Walls and wrath darts cost speed and momentum; nothing ends a run unfairly early.
- No touch controls. The pages fit a phone, but driving needs keys, a gamepad or a hand.

## Stack choices that differ from the D20 defaults

| D20 default | Used here | Why |
| --- | --- | --- |
| Three.js 0.188 | 0.187 | `postprocessing` does not accept 0.188 yet |
| `procedural-terrains`, `weedsjs`, Ultra Water, `three-atmosphere` | Our own shaders with the same techniques | Version limits, no npm release, a clashing final image step, and a sky that has to follow a palette. The README has each reason |
| WaveFunctionCollapse, the tool | A small 3D solver | Runs in the browser as a world loads |
| Navigation in world space | Yuka and Rapier in the road's own coordinates | Bends, banks and loops become a straight |
| Shadow maps | None | The deck is dark, and light under each craft shows its height. It buys frame time for the lens |
