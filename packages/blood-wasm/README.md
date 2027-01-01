# @demos/blood-wasm

Blood 0.0.30 WebAssembly kernels for D20 games. Player opt-in, default off.

Rebuild with Blood 0.0.30:

```
blood build --target wasm32-unknown-unknown --emit cdylib --opt z --lto full
```

from `packages/blood-wasm/blood`. Copy the `.wasm` to `src/d20kernels.wasm`.

Wired paths, from the Chrome benchmark on zoto: batched `fill_fbm` (Aegis 1025²), `pink_fill` (Quiet Hours), and `particles_step` (Helios). Ridged noise and stone impulse responses stay on TypeScript because TypeScript was faster.

## Early-version limits (as of late Dec 2026)

Blood v0.0.30 and Bloodshot 0.1.0 are early releases from late December 2026, pinned as of that time. Both are pre-alpha.

- Bloodshot has no alpha-blend or glass.
- Its Linux path tracer is CPU or WGSL only.
- Its geometry and foliage look stylised or chunky next to Blender, which is why Blender stays the tool for hero close-ups.
- Blood speedups are modest and depend on the kernel. TypeScript still ties or wins on some kernels.
- The D20 showcase shows what these versions can do. It is not their ceiling.
