# @demos/blood-wasm

Blood 0.0.30 WebAssembly kernels for D20 games. Player opt-in, default off.

Rebuild with Blood 0.0.30:

```
blood build --target wasm32-unknown-unknown --emit cdylib --opt z --lto full
```

from `packages/blood-wasm/blood`. Copy the `.wasm` to `src/d20kernels.wasm`.

Wired paths, from the Chrome benchmark on zoto: batched `fill_fbm` (Aegis 1025²), `pink_fill` (Quiet Hours), and `particles_step` (Helios). Ridged noise and stone impulse responses stay on TypeScript because TypeScript was faster.
