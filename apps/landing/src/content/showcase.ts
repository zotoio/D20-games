import type { ToolId } from "./tools.ts";

export type ShowcaseCategoryId =
  | "all"
  | "engines-3d"
  | "physics-ai-vfx"
  | "engines-2d"
  | "worlds-atmosphere"
  | "characters-assets"
  | "native-engines"
  | "audio-coop-ship";

export type ShowcaseSourceKind = "real-capture" | "concept-mockup";

export interface ShowcaseAnnotation {
  toolId: ToolId;
  feature: string;
  detail: string;
  /** Horizontal pin position across the 16:9 image (0-100%). */
  x: number;
  /** Vertical pin position across the 16:9 image (0-100%). */
  y: number;
  /** Direction the desktop floating tag opens from the numbered pin. */
  align: "left" | "right";
}

export interface ShowcaseScreen {
  id: string;
  category: Exclude<ShowcaseCategoryId, "all">;
  categoryLabel: string;
  title: string;
  summary: string;
  sourceKind: ShowcaseSourceKind;
  sourceBadge: string;
  sourceNote: string;
  imageSrc: string;
  imageAlt: string;
  annotations: readonly ShowcaseAnnotation[];
}

export const SHOWCASE_CATEGORIES: readonly { id: ShowcaseCategoryId; label: string }[] = [
  { id: "all", label: "All 7 Categories" },
  { id: "engines-3d", label: "3D & Foliage" },
  { id: "physics-ai-vfx", label: "Physics, AI & VFX" },
  { id: "engines-2d", label: "2D & Pixel Art" },
  { id: "worlds-atmosphere", label: "Worlds & Terrain" },
  { id: "characters-assets", label: "Characters & Assets" },
  { id: "native-engines", label: "Native Engines" },
  { id: "audio-coop-ship", label: "Audio, Co-op & Ship" },
];

