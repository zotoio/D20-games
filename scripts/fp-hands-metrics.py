#!/usr/bin/env python3
"""Assemble before/after coverage metrics for the first-person hands proof set."""
from __future__ import annotations

import json
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]


def aegis_hip(metrics: dict, viewport: str, weapon: str) -> dict:
    pose = metrics.get("coverage", {}).get(viewport, {}).get(weapon, {}).get("hip", {})
    coverage = pose.get("coveragePct")
    if coverage is None:
        coverage = round((pose.get("glovePct") or 0) + (pose.get("sleevePct") or 0) + (pose.get("weaponPct") or 0), 2)
    return {
        "coveragePct": coverage,
        "centerClearPct": pose.get("centerClearPct"),
        "glovePct": pose.get("glovePct"),
        "sleevePct": pose.get("sleevePct"),
        "weaponFov": pose.get("weaponFov"),
    }


def main() -> None:
    before_aegis = json.loads((REPO / "games/aegis-island/docs/qa/fp-hands/before/metrics.json").read_text())
    after_aegis = json.loads((REPO / "games/aegis-island/docs/qa/fp-hands/after/metrics.json").read_text())
    after_other = json.loads((REPO / "docs/qa/fp-hands/after-other-games.json").read_text())
    report = {
        "model": "Grok 4.7",
        "gpu": after_aegis.get("gpu") or after_other.get("gpu"),
        "targets": {"hipCoveragePct": [10, 18], "centerClearPct": 70},
        "aegis": {},
        "other": after_other.get("games", {}),
    }
    for viewport, label in (("desktop", "1920x1080"), ("mobile", "390x844")):
        report["aegis"][label] = {}
        for weapon in ("rifle", "scatter", "rail", "arc"):
            report["aegis"][label][weapon] = {
                "before": aegis_hip(before_aegis, viewport, weapon),
                "after": aegis_hip(after_aegis, viewport, weapon),
            }
    out = REPO / "docs/qa/fp-hands/metrics.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2) + "\n")
    print(out)


if __name__ == "__main__":
    main()
