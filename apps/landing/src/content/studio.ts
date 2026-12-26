export interface StudioRule {
  number: string;
  title: string;
  summary: string;
  detail: string;
}

export interface ProductionStage {
  step: number;
  name: string;
  outcome: string;
  checkpoint: string | null;
}

export type SkillCategory = "all" | "engines" | "physics-ai" | "characters-assets" | "audio" | "direction-shipping";

export interface SkillEntry {
  id: string;
  category: Exclude<SkillCategory, "all">;
  repos: readonly string[];
  summary: string;
}

export interface SecurityHookEntry {
  event: string;
  title: string;
  detail: string;
}

export interface InstallSnippet {
  label: string;
  clients: string;
  command: string;
}

export const STUDIO_METRICS = [
  { value: "16", label: "Cohesive Skills" },
  { value: "44", label: "Audited Libraries" },
  { value: "8", label: "Stage Gates" },
  { value: "4", label: "Studio Rules" },
] as const;

export const STUDIO_RULES: readonly StudioRule[] = [
  {
    number: "01",
    title: "GPU-Rendered Intro Videos",
    summary: "Every shipped game opens with an engaging 1080p60 intro film rendered on real GPU hardware.",
    detail: "Captured on zoto (RTX 4090) with real mixed audio—never a silent software-rendered clip—and served with poster fallback and byte-range streaming.",
  },
  {
    number: "02",
    title: "Adaptive Soundtracks Everywhere",
    summary: "Both gameplay and intro films respond dynamically to speed, tension, state, and beats.",
    detail: "Powered by the 4-pillar local audio stack: Tone.js real-time layering, ACE-Step 1.5 AI stems, zero-dep jsfxr arcade SFX, and Kokoro-82M voice + lip-sync.",
  },
  {
    number: "03",
    title: "Musical Gameplay & Track MusicSeed",
    summary: "Engines, shots, drifts, and impacts harmonize with each level's deterministic MusicSeed.",
    detail: "Multi-layered bass synth engines lock to the active chord; ActionPhraseLooper turns driving or combat sequences into a live ostinato that charges an Ultra-Bass Drop.",
  },
  {
    number: "04",
    title: "Shared Monorepo Packages",
    summary: "Reusable subsystems graduate out of single games into typed workspace libraries.",
    detail: "Seeded math and Munsell colour in @demos/core, adaptive music in @demos/audio, architecture guards in @demos/testkit, and multi-domain serving in @demos/hosting.",
  },
];

export const EIGHT_STAGES: readonly ProductionStage[] = [
  { step: 1, name: "Pitch", outcome: "One sentence: verb, subject, place, and what goes wrong.", checkpoint: null },
  { step: 2, name: "Grey Box", outcome: "Playable loop in flat boxes verified by bots over 40 random seeds.", checkpoint: "Stop: Does it work?" },
  { step: 3, name: "Fun Check", outcome: "Human plays three full rounds before any art spend begins.", checkpoint: "Gate: Did you want a fourth?" },
  { step: 4, name: "Game Feel", outcome: "Controls respond immediately; hits, recoil, sound, and camera land.", checkpoint: "Stop: Does it feel right?" },
  { step: 5, name: "Lighting & Mood", outcome: "One sun, one sky, and a unified Munsell colour plan on boxes.", checkpoint: "Stop: Is this the mood?" },
  { step: 6, name: "World & Biomes", outcome: "Procedural terrain, architectures, characters, and autonomous AI.", checkpoint: null },
  { step: 7, name: "VFX & Adaptive Audio", outcome: "Every impact seen and heard inside a track-seeded adaptive mix.", checkpoint: null },
  { step: 8, name: "Playtest & Intro Film", outcome: "Multi-round browser QA evidence plus a GPU-rendered intro video.", checkpoint: "Ship Ready" },
];

