# FPS arms provenance

The first-person hands in Isle of Aegis are derived from the Godot XR Tools hand models.

- Source: https://github.com/GodotVR/godot-xr-tools
- Files: `addons/godot-xr-tools/hands/model/Hand_Glove_L.gltf` and `Hand_Glove_R.gltf`
- Retrieved: 2026-12-29 from `master`
- SHA-256:
  - `Hand_Glove_L.gltf` `5afa8503d009e1f024a08ad917729a3ebe50a8f9485681167a3446e7458a7264`
  - `Hand_Glove_R.gltf` `921be5c8095500818e8647dc9258552eaf5cdfcf54f71c7122dd7ffbe9180012`
  - `License.md` `cbe5dc22b073664e9f4412904c40de66dbc6742c9e7b8c2a8b82ecde54034c10`
- Licence: CC0 1.0 Universal. DigitalN8m4r3 (Miodrag Sejic) waived copyright to the hand models. See `License.md`. The mesh was made with MakeHuman Community Edition; MakeHuman claims no rights over exported output.
- Security scan (2026-12-29): JSON glTF only, embedded base64 buffers, no external URIs, no scripts, no executables. `file(1)` reports JSON text. No `<script`, `eval(`, or `javascript:` payloads.

- Built GLB SHA-256 (2026-12-30):
  - `fp-arms.glb` `ae743867efe7085058527c7e0bdb3dd104acfa1021d2148a1ad02cbf9e35f5f1`
  - `fp-arms-lod.glb` `ab0d1cf346f8c8b9ec394d82fef258ba235c4ba55af8c8bb6515dc53689ad470`
- Built GLB security scan (2026-12-30): `scripts/scan_glb.py` reports Draco glTF 2.0, two skins, a full finger rig, and no external URIs.

Local changes: opened the authored wrist, extruded a skinned Cordura sleeve from that rim, slim cuff, knuckle padding, matte tactical PBR maps, forearm bone, and runtime finger poses. Built by `games/aegis-island/scripts/build_fps_arms.py`. Recorded in `games/aegis-island/public/assets/models/manifest.json`.