export const SHOWCASE_SCREENS: readonly ShowcaseScreen[] = [
  {
    id: "real-3d-worlds-foliage",
    category: "engines-3d",
    categoryLabel: "3D Browser Worlds & Foliage",
    title: "Open-world 3D browser rendering & procedural flora",
    summary:
      "Browser-native WebGL worlds pair Three.js scene architecture with lightweight procedural trees and automated headless QA frame inspection.",
    sourceKind: "real-capture",
    sourceBadge: "Real In-Game Capture · Isle of Aegis",
    sourceNote:
      "Actual captured gameplay frame from Isle of Aegis (games/aegis-island). Callouts name only third-party tools imported and running in that build.",
    imageSrc: "./showcase/real-aegis-3d.webp",
    imageAlt:
      "Real gameplay screenshot from Isle of Aegis showing a volcanic island shoreline, procedural palm and canopy trees, distant skyline, HUD minimap, and first-person pulse rifle",
    annotations: [
      {
        toolId: "three",
        feature: "3D island world, lighting & FPS weapon rig",
        detail:
          "Renders the volcanic island terrain, distant city skyline, sky dome, and first-person pulse rifle viewmodel directly in WebGL with explicit GPU dispose() hygiene.",
        x: 72,
        y: 74,
        align: "left",
      },
      {
        toolId: "ez-tree",
        feature: "Procedural shore palms & canopy trees",
        detail:
          "Synthesizes varied island palms and leafy biome trees from small JSON parameter presets instead of shipping multi-megabyte static tree meshes.",
        x: 20,
        y: 38,
        align: "right",
      },
      {
        toolId: "playwright",
        feature: "Automated headless QA & HUD verification",
        detail:
          "Drives scripted multi-biome captures, checks live canvas frames and HUD states, and compares GPU memory across restarts before builds ship.",
        x: 86,
        y: 20,
        align: "left",
      },
    ],
  },
  {
    id: "real-physics-ai-vfx-audio",
    category: "physics-ai-vfx",
    categoryLabel: "Physics, Rival AI, VFX & Live Audio",
    title: "High-speed hover racing with WASM physics, AI pack & musical HUD",
    summary:
      "Combines deterministic Rust-WASM physics, autonomous steering rivals, batched GPU particles, HDR bloom, and chord-locked Web Audio in one browser frame.",
    sourceKind: "real-capture",
    sourceBadge: "Real In-Game Capture · Prism Overdrive",
    sourceNote:
      "Actual captured gameplay frame from Prism Overdrive (games/prism-overdrive). Every labelled library is directly installed and active in the game build.",
    imageSrc: "./showcase/real-prism-physics-vfx.webp",
    imageAlt:
      "Real gameplay screenshot from Prism Overdrive showing seven hover-craft racing through a neon canyon with glowing exhaust trails, HDR bloom, and a 132 BPM audio equalizer",
    annotations: [
      {
        toolId: "yuka",
        feature: "Autonomous 7-craft rival racing pack",
        detail:
          "Steering behaviours and tactical racing AI guide rival pilots through turns, drafting lines, and overtakes without brittle scripted paths.",
        x: 48,
        y: 47,
        align: "right",
      },
      {
        toolId: "three-quarks",
        feature: "Batched GPU exhaust plumes & sparks",
        detail:
          "Renders bright thruster trails, boost flames, and collision bursts in low-draw-call GPU particle batches.",
        x: 56,
        y: 75,
        align: "right",
      },
      {
        toolId: "postprocessing",
        feature: "NaN-safe HDR bloom & light streaks",
        detail:
          "Merges HDR bloom, SMAA anti-aliasing, and tone mapping into a single post-processing pass checked against compatible Three.js versions.",
        x: 76,
        y: 24,
        align: "left",
      },
      {
        toolId: "rapier",
        feature: "Fixed-timestep WASM collisions & debris",
        detail:
          "Rust-compiled WebAssembly rigid-body physics resolves rail contacts, craft impulses, and breakable track props on a fixed 1/60 s step.",
        x: 20,
        y: 63,
        align: "right",
      },
      {
        toolId: "tone",
        feature: "132 BPM adaptive soundtrack & musical HUD",
        detail:
          "Synthesizes chord-locked bass engines and interactive musical loops synced to speed and beat, feeding the live equalizer at bottom-left.",
        x: 12,
        y: 90,
        align: "right",
      },
    ],
  },
  {
    id: "concept-2d-pixel-rigging",
    category: "engines-2d",
    categoryLabel: "2D Pixel Worlds, Tilemaps & Rigging",
    title: "2D browser & mobile dungeon pipeline from tilemap to lip-synced NPCs",
    summary:
      "D20's 2D stack pairs Phaser 4 scenes with Tiled level grids, Pixelorama sprite animation, Rigby2D skeletal dialogue portraits, and pixelfx hit bursts.",
    sourceKind: "concept-mockup",
    sourceBadge: "Illustrative Concept Mockup",
    sourceNote:
      "Illustrative AI-generated concept scene showing how D20's 2D tool category maps to screen features — not an actual screenshot rendered by these tools.",
    imageSrc: "./showcase/concept-2d-pixel.webp",
    imageAlt:
      "Illustrative 16-bit pixel-art dungeon concept screen showing a mossy stone cavern tilemap, cloaked swordsman, golden-cyan spell impact sparks, and a hooded mage dialogue portrait",
    annotations: [
      {
        toolId: "phaser",
        feature: "2D WebGL/Canvas scene, camera & HUD",
        detail:
          "Manages layered 2D scenes, smooth camera tracking, input loops, and crisp pixel-art scaling across desktop and mobile browsers.",
        x: 15,
        y: 12,
        align: "right",
      },
      {
        toolId: "tiled",
        feature: "Multi-layer stone cavern tilemap & collisions",
        detail:
          "Authors orthogonal or isometric dungeon rooms, bridges, and trigger zones and exports clean JSON maps straight into Phaser 4 or Godot.",
        x: 82,
        y: 29,
        align: "left",
      },
      {
        toolId: "pixelorama",
        feature: "Frame-by-frame pixel-art hero spritesheet",
        detail:
          "Draws crisp hero and creature animation frames with headless CLI spritesheet export into the game's asset pipeline.",
        x: 38,
        y: 61,
        align: "left",
      },
      {
        toolId: "pixelfx",
        feature: "Pixel-art spell sparks & impact bursts",
        detail:
          "Supplies 244 ready-to-use pixel explosions, hit flashes, and elemental bursts for instant Stage 7 combat feedback.",
        x: 61,
        y: 52,
        align: "right",
      },
      {
        toolId: "rigby2d",
        feature: "Skeletal 2D NPC rig & voice mouth visemes",
        detail:
          "Drives smooth 2D bone/mesh deformation and converts local Kokoro-82M speech WAVs into frame-accurate mouth shapes.",
        x: 12,
        y: 78,
        align: "right",
      },
    ],
  },
  {
    id: "concept-worlds-atmosphere",
    category: "worlds-atmosphere",
    categoryLabel: "Sky, Water, Grass & Procedural Worlds",
    title: "Physically based skies, ocean waves, grass & constraint-solved ruins",
    summary:
      "Specialist Three.js world libraries layer Rayleigh skies, Gerstner ocean shaders, instanced meadow grass, fractal mountains, and reachability-checked ruins.",
    sourceKind: "concept-mockup",
    sourceBadge: "Illustrative Concept Mockup",
    sourceNote:
      "Illustrative AI-generated concept scene mapping D20's world & procedural libraries to landscape features — not an actual engine capture.",
    imageSrc: "./showcase/concept-worlds-atmosphere.webp",
    imageAlt:
      "Illustrative golden-hour coastal archipelago concept screen with atmospheric sunset sky, fractal mountain peaks, grassy cliff foreground, turquoise ocean surf, and modular stone ruins",
    annotations: [
      {
        toolId: "three-geospatial",
        feature: "Rayleigh/Mie sky, sun disc & aerial haze",
        detail:
          "Computes physically based atmospheric scattering, time-of-day sun colour, and distance haze over 3D worlds in Stage 5.",
        x: 18,
        y: 25,
        align: "right",
      },
      {
        toolId: "procedural-terrains",
        feature: "Fractal heightmap ridges & coastal peaks",
        detail:
          "Synthesizes expansive procedural mountain and island meshes from noise parameters without hand-sculpting massive terrain files.",
        x: 81,
        y: 24,
        align: "left",
      },
      {
        toolId: "weedsjs",
        feature: "GPU-instanced wind-swept meadow grass",
        detail:
          "Populates rolling cliffs and meadows with thousands of animated, wind-reactive grass blades installed from D20's pinned commit.",
        x: 20,
        y: 77,
        align: "right",
      },
      {
        toolId: "ultra-water",
        feature: "Gerstner ocean waves, refraction & foam",
        detail:
          "Simulates rolling ocean swells, shoreline surf foam, and subsurface water refraction whenever water is central to gameplay.",
        x: 45,
        y: 76,
        align: "right",
      },
      {
        toolId: "wave-function-collapse",
        feature: "Constraint-solved modular ruin layouts",
        detail:
          "Generates coherent tiled courtyards, dungeons, and road networks paired with D20's reachability check so players never hit dead ends.",
        x: 72,
        y: 54,
        align: "left",
      },
    ],
  },
  {
    id: "concept-characters-assets",
    category: "characters-assets",
    categoryLabel: "Characters, Animation & Local AI Assets",
    title: "Rigged avatars, procedural PBR materials & local-GPU 3D props",
    summary:
      "Mixes zero-GPU rigging and procedural textures with optional local-GPU 3D generation and automated GLB optimisation before assets enter the game.",
    sourceKind: "concept-mockup",
    sourceBadge: "Illustrative Concept Mockup",
    sourceNote:
      "Illustrative AI-generated concept scene illustrating how D20's character, rigging, PBR, and 3D asset tools divide responsibilities — not raw output from those tools.",
    imageSrc: "./showcase/concept-characters-assets.webp",
    imageAlt:
      "Illustrative 3D stylized workshop concept screen featuring an expressive anime-styled adventurer with flowing teal scarf, a glowing crystal relic on a mossy pedestal, stone cobbles, and modular crates",
    annotations: [
      {
        toolId: "three-vrm",
        feature: "VRM avatar expressions & spring-bone cloth",
        detail:
          "Loads VRM humanoid characters with live blendshape facial expressions, eye look-at, and spring-bone hair and scarf motion.",
        x: 36,
        y: 27,
        align: "right",
      },
      {
        toolId: "mesh2motion",
        feature: "Zero-GPU skeleton rigging & 170+ CC0 clips",
        detail:
          "Fits a humanoid or creature rig in the browser and binds public-domain idle, sprint, and combat animations into one game-ready GLB.",
        x: 27,
        y: 60,
        align: "left",
      },
      {
        toolId: "trellis-2",
        feature: "Local-GPU image-to-3D hero relic & lantern",
        detail:
          "Synthesizes PBR-textured 3D GLB props locally on 24 GB NVIDIA hosts during D20's deterministic post-approval asset batch.",
        x: 75,
        y: 46,
        align: "left",
      },
      {
        toolId: "material-maker",
        feature: "Seamless node-based PBR stone & bronze maps",
        detail:
          "Exports tileable albedo, normal, roughness, and metallic textures from tiny procedural graphs via headless CLI.",
        x: 24,
        y: 84,
        align: "right",
      },
      {
        toolId: "mcp-for-blender",
        feature: "Interactive Blender modeling & scene blocks",
        detail:
          "Bridges AI agents directly into a local Blender session with user approval when interactive layout beats headless bpy scripts.",
        x: 65,
        y: 18,
        align: "right",
      },
      {
        toolId: "gltf-transform",
        feature: "Automated decimation, Draco compression & LODs",
        detail:
          "Shrinks raw generated or sculpted 3D meshes and textures down to crisp web-ready triangle budgets and fast download sizes.",
        x: 85,
        y: 78,
        align: "left",
      },
    ],
  },
  {
    id: "concept-native-engines",
    category: "native-engines",
    categoryLabel: "Native Desktop Engines & Heavy Physics",
    title: "Native 3D engines, Rust ECS swarms, destruction & editor MCPs",
    summary:
      "When projects outgrow the browser, D20 brings in Godot 4, Bevy ECS, Jolt destruction physics, and loopback-guarded Unity and Unreal editor bridges.",
    sourceKind: "concept-mockup",
    sourceBadge: "Illustrative Concept Mockup",
    sourceNote:
      "Illustrative AI-generated concept scene illustrating D20's native desktop engine and editor-MCP tool category — not an actual render from these engines.",
    imageSrc: "./showcase/concept-native-engines.webp",
    imageAlt:
      "Illustrative native 3D sci-fi fortress concept screen showing an armored mech crossing a bridge beside a shattering stone tower, a dense cyan drone swarm overhead, and a sunlit citadel",
    annotations: [
      {
        toolId: "jolt",
        feature: "Multi-core rigid-body pillar destruction",
        detail:
          "Handles high body counts, fracturing masonry debris, and rock-solid vehicle/mech contacts natively in Godot 4 or via WASM.",
        x: 27,
        y: 41,
        align: "right",
      },
      {
        toolId: "godot",
        feature: "Native SceneTree, mech rig & movie export",
        detail:
          "MIT-licensed desktop 2D/3D engine with GDScript/C#, built-in Jolt physics, deterministic movie capture, and strict save-file safety.",
        x: 43,
        y: 77,
        align: "left",
      },
      {
        toolId: "bevy",
        feature: "High-throughput Rust ECS drone swarm",
        detail:
          "Data-driven Rust Entity Component System updates hundreds of autonomous entities in parallel with offscreen frame capture.",
        x: 70,
        y: 19,
        align: "left",
      },
      {
        toolId: "unreal-mcp",
        feature: "Guarded UE5 lighting, rays & Sequencer",
        detail:
          "Automates Unreal Engine 5 levels, Blueprints, lighting, and Sequencer shots over a local loopback server with tunnels disabled.",
        x: 80,
        y: 52,
        align: "left",
      },
      {
        toolId: "unity-mcp",
        feature: "Loopback Unity prefab, material & test bridge",
        detail:
          "Inspects and updates Unity scenes, prefabs, C# scripts, and Test Runner locally with telemetry disabled and explicit confirmations.",
        x: 74,
        y: 84,
        align: "left",
      },
    ],
  },
  {
    id: "concept-audio-coop-ship",
    category: "audio-coop-ship",
    categoryLabel: "4-Pillar Audio, Gestures, Co-op & Shipping",
    title: "Local AI music & voice, webcam hand input, co-op sync & native builds",
    summary:
      "Rounds out playable prototypes with local adaptive music stems, 24 kHz NPC speech, arcade SFX, webcam hand tracking, authoritative rooms, and desktop/mobile packaging.",
    sourceKind: "concept-mockup",
    sourceBadge: "Illustrative Concept Mockup",
    sourceNote:
      "Illustrative AI-generated concept scene illustrating D20's audio, gesture-input, multiplayer, and shipping tools — not an actual in-game screenshot.",
    imageSrc: "./showcase/concept-audio-coop-ship.webp",
    imageAlt:
      "Illustrative futuristic sci-fi co-op arena concept screen showing two player craft firing cyan and gold beams at a crystal core, a pilot voice HUD top-left, an audio stem visualizer bottom-left, and a wireframe hand-tracking overlay bottom-right",
    annotations: [
      {
        toolId: "kokoro",
        feature: "Local 24 kHz pilot radio & NPC voice lines",
        detail:
          "82M-parameter Apache-2.0 text-to-speech synthesizes dialogue and trailer narration locally across 54 voices at zero API cost.",
        x: 16,
        y: 12,
        align: "right",
      },
      {
        toolId: "ace-step",
        feature: "Local-GPU adaptive explore/action/climax stems",
        detail:
          "MIT-licensed music generation runs on 127.0.0.1 to compose BPM- and key-matched loops cross-faded dynamically during play.",
        x: 24,
        y: 88,
        align: "right",
      },
      {
        toolId: "jsfxr",
        feature: "Zero-dep procedural laser & core hit SFX",
        detail:
          "Generates pitch-jittered arcade blasts, shields, and pickup chimes from tiny JSON recipes with zero audio asset downloads.",
        x: 50,
        y: 27,
        align: "right",
      },
      {
        toolId: "colyseus",
        feature: "Authoritative 2-player co-op room sync",
        detail:
          "Synchronizes both craft and boss state via delta-compressed WebSocket rooms with strict Zod input validation and rate limits.",
        x: 25,
        y: 52,
        align: "right",
      },
      {
        toolId: "mediapipe",
        feature: "On-device webcam hand-landmark steering",
        detail:
          "Tracks 21 hand keypoints locally in the browser for optional pinch/tilt steering with self-hosted weights and full keyboard fallback.",
        x: 89,
        y: 80,
        align: "left",
      },
      {
        toolId: "tauri",
        feature: "Native Windows, macOS & Linux packaging",
        detail:
          "Wraps finished browser builds into lightweight Rust-backed desktop executables guarded by strict Content Security Policies.",
        x: 76,
        y: 48,
        align: "left",
      },
      {
        toolId: "capacitor",
        feature: "Native iOS & Android app store builds",
        detail:
          "Packages touch-ready HTML5/WebGL games for mobile stores using patched runtimes verified by D20's PostToolUse audit hook.",
        x: 84,
        y: 20,
        align: "left",
      },
    ],
  },
];
