# Decision organism

This document is the source of truth for how an agent working in `D20-games` chooses skills, tools, harnesses, and models. The machine form is [`decision-organism.graph.json`](decision-organism.graph.json), validated by [`decision-organism.schema.json`](decision-organism.schema.json). Eval drafts that will later test routing live in [`decision-organism.evals.json`](decision-organism.evals.json). A CRUX-compressed copy of this prose is a later step; compress from this file, never by editing generated CRUX output.

The organism is a directed graph, not a single tree. A tree forces one exclusive path. Real turns often attach a secondary harness (memory recall, QA) to a primary one (direct edit, inception, spec execute). Edges carry criteria, labels, and a determinism class. Hard edges fire from predicates. Organic edges are scored. The same bound context yields the same selected set.

## Why this shape

A flat skill list cannot say when *not* to load a skill. Open Game Studio ships nineteen skills, including Phaser, Godot, and Colyseus, while this monorepo's shipped games are Three.js browser titles with a documented layer stack. CRUX, the Spec System, the Eval System, Botz MCP, and D20 MCP sit beside those skills. User preferences add placement rules the plugins do not know, such as sending GPU work to the self-hosted machine named `zoto`. Without a graph, an agent re-derives that routing every turn and drifts.

The graph is **partly deterministic**. Security, packaging, plugin install location, GPU placement, spec-create model class, and approval gates do not get a vote. After those gates, remaining legal options are ranked on one lens: **cost, quality, and time**. That trifoil is the usual lens for this work. Botz already ranks skills with quality, speed, and cost; speed maps onto time.

The graph is **navigable**: stable ids, layers, views, and entry points. It is **understandable**: every node and edge has a label and a rationale. It is **evolvable**: ids are never reused, nodes are deprecated rather than deleted, and the schema version plus changelog record each revision.

## Inputs

Activation binds six input groups before any skill loads.

**User.** Utterance, slash command, trifoil objective if the user tilted it, and approvals already given (plan, paid API, editor MCP, live publish, fun check).

**Repo.** Target game slug, `design/game-brief.md`, `artifacts/game-progress.md`, open spec state, and whether `.zoto/eval-system/config.yml` exists. Today it does not, so eval work starts at `/z-eval-init`.

**Hardware.** Whether the current host has a GPU, and whether `zoto` is available. This cloud VM has no GPU. GPU rendering, filming, `QA_GPU`, local model inference, and other GPU jobs run on `zoto`.

**Plugins.** User-level `open-game-studio` (>= 1.2.0), `crux-compress` (>= 2.11.8), `zoto-spec-system` (>= 0.10.0), Botz MCP, and the D20 stdio MCP. Plugins stay user-level. This repo never vendors them into `.cursor/`. The decision organism MCP is a repo stdio server (`scripts/organism-mcp.mjs`) that a user may register beside those plugins.

**Telemetry.** Every D20 skill, hook, MCP call, and organism query writes a local event under `.d20/telemetry/events.jsonl`. Central collection is opt-in (`D20_TELEMETRY_OPT_IN=1`) to a user OTEL endpoint (`D20_OTEL_ENDPOINT`) or, if the user chooses that service, `https://mcp.botz.ai`. mcp.botz.ai requires GitHub SSO and a valid approved account.

**Model config.** Host model slug; Spec System `subagents.<role>.model` and `tokenBudget` from `.zoto/spec-system/config.yml` (roles inherit from `default` when omitted); the spec-create reasoning ladder. This repo's spec config currently enables the memory extension and leaves model overrides unset, so host routing applies until a role model is written. Spec create still requires a reasoning-class generator even when the config omits `model`.

**Memories.** Project `.crux/memory-index.yml` and the user-level index. Inside this CRUX-enabled repo, `crux-memories` MCP returns only project memories, so the user index is a separate read. `/crux-amnesia` suppresses ambient recall.

Memories that already bind this organism: [memory:D20 three-repository ecosystem and user-level plugin architecture], [memory:D20-games workspace, showcase, and hardware conventions].

## Activation

1. Bind sensory inputs, including model config and the trifoil objective (default `balanced`).
2. Fire hard gates. A failed gate denies or waits. The trifoil never overrides a gate.
3. Classify intent and collect candidate harnesses from spec templates and, when needed, Botz MCP.
4. Drop harnesses whose model-config or hardware predicates fail.
5. Score remaining organic options on the trifoil.
6. Emit a trace: selected harness, attached secondary harnesses, skills, tools, model roles, scores, and fired gates.

Score:

```
score = quality * w.quality - cost * w.cost - time * w.time
```

