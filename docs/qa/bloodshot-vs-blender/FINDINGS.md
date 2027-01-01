# Bloodshot vs Blender: Aegis VK-9 blue sight

Comparison only. Shipped Aegis assets were not replaced.

The prop is the existing Blender build from `games/aegis-island/scripts/build_blue_sight.py`, redirected to scratch so the game GLBs stayed untouched. Bloodshot 0.1.0 imported that GLB after `BLEND` materials were rewritten to `OPAQUE`, because Bloodshot 0.1.0 rejects `MASK` and `BLEND`.

## Renders

- `blender-sight-laser-closeup.png` — Blender 5.2.1 Cycles GPU, 1920×1080, 96 samples
- `blender-intro-0001.png`, `blender-intro-0024.png`, `blender-intro.mp4` — 24-frame orbit, 48 samples
- `bloodshot-sight.png`, `bloodshot-sight-end.png`, `bloodshot-sight-intro.mp4` — Bloodshot path trace, 24 spp, 2 s at 24 fps
- `vk9-blue-sight.glb` — Blender export used as the shared mesh, 481,872 bytes

## Findings

| | Blender | Bloodshot |
| --- | --- | --- |
| Still | Clear glass, blue reticle, harder metal edges | Same silhouette, readable hardware, milky glass and a flatter grey studio |
| Still time | Close-up and GLB build finished in 14.0 s | Still finished in 0.91 s |
| Intro | 24 frames in 197 s, about 8.2 s/frame | 48 frames in 12.3 s, about 0.26 s/frame |
| Intro file | `blender-intro.mp4` 236,939 bytes | `bloodshot-sight-intro.mp4` 624,096 bytes |
| Still file | close-up PNG 1,951,105 bytes | still PNG 3,505,583 bytes |
| Iteration | Edit the `bpy` script, re-export, re-render | Edit the `.blood` film, `verify`, then `--still`. Camera and focus changes showed up in under a second after the film was built |

Blender still looks better for this hero close-up: the glass reads as glass, and the reticle is visible. Bloodshot is faster to iterate and to render, and it framed the same GLB once the camera focus matched the eye-to-target distance. The opaque rewrite is why the Bloodshot glass looks solid. Keep the shipped sight on the Blender asset.