export const SKILL_CATEGORIES: readonly { id: SkillCategory; label: string }[] = [
  { id: "all", label: "All 16 Skills" },
  { id: "engines", label: "Engines & Worlds" },
  { id: "physics-ai", label: "Physics, AI & VFX" },
  { id: "characters-assets", label: "Characters & Assets" },
  { id: "audio", label: "4-Pillar Audio" },
  { id: "direction-shipping", label: "Direction & Shipping" },
];

export const STUDIO_SKILLS: readonly SkillEntry[] = [
  {
    id: "game-director",
    category: "direction-shipping",
    repos: ["Claude-Code-Game-Studios", "threejs-game-skills", "awesome-gamedev-agent-skills", "godogen"],
    summary: "Entrypoint orchestrator: genre-aware briefs, hardware probing, compatibility checks, 8-stage gates, and QA evidence verification.",
  },
  {
    id: "greybox-and-feel",
    category: "direction-shipping",
    repos: ["Claude-Code-Game-Studios", "awesome-gamedev-agent-skills", "seeconever/game-studio (ideas)"],
    summary: "Flat-box prototyping, 40-seed fairness bots, human fun-check gates, and baseline feel numbers for jumps, recoil, and cameras.",
  },
  {
    id: "engine-3d-threejs",
    category: "engines",
    repos: ["three.js (0.188+)", "EZ-Tree (1.1+)", "threejs-game-skills"],
    summary: "Hardened Vite 8 + TypeScript 7 + Three.js scaffolding, procedural trees and LODs, PBR lookdev, and 10-category visual scorecard.",
  },
  {
    id: "engine-2d-phaser",
    category: "engines",
    repos: ["Phaser 4 (4.3+)", "Tiled (1.12+)", "Pixelorama (1.2+)"],
    summary: "Phaser 4 scene architecture, headless Tiled JSON map export, and Pixelorama pixel-art spritesheet pipelines.",
  },
  {
    id: "worlds-and-atmosphere",
    category: "engines",
    repos: ["three-geospatial", "postprocessing (6.39+)", "Ultra-Water", "WeedsJS", "ProceduralTerrains"],
    summary: "Rayleigh/Mie atmospheric skies, NaN-safe HDR bloom and reflections, Gerstner water, reactive grass, and fractal terrain.",
  },
  {
    id: "engine-native-godot-bevy",
    category: "engines",
    repos: ["godogen", "JoltPhysics", "Unity MCP", "Unreal EngineWire MCP"],
    summary: "Godot 4 SceneTree & deterministic movie capture, Bevy ECS offscreen builds, and guarded Unity/Unreal editor MCP workflows.",
  },
  {
    id: "procedural-levels",
    category: "engines",
    repos: ["WaveFunctionCollapse"],
    summary: "Bundled constraint tile solver rejecting disconnected regions, plus pattern-learned level generation.",
  },
  {
    id: "physics-and-destruction",
    category: "physics-ai",
    repos: ["Rapier 2D/3D (0.21+)", "Jolt Physics (1.1+)"],
    summary: "Fixed-timestep WASM/native rigid bodies, continuous collision detection, vehicles, sensor events, and shattered debris.",
  },
  {
    id: "vfx-and-particles",
    category: "physics-ai",
    repos: ["three.quarks (0.18+)", "pixelfx"],
    summary: "Batched WebGL/WebGPU bursts, trails, shockwaves, anticipation-impact-aftermath choreography, and 244 pixel-art FX.",
  },
  {
    id: "game-ai-yuka",
    category: "physics-ai",
    repos: ["Yuka (0.7.8)"],
    summary: "Autonomous steering behaviours, sightline vision, memory systems, NavMesh pathfinding, and tactical finite-state machines.",
  },
  {
    id: "gesture-controls",
    category: "physics-ai",
    repos: ["MediaPipe Tasks Vision (1.5+)"],
    summary: "Privacy-hardened self-hosted webcam hand steering and pinch controls with keyboard fallbacks and strict CSP telemetry blocking.",
  },
  {
    id: "characters-and-animation",
    category: "characters-assets",
    repos: ["Mesh2Motion", "three-vrm (3.7+)", "Rigby2D", "UniRig", "Kimodo", "HY-Motion-1.0"],
    summary: "170+ CC0 3D animations, VRM avatars, Rigby2D skeletal lip-sync, and licence-gated local GPU rigging and motion synthesis.",
  },
  {
    id: "ai-asset-pipeline",
    category: "characters-assets",
    repos: ["TRELLIS", "TRELLIS.2", "Material Maker", "Blender MCP", "img2threejs"],
    summary: "Local GPU 3D GLB/PBR mesh synthesis, procedural node textures, headless Blender bpy scripts, and cost-confirmed asset jobs.",
  },
  {
    id: "audio-and-music",
    category: "audio",
    repos: ["Tone.js (15+)", "ACE-Step 1.5", "ACE-Step v1", "jsfxr (1.4+)", "Kokoro-82M"],
    summary: "4-pillar adaptive audio: Tone.js harmonic engines & phrase loopers, local AI stems, zero-dep arcade SFX, and 24 kHz voice acting.",
  },
  {
    id: "multiplayer-colyseus",
    category: "direction-shipping",
    repos: ["Colyseus (0.18+)"],
    summary: "Authoritative WebSocket rooms, strict Zod input validation, rate limiting, and fail-closed auth and monitor hardening.",
  },
  {
    id: "package-and-ship",
    category: "direction-shipping",
    repos: ["Genex Desktop", "Tauri 2 (2.13+)", "Capacitor 9 (9.2+)", "itch.io butler"],
    summary: "Playwright canvas QA inspector, 4-round playtests, zoto intro-film mastering, strict-CSP desktop/mobile builds, and dry-run publishing.",
  },
];

