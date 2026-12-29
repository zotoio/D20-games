# Facetfall QA matrix

Headless Chromium on zoto, `--disable-focus-on-load`, no splash. GPU path uses ANGLE Vulkan on the RTX 4090.

| Surface | Viewport | Override | Preset | Live fps | Notes |
| --- | --- | --- | --- | --- | --- |
| Desktop | 1280×720 | Auto | Ultra | — | `qa.mjs` draws, rotate to Tide, help codex, zero console errors |
| Desktop Ultra | 1280×720 | `qaGpu=NVIDIA GeForce RTX 4090` | Ultra | 60 (p90 16.7 ms) | Chapter 6, six faces, pressure rings |
| iGPU 1080p | 1920×1080 | `qaGpu=Intel UHD Graphics 630` | Low | 60 (p90 16.7 ms) | Capability fallback |
| iGPU 4K | 3840×2160 | `qaGpu=Intel UHD Graphics 630` | Low | 60 (p90 16.7 ms) | Same fallback at 4K |
| Phone portrait | 390×844 | Auto | Mobile | 60 (p90 16.7 ms) | Touch pad, net, show-how |
| Phone landscape | 844×390 | Auto | Mobile | 60 (p90 16.7 ms) | Coach docks left of the well; touch pad stays reachable |

Intro: `media/facetfall-intro.mp4` (1280×720, 30 fps, 18 s, AAC adaptive mix, mean −15.9 dB).
