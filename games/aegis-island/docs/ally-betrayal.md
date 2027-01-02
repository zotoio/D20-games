# Ally friendly-fire retaliation

Allied Chaos Bots (`resistance` crew) remember being shot by the player.

## Thresholds

| Event | Result |
| --- | --- |
| Hit 1 | Directional flinch, turn to face the player, angry warning bark and a "what the hell" stance |
| Hit 2 | Furious threat, they aim at you for 1.5 s |
| Hit 3 inside the decay window | They turn **Betrayed** and hunt |
| One landed hit of 120+ damage | Immediate betrayal |
| Extra pellets or automatic rounds inside 0.28 s | Same volley, still one hit |
| Splash ≤ 8 | Ignored as an accident |
| Extra splash within 0.45 s | Ignored (grace) |
| Pellet volley within 0.28 s | Counts as one hit |
| Hit decay | Holds for 12 s after a counted hit, then fades 1 hit every 14 s |
| Escape | Player farther than 200 m for 42 s: they stand down |

Scatter pellets from one trigger pull do not instantly betray. The rifle deals 38, so one rifle hit, including a headshot, is a warning. The heavy threshold is 120 because 60 would turn an ally on a single rifle headshot. Rail and arc hits still cross 120. Allied bots have 120 health so three rifle hits can reach the third-hit betrayal; corsairs keep 70.

## Hostile behaviour

A betrayed ally leaves the resistance crew (`team` becomes `corsair`, `betrayed` is set). Maps and HUD markers turn red and tag them **Betrayed**. They path to the last known player position, flank, use cover, and shoot with the same Chaos Bot weapon rules corsairs already use. Other allies in range shout shocked barks and stay loyal unless they are also shot.

`Combat.hostile` and `Combat.hostileToPlayer` treat `betrayed` as a valid hostile target so aim assist, bot fire, and any gore pass that keys off hostility will treat them as an enemy.

## Story fallback

Story NPCs (Okafor, Rourke, Moss, Wick, Sable) are not combat targets and cannot be shot. Allied Chaos Bots are not quest-givers. If a betrayed bot is downed, they follow the existing Chaos respawn: they return as a loyal ally after `botRespawn`. Killing them does not fail the story mission. That is the safe fallback: incapacitate through the existing downed/respawn loop rather than a permanent death or a failed-mission state.

## Voices

Barks start within 150 ms of the trigger. A global arbiter lets one nearby ally speak at a time. The betrayer's line wins over a witness, and a witness reaction waits about 0.6 s after that line or is dropped. One subtitle shows at a time. Clips are decoded at level load and played from the bot with HRTF, distance attenuation, and a short open, jungle, or city reverb send. A bark ducks music and ambience by 4 dB. Weapon fire stays at full gain.

Barks are pre-rendered locally with IndexTTS2 (`IndexTeam/IndexTTS-2`, revision `740dcaff396282ffb241903d150ac011cd4b1ede`, bilibili Model Use License) on the zoto GPU. Each of the six resistance names keeps a distinct seed clone, and each category uses an angry emotion vector. A pre-scream breath and peak fry are mixed in, then peaks are limited so the shout does not clip. Chatterbox (`ResembleAI/chatterbox`, `chatterbox-tts==0.1.7`, MIT) and Higgs TTS 2 (`bosonai/higgs-tts-2-3b-base`, Boson Higgs Audio 2 Community License) were sampled on the same lines and rejected for weaker or less consistent rage. Story dialogue stays on `Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign` (Apache-2.0). Categories: warning, threat, turn, hunt, spotted, lost, pain, death, shock. Seven lines each. A/B of the previous Qwen takes and the IndexTTS2 takes is in `docs/qa/ally-betrayal/voice-ab.mp4`.

## Multiplayer

The room host simulates Chaos Bots. Guest hits on shared allies are reported with `aihit`; the host applies the grudge. Betrayal travels in the AI row state field (`1` = betrayed). Co-op partners are not given a grudge: shooting another player is PvP, not ally betrayal.
