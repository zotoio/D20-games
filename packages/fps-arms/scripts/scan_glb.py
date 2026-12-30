#!/usr/bin/env python3
"""Security scan for the shared FPS arms GLB: glTF 2.0, no external URIs, no pickle."""
from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = [ROOT / "assets" / "fp-arms.glb", ROOT / "assets" / "fp-arms-lod.glb"]
BANNED = (b"pickle", b"__reduce__", b"os.system", b"subprocess")


def scan(path: Path) -> list[str]:
    issues: list[str] = []
    data = path.read_bytes()
    if data[:4] != b"glTF":
        return [f"{path.name}: not a GLB"]
    version, length = struct.unpack_from("<II", data, 4)
    if version != 2:
        issues.append(f"{path.name}: glTF version {version}")
    if length != len(data):
        issues.append(f"{path.name}: length mismatch")
    json_len, json_type = struct.unpack_from("<II", data, 12)
    if json_type != 0x4E4F534A:
        issues.append(f"{path.name}: first chunk is not JSON")
    js = json.loads(data[20 : 20 + json_len])
    for buf in js.get("buffers", []):
        uri = buf.get("uri")
        if uri:
            issues.append(f"{path.name}: external buffer uri {uri}")
    for img in js.get("images", []):
        uri = img.get("uri")
        if uri:
            issues.append(f"{path.name}: external image uri {uri}")
    extras = json.dumps(js.get("extensionsUsed", []))
    if "KHR_draco_mesh_compression" not in extras and "KHR_draco_mesh_compression" not in json.dumps(js):
        issues.append(f"{path.name}: expected Draco compression")
    lower = data.lower()
    for token in BANNED:
        if token in lower:
            issues.append(f"{path.name}: banned token {token!r}")
    skins = js.get("skins") or []
    if len(skins) < 2:
        issues.append(f"{path.name}: expected two skins, got {len(skins)}")
    joints = sum(len(s.get("joints") or []) for s in skins)
    if joints < 50:
        issues.append(f"{path.name}: expected a full finger rig, joints={joints}")
    return issues


def main() -> int:
    issues: list[str] = []
    for path in FILES:
        if not path.exists():
            issues.append(f"missing {path}")
            continue
        issues.extend(scan(path))
    license_path = ROOT / "LICENSE-CC0.md"
    if not license_path.exists() or "CC0" not in license_path.read_text():
        issues.append("missing CC0 licence")
    if issues:
        print("FAIL")
        for item in issues:
            print(" -", item)
        return 1
    print("OK: shared FPS arms GLBs are Draco glTF 2.0, CC0, no external URIs")
    return 0


if __name__ == "__main__":
    sys.exit(main())