`cost` and `time` are burdens in `[0, 1]` (higher is worse). `quality` is in `[0, 1]` (higher is better).

| Objective | cost | quality | time | When |
| --- | --- | --- | --- | --- |
| balanced | 0.30 | 0.40 | 0.30 | Default |
| quality | 0.15 | 0.70 | 0.15 | User asked for the best result, UHD, or a judged spec |
| cost | 0.60 | 0.20 | 0.20 | User asked to stay cheap, local-only, or low token |
| time | 0.20 | 0.20 | 0.60 | User asked for the fastest path or a spike |

Botz `objective` maps as `quality→quality`, `speed→time`, `cost→cost`, `balanced→balanced`.

Tie-break: higher edge `priority`, then lower cost, then lower time, then stable id order.

## Hard gates

These fire before harness scoring.

**Security and secrets.** No secrets in files, flags, or client bundles. Dev and preview bind to `127.0.0.1`. Untrusted data goes through a strict Zod schema. Player names reach the page through `textContent` only.

**Never vendor plugins.** Install and verify at user level. Do not copy skills or hooks into `.cursor/`.

**pnpm and catalog.** Use pnpm. Add dependencies to `pnpm-workspace.yaml` at the latest version and run `pnpm audit`.

**GPU on zoto.** If the job needs a GPU and the host has none, dispatch to `zoto`. Do not pretend a software frame is a GPU capture.

**Editor MCP approval.** Blender MCP, Unity MCP, Unreal EngineWire MCP, and Genex Desktop native plugins need an explicit yes. Prefer a headless Blender script.

**Layer stack.** Imports point down `content → world → render, audio, net → game → ui → app → qa`. New content is a table row. Game code does not test for a particular id.

**Fun check before art spend.** The D20 inception template sets `assetPipelineAfterStageNumber` to 3. Paid or slow `ai-asset-pipeline` work waits until the user passes the fun check.

**Reasoning model for spec create.** `/z-spec-create` spawns `zoto-spec-generator` on a reasoning-class model. The documented ladder is `claude-opus-4-7-thinking-xhigh`, then `claude-4.6-opus-high-thinking`, then `claude-opus-4-6`. On this host, `claude-opus-5-6` and `gpt-6.3-astra` are also reasoning-class. A fast-only generator is illegal.

**Human approval.** Only the user passes the fun check, plan approval, paid API spend, and live publish.

## Harness archetypes

A harness is a reusable control loop: which template, which roles, which model class, which skills. Spec templates and skills MCP supply the deterministic skeleton. The trifoil chooses among legal skeletons.

**H.direct** — one documented recipe on an existing game (`ARCHITECTURE.md`, `games/aegis-island/ARCHITECTURE.md`). Host model. Lowest cost and time. Quality is high when the change really is a table row or one `index.ts` line.

**H.explore** — read-only question. Fast explore role. Do not edit.

**H.inception** — `/D20-inception` or "plan a new game". Template `d20-game-inception.template.yml`: elicit the user's own idea, confirm Fast Track / Staged / Full Studio, capture one verb, one goal, one feedback moment, approve the plan, then `/z-spec-create`. Generator role is reasoning-class. Higher cost and time than director-now; higher quality for a new title that needs a bound spec.

**H.director** — build or polish now, idea already known, no spec requested. `game-director` plus `greybox-and-feel` and `engine-3d-threejs` for this repo. Same release gates as every build mode. Fast Track skips stages, not quality.

**H.spec-create** — multi-step or ambiguous initiative. Requirement gate before any `specs/` write. Reasoning generator. Config `subagents.generator.tokenBudget` caps cost.

**H.spec-execute** — ready spec. Executor, subtasks, adversarial judge. Doer and reviewer stay separate. Parallelism buys time up to `spec.parallelLimit`. Judge model comes from `subagents.judge.model` when set.

**H.greybox** — new loop, dull game, stiff controls, or fun check still open. Art waits.

**H.uhd** — UHD/AAA, hero GPU assets, or 1080p60 capture, and only after `design/game-brief.md` and `production-handoff.json` are approved. Then D20 MCP batches on `zoto`. Highest quality, highest cost and time.

**H.botz-gap** — needed skill is not in the installed set, or the 3D catalogue on Botz is the finer source. `skill_search` with the mapped QSC objective is the deterministic assessment: `covered`, score, token estimates, then `skill_get_compressed` when `compressed` is true. Start 3D work at `d20-ai-3d-graphics-index`.

**H.memory** — secondary harness on non-trivial work unless amnesia is on. Cheap quality.

