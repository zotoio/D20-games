import type { ToolId } from "./tools.ts";

export interface GuideStep {
  number: string;
  title: string;
  summary: string;
  detail: string;
  command?: string;
  commandLabel?: string;
  tools?: readonly ToolId[];
}

export interface SpeedupPoint {
  title: string;
  withoutD20: string;
  withD20: string;
}

export interface StarterPrompt {
  id: string;
  title: string;
  target: string;
  prompt: string;
  tools: readonly ToolId[];
}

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
  why: string;
  thread: string;
  checkpoint: string | null;
  tools: readonly ToolId[];
}

export interface WorkflowPrimer {
  kicker: string;
  title: string;
  body: string;
  linkLabel?: string;
  linkUrl?: string;
  linkDetail?: string;
  tools?: readonly ToolId[];
}

export type SkillCategory =
  | "all"
  | "direction-orchestration"
  | "engines"
  | "physics-ai"
  | "characters-assets"
  | "audio"
  | "shipping";

export interface SkillEntry {
  id: string;
  category: Exclude<SkillCategory, "all">;
  tools: readonly ToolId[];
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
  { value: "18", label: "Agent Skills" },
  { value: "44", label: "OSS & Free Tools" },
  { value: "8", label: "Example Stages" },
  { value: "$0", label: "Paid APIs Required" },
] as const;

export const AAA_PROMPT_FOOTNOTE =
  "*Clearly these early examples are not AAA. You can ask a high-end frontier model to run a refining loop until it doe$.";

export const PLATFORM_ALTERNATIVES_NOTE = {
  heading: "DIY open-source mashup vs. all-in-one platforms",
  body: "Some tools in the wider ecosystem are entire platforms offering low-code, no-code, or built-in hosting. Depending on how technical you are and how deep you want to dive in and learn, an all-in-one platform may end up faster or cheaper than wiring open-source libraries together yourself.",
} as const;

export const HARDWARE_INTENT_CALLOUT = {
  badge: "HARDWARE & INTENT",
  summary: "Who D20 is for: NVIDIA / Linux hardware, simpler OSS combos & getting your hands dirty",
  intro:
    "To run the full local AI asset, 3D, voice, and music pipelines, you really need access to a machine with a high-end NVIDIA card — ideally on Linux — or a hosted equivalent (for example via ComfyUI).",
  simplerIntro:
    "If you want a simpler way to create a game, you might be better off with ComfyUI or open-source toolchains in other, perhaps simpler, combinations — for example:",
  simplerExamples: [
    {
      label: "2D browser game (no GPU)",
      stack: "Phaser 4 + Tiled + Pixelorama + jsfxr",
      detail: "paint tilemaps, sprites, and retro synth SFX visually and ship straight to the browser.",
    },
    {
      label: "Visual 2D/3D engine",
      stack: "Godot 4 + Material Maker + Mesh2Motion",
      detail: "use Godot's built-in scene editor with procedural materials and CC0 animations instead of a multi-model AI stack.",
    },
    {
      label: "Node-graph AI assets",
      stack: "ComfyUI + Three.js (or Godot 4)",
      detail: "generate sprites, textures, or 3D meshes in ComfyUI's visual workflow graph and drop them straight into one engine.",
    },
  ],
  outro:
    "D20 is for people who want to get their hands dirty and break things — using your own hardware, trying different LLM inference approaches and AI library combinations, and perhaps contributing back to open-source libraries.",
  tools: ["comfyui", "phaser", "godot", "tiled", "pixelorama", "d20-plugin"] as readonly ToolId[],
} as const;

export const HERO_FEATURED_TOOLS: readonly ToolId[] = [
  "three",
  "phaser",
  "godot",
  "rapier",
  "tone",
  "ace-step",
  "kokoro",
  "trellis-2",
];

