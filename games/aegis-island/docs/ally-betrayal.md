# Ally friendly-fire retaliation

Allied Chaos Bots (`resistance` crew) remember being shot by the player.

## Thresholds

| Event | Result |
| --- | --- |
| Hit 1 | Directional flinch, turn to face the player, angry warning bark and a "what the hell" stance |
| Hit 2 | Furious threat, they aim at you for 1.5 s |
| Hit 3 inside the decay window | They turn **Betrayed** and hunt |
| One landed hit of 35+ damage | Immediate betrayal |
| Extra pellets or automatic rounds inside 0.28 s | Same volley, still one hit |
| Splash ≤ 8 | Ignored as an accident |
| Extra splash within 0.45 s | Ignored (grace) |
| Pellet volley within 0.28 s | Counts as one hit |
| Hit decay | Holds for 12 s after a counted hit, then fades 1 hit every 14 s |
| Escape | Player farther than 200 m for 42 s: they stand down |

Scatter pellets from one trigger pull do not instantly betray.

## Hostile behaviour

A betrayed ally leaves the resistance crew (`team` becomes `corsair`, `betrayed` is set). Maps and HUD markers turn red and tag them **Betrayed**. They path to the last known player position, flank, use cover, and shoot with the same Chaos Bot weapon rules corsairs already use. Other allies in range shout shocked barks and stay loyal unless they are also shot.

`Combat.hostile` and `Combat.hostileToPlayer` treat `betrayed` as a valid hostile target so aim assist, bot fire, and any gore pass that keys off hostility will treat them as an enemy.

## Story fallback

Story NPCs (Okafor, Rourke, Moss, Wick, Sable) are not combat targets and cannot be shot. Allied Chaos Bots are not quest-givers. If a betrayed bot is downed, they follow the existing Chaos respawn: they return as a loyal ally after `botRespawn`. Killing them does not fail the story mission. That is the safe fallback: incapacitate through the existing downed/respawn loop rather than a permanent death or a failed-mission state.

## Voices

Barks start within 150 ms of the trigger. A harder line from the same ally cuts off a weaker one; stale queued shouts are dropped. Clips are decoded at level load.

Barks are pre-rendered locally with `Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign` on the zoto GPU. Each of the six resistance names has a distinct VoiceDesign instruct, with category prompts for shouting, screaming, pain, and hunt taunts, plus breath onsets and radio-range processing. Categories: warning, threat, turn, hunt, spotted, lost, pain, death, shock. Seven lines each.

## Multiplayer

The room host simulates Chaos Bots. Guest hits on shared allies are reported with `aihit`; the host applies the grudge. Betrayal travels in the AI row state field (`1` = betrayed). Co-op partners are not given a grudge: shooting another player is PvP, not ally betrayal.