**H.eval** — eval help, coverage, draft, or run. Help-intent loads `/z-eval-help`. Missing config means `/z-eval-init`. Drafts in this repo use the CRUX plugin `evals.json` shape (`id`, `prompt`, `expected_output`, `assertions`) so later runs match skill and command evals.

**H.gpu-zoto** — filming, `QA_GPU`, local inference, ComfyUI, TRELLIS, GPU Blender. Placement is a gate, then this harness.

**H.qa** — UI or pre-push. `pnpm check && pnpm qa`. Drive games with `window.__GAME_TEST_HOOKS__`: `manual(true)`, then `step(seconds)`. Pass `false` when the picture is not needed. Exercise the flow; one screenshot is not verification.

**H.ship** — ship, publish, intro video, desktop or mobile package. Dry-run, then explicit approval. No Docker Hub. Intro video on `zoto` with audible adaptive audio.

Primary harnesses in exclusive group `primary-harness` compete. `H.memory` and often `H.qa` attach without replacing the primary.

## Intent to harness

| Intent | Primary harness | Why this option exists |
| --- | --- | --- |
| Where does X live? | H.explore | Mapping is cheaper than editing |
| Add a species / weapon / setting on an existing game | H.direct | Recipes already encode the quality bar |
| `/D20-inception` or plan a new game | H.inception | Template captures idea, mode, loop, approval |
| Make / build / polish a game, idea known | H.director | User asked to build, not to spec |
| Multi-step initiative, 3+ changes | H.spec-create | Spec System requirement gate |
| Execute a ready spec | H.spec-execute | Judge after doers |
| New loop or fun not confirmed | H.greybox | Art hides a dull game |
| UHD / AAA / GPU hero assets after approval | H.uhd | Deterministic GPU batches |
| Skill missing locally | H.botz-gap | MCP assessment |
| Eval question | H.eval | Help skill is mandatory for eval how-to |
| Film, QA_GPU, local model | H.gpu-zoto | No GPU on this VM |
| Ship / publish / intro video | H.ship | Approval and release gates |

If the user asks to plan and the work is a new game, inception wins over bare spec-create because the D20 template already binds stages to skills. If the user asks to spec a non-game engineering change, spec-create wins.

## Studio skill routing

After the harness is chosen, load specialist skills only when their phase starts.

Existing games in this repo stay on Three.js (`engine-3d-threejs`). Phaser is for an explicit 2D request. Godot, Bevy, Unity, and Unreal are for an explicit native or editor request.

`worlds-and-atmosphere`, `characters-and-animation`, `game-ai-yuka`, `procedural-levels`, `vfx-and-particles`, and `audio-and-music` follow the inception stage map: lighting after the fun check, world and characters next, VFX and adaptive audio after that, ship last. `packages/audio` is the workspace audio stack. ACE-Step is a later-rung GPU path on `zoto`.

Asset path: procedural and Blender first. TRELLIS only after fun check, licence check, GPU on `zoto`, and game-specific bans. Highland Fury's progress log currently forbids TRELLIS.2 models and Stable Audio 3; that game record wins over the catalog default.

Aegis multiplayer already uses a WebSocket hub. `multiplayer-colyseus` is the D20 skill for new netcode. Do not swap Aegis unless asked.

`skill-chain-orchestrator` and the 1024-node design graph are internal routing. Never show those labels to the user as starter ideas. Elicit the user's own idea first.

Gesture controls only when asked; keyboard or touch stays playable.

When a 3D asset needs the finer catalogue, Botz `d20-ai-3d-graphics-index` fans out to concept images, image-to-3D, textures, Blender postprocess, rigging, web triangle budget, lighting, and environments.

## Model config as a harness input

Model config is sensory, not decoration.

- **Host model** runs H.direct, H.memory, and most single-agent game work.
- **generator** must be reasoning-class for H.inception handoff and H.spec-create. Read `subagents.generator.model` when set; otherwise apply the reasoning ladder. Never pick a fast-only slug to save time.
- **executor** and **subtask** may be capable or host-routed. `tokenBudget` caps cost. Live edits to `subagents.*.model` and `tokenBudget` apply on the next spawn.
- **judge** is a separate role. It writes status, not deliverables.
- **explore** may be fast: the job is a map.
- **gpu-worker** has no model class; it is a machine placement.

If the user tilts the trifoil toward cost or time, do not "save" by putting spec create on a fast model. That trade is illegal. Save cost by choosing H.direct over H.spec-create when the change is a recipe, or by skipping UHD until the fun check.

## Query surface

Agents and plugins should not scrape the prose when they need a node. Use:

```bash
pnpm organism --check
pnpm organism --node D.intent
pnpm organism --rank quality
pnpm organism --layout harness
pnpm organism:mcp
```