export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    number: "01",
    title: "Start with the simple hook: the goal, or what goes wrong",
    summary: "Name what the player is trying to pull off — or the disaster they're racing against — in one sentence.",
    detail:
      "Every strong AI-built game starts from a simple hook: what is the player's goal, or what goes wrong? (e.g. cut four relays on a volcanic island before AEGIS locks down, or graze solar-flare walls to recharge your drift shields). That single sentence becomes the context thread every mechanic, map, sound cue, and playtest rule builds on.",
    tools: ["claude-code-game-studios", "seeconever-game-studio", "zoto-spec-system"],
  },
  {
    number: "02",
    title: "Add D20 to your AI coding agent",
    summary: "Load the plugin or skills once — no vendor lock-in.",
    detail:
      "D20 ships as a standard Agent Plugin (v1.1.0) with 18 skills and 3 pure-Node safety hooks. Load it directly in Cursor, Codex, Claude Code, GitHub Copilot, VS Code, Gemini CLI, Grok Build, Kiro, Google Antigravity, or OpenHands.",
    command: "pnpm dlx plugins add ./D20 --target cursor",
    commandLabel: "Install plugin",
    tools: ["d20-plugin"],
  },
  {
    number: "03",
    title: "Check your machine & pick 2–4 free tools",
    summary: "Match the stack to your laptop or GPU before installing anything.",
    detail:
      "Run D20's hardware and stack scripts first. They check RAM, GPU VRAM, licences, and Three.js version pairings so your AI agent won't download a 24 GB model onto a laptop or wire clashing packages.",
    command:
      "node skills/game-director/scripts/probe_hardware.mjs && node skills/game-director/scripts/check_stack.mjs rapier three-quarks tone --commercial",
    commandLabel: "Probe stack",
    tools: ["three", "phaser", "rapier", "tone", "jsfxr"],
  },
  {
    number: "04",
    title: "Prove the hook in grey boxes, then layer world, audio & QA",
    summary: "Carry your hook into a playable loop before spending tokens on art or polish.",
    detail:
      "Turn the simple hook into a flat-box loop tested over 40 seeds and pass a quick 3-round fun check. Once the loop holds up, bring in specialist skills only where they serve the hook — skies, terrain, characters, local AI music/voice, and Playwright QA captures.",
    tools: ["three-quarks", "ace-step", "kokoro", "playwright", "tauri", "butler"],
  },
];

export const SPEEDUP_POINTS: readonly SpeedupPoint[] = [
  {
    title: "Stop fighting library glue",
    withoutD20: "Hours lost discovering postprocessing/Three.js version clashes, missing disposers, or 24 GB models that won't fit your GPU.",
    withD20: "Hardware probing, commit-pinned recipes, and PostToolUse audits catch broken pairings the moment an edit lands.",
  },
  {
    title: "Never polish a boring game",
    withoutD20: "Burning tokens and art generation on detailed 3D scenes before checking whether movement, aiming, or physics feel good.",
    withD20: "Playable grey boxes checked by bots over 40 random seeds, plus a mandatory human 3-round fun check before any art spend.",
  },
  {
    title: "Keep agent context lean & local-first",
    withoutD20: "Stuffing massive prompts with every engine rule and paying cloud API fees for basic sound effects, music, or voice lines.",
    withD20: "Phase-by-phase skill loading plus a 100% free/local stack (jsfxr, Tone.js, Mesh2Motion CC0, ACE-Step 1.5, Kokoro-82M).",
  },
];

export const STARTER_PROMPTS: readonly StarterPrompt[] = [
  {
    id: "3d-browser",
    title: "3D Browser World",
    target: "Shareable web URL · No GPU required",
    prompt:
      "Make a 3D forest survival arena with Three.js, EZ-Tree foliage, Rapier physics, Yuka enemies that patrol and chase me, three.quarks fireballs, Tone.js adaptive music, jsfxr SFX, and a GPU-rendered intro video.",
    tools: ["three", "ez-tree", "rapier", "yuka", "three-quarks", "tone", "jsfxr"],
  },
  {
    id: "2d-dungeon",
    title: "2D Pixel Dungeon & Voice",
    target: "Web + Mobile · Local voice & lip-sync",
    prompt:
      "Build a 2D pixel-art dungeon crawler in Phaser 4 using Tiled maps, Rigby2D lip-synced NPCs voiced with Kokoro-82M, and Pixelorama spritesheets, packaged for iOS/Android with Capacitor.",
    tools: ["phaser", "tiled", "rigby2d", "kokoro", "pixelorama", "capacitor"],
  },
  {
    id: "coop-desktop",
    title: "Online Co-op & Desktop Release",
    target: "Multiplayer + PC/Mac + itch.io dry-run",
    prompt:
      "Add Colyseus 0.18 online co-op with authoritative rooms, package for PC/Mac with Tauri 2, run Playwright playtest rounds, and prepare an itch.io butler dry-run.",
    tools: ["colyseus", "tauri", "playwright", "butler"],
  },
];

