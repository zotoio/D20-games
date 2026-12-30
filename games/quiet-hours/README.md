# Quiet Hours

A realtime **3D first-person charcoal-on-cotton-paper** game. You walk through **one sleepless night** in a small coastal home toward dawn. Each room is one worry made physical.

Design: [`docs/design/quiet-hours-v2.md`](../../docs/design/quiet-hours-v2.md).

## Premise

It is night. The rooms are restless. A breeze of warm particles leads you on. Dawn is ahead.

## Stages

| Stage | Player line | Mechanic | Coping act |
| --- | --- | --- | --- |
| The Unquiet Bed | Follow the breeze to the window. | Walk, then breathe | Let the room settle |
| The Crowded Table | Set down what can wait. | Set four pieces on the shelf | Rest before everything is done |
| The Dark Hall | Light a window for someone awake. | Light three windows | A little light answers |
| The Storm Pane | Breathe, and let the rain ease. | Breathe with a slow ring | Stay until the weather passes |
| The Open Door | Walk into the morning. | Walk through the door | Arrive at dawn |

## Standing feel

- 3D first-person, mouse and touch
- Charcoal sketches draw themselves as play progresses
- Particles and breeze lead
- Minimal text by default; density is adjustable
- Help is always available (`H` / `?`)
- No voice or TTS
- Ultra 60 fps by default; mobile drops fps before quality

## Audio

The night score is scheduled on `audioContext.currentTime` with lookahead. A continuous bed runs in an AudioWorklet when available, with pooled voices and ramped gains. Zero spoken voice.

## Run

```
pnpm --filter quiet-hours dev
pnpm --filter quiet-hours build && pnpm --filter quiet-hours start
pnpm --filter quiet-hours test
pnpm --filter quiet-hours qa:touch
```