The stdio MCP exposes `organism_graph`, `organism_node`, `organism_neighbors`, `organism_rank`, `organism_layout`, and `organism_telemetry`. Register it at user level if the host should see live graph queries. Do not copy it into `.cursor/`.

`organism_layout` and the canvas share the same force-directed model: repulsion between nodes, springs on edges, light centering. The canvas runs the simulation live so nodes can be dragged.

Local telemetry hook:

```bash
node scripts/hooks/d20-telemetry.mjs --kind skill --name game-director --outcome worked
```

## Navigation

Entry points: `S.utterance`, `D.intent`, `D.harness`, `D.trifoil`.

Views:

- `intake` — layers 0–1, senses and gates
- `harness` — layers 2–3, intent and archetype
- `studio` — layer 4 game skills
- `memory-crux` — memory, CRUX, evals
- `ship` — QA, GPU, release

Each node has `id`, `kind`, `label`, `layer`, `view`, `status`, `summary`, `rationale`. Each edge has `id`, `from`, `to`, `label`, `determinism` (`hard` | `gated` | `organic`), `criteria`, `rationale`. Follow `nav.parent` and `nav.related` when present. The trace names ids so a later turn can resume the same path.

## Evolution

- Never reuse an id. A renamed skill keeps its organ id; the `skill` field updates.
- Deprecate (`status: deprecated`) rather than delete, so old traces still resolve.
- Additive schema fields only within `schemaVersion: 1`. A breaking change bumps the version.
- Record each revision in `evolution.changelog`.
- Botz skill evolve/fork/promote is the analogue for corpus skills; this graph records the routing, not the skill bodies.
- When this prose changes, update the graph in the same revision. CRUX compression, when requested, reads this file as source.

## Tight logic

```
BIND utterance, command, objective|balanced, approvals,
     game, brief, progress, spec, evalInit,
     hostGpu, zoto, plugins, botz,
     hostModel, spec.subagents.*, reasonLadder,
     projMem, userMem, amnesia

IF secret OR non-loopback bind OR untrusted without Zod: DENY G.security
IF vendor plugin into .cursor/: DENY G.noVendor
IF add JS dependency: REQUIRE pnpm + catalog latest + audit
IF gpuJob AND NOT hostGpu: REQUIRE H.gpu-zoto
IF editor MCP: REQUIRE approval
IF game edit: REQUIRE layer stack and table-row content
IF new game AND asset spend AND NOT funCheck: HOLD H.greybox
IF spec-create AND generator model NOT reasoning-class: DENY G.specModel
IF required approval missing: WAIT G.approval

RECALL memories UNLESS amnesia

CLASSIFY intent
CANDIDATES = legal harnesses from templates matching intent
DROP candidates that fail modelConfig or hardware
IF |CANDIDATES| > 1: RANK by trifoil(objective); TIE priority, cost, time, id
ATTACH H.memory IF non-trivial AND NOT amnesia
ATTACH H.qa IF ui OR pre-push

LOAD specialist skills for the active phase only
IF 3D assets AND botz: START d20-ai-3d-graphics-index
IF eval how-to: /z-eval-help; IF no eval config: /z-eval-init
IF CRUX compress requested: LOAD CRUX.md; EDIT source; THEN compress

EMIT trace{harness, skills, tools, models, scores, gates}
```

## Worked traces

**"Add a weather row to Aegis."** Gates pass. Intent is a recipe edit. H.direct wins on cost and time; quality is already in the weather recipe. Load no inception skill. Attach memory. Trace: `H.direct` → `O.threejs` only if render look changes; otherwise content table only.

**"/D20-inception for a tide-pool tactics game."** H.inception. Generator reasoning-class. No canned pitch. Plan approval before specs. Fun check before TRELLIS.

**"Film the Aegis trailer on this VM."** G.gpuZoto fires. H.gpu-zoto. Quality objective if the user asked for the trailer; placement is still zoto.

**"How do I configure evals?"** H.eval. `/z-eval-help`. Config is missing, so say so and point at `/z-eval-init`. Do not invent plugin behaviour.

**"Write the spec with composer-2.5 to save time."** G.specModel denies. Offer the reasoning ladder. Time objective cannot buy an illegal model.

**"Vendor open-game-studio into .cursor so the cloud agent sees it."** G.noVendor denies. Legal path: user-level install and `pnpm check:plugins`.

## Later CRUX copy

When asked to compress, treat this file as source, write `docs/decision-organism.crux.md` only if token reduction is significant, and keep the graph JSON uncompressed: it is already the compact machine form. Eval drafts stay in `evals.json` until the Eval System is initialized and the user asks to run them.