export const WORKFLOW_PRIMERS: readonly WorkflowPrimer[] = [
  {
    kicker: "ONE-SHOT OR AI INTERVIEW",
    title: "A paragraph or two may one-shot what you want — or go deeper with a spec",
    body: "In many cases, writing a paragraph or two around your simple hook (the goal, or what goes wrong) is enough to one-shot a playable game — and you are done! When an idea has more moving parts or needs a real design discussion before writing code, go deeper with an AI interview using a tool like the Zoto Spec System.",
    linkLabel: "Zoto Spec System — Create, Judge & Execute ↗",
    linkUrl: "https://zotoio.github.io/zoto-agents/spec-system/index.html",
    linkDetail:
      "Runs a guided requirements interview (/z-spec-create) into durable markdown subtasks with explicit dependency graphs, lets a fresh isolated judge score the spec across 6 quality dimensions (/z-spec-judge), and runs adversarial verification on every deliverable (/z-spec-execute).",
    tools: ["zoto-spec-system"],
  },
  {
    kicker: "MINIMISING TOKEN BURN",
    title: "Broad, shallow overview first — then go deep where it matters",
    body: "Patterns that minimise token burn generally start with a broad, shallow overview of the game and then go deeper focusing only on the things that actually matter. Lock the simple hook in a short brief, load only the 1–2 skills needed for the current step, and save heavy shaders, physics tuning, and asset generation for mechanics you already know are fun.",
  },
];

