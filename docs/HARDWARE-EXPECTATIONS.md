# Hardware expectations (user-facing)

## Decision (2026-12-27)

Local **NVIDIA GPUs and Linux are not required** to use D20 or this website. Present them as **optional**.

Heavier local AI asset / 3D / voice / music pipelines may **assume** an environment like that when someone opts into them. Keep those technical setup and tool-catalog details as-is; do not invent claims about other supported alternatives in marketing copy.

User-facing surfaces to keep aligned: main guide hardware callout (`HARDWARE_INTENT_CALLOUT`), optional local-GPU section badges, and D20 README intro. Per-tool hardware badges (e.g. “NVIDIA 24 GB · Local”) stay factual for those tools.

Per-game showcase landing pages (PR #12 / `cursor/d20-ai-game-guide-1cd6`) do not repeat the “required NVIDIA/Linux” callout; when that branch rebases onto main, keep any new user-facing copy consistent with this decision.
