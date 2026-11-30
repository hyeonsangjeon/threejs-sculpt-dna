# Roadmap

`threejs-sculpt-dna` turns reference images into quality-gated procedural Three.js assets and deterministic design families.

The roadmap prioritizes reproducibility, visual evidence, action-ready hierarchy, and honest limits over one-shot output volume.

## Current: 0.7.x

- Cross-agent `SKILL.md` + `.mcp.json` packaging for Claude Code
  (`.claude-plugin/`), OpenAI Codex (`.codex-plugin/`), and GitHub Copilot CLI
  (`plugin.json` + `.github/plugin/marketplace.json`)
- Zero-dependency headless visual regression MCP server
  (`@threejs-sculpt-dna/mcp-visual-regression`, Node.js 22+, 6 tools, direct
  CDP capture, loopback static server)
- Local Ollama & Apple Silicon MLX VLM review presets
  (`presets/vlm/local-vlm-presets.json`, strictly offline
  `scripts/local_vlm_preset.py`, loopback-only VLM client boundary, zero cloud
  APIs)
- Reproducible 20-second split-screen workflow demo builder
  (`tools/build-demo-video.mjs`) and 4-panel workflow storyboard poster
  (`assets/sculpt-dna-workflow-preview.png`)
- reference suitability and complexity assessment
- versioned `ObjectSculptSpec`
- v4 root manifests, independently authored modules, adaptive v3.1 passes,
  module reuse, correction batches, and build/runtime receipts
- shared validation/generation geometry registry for compound, swept, lofted,
  fitted, branched, scattered, instanced, modified, and sculpted surfaces
- explicit schema-v2 Sculpt DNA compatibility lane
- locked sculpt passes with multi-view browser and AI-vision evidence
- generated PBR channels and Three.js factory scaffolds
- region-aware PBR extraction with pixel/normalized crop provenance, source
  hashes, and mixed-background/material rejection
- action-ready pivots, sockets, collider proxies, and destruction groups
- Sculpt DNA constraints, invariants, deterministic provenance, and preview mode
- Coverage Curator
- deterministic base/variant visual regression matrix with SHA-bound latest-review, layer, and semantic checks
- read-only first-clone doctor and machine-audited executable trust policy
- PR quality CI for all plugin, MCP, preset, skill, script, documentation, and browser-example surfaces
- machine-readable capability proof (14 claims), exact upstream lineage, and a fair
  same-input blinded comparison protocol
- one-command offline proof runner and a source-linked public Proof Lab
- one-command installs from the canonical GitHub repository for Claude Code, Codex, and Copilot CLI
- optional React Three Fiber adapter with deterministic prop rebuilds,
  `useFrame` delegation, action-ready runtime access, and exact-once cleanup
- live R3F integration reusing the plain Brick production factory
- isolated capture processes and capture-only WebGL drawing-buffer preservation
- additive Render Integration Contract v1 for deterministic standalone/host renderer, target, layer/light, fixed-view, semantic, exposure, performance, and error checks
- Repolis Living Archive flagship and reproducible capture pipeline

## 0.7.x — Next reproducible quality

### Published same-input benchmark

- preregister a license-compatible six-reference comparison set
- freeze equal model/tool/time/runtime budgets for both workflows
- publish every raw output, failure, receipt, hash, and environment version
- use blinded reviewers and the committed critical-veto scoring protocol
- keep comparative visual claims blocked until the protocol's threshold passes

### Coverage Curator 2

- combine parameter-space and render-space diversity
- expose why each candidate was selected
- detect visually redundant controls
- support user-prioritized semantic dimensions

## 0.8 — Multi-reference and additional runtime adapters

- front/side/back reference fusion with explicit confidence
- optional GLB export after procedural generation
- physics adapters for Rapier and Cannon
- animation helpers for pivots, sockets, bend chains, and material states
- deterministic destruction and debris helpers

## 1.0 criteria

- stable ObjectSculptSpec and Sculpt DNA schemas
- documented migration policy
- Linux, macOS, and Windows image-processing paths
- reproducible examples for botanical, hard-surface, architectural, and scene-layer challenges
- automated marketplace validation
- complete installation, security, contribution, and release documentation

## Not planned

- claiming exact photogrammetry from one image
- silently downloading third-party mesh packs
- accepting variants that bypass base sculpt or visual evidence gates
- replacing technical artists for production assets that require manual topology, UV, rigging, or fabrication accuracy

## Proposing roadmap changes

Open a feature request describing:

1. the user problem
2. why existing spec fields or scripts are insufficient
3. the expected workflow and output
4. compatibility and migration impact
5. how the result can be verified