export const EIGHT_STAGES: readonly ProductionStage[] = [
  {
    step: 1,
    name: "Pitch",
    outcome:
      "Capture the simple hook in one sentence — what the player's goal is, or what goes wrong — as a broad, shallow overview in design/game-brief.md with a novel twist.",
    why: "If the goal or failure tension is vague, the AI pads the game with generic mechanics and burns tokens rewriting systems mid-build. A shallow 1-page overview locks the north star cheaply.",
    thread:
      "Starts the context thread by locking the simple hook (goal / what goes wrong) into design/game-brief.md so every downstream stage inherits the same win and fail stakes.",
    checkpoint: null,
    tools: ["claude-code-game-studios", "seeconever-game-studio", "typesafe-jev", "zoto-spec-system"],
  },
  {
    step: 2,
    name: "Grey Box",
    outcome: "Build a playable start-to-finish loop in flat untextured boxes, then verify it with balance bots across 40 random seeds.",
    why: "Art, shaders, and audio cannot rescue a broken core loop. Proving pure geometry and rules first surfaces dead ends, impossible spawns, and pacing flaws at minimal token cost.",
    thread:
      "Translates Stage 01's simple hook directly into win/fail rules, movement bounds, and collision boxes — handing off a working loop ready for a real human test.",
    checkpoint: "Stop: Does it work?",
    tools: ["three", "phaser", "godot", "rapier"],
  },
  {
    step: 3,
    name: "Fun Check",
    outcome: "You play three full rounds yourself before spending time, tokens, or GPU cycles on art.",
    why: "Bots prove a game is completable, not enjoyable. Only a human player can tell whether chasing the goal — or surviving what goes wrong — creates real tension worth going deeper on.",
    thread:
      "Tests Stage 02's playable grey box directly against Stage 01's hook; passing the 4th-round test earns the green light to invest tokens in game feel and production.",
    checkpoint: "Gate: Did you want a 4th?",
    tools: ["seeconever-game-studio", "awesome-gamedev-agent-skills"],
  },
  {
    step: 4,
    name: "Game Feel",
    outcome: "Dial in immediate control response: jump arcs, coyote time, hit-stop, recoil, camera kick, and baseline arcade SFX.",
    why: "Feel is fast and cheap to tune on plain boxes, and painful to retrofit once animations, particles, and heavy scenes are layered on top.",
    thread:
      "Takes Stage 03's fun-verified loop and sharpens the exact player verbs that power the simple hook, locking responsive timing numbers before visuals arrive.",
    checkpoint: "Stop: Does it feel right?",
    tools: ["jsfxr", "tone", "jolt"],
  },
  {
    step: 5,
    name: "Lighting & Mood",
    outcome: "Establish one sun, one sky, and a unified colour palette directly on the grey boxes before creating hero assets.",
    why: "Lighting and value contrast control visual readability — where the player's eye goes, what reads as danger, and what marks the goal. Solving mood early avoids repainting assets later.",
    thread:
      "Wraps Stage 04's tuned grey boxes in a cohesive palette and lighting rig so the hook's goal and hazards stay readable at full speed.",
    checkpoint: "Stop: Is this the mood?",
    tools: ["three-geospatial", "postprocessing", "ultra-water"],
  },
  {
    step: 6,
    name: "World & Biomes",
    outcome: "Swap proven grey boxes for procedural terrain, foliage, generated layouts, rigged characters, and autonomous AI — going deep only on what players actually touch.",
    why: "Because layout, feel, and lighting are already locked, you focus tokens and GPU time strictly on hero spaces and entities that matter instead of discarding unused scenes.",
    thread:
      "Replaces Stage 05's lit silhouettes with real terrain, characters, and AI while preserving Stage 02–04's collision bounds, feel timings, and hook readability.",
    checkpoint: null,
    tools: ["procedural-terrains", "ez-tree", "wave-function-collapse", "mesh2motion", "yuka", "trellis-2"],
  },
  {
    step: 7,
    name: "VFX & Adaptive Audio",
    outcome: "Make every action, impact, and near-miss seen and heard inside a track-seeded adaptive soundtrack.",
    why: "Visual and sonic feedback turn rules into stakes: when music swells or sparks fly at the exact moment something goes wrong, players feel the hook without reading a tutorial.",
    thread:
      "Wires particles, cues, and adaptive music directly into Stage 04's feel timings and Stage 06's world events so every win beat and danger spike lands in sync.",
    checkpoint: null,
    tools: ["three-quarks", "pixelfx", "tone", "ace-step", "kokoro"],
  },
  {
    step: 8,
    name: "Playtest & Intro Film",
    outcome: "Run at least 3 playtest rounds fixing the worst defect each time, capture automated QA evidence, render a GPU intro video, and package cleanly.",
    why: "Complete games break in subtle ways — leaked GPU buffers, blocked audio unlock, or soft-locked restarts. Structured defect passes catch regressions before anyone else hits Play.",
    thread:
      "Verifies Stage 07's finished build back against Stage 01's original hook and win/fail brief, shipping a tested game with an intro film that communicates the hook in seconds.",
    checkpoint: "Ship Ready",
    tools: ["playwright", "tauri", "capacitor", "butler"],
  },
];

export const SKILL_CATEGORIES: readonly { id: SkillCategory; label: string }[] = [
  { id: "all", label: "All 18 Skills" },
  { id: "direction-orchestration", label: "Direction & Orchestration" },
  { id: "engines", label: "Engines & Worlds" },
  { id: "physics-ai", label: "Physics, AI & VFX" },
  { id: "characters-assets", label: "Characters & Assets" },
  { id: "audio", label: "4-Pillar Audio" },
  { id: "shipping", label: "Multiplayer & Shipping" },
];

