# threejs-sculpt-dna — Cross-Agent Procedural Three.js & R3F Skill + MCP

> Turn reference images into editable, diffable procedural Three.js & React Three Fiber code — one `SKILL.md` + zero-dep Visual Regression MCP bundle for **Claude Code**, **OpenAI Codex**, and **GitHub Copilot CLI** (with local **Ollama** & **Apple Silicon MLX** VLM presets).

[![Release](https://img.shields.io/github/v/release/hyeonsangjeon/threejs-sculpt-dna?display_name=tag)](https://github.com/hyeonsangjeon/threejs-sculpt-dna/releases/latest)
[![Quality](https://github.com/hyeonsangjeon/threejs-sculpt-dna/actions/workflows/quality.yml/badge.svg?branch=main)](https://github.com/hyeonsangjeon/threejs-sculpt-dna/actions/workflows/quality.yml)
[![Live Demo](https://img.shields.io/badge/Live-Repolis%20Demo-19b7a5)](https://hyeonsangjeon.github.io/threejs-sculpt-dna/)
[![Proof Lab](https://img.shields.io/badge/Proof-6%2F6%20Offline-62dce3)](https://hyeonsangjeon.github.io/threejs-sculpt-dna/proof/)
[![React Three Fiber](https://img.shields.io/badge/React%20Three%20Fiber-Live%20Adapter-ecbe64)](https://hyeonsangjeon.github.io/threejs-sculpt-dna/react/)
[![Cross-Agent](https://img.shields.io/badge/Claude%20Code%20%C2%B7%20Codex%20%C2%B7%20Copilot%20CLI-SKILL.md-8957e5)](docs/USER_GUIDE.md)
[![MCP Server](https://img.shields.io/badge/MCP-Visual%20Regression-0f766e)](adapters/mcp-visual-regression/README.md)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

<table>
  <tr>
    <th>20-Second Split-Screen Workflow Preview</th>
    <th>Live Code-Native Flagship (Repolis World Tree)</th>
  </tr>
  <tr>
    <td><a href="https://github.com/hyeonsangjeon/threejs-sculpt-dna/releases/download/v0.7.0/threejs-sculpt-dna-demo-20s.mp4"><img src="assets/sculpt-dna-workflow-preview.png" alt="20-second split-screen procedural Three.js workflow preview storyboard (click to open full 1280×720 H.264 MP4)"></a></td>
    <td><a href="https://hyeonsangjeon.github.io/threejs-sculpt-dna/"><img src="assets/repolis-tree-hero.gif" alt="Rotating high-detail procedural Repolis Tree"></a></td>
  </tr>
</table>

<sub>Click the storyboard above for the <a href="https://github.com/hyeonsangjeon/threejs-sculpt-dna/releases/download/v0.7.0/threejs-sculpt-dna-demo-20s.mp4">full-resolution 20-second 1280×720 H.264 MP4</a> (kept out of Git history via <code>.gitignore</code>; reproduce locally with <code>node tools/build-demo-video.mjs</code>). Only one animated GIF auto-plays on load to keep README scrolling smooth in Chrome.</sub>

**[Try the live Repolis Tree →](https://hyeonsangjeon.github.io/threejs-sculpt-dna/)** · **[See the React Three Fiber runtime →](https://hyeonsangjeon.github.io/threejs-sculpt-dna/react/)** · **[Open Proof Lab →](https://hyeonsangjeon.github.io/threejs-sculpt-dna/proof/)** · **[Read the Cross-Agent Guide →](docs/USER_GUIDE.md)**

**Production Story — Powering [Repolis](https://github.com/hyeonsangjeon/Repolis):** The skyline World Tree landmark in the live [Repolis web experience](https://hyeonsangjeon.github.io/Repolis/) runs on the code-native procedural Three.js factory produced by this exact workflow — **0 imported meshes**, **~100ms generation**, **17,761 branch vertices**, and **2,600 instanced leaves**, editable and diffable right alongside application code.

**Provenance:** Combines Sculpt DNA with a reviewed, MIT-licensed upstream modeling kernel ([`UPSTREAM.md`](UPSTREAM.md)). **Canonical repository:** [`hyeonsangjeon/threejs-sculpt-dna`](https://github.com/hyeonsangjeon/threejs-sculpt-dna).

### Install in one command

```bash
# Claude Code (marketplace or local checkout)
claude plugin marketplace add hyeonsangjeon/threejs-sculpt-dna && claude plugin install threejs-sculpt-dna@threejs-sculpt-dna
# or local checkout: claude --plugin-dir .

# GitHub Copilot CLI (direct install — auto-loads SKILL.md + .mcp.json)
copilot plugin install hyeonsangjeon/threejs-sculpt-dna

# OpenAI Codex (manifest: .codex-plugin/plugin.json + ./.mcp.json)
codex mcp add threejs-sculpt-dna-visual-regression -- node ./adapters/mcp-visual-regression/bin/server.mjs
```

Attach a reference image in Claude Code, Codex, or Copilot CLI and ask: *"Use Three.js Sculpt DNA to rebuild this reference as editable procedural Three.js code. Keep it action-ready and do not use an imported mesh."*
**You get:** a versioned `ObjectSculptSpec`, a plain Three.js / React Three Fiber factory, browser comparison evidence, action-ready runtime maps, and optional deterministic variants. See the complete [reconstruction Skill](skills/object-to-threejs-procedural/SKILL.md).

<details>
<summary><strong>Why trust it? Inspect the executable proof and runtime contract</strong></summary>

### Verified release state

**Every release claim below is backed by an executable check, source evidence, or a live runtime.** Audit [`capability-proof.json`](capability-proof.json) or run the same offline proof used by CI.

| Verifiable contract | `0.7.0` state |
| --- | --- |
| Capability contract | 14 source-linked claims: modular v4 kernel, region-aware PBR, React Three Fiber runtime, cross-agent packaging, zero-dep visual regression MCP, and local Ollama/MLX VLM presets |
| Cross-agent bundle | One `SKILL.md` + `.mcp.json` surface across Claude Code (`.claude-plugin/`), OpenAI Codex (`.codex-plugin/`), and GitHub Copilot CLI (`plugin.json`, `.github/plugin/`) |
| Visual Regression MCP | Zero-dep Node 22+ stdio server (`adapters/mcp-visual-regression`): 6 tools, direct CDP headless Chrome capture, loopback-only VLM guard |
| Local VLM presets | 7 offline Ollama & Apple Silicon MLX presets (`presets/vlm/local-vlm-presets.json`), zero cloud APIs, strict SHA-bound verdict parser |
| Python & JS contracts | 305+ Python tests, 9 React/R3F lifecycle & real-factory contracts, plus zero-dep Node MCP server tests |
| Executable boundary | 42 declared Python scripts, network disabled (`script-policy.json`) |
| Production evidence | 3 artifact manifests (Repolis, Brick, Seoul); Brick 4/4 and Seoul 4/4 family matrices |
| Reproducible proof | One offline command (`python3 scripts/prove.py`), 6 fail-closed gates, bounded output + full-stream/input SHA-256 |
| React runtime | Optional peer-only `@threejs-sculpt-dna/react-three-fiber` adapter (`/react/`): seed/variant rebuilds, `useFrame`, runtime maps, exact-once cleanup |

[Open the live Proof Lab](https://hyeonsangjeon.github.io/threejs-sculpt-dna/proof/) · [Read the verified capability matrix](docs/VERIFIED_CAPABILITIES.md) · [Audit upstream lineage](UPSTREAM.md) · [Use the fair comparison protocol](docs/FAIR_COMPARISON_PROTOCOL.md)

### 5-minute reproducible check

Clone the canonical repository and run the committed public sample through the same offline tools used by the production flagships:

```bash
git clone https://github.com/hyeonsangjeon/threejs-sculpt-dna.git
cd threejs-sculpt-dna
python3 scripts/prove.py
```

Expected: `PROOF PASS: 6/6 checks passed` (offline and read-only unless `--output` names a JSON destination).

<details>
<summary>Inspect the committed sample directly</summary>

```bash
python3 scripts/probe_reference_image.py assets/brick-offroad-reference.jpeg
python3 scripts/validate_sculpt_spec.py examples/repolis-tree/object-sculpt-spec.json --strict-quality
python3 scripts/sculpt_pass_orchestrator.py status examples/repolis-tree/object-sculpt-spec.json
```

Expected result: the image probe reports `"technicalSuitability": "pass"`, strict validation prints `PASS`, and the committed flagship reports `currentPass: complete`.

</details>

Then open Claude Code, OpenAI Codex, or GitHub Copilot CLI, attach your own reference, and paste:

```text
Use the object-to-threejs-procedural Skill from threejs-sculpt-dna.

Reconstruct this attached reference as a browser-real-time, action-ready
procedural Three.js model. Validate the image, write the assessment and
ObjectSculptSpec, follow the locked sculpt passes, compare browser screenshots,
and keep generated geometry, materials, pivots, sockets, colliders, evidence,
and runtime metadata in the target project. Do not use an imported mesh.
```

## What Makes It Different

- **Sculpt DNA controls.** Named semantic controls vary proportions, material response, palette, and repetition systems while protecting component identity, attachment roots, sockets, fracture groups, and action-ready topology.
- **Coverage Curator.** A deterministic centroid-extreme plus greedy max-min heuristic selects a broadly separated representative family from a larger constraint-safe candidate pool.
- **Evidence-bound production gates.** Every locked sculpt pass requires browser screenshots, full reference/render comparisons, semantic AI-vision review, and local SHA-256 bindings. Stale or overwritten evidence automatically invalidates production readiness.
- **Deterministic family regression matrix.** Promoted variants and their base are checked in stable asset/viewpoint order with every cell classified as missing, stale, passing, or failing; AI vision remains the final authority.
- **Action-ready by construction.** Stable pivots, sockets, colliders, constraints, detachable groups, and runtime maps are part of the model contract rather than an animation retrofit.
- **Code-native and reproducible.** Flagship factories use procedural geometry, generated independent PBR channels, deterministic capture, measured performance budgets, and zero imported meshes.

## React Three Fiber Runtime Adapter

[Open the live React Three Fiber integration](https://hyeonsangjeon.github.io/threejs-sculpt-dna/react/)

The optional adapter mounts the same plain Three.js factories as the flagships
without replacing or forking their runtime logic. It lives at
`adapters/react-three-fiber` as a workspace/file package. This does not imply
an npm registry release.

```tsx
import { Canvas } from '@react-three/fiber';
import { SculptDNAAsset } from '@threejs-sculpt-dna/react-three-fiber';
import { createBrickOffroad } from './createBrickOffroad.js';

<Canvas>
  <SculptDNAAsset
    factory={createBrickOffroad}
    seed={20260712}
    variant="brick-offroad-v001"
    onReady={(asset) => {
      asset.runtime.nodes['left-door-pivot'].rotation.y = -0.62;
      console.log(asset.runtime.sockets, asset.stats);
    }}
  />
</Canvas>
```

Committed adapter tests cover React 19 StrictMode, semantic prop changes, frame
forwarding, stable runtime identities, and exact-once cleanup. React, R3F, and
Three.js remain peer dependencies, so plain Three.js users gain no required
runtime dependency.

</details>

## 3-Line MCP Visual Regression Setup

The bundled [`@threejs-sculpt-dna/mcp-visual-regression`](adapters/mcp-visual-regression/README.md) stdio server runs on **Node.js 22+** with **zero npm dependencies**. It exposes 6 tools (`sculpt_probe_reference`, `sculpt_render_preview`, `sculpt_compare_visual`, `sculpt_check_regression_matrix`, `sculpt_run_proof`, `sculpt_vlm_preset`) using Chrome DevTools Protocol over built-in `WebSocket` — no Puppeteer or Playwright download required.

```bash
# Claude Code (also auto-loaded by .claude-plugin/plugin.json)
claude mcp add threejs-sculpt-dna-visual-regression -- \
  node /path/to/threejs-sculpt-dna/adapters/mcp-visual-regression/bin/server.mjs
```

```toml
# OpenAI Codex (~/.codex/config.toml — or auto-loaded via .codex-plugin/plugin.json + .mcp.json)
[mcp_servers.threejs_sculpt_dna]
command = "node"
args = ["/path/to/threejs-sculpt-dna/adapters/mcp-visual-regression/bin/server.mjs"]
```

```json
// GitHub Copilot CLI (~/.copilot/mcp-config.json — auto-loaded via plugin.json + .mcp.json)
{ "mcpServers": { "threejs-sculpt-dna": { "command": "node", "args": ["/path/to/threejs-sculpt-dna/adapters/mcp-visual-regression/bin/server.mjs"] } } }
```

## Local Ollama & Apple Silicon MLX VLM Presets

Run independent visual reviews completely offline with **zero cloud APIs** and **zero reference-image egress**. All Python scripts stay strictly network-disabled (`script-policy.json`), and the MCP VLM client rejects every non-loopback host (`127.0.0.1`, `localhost`, `[::1]` only, `redirect: "error"`).

| Backend | Curated Presets (`presets/vlm/local-vlm-presets.json`) | Local Endpoint |
| --- | --- | --- |
| **Ollama** (macOS / Linux / Windows) | `ollama-qwen2.5vl-7b`, `ollama-qwen2.5vl-32b`, `ollama-llama3.2-vision-11b`, `ollama-gemma3-12b` | `http://127.0.0.1:11434/api/chat` |
| **Apple Silicon MLX** (4-bit `mlx-vlm`) | `mlx-qwen2.5vl-7b-4bit`, `mlx-qwen2.5vl-32b-4bit`, `mlx-gemma3-12b-4bit` | `http://127.0.0.1:8080/v1/chat/completions` |

```bash
# List and validate local VLM presets offline (zero network I/O)
python3 scripts/local_vlm_preset.py list
python3 scripts/local_vlm_preset.py validate
```

See the [Local Ollama & MLX VLM Preset Reference](skills/object-to-threejs-procedural/references/local-vlm-presets.md) and [MCP Visual Regression Guide](skills/object-to-threejs-procedural/references/mcp-visual-regression.md).

## 03 · Flagship: Repolis Living Archive

[Open the interactive Repolis Tree demo](https://hyeonsangjeon.github.io/threejs-sculpt-dna/)

<sub>Built and visually reviewed with GitHub Copilot · GPT-5.6 Sol.</sub>

The flagship is generated entirely in code. The Golden Canopy configuration
uses **0 imported meshes**, takes approximately **100ms to generate**, and
contains **17,761 branch vertices**, **2,600 instanced leaves**, **220 moss
instances**, and **72 branch-following code glyphs**.

![Repolis Living Archive interactive hero screen](assets/repolis-tree-hero.png)

The interactive page imports the same reusable output intended for the Repolis application:

- [Repolis production factory](examples/repolis-hero/repolis-output/createRepolisHero.js)
- [TypeScript declarations](examples/repolis-hero/repolis-output/createRepolisHero.d.ts)
- [Runtime profile](examples/repolis-hero/repolis-output/repolis-hero-profile.json)
- [Pass-by-pass visual evidence](examples/repolis-hero/evidence/)

## How It Was Built

**01 Reference** → **02 Sculpt DNA variants** → **03 Flagship above**

<table>
  <tr>
    <th>01 · Reference</th>
    <th>02 · Sculpt DNA variants — intermediate</th>
    <th>03 · Flagship — final</th>
  </tr>
  <tr>
    <td><img src="assets/repolis-tree-reference.jpeg" alt="Gemini-generated Repolis Tree reference"></td>
    <td><img src="assets/repolis-tree-sculpt-dna-result.png" alt="Three intermediate procedural Repolis Tree Sculpt DNA variants"></td>
    <td><img src="assets/repolis-tree-hero.png" alt="Final Repolis Living Archive flagship render"></td>
  </tr>
</table>

The reference establishes the identity contract: monumental Y-shaped trunk, gold energy network, amber/cyan canopy, constellation ornaments, and a luminous night landmark.

The middle contact sheet explores the design space rather than presenting a
finished asset. Coverage Curator generated 24 constraint-safe candidates and
selected three broadly separated variants while preserving component IDs,
parent links, sockets, attachment roots, and review targets. The flagship then
received object-specific geometry, PBR, lighting, camera, interaction,
optimization, and eight evidence-backed sculpt-pass reviews.

[Evidence-backed base spec](examples/repolis-tree/object-sculpt-spec.json) ·
[Coverage Curator manifest](examples/showcase/variants/tree/sculpt-dna-manifest.json) ·
[Variant renderer](examples/showcase/showcase.js)

## Quick Start

1. Install the bundle for your coding agent:

   ```bash
   # Claude Code
   claude plugin marketplace add hyeonsangjeon/threejs-sculpt-dna
   claude plugin install threejs-sculpt-dna@threejs-sculpt-dna

   # GitHub Copilot CLI
   copilot plugin install hyeonsangjeon/threejs-sculpt-dna

   # OpenAI Codex (manifest: .codex-plugin/plugin.json)
   codex mcp add threejs-sculpt-dna-visual-regression -- node ./adapters/mcp-visual-regression/bin/server.mjs
   ```

2. Start a new session and verify both skills are loaded:
   - `object-to-threejs-procedural`
   - `sculpt-dna-variants`

3. Attach a reference image and ask your agent to reconstruct it:

   ```text
   Use Three.js Sculpt DNA (object-to-threejs-procedural + sculpt-dna-variants).

   Reconstruct this attached reference as a browser-real-time, action-ready
   procedural Three.js model. Follow the locked sculpt passes, review browser
   screenshots, then curate 3 representative variants from 24 safe candidates.
   Do not use an imported mesh.
   ```

![GitHub Copilot image prompt using the Repolis Tree reference](assets/github-copilot-image-prompt-example.png)

Read the [complete cross-agent user guide](docs/USER_GUIDE.md) for Claude Code, Codex, Copilot CLI, MCP setup, local Ollama/MLX VLM presets, production vs preview variants, prompt templates, updates, and troubleshooting.

## Additional Demo Families

Brick and Seoul are now evidence-backed production flagships. Every generated variant resets inherited evidence and must pass a fresh SHA-bound visual review before promotion.

### Brick Off-Road Explorer

[Open the interactive Brick Off-Road Explorer](https://hyeonsangjeon.github.io/threejs-sculpt-dna/brick/)

**Reference** → **Sculpt DNA variants** → **Flagship**

[![Brick Off-Road Explorer flagship render (click to open interactive 3D demo)](assets/brick-offroad-hero.png)](https://hyeonsangjeon.github.io/threejs-sculpt-dna/brick/)

<details>
<summary>Play rotating turntable GIF (4s)</summary>

![Rotating procedural Brick Off-Road Explorer](assets/brick-offroad-hero.gif)

</details>

<sub>Built and visually reviewed with GitHub Copilot · GPT-5.6 Sol.</sub>

<table>
  <tr>
    <th>01 · Reference</th>
    <th>02 · Sculpt DNA variants — intermediate</th>
    <th>03 · Flagship — final</th>
  </tr>
  <tr>
    <td><img src="assets/brick-offroad-reference.jpeg" alt="User-provided brick-built off-road vehicle reference"></td>
    <td><img src="assets/brick-offroad-sculpt-dna-intermediate.png" alt="Three intermediate brick off-road blockout variants selected by the Coverage Curator"></td>
    <td><img src="assets/brick-offroad-hero.png" alt="Final Brick Off-Road Explorer flagship render"></td>
  </tr>
</table>

The hard-surface flagship preserves the photographed olive hood, cabin, and
rear-body proportions, along with exactly four correctly oriented wheels. The
same procedural build includes the light roof, black structure, glazing,
arches, suspension, tire treads, studs, fasteners, roof cargo, lamps, and warm
recovery hardware. Its three curated configurations pass the base-sculpt and
per-variant visual gates while preserving action-ready topology.

The committed installed-Chrome manifest records per-run generation timings. It
also records **63,564–68,324 instance-weighted geometry triangles**, **126
scene drawables**, **387 full-frame WebGL calls** including
shadow/transmission/output passes, **512px independent PBR channels**, and **0
imported meshes**.

[Evidence-backed base spec](examples/brick-offroad/object-sculpt-spec.json) ·
[Production variant manifest](examples/showcase/variants/brick/sculpt-dna-manifest.json) ·
[Reusable factory](examples/brick-offroad-hero/brick-output/createBrickOffroad.js) ·
[Runtime profile](examples/brick-offroad-hero/brick-output/brick-offroad-profile.json) ·
[Pass evidence](examples/brick-offroad-hero/evidence/)

### Seoul Palace Scene Challenge

[Open the interactive Seoul Palace Scene](https://hyeonsangjeon.github.io/threejs-sculpt-dna/seoul/)

**Reference** → **Intermediate preview** → **Flagship**

[![Seoul Palace Scene flagship render (click to open interactive 3D demo)](assets/seoul-palace-hero.png)](https://hyeonsangjeon.github.io/threejs-sculpt-dna/seoul/)

<details>
<summary>Play rotating turntable GIF (4s)</summary>

![Cinematic procedural Seoul Palace Scene](assets/seoul-palace-hero.gif)

</details>

<sub>Built and visually reviewed with GitHub Copilot · GPT-5.6 Sol.</sub>

<table>
  <tr>
    <th>01 · Reference crop</th>
    <th>02 · Existing intermediate preview</th>
    <th>03 · Production flagship</th>
  </tr>
  <tr>
    <td><img src="assets/seoul-challenge-reference.jpeg" alt="User-selected Seoul palace and city challenge crop"></td>
    <td><img src="assets/seoul-challenge-sculpt-dna-result.png" alt="Earlier intermediate layered Seoul palace scene variants"></td>
    <td><img src="assets/seoul-palace-hero.png" alt="Final production procedural Seoul Palace Scene"></td>
  </tr>
</table>

This is intentionally a **conditional stylized reconstruction** based on one
low-resolution aerial image, not photogrammetry or an exact reverse-engineered
palace. The production flagship completes all eight locked passes. It reads as
an axial campus with outer and inner gates, a main throne hall, curved Korean
roof rhythm, broad ceremonial courts, side corridors, tree and city belts, and
a custom asymmetric ridge skyline.

The installed-Chrome manifest records **144,472 instance-weighted triangles**,
**194 scene drawables**, **388 full-frame WebGL calls**, **2,275 instances**,
**35 independent 1024px texture fields**, one directional shadow map, and **0
imported meshes**. The canonical 1200×675 capture is byte-identical across
repeated runs. Three fresh evidence-backed variants were curated from 24
candidates with a 0.506961 coverage score while locking the palace axis, gate
order, main-hall and roof topology, sockets, pivots, reference camera, and
colliders.

[Evidence-backed base spec](examples/seoul-challenge/object-sculpt-spec.json) ·
[Production variant manifest](examples/showcase/variants/seoul-production/sculpt-dna-manifest.json) ·
[Reusable factory](examples/seoul-palace-hero/seoul-output/createSeoulPalaceHero.js) ·
[Runtime profile](examples/seoul-palace-hero/seoul-output/seoul-palace-profile.json) ·
[Pass evidence](examples/seoul-palace-hero/evidence/)

The two camera photos are stored as web-sized JPEGs with GPS, device, and original capture metadata removed.

Run the interactive showcase locally:

```bash
cd examples/showcase
npm install
npm run serve
```

Then open `http://127.0.0.1:4173/?scene=tree`, replacing `tree` with `brick` or `seoul`.

<details>
<summary><strong>Open the advanced workflow and technical reference</strong></summary>

## At A Glance

- **Plugin:** `threejs-sculpt-dna`
- **Skills:** `object-to-threejs-procedural` and `sculpt-dna-variants`
- **Input:** an attached object image, reference screenshot, or local image path
- **Output:** a procedural Three.js factory, versioned `ObjectSculptSpec`, deterministic variant family, visual review evidence, and optional host render-integration report
- **Best for:** real-time props, hard-surface objects, botanical landmarks, product studies, and explicitly layered scene approximations
- **Not for:** photogrammetry, exact mesh extraction, or guaranteed hidden-side reconstruction from one image

## What It Produces

- An image suitability verdict with explicit uncertainty.
- A pre-spec complexity assessment and object-specific quality contract.
- An `ObjectSculptSpec` describing geometry, materials, evidence, hierarchy, pivots, sockets, colliders, and destruction intent.
- A pass-gated TypeScript Three.js factory with generated PBR maps and look-dev lighting.
- Reference/render comparison sheets and structured AI-vision review history.
- Deterministic Sculpt DNA variant specs with mutation provenance and semantic invariant checks.
- Coverage-curated representative families selected from larger safe candidate pools.
- Versioned standalone/host render snapshots and deterministic integration checks.

It is a code-native reconstruction workflow, not photogrammetry or exact mesh extraction.

## Why High-Detail Results Take Multiple Passes

The skill is a disciplined construction workflow rather than a one-click
detail filter. High-detail procedural assets combine:

- custom curve-swept geometry with taper, bends, multi-frequency deformation, and enough radial/longitudinal segments for the hero silhouette
- hierarchical macro, secondary, tertiary, and fine components rather than one trunk or shell mesh
- deterministic instancing for leaves, studs, treads, moss, lights, trees, buildings, and other repeated systems
- independent albedo, roughness, height, normal, and AO channels plus object-specific local overrides
- small identity details such as branch collars, end grain, sockets, roof tiers, ground contacts, wear, and ornaments
- browser screenshot review and AI-vision correction after every locked sculpt pass
- batching, instancing, and LOD only after the visual identity has passed

The generated factory is therefore a pass-gated scaffold. Hero quality still requires object-specific form, material, lighting, and optimization work.

Once a detailed base asset defines a safe semantic design space, **Coverage
Curator** greedily broadens parameter-space coverage without changing topology,
attachments, action-ready hierarchy, or visual review targets.

## Original Sculpt DNA Idea

One reconstructed object can define a reusable asset family. Sculpt DNA exposes
carefully selected spec fields as named controls such as:

- body width, height, depth, taper, or bevel radius
- appendage length or radius while preserving the attachment root
- repetition count or density
- material roughness and surface age
- dominant procedural palette choices

Each parameter has a range or choice set, sampling distribution, semantic purpose, and optional coupling group. Constraints reject invalid combinations. Built-in invariants prevent variants from changing the model's semantic topology:

- component IDs and parent links
- material IDs and component material references
- socket IDs and fracture groups
- attachment parent/root sockets and `localStart`
- build-pass order and feature-review target IDs
- repetition-system IDs

Every generated variant receives a reproducible seed and mutation log. Existing screenshots and pass approvals are cleared because changed geometry or materials must earn fresh visual acceptance.

For a representative family rather than a raw batch:

```bash
python3 scripts/sculpt_dna.py curate object-sculpt-spec.json \
  --out-dir curated \
  --count 3 \
  --pool-size 24 \
  --seed 1337
```

## Architecture

```text
reference image
    |
    v
technical probe -> pre-spec assessment -> ObjectSculptSpec
                                          |
                       +------------------+------------------+
                       |                                     |
                       v                                     v
             locked sculpt passes                    Sculpt DNA schema
                       |                                     |
                       v                                     v
             TypeScript factory                     deterministic variants
                       |                                     |
                       +------------------+------------------+
                                          |
                                          v
                         browser render + comparison sheet
                                          |
                                          v
                          AI-vision quality/feature review
                                         |
                                         v
                           optimization + host integration
                                         |
                                         v
                    contract + standalone/host runtime snapshots
```

## Technology Analysis

| Layer | Technology | Why it is used |
| --- | --- | --- |
| Cross-agent packaging | Root `plugin.json`, `.claude-plugin/{plugin,marketplace}.json`, `.codex-plugin/plugin.json`, `.github/plugin/marketplace.json`, `.mcp.json`, `SKILL.md` YAML frontmatter | One portable skill + MCP bundle across Claude Code, OpenAI Codex, and GitHub Copilot CLI |
| Agent workflow | Markdown skills and focused reference documents | Keeps visual reasoning, quality gates, and implementation policy readable and editable |
| Headless visual regression MCP | Zero-dep Node.js 22+ ESM stdio server (`adapters/mcp-visual-regression`), direct CDP over `WebSocket`, loopback static server | Exposes 6 structured tools (`sculpt_probe_reference`, `sculpt_render_preview`, `sculpt_compare_visual`, `sculpt_check_regression_matrix`, `sculpt_run_proof`, `sculpt_vlm_preset`) without Puppeteer or Playwright dependencies |
| Local VLM review presets | `presets/vlm/local-vlm-presets.json`, network-free `scripts/local_vlm_preset.py`, loopback-only `vlm-client.mjs` | Enables zero-cloud independent visual reviews via Ollama or Apple Silicon MLX (`127.0.0.1` / `localhost` / `::1` only, `redirect: "error"`) |
| Data contracts | Versioned JSON `ObjectSculptSpec` plus additive render integration contract/snapshots | Separates observed design intent from generated renderer objects, then verifies that host integration preserves the accepted runtime assumptions |
| Automation | Python 3.10+ standard library | Portable CLIs with no mandatory package installation |
| CLI surface | `argparse`, `pathlib`, `json` | Predictable file-oriented commands and machine-readable output |
| Image probing | Binary header parsing with `struct` | Reads PNG, JPEG, GIF, WebP, and BMP dimensions without Pillow |
| PNG/PBR processing | `zlib`, `struct`, `math`, custom RGB/RGBA PNG reader/writer | Generates albedo, roughness, height, normal, and AO evidence without Python image dependencies |
| Non-PNG fallback | macOS `sips`, detected with `shutil.which` | Converts source images when direct PNG decoding is unavailable; other platforms should provide RGB/RGBA PNG input |
| Three.js generation | Python source generator emitting TypeScript | Produces plain Three.js factories that can be hand-refined in an existing application |
| Geometry | Shared validation/generation registry for primitives, assemblies, curves, sweeps, lathes, extrusions, lofts, fitted shells, branches, scatter, instancing, modifiers, sculpted surfaces, and specialized regions | Rejects unsupported geometry instead of silently substituting boxes and keeps complex procedural shapes explicit |
| Materials | `MeshPhysicalMaterial`, emissive controls, deterministic Canvas textures, independent PBR channels | Keeps bark readable beneath glow, avoids flat-color placeholders, and prevents albedo reuse across unrelated PBR channels |
| Runtime structure | `THREE.Group` pivots plus `userData.sculptRuntime` maps | Keeps nodes, meshes, sockets, collider proxies, and destruction groups addressable for animation and physics |
| Visual QA | Browser screenshots, custom comparison sheets, semantic feature gates | Makes visual evidence—not code inspection—the acceptance authority |
| Integration QA | Deterministic renderer/target/layer/view/performance snapshots | Detects host-only rendering regressions without adding a browser runtime dependency or manufacturing an AI pass |
| Variant engine | `copy`, SHA-256 seed derivation, `random.Random`, rejection sampling | Creates reproducible variants and retries samples until constraints pass |
| Verification | `unittest`, `node:test`, `tempfile`, `subprocess`, `compileall`, machine-readable proof runs | Tests Python APIs, MCP stdio server, and end-to-end generation, then publishes bounded, hashed evidence without third-party test tools |

### Dependency Model

The Python workflow and MCP server have zero required PyPI or npm dependencies. Python scripts operate on JSON and images; the MCP server runs on Node.js 22+ built-ins; generated TypeScript expects the target application to already depend on `three`.

The browser, TypeScript compiler, bundler, and Three.js version belong to the target project. The plugin intentionally does not install Playwright or Chromium solely for screenshots.

## Workflow, Script by Script

| Script | Responsibility |
| --- | --- |
| `prove.py` | Run the six network-free repository gates and optionally emit a bounded, machine-readable proof result |
| `doctor.py` | Run the read-only first-clone health check, including plugin, policy, sample, runtime, duplicate-install, and production-matrix status |
| `audit_script_policy.py` | Compare every Python executable with the network-disabled trust inventory in `script-policy.json` |
| `verify_capability_proof.py` | Bind release metadata, upstream provenance, capability claims, evidence files, tests, production matrices, and public CI into one read-only proof |
| `local_vlm_preset.py` | Validate offline Ollama & Apple Silicon MLX VLM preset registries, build deterministic local reviewer requests, and parse strict SHA-bound verdicts without network I/O |
| `sculpt.py` | Provide the unified command surface for the adaptive modular workflow |
| `sculpt_manifest.py` / `sculpt_modules.py` | Manage v4 root manifests and independently authored module specs |
| `sculpt_geometry.py` | Share the supported procedural geometry registry between validation and TypeScript generation |
| `sculpt_module_state.py` / `sculpt_module_review.py` | Enforce module reuse, correction batches, multi-view evidence, critical-feature vetoes, and build/runtime receipts |
| `probe_reference_image.py` | Detect image format, dimensions, aspect ratio, and basic technical risks |
| `new_pre_spec_assessment.py` | Create a complexity assessment and minimum quality contract |
| `new_sculpt_spec.py` | Create the versioned `ObjectSculptSpec` skeleton |
| `validate_sculpt_spec.py` | Validate structure, references, quality depth, action readiness, PBR intent, pass state, and Sculpt DNA |
| `sculpt_pass_orchestrator.py` | Lock deeper passes until prior visual evidence and reviews succeed |
| `generate_threejs_factory.py` | Emit the unlocked TypeScript Three.js factory and look-dev lights |
| `extract_reference_pbr.py` | Infer reference-derived PBR evidence from an auto or validated material region and record its source/crop identity |
| `make_visual_comparison_sheet.py` | Package reference and render into one AI-reviewable PNG |
| `visual_feature_gate.py` | Enforce critical and important semantic feature thresholds |
| `append_sculpt_review.py` | Record AI-vision scores, mismatches, evidence, and correction decisions |
| `sculpt_dna.py` | Initialize, validate, and generate deterministic constraint-safe variants |
| `sculpt_dna_core.py` | Shared DNA schema, target resolver, constraints, invariants, sampling, and provenance |
| `visual_regression_matrix.py` | Verify the deterministic base/variant viewpoint matrix against current SHA-bound latest-pass reviews |
| `render_integration_contract.py` | Compare a versioned contract with standalone and host runtime snapshots using stable typed checks and explicit exit codes |

For a source that contains several materials, select exactly one region in
source pixels or normalized coordinates:

```bash
python3 scripts/sculpt.py pbr reference.png \
  --out-dir generated/pbr \
  --material-id stone \
  --crop-normalized 0.12 0.18 0.36 0.44 \
  --material-crop-confirmed \
  --url-prefix /textures/stone \
  --report generated/pbr/report.json
```

Use `--crop-pixels X Y WIDTH HEIGHT` instead when exact source pixels are
known. The extractor rejects conflicting, out-of-bounds, tiny,
background-heavy, or high mixed-material-risk regions. Its report and
`referencePbr` patch preserve the requested units, resolved pixel/normalized
coordinates, source dimensions, source SHA-256, and deterministic crop
identity. Omitting both crop flags keeps the existing automatic foreground
path.

## Requirements

- Claude Code, OpenAI Codex, GitHub Copilot CLI, or any `SKILL.md` / MCP-compatible coding agent.
- Python 3.10 or newer.
- Node.js 22 or newer (optional — required only for the zero-dep Visual Regression MCP server or `tools/build-demo-video.mjs`).
- A Three.js browser project for generated model implementation.
- React 18/19 and React Three Fiber 8/9 only when using the optional R3F adapter.
- A rendered screenshot and AI-vision review (cloud agent vision or local Ollama / Apple Silicon MLX VLM) for visual acceptance.

For non-PNG source images on platforms without macOS `sips`, convert the input to an RGB/RGBA PNG before PBR extraction or comparison-sheet generation.

## Install

Use exactly one installation source per agent.

**Claude Code:**

```bash
claude plugin marketplace add hyeonsangjeon/threejs-sculpt-dna
claude plugin install threejs-sculpt-dna@threejs-sculpt-dna
# or local checkout: claude --plugin-dir .
```

**OpenAI Codex:**

Load `.codex-plugin/plugin.json` (which bundles `./skills/` and `./.mcp.json`), or register the MCP server directly via `codex mcp add`.

**GitHub Copilot CLI:**

```bash
copilot plugin install hyeonsangjeon/threejs-sculpt-dna
copilot plugin list
```

Do not also install the same plugin from a marketplace or local path. Duplicate
cached copies can shadow one another and make upgrades appear stale.
From a cloned checkout, `python3 scripts/doctor.py` warns when it detects more
than one `threejs-sculpt-dna` installation.

<details>
<summary>Optional repository marketplace install</summary>

The repository also carries a decentralized marketplace manifest for teams
that prefer a registered catalog:

```bash
copilot plugin marketplace add hyeonsangjeon/threejs-sculpt-dna
copilot plugin install threejs-sculpt-dna@threejs-copilot-plugins
copilot plugin list
```

Remove a direct or local copy before choosing this source.

</details>

Start a new Copilot CLI session, then verify the skills:

```text
/skills list
```

Copilot caches installed plugins. Contributors using the local-only mode should
reinstall that path after modifying the plugin:

```bash
copilot plugin install "$(pwd)"
```

See GitHub's [plugin authoring guide](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/plugins-creating) and [CLI plugin reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-plugin-reference).

## Base Reconstruction Quick Start

Probe the image:

```bash
python3 scripts/probe_reference_image.py ./reference/object.png
```

Create an assessment and spec:

```bash
python3 scripts/new_pre_spec_assessment.py "Reference Object" \
  --image ./reference/object.png \
  --complexity moderate \
  --out assessment.json

python3 scripts/new_sculpt_spec.py "Reference Object" \
  --image ./reference/object.png \
  --assessment assessment.json \
  --out object-sculpt-spec.json
```

Complete the observed fields and quality contract, then validate:

```bash
python3 scripts/validate_sculpt_spec.py object-sculpt-spec.json
python3 scripts/validate_sculpt_spec.py object-sculpt-spec.json --strict-quality
```

Check the unlocked pass and generate its factory:

```bash
python3 scripts/sculpt_pass_orchestrator.py status object-sculpt-spec.json
python3 scripts/generate_threejs_factory.py object-sculpt-spec.json \
  --out src/createReferenceObjectModel.ts
```

Render the model, capture a screenshot, and create the review artifact:

```bash
python3 scripts/make_visual_comparison_sheet.py \
  --reference ./reference/object.png \
  --render ./screenshots/object-render.png \
  --out ./screenshots/object-comparison.png \
  --json
```

After AI-vision review, record the pass:

```bash
python3 scripts/append_sculpt_review.py object-sculpt-spec.json \
  --pass-id blockout \
  --fidelity 0.82 \
  --action continue \
  --summary "Silhouette and primary proportions meet the blockout gate." \
  --render-screenshot ./screenshots/object-render.png \
  --comparison-image ./screenshots/object-comparison.png \
  --ai-vision-score 0.82 \
  --layer-scores-json '{"silhouetteProportion":0.84,"componentStructure":0.81,"formDetail":0.76,"materialSurface":0.72,"lightingCamera":0.8}' \
  --feature-reviews-json ./reviews/blockout-features.json \
  --ai-vision-notes "Primary shape passes; meso detail remains deferred." \
  --in-place
```

Repeat the locked render, comparison, review, and pipeline-sync loop for
`structural-pass`, `form-refinement`, `material-pass`, and `surface-pass`.
Production Sculpt DNA generation remains blocked until the evidence-backed
`reviewHistory` completes that sequence.

`append_sculpt_review.py` SHA-256-binds every local reference, render, and
comparison file. Pipeline sync, strict validation, and production variant
generation recompute those hashes, so overwriting a reviewed capture invalidates
the pass. URL, data, blob, and session-artifact evidence is retained as
`remote-unverified` record-only evidence. It cannot complete a production pass.

## Sculpt DNA Quick Start

Initialize conservative starter controls:

```bash
python3 scripts/sculpt_dna.py init object-sculpt-spec.json --in-place
```

Edit `sculptDNA.parameters` into object-specific controls, then validate both layers:

```bash
python3 scripts/sculpt_dna.py validate object-sculpt-spec.json
python3 scripts/validate_sculpt_spec.py object-sculpt-spec.json
```

After the base sculpt has completed through `surface-pass`, generate eight production variants:

```bash
python3 scripts/sculpt_dna.py generate object-sculpt-spec.json \
  --out-dir ./variants \
  --count 8 \
  --seed 1337
```

For an early, explicitly non-promotable design-space contact sheet, add
`--preview`. Preview provenance records the missing base passes. Every result
remains blocked pending its own visual review:

```bash
python3 scripts/sculpt_dna.py curate object-sculpt-spec.json \
  --out-dir ./preview-variants \
  --count 3 \
  --pool-size 24 \
  --seed 1337 \
  --preview
```

The output directory contains:

```text
variants/
├── <target-id>-v001.json
├── <target-id>-v002.json
├── ...
└── sculpt-dna-manifest.json
```

Each variant can enter the normal pass-gated factory and screenshot workflow:

```bash
python3 scripts/validate_sculpt_spec.py variants/<target-id>-v001.json
python3 scripts/generate_threejs_factory.py variants/<target-id>-v001.json \
  --out src/createSelectedVariantModel.ts
```

### Deterministic visual regression matrix

Add the optional `visualRegressionMatrix` v1 block to the curated manifest to
name required viewpoints, bind each one to an authoritative pass, record
expected render/comparison path templates, and select semantic feature reviews.
Then verify the base plus every promoted variant:

```bash
python3 scripts/visual_regression_matrix.py \
  object-sculpt-spec.json \
  variants/sculpt-dna-manifest.json \
  --out variants/visual-regression-report.json \
  --summary
```

For a one-off run without manifest configuration, repeat
`--viewpoint VIEWPOINT_ID=PASS_ID`. The report is deterministic: base first,
variant IDs and viewpoint IDs sorted, and summary keys ordered as `missing`,
`stale`, `passing`, `failing`. Exit status is `0` only when every cell passes,
`1` for a complete but non-passing matrix, and `2` for invalid input.

The matrix reuses strict local SHA-256 evidence checks, latest-per-pass review
selection, sculpt-pass completion, layer thresholds, and semantic feature
gates. It never converts pixel metrics into visual approval. See the
[manifest, report, and additive migration schema](skills/sculpt-dna-variants/references/visual-regression-matrix.md).

## Verify a model inside a host app

A standalone turntable can look correct because rotation eventually reveals
every emissive branch. A host app can still hide that branch from a fixed
camera, exclude it from a selective bloom layer, place an oversized occlusion
proxy in front of it, add a second output transform, or let hero lights spill
into the town. Verify the exact standalone and host configurations after
optimization and before production acceptance.

Create three JSON files:

1. `render-integration-contract.json` — stable IDs, renderer policy, required
   targets/layers/lights/views/semantics, and budgets.
2. `standalone-snapshot.json` — telemetry captured from the accepted standalone
   scene.
3. `host-snapshot.json` — the same telemetry captured inside the host app.

This complete minimal v1 contract is ready to copy and paste for the committed
Repolis bindings. Replace its IDs, paths, hashes, and thresholds for your
asset:

```json
{
  "schemaVersion": "1.0",
  "kind": "render-integration-contract",
  "contractId": "repolis-host-minimal",
  "asset": {
    "assetId": "repolis-tree",
    "profileId": "repolis-living-archive",
    "source": {
      "path": "examples/repolis-tree/object-sculpt-spec.json",
      "sha256": "9556e708ace61dbd2a4128700e41ec8dac3d0c930f0e85e09cc2915013aa40d8"
    },
    "factory": {
      "path": "examples/repolis-hero/repolis-output/createRepolisHero.js",
      "sha256": "65bd7fc76013ee0f11898174095556d581be64ea8f15e76e090fb8955a17d0e3"
    }
  },
  "renderer": {
    "toneMapping": "ACESFilmicToneMapping",
    "outputColorSpace": "SRGBColorSpace",
    "standaloneExposure": 1.0,
    "maxHostExposureDelta": 0.05,
    "outputPassCount": 1,
    "maxPixelRatio": 2.0
  },
  "renderTargets": [
    {
      "id": "hero-bloom",
      "type": "HalfFloatType",
      "colorSpace": "LinearSRGBColorSpace",
      "depthBuffer": false,
      "minScale": 0.5,
      "maxScale": 1.0,
      "maxPixels": 2073600
    }
  ],
  "selectiveRendering": {
    "layers": [
      {
        "id": "hero-bloom",
        "index": 1,
        "owner": "repolis-hero",
        "requiredMembers": ["hero-emissive"],
        "forbiddenMembers": ["town"]
      }
    ],
    "lights": [
      {
        "id": "hero-energy-light",
        "owner": "repolis-hero",
        "requiredLayers": ["hero"],
        "forbiddenLayers": ["town"],
        "maxTownSpill": 0.01
      }
    ]
  },
  "views": [
    {
      "id": "front",
      "cameraId": "repolis-front",
      "minCoverage": 0.35,
      "maxCoverage": 0.65,
      "minP50Luminance": 0.2,
      "maxP90Luminance": 0.9,
      "requiredSystems": [
        {
          "id": "hero-emissive",
          "mustBeVisible": true,
          "minCoverage": 0.03,
          "minP50Luminance": 0.2
        },
        {
          "id": "hero-occlusion-proxy",
          "mustBeVisible": false,
          "maxCoverage": 0.12
        },
        {
          "id": "town",
          "mustBeVisible": true,
          "minCoverage": 0.18,
          "minP50Luminance": 0.12
        }
      ]
    }
  ],
  "angleConsistency": {
    "viewIds": ["front"],
    "minCoverageToMedian": 0.88,
    "maxP90LuminanceSpread": 0.1,
    "forbidBlackFrames": true,
    "forbidClipping": true
  },
  "townExposure": {
    "semanticSystemId": "town",
    "viewIds": ["front"],
    "maxP50LuminanceDelta": 0.03
  },
  "performance": {
    "maxCalls": 180,
    "maxTriangles": 900000,
    "minFps": 50.0,
    "maxFrameTimeP50Ms": 18.0,
    "maxFrameTimeP95Ms": 25.0,
    "maxDirectionCallsSpread": 20,
    "maxDirectionTrianglesSpread": 100000,
    "maxDirectionFrameTimeP95SpreadMs": 4.0
  },
  "errors": {
    "maxConsoleErrors": 0,
    "maxNetworkErrors": 0
  }
}
```

Run the three-angle deterministic demonstration directly from the repository
root. Its values are illustrative only, not claimed live measurements:

```bash
python3 scripts/render_integration_contract.py \
  examples/render-integration-contract/render-integration-contract.json \
  examples/render-integration-contract/standalone-snapshot.json \
  examples/render-integration-contract/host-snapshot.json \
  --out /tmp/integration-report.json \
  --summary
```

The sample exits `0` and prints this summary to stderr; the full JSON is written
to `/tmp/integration-report.json`:

```text
PASS
checks: total=211 missing=0 stale=0 passing=211 failing=0
```

Exit `1` means the inputs were valid but at least one check is `missing`,
`stale`, or `failing`. Exit `2` means malformed, unsafe, non-finite,
unsupported-schema, or identity-inconsistent input. Without `--out`, the JSON
report is printed to stdout.

- `tone-mapping-count`: the host usually added a second `OutputPass` or nested
  composer; keep exactly one output transform.
- `town-light-spill`: a declared hero light targets the town layer or its
  measured town contribution exceeds the contract; fix light ownership/layers.
- `view-coverage`: a fixed host camera, layer mask, clipping plane, or occlusion
  proxy pushed the hero/view coverage outside its declared range.

Coverage and luminance are diagnostic gates. A passing integration report does
not approve visual quality; AI vision remains the final visual authority. See
the [full v1 schema and browser probe guide](skills/object-to-threejs-procedural/references/render-integration-contract.md)
and the committed
[`browser-snapshot-helper.js`](examples/render-integration-contract/browser-snapshot-helper.js).

## Quality Gates

The workflow blocks progress when:

- the reference does not expose enough silhouette or depth information
- the quality contract is too generic for the object
- component hierarchy or attachment contracts are too shallow
- material response is flat, aliased across PBR channels, or unsupported by source evidence
- a future build pass is requested before the current pass receives visual approval
- the global visual score is acceptable but a critical semantic feature fails
- Sculpt DNA targets protected semantic fields
- a variant violates declared constraints or invariants
- a promoted base/variant viewpoint cell is missing, stale, or rejected by AI-vision layer or semantic gates
- a host integration contract reports stale bindings, missing runtime telemetry, renderer/layer/view drift, performance regressions, or runtime errors

## Project Layout

```text
plugin.json
.mcp.json
.claude-plugin/
├── plugin.json
└── marketplace.json
.codex-plugin/
└── plugin.json
adapters/
├── mcp-visual-regression/
│   ├── bin/server.mjs
│   ├── src/
│   └── test/server.test.mjs
└── react-three-fiber/
    └── ...
presets/
└── vlm/
    └── local-vlm-presets.json
tools/
└── build-demo-video.mjs
skills/
├── object-to-threejs-procedural/
│   ├── SKILL.md
│   └── references/
└── sculpt-dna-variants/
    ├── SKILL.md
    └── references/
scripts/
├── local_vlm_preset.py
├── prove.py
├── render_integration_contract.py
├── sculpt_dna.py
├── sculpt_dna_core.py
├── visual_regression_matrix.py
└── ...
examples/
├── proof-lab/
│   └── ...
├── render-integration-contract/
│   ├── render-integration-contract.json
│   ├── standalone-snapshot.json
│   ├── host-snapshot.json
│   └── expected-integration-report.json
└── repolis-tree/
    └── ...
tests/
├── test_local_vlm_presets.py
├── test_mcp_visual_regression.py
├── test_render_integration_contract.py
├── test_sculpt_dna.py
└── test_visual_regression_matrix.py
```

## Test

```bash
python3 scripts/prove.py --output proof-run.json
```

The six-gate proof includes compilation and the full test suite. Contracts cover
DNA derivation, schema validation, deterministic region-aware PBR extraction,
bounded proof output, immutable-target rejection, deterministic generation,
evidence reset, manifest output, matrix ordering/classification/latest-review
precedence, render-integration safety/classification/cwd determinism, generated
TypeScript metadata, release-image dimensions, file-size budgets, EXIF
removal, and inherited-asset exclusion.

</details>

## Limitations

- One image cannot reveal exact hidden geometry or manufacturing dimensions.
- PBR extraction is evidence-driven inference, not exact inverse rendering.
- Transparent glass, smoke, liquids, fur, and fine cloth may require more references or a reduced target.
- Complex generated primitives such as lathe, tube, curve sweep, extrude, and instanced clusters still require object-specific hand refinement.
- Variant constraints protect declared semantics, but visual acceptance still requires fresh browser evidence.

## Reference

- [Vinh Hiển's MIT-licensed Three.js Object Sculptor](https://github.com/vinhhien112/Three.js-Object-Sculptor-Codex-Plugin)

## License

MIT