export const SECURITY_HOOKS: readonly SecurityHookEntry[] = [
  {
    event: "SessionStart",
    title: "Workspace Engine Detection",
    detail: "Pure Node.js read-only probe detects Three.js, Phaser, Godot, Unity, Bevy, Colyseus, Tauri, Capacitor, and active game briefs with zero network calls.",
  },
  {
    event: "PreToolUse",
    title: "Command & Secret Guard",
    detail: "Splits compound shell pipelines per command; blocks reading .env/keys/tokens, 0.0.0.0 Vite or AI Gradio exposure, and unconfirmed live publish commands.",
  },
  {
    event: "PostToolUse",
    title: "Dependency & Config Audit",
    detail: "Flags vulnerable Vite/Capacitor versions, loose Tauri CSPs, unsafe Godot deserialization, and incompatible Three.js + postprocessing pairings right after edits.",
  },
];

export const CLIENT_ECOSYSTEM: readonly string[] = [
  "Cursor",
  "Codex",
  "GitHub Copilot",
  "VS Code",
  "Claude Code",
  "Grok Build",
  "Gemini CLI",
  "Google Antigravity",
  "Kiro",
  "OpenHands",
];

export const INSTALL_SNIPPETS: readonly InstallSnippet[] = [
  {
    label: "Agent Plugins CLI (Plugin + Hooks + 16 Skills)",
    clients: "Cursor, Claude Code, VS Code, GitHub Copilot, Grok, Codex",
    command: "pnpm dlx plugins add ./D20 --target cursor",
  },
  {
    label: "Agent Skills CLI (All 16 Skills)",
    clients: "Any Agent Skills client (Codex, Gemini CLI, Windsurf, OpenCode, Cline)",
    command: "pnpm dlx skills add ./D20",
  },
  {
    label: "Hardware & Library Compatibility Probe",
    clients: "Runs locally before choosing 2–4 libraries",
    command: "node skills/game-director/scripts/probe_hardware.mjs && node skills/game-director/scripts/check_stack.mjs rapier three.quarks tone --commercial",
  },
];
