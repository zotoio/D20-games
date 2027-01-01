export type ToolKind =
  | "Engine"
  | "Library"
  | "AI Model"
  | "Authoring Tool"
  | "Workflow"
  | "Packaging"
  | "Orchestration";

export interface ToolInfo {
  id: string;
  name: string;
  kind: ToolKind;
  skill: string;
  license: string;
  hardware: string;
  description: string;
  howUsed: string;
  note?: string;
  url: string;
  urlLabel: string;
  secondaryUrl?: string;
  secondaryUrlLabel?: string;
}

/**
 * Verified catalog of open-source and free tools unified by zotoio/D20 v1.1.0.
 * Descriptions, D20 usage notes, licences, and hardware requirements are grounded in
 * zotoio/D20's library-catalog.json, THIRD_PARTY_NOTICES.md, and upstream-pins.json.
 */
export const TOOL_CATALOG = {
  // --- Workflows & Direction ---
  "claude-code-game-studios": {
    id: "claude-code-game-studios",
    name: "Claude-Code-Game-Studios",
    kind: "Workflow",
    skill: "game-director",
    license: "MIT",
    hardware: "No GPU · Free",
    description:
      "Open-source collection of game studio roles, genre defaults, and milestone workflow concepts for AI-assisted game development.",
    howUsed:
      "D20 distills its studio roles, genre brief templates, and stage gates directly into game-director and greybox-and-feel without any Claude-only lock-in or external hooks.",
    url: "https://github.com/Donchitos/Claude-Code-Game-Studios",
    urlLabel: "GitHub Repository",
  },
  "threejs-game-skills": {
    id: "threejs-game-skills",
    name: "threejs-game-skills",
    kind: "Workflow",
    skill: "engine-3d-threejs",
    license: "MIT",
    hardware: "No GPU · Free",
    description:
      "Structured Three.js production patterns, 10-category visual scorecard, evidence manifests, and browser canvas inspection workflows.",
    howUsed:
      "D20 adapts its director routing, visual quality scorecard, and automated canvas evidence checks across game-director, engine-3d-threejs, and package-and-ship.",
    url: "https://github.com/majidmanzarpour/threejs-game-skills",
    urlLabel: "GitHub Repository",
  },
  "awesome-gamedev-agent-skills": {
    id: "awesome-gamedev-agent-skills",
    name: "awesome-gamedev-agent-skills",
    kind: "Workflow",
    skill: "game-director",
    license: "Apache-2.0",
    hardware: "No GPU · Free",
    description:
      "Community catalog of 82 reference skills spanning 12 game engines, game-dev disciplines, and genre playtest patterns.",
    howUsed:
      "D20 draws on its engine and genre discipline patterns as optional reference material while keeping game-director as the single studio orchestrator.",
    url: "https://github.com/gamedev-skills/awesome-gamedev-agent-skills",
    urlLabel: "GitHub Repository",
  },
  "seeconever-game-studio": {
    id: "seeconever-game-studio",
    name: "seeconever/game-studio",
    kind: "Workflow",
    skill: "greybox-and-feel",
    license: "MIT",
    hardware: "No GPU · Free",
    description:
      "Curated game-making workflow introducing fun-before-polish staging, grey-box prototyping rules, feel baselines, and lean library budgets.",
    howUsed:
      "Inspires D20's eight-stage playbook, the 3-round human fun check before art spend, baseline jump/hit feel numbers, and the rule of picking only 2–4 libraries per game.",
    url: "https://github.com/seeconever/game-studio",
    urlLabel: "GitHub Repository",
  },
  godogen: {
    id: "godogen",
    name: "godogen",
    kind: "Workflow",
    skill: "engine-native-godot-bevy",
    license: "MIT",
    hardware: "No GPU · Free",
    description:
      "Multi-engine generation patterns, deterministic frame-capture workflows, silent-failure checklists, and asset pipeline utilities.",
    howUsed:
      "Informs D20's Godot 4 and Bevy capture pipelines, hardened sprite/loop helper scripts, and silent-failure checks across native and browser games.",
    url: "https://github.com/htdt/godogen",
    urlLabel: "GitHub Repository",
  },

  // --- Orchestration ---
  "d20-plugin": {
    id: "d20-plugin",
    name: "D20 MCP & Handoff",
    kind: "Orchestration",
    skill: "d20-orchestrator",
    license: "MIT",
    hardware: "Local stdio · Free",
    description:
      "Open Game Studio's built-in production handoff contract and local stdio MCP server built on the vendor-neutral Agent Plugins v1.1.0 spec.",
    howUsed:
      "Separates fast AI prototyping from deterministic GPU asset batches: agents design and prove vertical slices first, then trigger serialised local GPU jobs only after your approval.",
    url: "https://agent-plugins.org/specification",
    urlLabel: "Agent Plugins Spec",
    secondaryUrl: "https://github.com/zotoio/D20",
    secondaryUrlLabel: "zotoio/D20 Repo",
  },
  "typesafe-jev": {
    id: "typesafe-jev",
    name: "TypeSafe Jev",
    kind: "Orchestration",
    skill: "skill-chain-orchestrator",
    license: "API / Offline Fixtures",
    hardware: "Offline fixtures or API",
    description:
      "System One decision engine supporting Noul, Choice, Score, and Box (+ image) primitives with calibrated confidence gates.",
    howUsed:
      "Powers D20's skill-chain-orchestrator for bulk stage-gate and 1024-node design-graph routing (offline fixtures by default), keeping expensive frontier LLMs focused on creative design and human review.",
    note: "Runs in offline fixture mode by default with zero API cost; live mode requires explicit env-var credentials and spend confirmation.",
    url: "https://docs.typesafe.ai/",
    urlLabel: "Official Docs",
  },
  "zoto-spec-system": {
    id: "zoto-spec-system",
    name: "Zoto Spec System",
    kind: "Workflow",
    skill: "game-director",
    license: "Open Source · Cursor Plugin",
    hardware: "No GPU · Free",
    description:
      "A Cursor plugin that replaces ad-hoc prompting on complex builds with a three-phase Create, Judge, Execute workflow backed by durable markdown specs, dependency graphs, and independent adversarial verification.",
    howUsed:
      "Optional deeper planning layer when a 1–2 paragraph one-shot prompt isn't enough: use /z-spec-create as an AI interview to clarify requirements and split work into phased subtasks, /z-spec-judge to score the plan across 6 quality dimensions, and /z-spec-execute to verify each deliverable with a fresh agent.",
    url: "https://zotoio.github.io/zoto-agents/spec-system/index.html",
    urlLabel: "Spec System Overview",
  },

  // --- 3D, 2D & Native Engines ---
  three: {
    id: "three",
    name: "Three.js",
    kind: "Engine",
    skill: "engine-3d-threejs",
    license: "MIT",
    hardware: "Browser GPU · Free",
    description:
      "The standard open-source JavaScript 3D library for WebGL and WebGPU rendering directly in the browser.",
    howUsed:
      "D20's default engine for shareable 3D browser games (including Isle of Aegis, Helios Drift, and Prism Overdrive), scaffolded with hardened Vite + TypeScript and strict GPU dispose() checks.",
    url: "https://github.com/mrdoob/three.js",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://threejs.org/",
    secondaryUrlLabel: "Official Site",
  },
  "ez-tree": {
    id: "ez-tree",
    name: "EZ-Tree",
    kind: "Library",
    skill: "engine-3d-threejs",
    license: "MIT",
    hardware: "Browser GPU · Free",
    description:
      "Lightweight procedural 3D tree and foliage generator for Three.js with bark, branch, and leaf presets.",
    howUsed:
      "Generates lush forests and biome flora in Three.js worlds from small JSON parameters instead of heavy multi-megabyte 3D tree downloads.",
    url: "https://github.com/dgreenheck/ez-tree",
    urlLabel: "GitHub Repository",
  },
  "treegen-studio": {
    id: "treegen-studio",
    name: "TreeGen Studio",
    kind: "Authoring Tool",
    skill: "treegen-studio",
    license: "MIT",
    hardware: "Browser GPU · Free",
    description:
      "Browser studio for recipe-based trees, shrubs, rocks and terrain dressing, with a 2,277-model library and GLB, FBX, OBJ and USDZ export with LODs, wind and collision.",
    howUsed:
      "D20 pins TreeGen Studio 2.33.1 to author named foliage and rock kits, then bakes game and mobile GLB LODs for Three.js asset manifests with Draco and KTX2 compression. Small runtime forests still use EZ-Tree.",
    url: "https://github.com/SamG-Coder/ProcThreeTree",
    urlLabel: "GitHub Repository",
  },
  phaser: {
    id: "phaser",
    name: "Phaser 4",
    kind: "Engine",
    skill: "engine-2d-phaser",
    license: "MIT",
    hardware: "Browser · Free",
    description:
      "Fast, battle-tested open-source HTML5 2D game framework supporting WebGL and Canvas across desktop and mobile browsers.",
    howUsed:
      "D20's go-to engine for 2D browser and mobile games, paired with Phaser 4 migration guardrails, scene lifecycles, Tiled tilemaps, and Pixelorama sprite sheets.",
    url: "https://github.com/phaserjs/phaser",
    urlLabel: "GitHub Repository",
  },
  tiled: {
    id: "tiled",
    name: "Tiled",
    kind: "Authoring Tool",
    skill: "engine-2d-phaser",
    license: "GPL-2.0+ (libtiled BSD-2)",
    hardware: "Desktop · Free",
    description:
      "Flexible open-source 2D tile map and level editor supporting orthogonal, isometric, and hexagonal grids with JSON export.",
    howUsed:
      "Used by engine-2d-phaser to author hand-crafted 2D levels and export headless JSON maps cleanly into Phaser 4 or Godot.",
    note: "Maps you author are completely yours; libtiled is BSD-2-Clause.",
    url: "https://github.com/mapeditor/tiled",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://www.mapeditor.org/",
    secondaryUrlLabel: "Official Site",
  },
  pixelorama: {
    id: "pixelorama",
    name: "Pixelorama",
    kind: "Authoring Tool",
    skill: "engine-2d-phaser",
    license: "MIT",
    hardware: "Desktop · Free",
    description:
      "Free, open-source 2D pixel-art sprite editor and frame-by-frame animation studio built with Godot.",
    howUsed:
      "Paired with engine-2d-phaser for drawing crisp pixel-art sprites and running headless CLI spritesheet exports into game asset folders.",
    url: "https://github.com/Orama-Interactive/Pixelorama",
    urlLabel: "GitHub Repository",
  },
  godot: {
    id: "godot",
    name: "Godot 4",
    kind: "Engine",
    skill: "engine-native-godot-bevy",
    license: "MIT",
    hardware: "Desktop · Free",
    description:
      "Cross-platform open-source 2D and 3D native game engine with GDScript, C#/.NET, built-in Jolt 3D physics, and deterministic movie export.",
    howUsed:
      "D20's recommended native desktop engine for games that outgrow the browser or need deterministic SceneTree movie capture, backed by strict deserialization safety checks.",
    url: "https://github.com/godotengine/godot",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://godotengine.org/",
    secondaryUrlLabel: "Official Site",
  },
  bevy: {
    id: "bevy",
    name: "Bevy",
    kind: "Engine",
    skill: "engine-native-godot-bevy",
    license: "MIT OR Apache-2.0",
    hardware: "Desktop (Rust) · Free",
    description:
      "Data-driven open-source 2D and 3D game engine written in Rust around a modular Entity Component System (ECS).",
    howUsed:
      "Covered in engine-native-godot-bevy for high-throughput native Rust simulations, headless offscreen builds, and automated frame capture.",
    url: "https://github.com/bevyengine/bevy",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://bevy.org/",
    secondaryUrlLabel: "Official Site",
  },
  "unity-mcp": {
    id: "unity-mcp",
    name: "Unity MCP",
    kind: "Authoring Tool",
    skill: "engine-native-godot-bevy",
    license: "MIT",
    hardware: "Local Editor · Free",
    description:
      "Model Context Protocol bridge allowing AI coding agents to inspect and automate scenes, prefabs, materials, C# scripts, and Test Runner inside Unity Editor.",
    howUsed:
      "Loaded only when you work in Unity; D20's PreToolUse hook enforces loopback/stdio transport, disables opt-out telemetry, and requires your confirmation before touching open scenes.",
    url: "https://github.com/CoplayDev/unity-mcp",
    urlLabel: "GitHub Repository",
  },
  "unreal-mcp": {
    id: "unreal-mcp",
    name: "Unreal EngineWire MCP",
    kind: "Authoring Tool",
    skill: "engine-native-godot-bevy",
    license: "MIT",
    hardware: "Local Editor · Free",
    description:
      "MCP server bridge for automating Unreal Engine 5 levels, Blueprints, lighting, and Sequencer shots over a local loopback server.",
    howUsed:
      "Provides guarded Unreal Engine 5 automation in engine-native-godot-bevy with remote tunnels disabled by default and strict credential/token protection.",
    url: "https://github.com/ChiR24/Unreal_mcp",
    urlLabel: "GitHub Repository",
  },

  // --- Worlds, Atmosphere & Procedural Levels ---
  "three-geospatial": {
    id: "three-geospatial",
    name: "three-geospatial",
    kind: "Library",
    skill: "worlds-and-atmosphere",
    license: "MIT",
    hardware: "Browser GPU · Free",
    description:
      "Physically based Rayleigh/Mie atmospheric scattering, aerial perspective haze, time-of-day skies, and volumetric clouds for Three.js.",
    howUsed:
      "Used in Stage 5 (Lighting & Mood) to drop a physically convincing sun, sky, and atmospheric haze over grey-box worlds before any hero art is built.",
    url: "https://github.com/takram-design-engineering/three-geospatial",
    urlLabel: "GitHub Repository",
  },
  postprocessing: {
    id: "postprocessing",
    name: "postprocessing",
    kind: "Library",
    skill: "worlds-and-atmosphere",
    license: "Zlib",
    hardware: "Browser GPU · Free",
    description:
      "High-performance Three.js post-processing pipeline combining bloom, SMAA anti-aliasing, tone mapping, and colour grading into merged shader passes.",
    howUsed:
      "Delivers NaN-safe HDR bloom and optical impact in Three.js games; D20's PostToolUse hook automatically verifies compatible Three.js version pairings.",
    url: "https://github.com/pmndrs/postprocessing",
    urlLabel: "GitHub Repository",
  },
  "ultra-water": {
    id: "ultra-water",
    name: "Ultra-Water",
    kind: "Library",
    skill: "worlds-and-atmosphere",
    license: "MIT",
    hardware: "Browser GPU · Free",
    description:
      "Real-time Gerstner wave ocean, foam, refraction, and underwater shader toolkit for Three.js.",
    howUsed:
      "Pulled in by worlds-and-atmosphere whenever a game is actually about water — sailing, swimming, coastal surf, or shimmering liquid tracks.",
    url: "https://github.com/IanCadle/Ultra-Water",
    urlLabel: "GitHub Repository",
  },
  weedsjs: {
    id: "weedsjs",
    name: "WeedsJS",
    kind: "Library",
    skill: "worlds-and-atmosphere",
    license: "MIT",
    hardware: "Browser GPU · Free",
    description:
      "GPU-instanced wind-swept grass, crops, and reactive foliage renderer for Three.js scenes.",
    howUsed:
      "Populates meadows and overgrown biomes in Stage 6; D20 pins it to a verified commit (never by unverified npm name) to prevent package-name hijacking.",
    url: "https://github.com/maxliebscher/WeedsJS",
    urlLabel: "GitHub Repository",
  },
  "procedural-terrains": {
    id: "procedural-terrains",
    name: "ProceduralTerrains",
    kind: "Library",
    skill: "worlds-and-atmosphere",
    license: "MIT",
    hardware: "Browser GPU · Free",
    description:
      "Fractal heightmap terrain and small-planet mesh generator for Three.js worlds.",
    howUsed:
      "Builds large or endless procedural landscapes in Stage 6 without hand-sculpting massive terrain meshes.",
    url: "https://github.com/ZyFou/ProceduralTerrains",
    urlLabel: "GitHub Repository",
  },
  "wave-function-collapse": {
    id: "wave-function-collapse",
    name: "WaveFunctionCollapse",
    kind: "Authoring Tool",
    skill: "procedural-levels",
    license: "MIT (code)",
    hardware: "No GPU · Free",
    description:
      "Constraint-based procedural generator that synthesizes coherent tilemaps and textures from adjacency rules or small example bitmaps.",
    howUsed:
      "Paired with D20's bundled reachability-checked tile solver in procedural-levels to generate random dungeons, arenas, and road grids that never trap the player.",
    note: "Code is MIT; draw your own sample bitmaps rather than reusing third-party example images.",
    url: "https://github.com/mxgmn/WaveFunctionCollapse",
    urlLabel: "GitHub Repository",
  },

  // --- Physics, VFX, AI & Gesture Controls ---
  rapier: {
    id: "rapier",
    name: "Rapier 2D/3D",
    kind: "Library",
    skill: "physics-and-destruction",
    license: "Apache-2.0",
    hardware: "Browser WASM / Native · Free",
    description:
      "Fast, deterministic 2D and 3D physics engine written in Rust with official WebAssembly builds for browser games.",
    howUsed:
      "D20's default physics engine for browser rigid bodies, vehicles, continuous collision detection (CCD), triggers, and destructible debris on a fixed 1/60 s timestep.",
    url: "https://github.com/dimforge/rapier",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://rapier.rs/",
    secondaryUrlLabel: "Official Site",
  },
  jolt: {
    id: "jolt",
    name: "Jolt Physics",
    kind: "Library",
    skill: "physics-and-destruction",
    license: "MIT",
    hardware: "WASM / Native C++ · Free",
    description:
      "Multi-core friendly AAA-grade 3D rigid body and vehicle physics engine used natively inside Godot 4 and available via WASM.",
    howUsed:
      "Recommended by physics-and-destruction for large body counts, heavy destruction, or native Godot 4 projects needing rock-solid collision stability.",
    url: "https://github.com/jrouwe/JoltPhysics",
    urlLabel: "GitHub Repository",
  },
  "three-quarks": {
    id: "three-quarks",
    name: "three.quarks",
    kind: "Library",
    skill: "vfx-and-particles",
    license: "MIT",
    hardware: "Browser GPU · Free",
    description:
      "High-throughput batched particle and VFX system for Three.js supporting both WebGL and WebGPU renderers.",
    howUsed:
      "Drives Stage 7 fire, smoke, thruster trails, shockwaves, and hit bursts with anticipation–impact–aftermath choreography and minimal draw calls.",
    url: "https://github.com/Alchemist0823/three.quarks",
    urlLabel: "GitHub Repository",
  },
  pixelfx: {
    id: "pixelfx",
    name: "pixelfx",
    kind: "Library",
    skill: "vfx-and-particles",
    license: "MIT",
    hardware: "No GPU · Free",
    description:
      "Library of 244 ready-made pixel-art hit sparks, explosions, status effects, and pickups usable live or baked into sprite sheets.",
    howUsed:
      "Gives 2D and retro games instant visual impact in Stage 7; installed from D20's pinned commit (excluding its non-OSS sample font).",
    url: "https://github.com/patch-gg/pixelfx",
    urlLabel: "GitHub Repository",
  },
  yuka: {
    id: "yuka",
    name: "Yuka",
    kind: "Library",
    skill: "game-ai-yuka",
    license: "MIT",
    hardware: "Browser / Node · Free",
    description:
      "Zero-dependency JavaScript game AI library with steering behaviours, sightline vision, memory systems, NavMesh pathfinding, and finite-state machines.",
    howUsed:
      "Powers autonomous enemies, patrol squads, and racing rivals (like Prism Overdrive's six-craft pack) so opponents feel alive without brittle hand-coded scripts.",
    url: "https://github.com/Mugen87/yuka",
    urlLabel: "GitHub Repository",
  },
  mediapipe: {
    id: "mediapipe",
    name: "MediaPipe Tasks Vision",
    kind: "Library",
    skill: "gesture-controls",
    license: "Apache-2.0",
    hardware: "Webcam + Browser · Free",
    description:
      "Google's on-device machine-learning vision SDK for real-time hand, pose, and face landmark tracking right in the browser.",
    howUsed:
      "Adds optional webcam hand steering and pinch gestures (as in Prism Overdrive) using self-hosted model weights, strict privacy CSPs, and full keyboard fallbacks.",
    url: "https://github.com/google-ai-edge/mediapipe",
    urlLabel: "GitHub Repository",
  },

  // --- Characters & Animation ---
  mesh2motion: {
    id: "mesh2motion",
    name: "Mesh2Motion",
    kind: "Authoring Tool",
    skill: "characters-and-animation",
    license: "MIT (Code) / CC0 (Assets)",
    hardware: "Browser · Free",
    description:
      "Open-source browser-based 3D rigging and animation tool shipping with 170+ CC0 public-domain animations for humanoids and creatures.",
    howUsed:
      "D20's first-choice, zero-GPU rigging path: drop a T-pose GLB in, fit a skeleton preset, pick CC0 idle/run/attack clips, and export a single game-ready GLB.",
    url: "https://github.com/Mesh2Motion/mesh2motion-app",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://mesh2motion.org/",
    secondaryUrlLabel: "Official App",
  },
  "three-vrm": {
    id: "three-vrm",
    name: "three-vrm",
    kind: "Library",
    skill: "characters-and-animation",
    license: "MIT",
    hardware: "Browser GPU · Free",
    description:
      "Three.js loader and runtime for VRM 0.x/1.0 humanoid avatars with spring-bone hair/cloth physics, blendshape expressions, and eye look-at.",
    howUsed:
      "Loads stylized 3D avatars and drives real-time facial expressions and Kokoro voice lip-sync visemes in characters-and-animation.",
    url: "https://github.com/pixiv/three-vrm",
    urlLabel: "GitHub Repository",
  },
  rigby2d: {
    id: "rigby2d",
    name: "Rigby2D",
    kind: "Authoring Tool",
    skill: "characters-and-animation",
    license: "MIT OR Apache-2.0",
    hardware: "Desktop · Free",
    description:
      "2D skeletal animation editor, mesh deformation and IK system, audio viseme lip-sync pipeline, and 9 native game runtimes (Phaser 4, Godot, Unity, Rust, and more).",
    howUsed:
      "Rigs 2D heroes and NPCs and converts Kokoro-82M voice WAVs into frame-accurate 2D mouth visemes via a sandboxed `--root`-confined MCP server.",
    note: "Code and runtimes are MIT/Apache-2.0; never ship its bundled non-commercial demo characters.",
    url: "https://github.com/jaisurya-dev-art/rigby2d",
    urlLabel: "GitHub Repository",
  },
  unirig: {
    id: "unirig",
    name: "UniRig",
    kind: "AI Model",
    skill: "characters-and-animation",
    license: "MIT (+ GPL-3.0 sub-module)",
    hardware: "NVIDIA 8 GB · Local",
    description:
      "AI auto-rigging model that predicts skeletons and skinning weights for non-standard 3D creatures and arbitrary meshes.",
    howUsed:
      "Optional local GPU fallback when a weird monster doesn't match Mesh2Motion's standard skeletons; run strictly as an isolated authoring tool.",
    note: "Includes GPL-3.0 model code — use only as a separate offline authoring tool, never copied into game code.",
    url: "https://github.com/VAST-AI-Research/UniRig",
    urlLabel: "GitHub Repository",
  },
  kimodo: {
    id: "kimodo",
    name: "Kimodo",
    kind: "AI Model",
    skill: "characters-and-animation",
    license: "Apache-2.0 / NVIDIA Open Model",
    hardware: "NVIDIA 3–17 GB · Local",
    description:
      "NVIDIA Research text-to-motion diffusion model generating custom 3D humanoid animations from natural-language prompts.",
    howUsed:
      "Synthesizes bespoke character animations locally when Mesh2Motion's 170+ CC0 clips don't cover a unique move; D20 checks licence terms and loopback binding first.",
    note: "Weights carry NVIDIA's Open Model License (SMPLX-RP-v1 is research-only); review weight terms before commercial use.",
    url: "https://github.com/nv-tlabs/kimodo",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1.2",
    secondaryUrlLabel: "Hugging Face Model",
  },
  "hy-motion": {
    id: "hy-motion",
    name: "HY-Motion-1.0",
    kind: "AI Model",
    skill: "characters-and-animation",
    license: "Tencent Community License",
    hardware: "NVIDIA 24–26 GB · Local",
    description:
      "Large-scale local text-to-3D humanoid motion synthesis model producing detailed SMPL-H/FBX motion clips.",
    howUsed:
      "Opt-in high-VRAM motion generator gated tightly behind D20's licence check script (`check_stack.mjs`) so territorial restrictions are never overlooked.",
    note: "Strict licence gate: Tencent's Community License excludes EU, UK, and South Korea for both model and Outputs, with a 1M MAU commercial cap.",
    url: "https://github.com/Tencent-Hunyuan/HY-Motion-1.0",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://huggingface.co/tencent/HY-Motion-1.0",
    secondaryUrlLabel: "Hugging Face Model",
  },

  // --- AI & Procedural 3D/Texture Assets ---
  trellis: {
    id: "trellis",
    name: "TRELLIS",
    kind: "AI Model",
    skill: "ai-asset-pipeline",
    license: "MIT (+ NC CUDA deps)",
    hardware: "NVIDIA 16 GB · Local",
    description:
      "Microsoft's local image-to-3D and text-to-3D generator outputting textured GLB meshes and 3D Gaussians.",
    howUsed:
      "Generates 3D props and creatures locally on 16 GB+ NVIDIA Linux GPUs once a game clears the Stage 3 fun check.",
    note: "Core weights are MIT, but CUDA helper extensions (nvdiffrast, FlexiCubes) carry non-commercial research terms.",
    url: "https://github.com/microsoft/TRELLIS",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://huggingface.co/microsoft/TRELLIS-image-large",
    secondaryUrlLabel: "Hugging Face Model",
  },
  "trellis-2": {
    id: "trellis-2",
    name: "TRELLIS.2",
    kind: "AI Model",
    skill: "ai-asset-pipeline",
    license: "MIT (+ NC CUDA deps)",
    hardware: "NVIDIA 24 GB · Local",
    description:
      "Microsoft's 4B-parameter O-Voxel image-to-3D generator producing rich PBR-textured GLB meshes locally.",
    howUsed:
      "Default local GPU image-to-3D stage in D20's deterministic asset batch pipeline on 24 GB hosts (e.g. RTX 4090), decimated and re-pivoted via Blender + glTF-Transform.",
    note: "Core weights are MIT, but nvdiffrast/nvdiffrec carry NVIDIA non-commercial terms and DINOv3 requires accepting Meta's gated HF licence.",
    url: "https://github.com/microsoft/TRELLIS.2",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://huggingface.co/microsoft/TRELLIS.2-4B",
    secondaryUrlLabel: "Hugging Face Model",
  },
  "material-maker": {
    id: "material-maker",
    name: "Material Maker",
    kind: "Authoring Tool",
    skill: "ai-asset-pipeline",
    license: "MIT",
    hardware: "Desktop · Free",
    description:
      "Open-source node-based procedural PBR texture authoring and 3D painting studio with headless CLI export.",
    howUsed:
      "Exports seamless albedo, normal, roughness, metallic, and AO maps from lightweight `.ptex` graphs without paying for stock texture packs.",
    url: "https://github.com/RodZill4/material-maker",
    urlLabel: "GitHub Repository",
  },
  "mcp-for-blender": {
    id: "mcp-for-blender",
    name: "Blender MCP",
    kind: "Authoring Tool",
    skill: "ai-asset-pipeline",
    license: "GPL-3.0+ (<=2.3.4 MIT)",
    hardware: "Local Blender · Free",
    description:
      "Model Context Protocol bridge connecting AI agents directly to a running Blender instance for modeling, lighting, and GLB export.",
    howUsed:
      "Used in ai-asset-pipeline when interactive Blender modeling beats headless `bpy` scripts; D20 always asks for approval and saved work before connecting.",
    note: "The GPL-3.0+ licence covers the bridge tool itself, not the 3D models you export with it.",
    url: "https://github.com/ahujasid/mcp-for-blender",
    urlLabel: "GitHub Repository",
  },
  img2threejs: {
    id: "img2threejs",
    name: "img2threejs",
    kind: "Authoring Tool",
    skill: "ai-asset-pipeline",
    license: "Apache-2.0",
    hardware: "Linux / macOS · Free",
    description:
      "Open-source agent workflow that translates a reference image directly into clean, editable procedural Three.js geometry code.",
    howUsed:
      "Rebuilds reference props as tiny procedural Three.js meshes when you want zero-download assets that stay easy for an AI agent to tweak in code.",
    url: "https://github.com/img2threejs/img2threejs",
    urlLabel: "GitHub Repository",
  },

  // --- 4-Pillar Local Audio Stack ---
  tone: {
    id: "tone",
    name: "Tone.js",
    kind: "Library",
    skill: "audio-and-music",
    license: "MIT",
    hardware: "Browser Web Audio · Free",
    description:
      "Web Audio framework for real-time synthesizers, sample-accurate musical scheduling, interactive stem mixing, and FFT visual reactivity.",
    howUsed:
      "Pillar 1 of D20's audio stack: drives chord-locked bass synth engines, real-time adaptive music layers, and the ActionPhraseLooper that turns player actions into live music.",
    url: "https://github.com/Tonejs/Tone.js",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://tonejs.github.io/",
    secondaryUrlLabel: "Official Site",
  },
  "ace-step": {
    id: "ace-step",
    name: "ACE-Step 1.5",
    kind: "AI Model",
    skill: "audio-and-music",
    license: "MIT (Code & Weights)",
    hardware: "Local GPU rec. · Free",
    description:
      "Fast, open-source MIT-licensed local AI music generation model capable of full instrumentals, boss themes, and BPM/key-matched stems.",
    howUsed:
      "Pillar 2 of D20's audio stack: runs on loopback (`127.0.0.1:8001`) to compose adaptive explore/action/climax stems cut into seamless loops with D20's `loop_audio.py`.",
    url: "https://github.com/ACE-Step/ACE-Step-1.5",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://huggingface.co/ACE-Step/Ace-Step1.5",
    secondaryUrlLabel: "Hugging Face Model",
  },
  "ace-step-v1": {
    id: "ace-step-v1",
    name: "ACE-Step v1",
    kind: "AI Model",
    skill: "audio-and-music",
    license: "Apache-2.0",
    hardware: "Local GPU rec. · Free",
    description:
      "First-generation Apache-2.0 open-source music foundation model for local audio synthesis.",
    howUsed:
      "Cataloged in audio-and-music for existing v1 checkpoints while recommending ACE-Step 1.5 (MIT) for all new games; D20's hooks block v1's unsafe default web API scripts.",
    url: "https://github.com/ACE-Music/ACE-Step",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://huggingface.co/ACE-Step/ACE-Step-v1-3.5B",
    secondaryUrlLabel: "Hugging Face Model",
  },
  jsfxr: {
    id: "jsfxr",
    name: "jsfxr",
    kind: "Library",
    skill: "audio-and-music",
    license: "Unlicense (Public Domain)",
    hardware: "No GPU · Free",
    description:
      "Zero-dependency public-domain procedural arcade and retro SFX synthesizer generating lasers, jumps, coins, hits, and explosions from tiny JSON recipes.",
    howUsed:
      "Pillar 3 of D20's audio stack: delivers instant Stage 4 game-feel SFX with zero asset wait, pitch-jittered live in Web Audio or baked offline to `.wav` for native engines.",
    url: "https://github.com/chr15m/jsfxr",
    urlLabel: "GitHub Repository",
  },
  kokoro: {
    id: "kokoro",
    name: "Kokoro-82M",
    kind: "AI Model",
    skill: "audio-and-music",
    license: "Apache-2.0 (Code & Weights)",
    hardware: "CPU or GPU · Free",
    description:
      "Compact 82M-parameter open-source text-to-speech model supporting 54 voices across 8 languages at crisp 24 kHz audio.",
    howUsed:
      "Pillar 4 of D20's audio stack: generates local NPC barks, dialogue, and intro-trailer narration at zero API cost and hands WAVs straight into Rigby2D and three-vrm lip-sync.",
    url: "https://huggingface.co/hexgrad/Kokoro-82M",
    urlLabel: "Hugging Face Model",
    secondaryUrl: "https://github.com/hexgrad/kokoro",
    secondaryUrlLabel: "GitHub Repository",
  },

  // --- Multiplayer, QA & Shipping ---
  colyseus: {
    id: "colyseus",
    name: "Colyseus",
    kind: "Library",
    skill: "multiplayer-colyseus",
    license: "MIT",
    hardware: "Node.js · Free",
    description:
      "Authoritative open-source Node.js multiplayer game server with delta-compressed state sync rooms and TypeScript SDKs.",
    howUsed:
      "Added only after the single-player loop is proven fun; D20's multiplayer-colyseus skill enforces Zod input validation, rate limits, and fail-closed auth secrets.",
    url: "https://github.com/colyseus/colyseus",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://colyseus.io/",
    secondaryUrlLabel: "Official Site",
  },
  playwright: {
    id: "playwright",
    name: "Playwright",
    kind: "Packaging",
    skill: "package-and-ship",
    license: "Apache-2.0",
    hardware: "Browser Automation · Free",
    description:
      "Cross-browser automation framework used for headless rendering, scripted gameplay tests, visual evidence capture, and memory-leak verification.",
    howUsed:
      "Drives D20's `inspect_canvas.mjs` and `playtest_rounds.mjs` scripts so agents verify live canvas frames, FPS, console errors, and multi-round playtests before claiming done.",
    url: "https://github.com/microsoft/playwright",
    urlLabel: "GitHub Repository",
  },
  "genex-desktop": {
    id: "genex-desktop",
    name: "Genex Desktop",
    kind: "Authoring Tool",
    skill: "package-and-ship",
    license: "MIT",
    hardware: "Desktop · Free",
    description:
      "Open-source Electron AI-native multi-engine game studio coordinating agents across Three.js, Godot, Unity, Unreal, and Blender with a built-in playtest loop.",
    howUsed:
      "Optional desktop companion referenced in package-and-ship when teams prefer a visual multi-engine workbench alongside D20's CLI workflow.",
    url: "https://github.com/genex-games/genex-desktop",
    urlLabel: "GitHub Repository",
  },
  tauri: {
    id: "tauri",
    name: "Tauri 2",
    kind: "Packaging",
    skill: "package-and-ship",
    license: "Apache-2.0 OR MIT",
    hardware: "Desktop Build · Free",
    description:
      "Lightweight Rust-backed framework that wraps browser games into small, fast native Windows, macOS, and Linux executables.",
    howUsed:
      "Packages finished web games into native desktop builds after Stage 8; D20's PostToolUse hook checks for patched versions and rejects missing Content Security Policies.",
    url: "https://github.com/tauri-apps/tauri",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://v2.tauri.app/",
    secondaryUrlLabel: "Official Docs",
  },
  capacitor: {
    id: "capacitor",
    name: "Capacitor 9",
    kind: "Packaging",
    skill: "package-and-ship",
    license: "MIT",
    hardware: "iOS / Android Build · Free",
    description:
      "Open-source native bridge that packages HTML5/WebGL games into native iOS and Android app store builds.",
    howUsed:
      "Ships browser games to mobile after Stage 8 while D20's hooks enforce patched runtimes and disallow insecure live `server.url` production configs.",
    url: "https://github.com/ionic-team/capacitor",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://capacitorjs.com/",
    secondaryUrlLabel: "Official Docs",
  },
  butler: {
    id: "butler",
    name: "itch.io butler",
    kind: "Packaging",
    skill: "package-and-ship",
    license: "MIT",
    hardware: "CLI · Free",
    description:
      "Official itch.io command-line uploader that computes fast binary diffs and pushes game builds to release channels.",
    howUsed:
      "Automates indie game publishing in package-and-ship; D20's PreToolUse hook forces `--dry-run` previews and blocks any live `butler push` without your explicit approval.",
    url: "https://github.com/itchio/butler",
    urlLabel: "GitHub Repository",
  },

  // --- Optional Local-GPU Asset Pipeline Upstreams ---
  comfyui: {
    id: "comfyui",
    name: "ComfyUI",
    kind: "Authoring Tool",
    skill: "ai-asset-pipeline",
    license: "GPL-3.0",
    hardware: "Local GPU · Free",
    description:
      "Node-based open-source diffusion engine and local API server for reproducible image and texture generation workflows.",
    howUsed:
      "Runs on loopback (`127.0.0.1:8188`) in D20's optional local-GPU installer to execute deterministic Z-Image-Turbo and FLUX.2 concept/texture workflows.",
    url: "https://github.com/Comfy-Org/ComfyUI",
    urlLabel: "GitHub Repository",
  },
  "z-image-turbo": {
    id: "z-image-turbo",
    name: "Z-Image-Turbo",
    kind: "AI Model",
    skill: "ai-asset-pipeline",
    license: "Apache-2.0",
    hardware: "Local GPU · Free",
    description:
      "Fast Apache-2.0 image generation model optimised for rapid local concept art, sprite sheets, and 3D reference turnarounds.",
    howUsed:
      "First stage in D20's local ComfyUI workflow to turn art prompts into clean reference images before feeding them into TRELLIS.2 or grid slicing.",
    url: "https://huggingface.co/Comfy-Org/Z-Image-Turbo",
    urlLabel: "Hugging Face Model",
    secondaryUrl: "https://github.com/Tongyi-MAI/Z-Image",
    secondaryUrlLabel: "GitHub Repository",
  },
  "flux2-klein": {
    id: "flux2-klein",
    name: "FLUX.2 klein 4B",
    kind: "AI Model",
    skill: "ai-asset-pipeline",
    license: "Apache-2.0",
    hardware: "Local GPU · Free",
    description:
      "Compact 4B-parameter Apache-2.0 image editing and style-consistent generation model from Black Forest Labs.",
    howUsed:
      "Handles local image editing, variant passes, and style-matched prop turnarounds inside D20's ComfyUI asset batch workflows.",
    url: "https://huggingface.co/Comfy-Org/Flux-2-Klein-4B",
    urlLabel: "Hugging Face Model",
    secondaryUrl: "https://github.com/black-forest-labs/flux2",
    secondaryUrlLabel: "GitHub Repository",
  },
  "hunyuan3d-21": {
    id: "hunyuan3d-21",
    name: "Hunyuan3D-2.1",
    kind: "AI Model",
    skill: "ai-asset-pipeline",
    license: "Tencent Community License",
    hardware: "Local GPU · Opt-in",
    description:
      "High-detail open-weights image-to-3D geometry and PBR texture generation model.",
    howUsed:
      "Optional opt-in alternative to TRELLIS.2 in D20's local-GPU batch pipeline for hero 3D props when you want a second mesh generator to compare.",
    note: "Opt-in only — review Tencent's Community License terms before commercial distribution.",
    url: "https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://huggingface.co/tencent/Hunyuan3D-2.1",
    secondaryUrlLabel: "Hugging Face Model",
  },
  skintokens: {
    id: "skintokens",
    name: "SkinTokens",
    kind: "AI Model",
    skill: "ai-asset-pipeline",
    license: "Apache-2.0",
    hardware: "Local GPU · Free",
    description:
      "Apache-2.0 neural skinning-weight prediction model from VAST AI Research for rigging 3D character meshes.",
    howUsed:
      "Pinned inside D20's optional local-GPU installer as an Apache-2.0 auto-skinning stage for custom generated 3D characters.",
    url: "https://github.com/VAST-AI-Research/SkinTokens",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://huggingface.co/VAST-AI/SkinTokens",
    secondaryUrlLabel: "Hugging Face Model",
  },
  "qwen3-tts": {
    id: "qwen3-tts",
    name: "Qwen3-TTS",
    kind: "AI Model",
    skill: "ai-asset-pipeline",
    license: "Apache-2.0",
    hardware: "Local GPU · Free",
    description:
      "Compact 0.6B Apache-2.0 custom-voice speech synthesis model from Qwen for expressive local character dialogue.",
    howUsed:
      "Optional local-GPU voice stage complementing Kokoro-82M inside D20's deterministic asset batch runner.",
    url: "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice",
    urlLabel: "Hugging Face Model",
    secondaryUrl: "https://github.com/QwenLM/Qwen3-TTS",
    secondaryUrlLabel: "GitHub Repository",
  },
  "stable-audio-3": {
    id: "stable-audio-3",
    name: "Stable Audio 3 SFX",
    kind: "AI Model",
    skill: "ai-asset-pipeline",
    license: "Stability Community License",
    hardware: "Local GPU · Free",
    description:
      "Compact diffusion audio model tuned for generating bespoke sound effects and foley clips locally from text prompts.",
    howUsed:
      "Optional local-GPU SFX stage in D20's asset batch runner for realistic ambient foley and impacts beyond jsfxr's arcade synthesis.",
    url: "https://huggingface.co/stabilityai/stable-audio-3-small-sfx",
    urlLabel: "Hugging Face Model",
    secondaryUrl: "https://github.com/Stability-AI/stable-audio-3",
    secondaryUrlLabel: "GitHub Repository",
  },
  "gltf-transform": {
    id: "gltf-transform",
    name: "glTF-Transform",
    kind: "Packaging",
    skill: "ai-asset-pipeline",
    license: "MIT",
    hardware: "Node CLI · Free",
    description:
      "Modular glTF/GLB optimizer and CLI for mesh simplification, texture resizing, Draco/Meshopt compression, and LOD generation.",
    howUsed:
      "Post-processes heavy raw 3D models from TRELLIS.2 or Blender down to fast browser-ready triangle and texture budgets automatically.",
    url: "https://github.com/donmccurdy/glTF-Transform",
    urlLabel: "GitHub Repository",
  },
  blood: {
    id: "blood",
    name: "Blood",
    kind: "Library",
    skill: "blood",
    license: "MIT",
    hardware: "Clang · Free",
    description:
      "Pre-alpha systems language that compiles to native code and WebAssembly. D20 uses it only for measured hot paths. Early release, pinned at Blood v0.0.30 in late December 2026. Speedups are modest and kernel-dependent, and TypeScript still ties or wins on some kernels.",
    howUsed:
      "Experimental player opt-in, default off. Blood 0.0.30 WASM speeds batched terrain noise, pink-noise beds and particle steps where Chrome beat TypeScript. Any load failure keeps TypeScript.",
    note: "Experimental, pre-alpha, opt-in. Not enabled unless the player turns it on.",
    url: "https://blood-lang.org",
    urlLabel: "blood-lang.org",
    secondaryUrl: "https://github.com/anomalyco/blood",
    secondaryUrlLabel: "GitHub Repository",
  },
  bloodshot: {
    id: "bloodshot",
    name: "Bloodshot",
    kind: "Authoring Tool",
    skill: "bloodshot",
    license: "MIT",
    hardware: "Local GPU or CPU path tracer · Free",
    description:
      "Code-first film studio for mesh modelling, GLB import, path-traced stills, short shots and foley. A Blender alternative for procedural props. Early release, pinned at Bloodshot 0.1.0 in late December 2026. No alpha-blend or glass. Linux path tracing is CPU or WGSL. Geometry and foliage look stylised next to Blender, so Blender stays the tool for hero close-ups.",
    howUsed:
      "Used beside Blender for studio props, GLB checks, intro-style shots and foley. Shipped game assets stay on the existing Blender pipeline until a comparison says otherwise.",
    note: "Experimental and pre-alpha. Bloodshot 0.1.0 pins Blood 0.0.23.",
    url: "https://github.com/anomalyco/bloodshot",
    urlLabel: "GitHub Repository",
    secondaryUrl: "https://blood-lang.org",
    secondaryUrlLabel: "blood-lang.org",
  },
} as const satisfies Record<string, ToolInfo>;

export type ToolId = keyof typeof TOOL_CATALOG;

export const ALL_TOOLS: readonly ToolInfo[] = Object.values(TOOL_CATALOG);

export function getTool(id: ToolId): ToolInfo {
  return TOOL_CATALOG[id];
}
