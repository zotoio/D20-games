# Hardware expectations (user-facing)

## Decision (2026-12-27)

Local **NVIDIA GPUs and Linux are not required** to use D20 or this website. Present them as **optional**.

Emphasize **DIY**: people make games their own way, starting with the computer and tools they already have, then choose, adapt, and build their own setup. Keep this copy concise and intent-focused — do not steer with named tool shopping lists in the hardware callout.

Do **not** describe ComfyUI (or similar) as a “hosted equivalent” of local NVIDIA/Linux. Heavier local AI pipelines may still **assume** a capable GPU host in technical docs when someone opts into them; leave those setup instructions unchanged. Do not invent claims about other supported alternatives in marketing copy.

User-facing surfaces to keep aligned: main guide hardware callout (`HARDWARE_INTENT_CALLOUT`) and D20 README intro. Per-tool hardware badges (e.g. “NVIDIA 24 GB · Local”) stay factual for those tools.

Per-game showcase landing pages (PR #12 / `cursor/d20-ai-game-guide-1cd6`) do not repeat this callout; when that branch rebases onto main, keep any new user-facing copy consistent with this decision.