export const STUDIO_SKILLS: readonly SkillEntry[] = [
  {
    id: "game-director",
    category: "direction-orchestration",
    tools: ["claude-code-game-studios", "threejs-game-skills", "awesome-gamedev-agent-skills", "godogen"],
    summary:
      "Entrypoint orchestrator: runs the one-round genre brief, probes hardware and licences, enforces 8-stage checkpoints, and verifies QA evidence.",
  },
  {
    id: "greybox-and-feel",
    category: "direction-orchestration",
    tools: ["claude-code-game-studios", "awesome-gamedev-agent-skills", "seeconever-game-studio"],
    summary:
      "Flat-box prototyping rules, 40-seed balance bots, the 3-round human fun check, and baseline feel numbers for jumps, recoil, and camera response.",
  },
  {
    id: "d20-orchestrator",
    category: "direction-orchestration",
    tools: ["d20-plugin", "trellis-2", "comfyui", "gltf-transform"],
    summary:
      "Composes prototype vs. UHD production handoffs and drives D20's local stdio MCP for deterministic GPU asset batches only after design approval.",
  },
  {
    id: "skill-chain-orchestrator",
    category: "direction-orchestration",
    tools: ["typesafe-jev", "d20-plugin"],
    summary:
      "Deterministic evolving skill chains and a seeded 1024-node gameplay × aesthetics × features design graph with offline fixtures and novelty steering.",
  },
  {
    id: "engine-3d-threejs",
    category: "engines",
    tools: ["three", "ez-tree", "threejs-game-skills"],
    summary:
      "Hardened Vite + TypeScript + Three.js starter scaffold, procedural trees and LODs, PBR lookdev, GPU dispose hygiene, and a 10-category visual scorecard.",
  },
  {
    id: "engine-2d-phaser",
    category: "engines",
    tools: ["phaser", "tiled", "pixelorama"],
    summary:
      "Phaser 4 scene architecture and v3→v4 migration traps, headless Tiled JSON map export, and Pixelorama pixel-art spritesheet pipelines.",
  },
  {
    id: "worlds-and-atmosphere",
    category: "engines",
    tools: ["three-geospatial", "postprocessing", "ultra-water", "weedsjs", "procedural-terrains"],
    summary:
      "Rayleigh/Mie atmospheric skies, NaN-safe HDR bloom and tone mapping, Gerstner ocean water, wind-swept grass, and fractal procedural terrain.",
  },
  {
    id: "engine-native-godot-bevy",
    category: "engines",
    tools: ["godot", "bevy", "godogen", "jolt", "unity-mcp", "unreal-mcp"],
    summary:
      "Godot 4 SceneTree & deterministic movie capture, Bevy Rust ECS offscreen builds, and loopback-guarded Unity and Unreal editor MCP workflows.",
  },
  {
    id: "procedural-levels",
    category: "engines",
    tools: ["wave-function-collapse"],
    summary:
      "Bundled constraint tile solver that rejects disconnected rooms and dead ends, plus bitmap-learned level synthesis.",
  },
  {
    id: "physics-and-destruction",
    category: "physics-ai",
    tools: ["rapier", "jolt", "threejs-game-skills"],
    summary:
      "Fixed-timestep WASM and native rigid bodies, continuous collision detection, vehicles, sensor triggers, and shattered debris.",
  },
  {
    id: "vfx-and-particles",
    category: "physics-ai",
    tools: ["three-quarks", "pixelfx", "threejs-game-skills"],
    summary:
      "Batched WebGL/WebGPU bursts, trails, shockwaves, anticipation–impact–aftermath timing, and 244 ready pixel-art effects.",
  },
  {
    id: "game-ai-yuka",
    category: "physics-ai",
    tools: ["yuka", "claude-code-game-studios"],
    summary:
      "Autonomous steering behaviours, sightline vision, memory systems, NavMesh pathfinding, and tactical finite-state machines.",
  },
  {
    id: "gesture-controls",
    category: "physics-ai",
    tools: ["mediapipe"],
    summary:
      "Privacy-hardened, self-hosted webcam hand steering and pinch controls with full keyboard fallbacks and zero external telemetry.",
  },
  {
    id: "characters-and-animation",
    category: "characters-assets",
    tools: ["mesh2motion", "three-vrm", "rigby2d", "unirig", "kimodo", "hy-motion"],
    summary:
      "170+ CC0 3D animations, VRM avatars, Rigby2D skeletal lip-sync across 9 runtimes, plus licence-gated local GPU rigging and motion models.",
  },
  {
    id: "ai-asset-pipeline",
    category: "characters-assets",
    tools: ["trellis", "trellis-2", "material-maker", "mcp-for-blender", "img2threejs"],
    summary:
      "Local GPU 3D GLB/PBR mesh synthesis, procedural node textures, headless Blender bpy scripts, live Blender MCP, and sprite grid slicing.",
  },
  {
    id: "audio-and-music",
    category: "audio",
    tools: ["tone", "ace-step", "ace-step-v1", "jsfxr", "kokoro"],
    summary:
      "4-pillar local adaptive audio: Tone.js harmonic engines & phrase loopers, local AI stems, zero-dep arcade SFX, and 24 kHz voice acting.",
  },
  {
    id: "multiplayer-colyseus",
    category: "shipping",
    tools: ["colyseus", "claude-code-game-studios"],
    summary:
      "Authoritative WebSocket rooms, strict Zod input validation, rate limiting, and fail-closed auth and monitor hardening.",
  },
  {
    id: "package-and-ship",
    category: "shipping",
    tools: ["playwright", "genex-desktop", "tauri", "capacitor", "butler"],
    summary:
      "Playwright canvas QA inspector, 3+ round playtests, GPU intro-film mastering, strict-CSP desktop/mobile builds, and dry-run publishing.",
  },
];

export const LOCAL_GPU_TOOLS: readonly ToolId[] = [
  "comfyui",
  "z-image-turbo",
  "flux2-klein",
  "trellis-2",
  "hunyuan3d-21",
  "skintokens",
  "kimodo",
  "qwen3-tts",
  "stable-audio-3",
  "gltf-transform",
];

export const STUDIO_RULES: readonly StudioRule[] = [
  {
    number: "01",
    title: "Novel Variants Over Clones",
    summary: "Genre labels are scaffolding, never a licence to churn out a stock reskin.",
    detail:
      "D20 steers every brief toward a novel variant (keep one verb, invert two staples) or a complete mechanical break before art work starts.",
  },
  {
    number: "02",
    title: "GPU-Rendered Intro Videos",
    summary: "Every shipped game opens with an engaging 1080p60 intro film rendered on real GPU hardware.",
    detail:
      "Captured with real mixed audio — never a silent software clip — with a crisp poster fallback ready to preview inline.",
  },
  {
    number: "03",
    title: "Adaptive Soundtracks Everywhere",
    summary: "Both gameplay and intro films respond dynamically to speed, tension, state, and beats.",
    detail:
      "Built on the 4-pillar local stack: Tone.js real-time layering, ACE-Step 1.5 stems, zero-dep jsfxr arcade SFX, and Kokoro-82M voice + lip-sync.",
  },
  {
    number: "04",
    title: "Musical Gameplay & Track MusicSeed",
    summary: "Engines, shots, drifts, and impacts harmonize with each level's deterministic MusicSeed.",
    detail:
      "Multi-layered bass synth engines lock to the active chord while ActionPhraseLooper turns player actions into a live ostinato that charges an Ultra-Bass Drop.",
  },
  {
    number: "05",
    title: "Shared Monorepo Packages",
    summary: "Reusable subsystems graduate out of single games into typed workspace libraries.",
    detail:
      "Seeded math in @demos/core, adaptive music in @demos/audio, procedural fractals in @demos/fractal, and architecture guards in @demos/testkit.",
  },
];

export const SECURITY_HOOKS: readonly SecurityHookEntry[] = [
  {
    event: "SessionStart",
    title: "Workspace Engine Detection",
    detail:
      "Pure Node.js read-only probe detects Three.js, Phaser, Godot, Unity, Bevy, Colyseus, Tauri, Capacitor, and active game briefs with zero network calls.",
  },
  {
    event: "PreToolUse",
    title: "Command & Secret Guard",
    detail:
      "Inspects compound shell pipelines per command; blocks reading .env/keys/tokens, 0.0.0.0 Vite or AI Gradio exposure, and unconfirmed live publish commands.",
  },
  {
    event: "PostToolUse",
    title: "Dependency & Config Audit",
    detail:
      "Flags vulnerable Vite/Capacitor versions, loose Tauri CSPs, unsafe Godot deserialization, and incompatible Three.js + postprocessing pairings right after edits.",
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
    label: "Agent Plugins CLI (Plugin + Hooks + 18 Skills)",
    clients: "Cursor, Claude Code, VS Code, GitHub Copilot, Grok, Codex",
    command: "pnpm dlx plugins add ./D20 --target cursor",
  },
  {
    label: "Agent Skills CLI (All 18 Skills)",
    clients: "Codex, Gemini CLI, Windsurf, OpenCode, Cline, Roo Code & more",
    command: "pnpm dlx skills add ./D20",
  },
  {
    label: "Hardware & Library Compatibility Probe",
    clients: "Run locally before picking 2–4 libraries",
    command:
      "node skills/game-director/scripts/probe_hardware.mjs && node skills/game-director/scripts/check_stack.mjs rapier three-quarks tone --commercial",
  },
];
