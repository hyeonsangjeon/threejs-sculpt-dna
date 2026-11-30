# Changelog

All notable changes to `threejs-sculpt-dna` are documented here.

## [Unreleased]

## [0.7.0] - 2026-11-30

### Added

- **Cross-agent packaging (Claude Code · OpenAI Codex · GitHub Copilot CLI):**
  Added `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, and
  root `.mcp.json` while keeping `plugin.json`, `.codex-plugin/plugin.json`,
  `.github/plugin/marketplace.json`, and both `SKILL.md` skills synchronized at
  `0.7.0`.
- **Zero-dependency Headless Visual Regression MCP server:** Added
  `@threejs-sculpt-dna/mcp-visual-regression` (`adapters/mcp-visual-regression`)
  built exclusively on Node.js 22+ built-ins with zero runtime or dev
  dependencies. Exposes 6 stdio MCP tools (`sculpt_probe_reference`,
  `sculpt_render_preview`, `sculpt_compare_visual`,
  `sculpt_check_regression_matrix`, `sculpt_run_proof`, `sculpt_vlm_preset`),
  direct Chrome DevTools Protocol capture over built-in `WebSocket`, an
  isolated loopback static server, Node + Python test suites, and a dedicated
  `mcp-visual-regression` CI job.
- **Local Ollama & Apple Silicon MLX VLM presets:** Added
  `presets/vlm/local-vlm-presets.json` (7 curated Ollama and 4-bit MLX presets),
  strictly offline `scripts/local_vlm_preset.py` (registry validation, request
  envelope generation, and SHA-bound verdict parsing under `script-policy.json`),
  a loopback-only VLM client guard in `adapters/mcp-visual-regression/src/vlm-client.mjs`
  (`127.0.0.1` / `localhost` / `::1` only, `redirect: "error"`, zero cloud APIs),
  dedicated unit tests, and skill references (`mcp-visual-regression.md`,
  `local-vlm-presets.md`).
- **Top-of-fold showcase & reproducible 20s demo builder:** Added zero-dep
  `tools/build-demo-video.mjs` (builds a 20-second 1280×720 H.264 split-screen
  MP4 locally into ignored `dist/`), committed the 1200×675 metadata-free
  4-panel workflow storyboard poster (`assets/sculpt-dna-workflow-preview.png`),
  added `.gitignore` video exclusions (`*.mp4`, `*.mov`, `*.mkv`, `*.webm`),
  and added asset/binary guard tests.

### Changed

- Rebranded `README.md` and `docs/USER_GUIDE.md` around the cross-agent
  `SKILL.md` + MCP bundle, featuring the Repolis World Tree production story,
  one-command installs for Claude Code / OpenAI Codex / GitHub Copilot CLI,
  3-line MCP setup snippets, and local Ollama / Apple Silicon MLX guidance.
- Expanded `capability-proof.json` and `docs/VERIFIED_CAPABILITIES.md` to `0.7.0`
  with 14 source-linked capability claims, 42 network-disabled Python scripts,
  305+ discovered Python contracts, and CI path triggers for
  `.claude-plugin/**`, `.mcp.json`, and `presets/**`.

### Fixed

- Fixed Python 3.13–3.15 symlink-loop resolution in
  `scripts/render_integration_contract.py` (`resolve_cli_path` resolves with
  `strict=True` before falling back to `strict=False` on `FileNotFoundError`,
  ensuring symlink cycles fail deterministically with `ContractInputError`).

## [0.6.0] - 2026-07-31

### Added

- Added an optional `@threejs-sculpt-dna/react-three-fiber` adapter for both
  plain generated `Object3D` factories and structured flagship results.
- Added commit-phase allocation, canonical seed/variant/stage rebuild keys,
  `useFrame` delegation, nodes/meshes/instances/sockets/colliders/destruction
  maps, immutable stats, and idempotent detach/dispose behavior, including a
  duplicate-safe resource fallback for plain `Object3D` factories.
- Added seven React Three Test Renderer contracts covering mount, frame
  advancement, stable semantic props, prop rebuilds, React 19 StrictMode,
  factory binding, invalid output, and cleanup behavior.
- Added a live React Three Fiber demo that reuses the Brick production factory,
  exposes live runtime metrics and articulation, and tracks a real roof socket.
- Exposed that unchanged Brick factory through a private, source-only file
  package so clean consumers install its runtime boundary without copying it.
- Added two real-factory Node integration contracts and seven offline Python
  repository contracts for the optional adapter boundary.

### Changed

- Made the canonical repository a one-command Copilot install while retaining
  the repository marketplace as an optional team-catalog path.
- Expanded the capability proof to 11 source-linked claims, 295 Python tests,
  six browser builds, and a dedicated locked adapter package job.
- Upgraded all GitHub-owned workflow actions to their current Node 24-backed
  major releases while preserving commit-SHA pinning.
- Published the React runtime at `/react/` and linked it from the flagship,
  README, user guide, verified capability matrix, and Proof Lab.

## [0.5.2] - 2026-07-31

### Added

- Added region-aware reference PBR extraction with mutually exclusive pixel or
  normalized crops, strict bounds/minimum-size validation, background and
  mixed-material suitability gates, deterministic crop identities, source
  SHA-256/dimension provenance, and preserved no-crop behavior.
- Added `scripts/prove.py`, a single network-free command that executes six
  fail-closed repository gates and can emit a versioned JSON result with
  bounded output previews, complete-stream hashes, and hashes binding its
  capability, policy, and plugin inputs.
- Added the dependency-free public Proof Lab, which renders the committed
  capability contract and CI-generated proof result, links each claim to
  source evidence, exposes failures, and states the proof's limits.
- Added 13 Python contracts for crop behavior and the proof runner, plus six
  Node data-contract tests for the Proof Lab.

### Changed

- Made the self-contained proof command the primary release and CI contract;
  quality CI now runs it directly and verifies five browser builds.
- Published Proof Lab at `/proof/` in the flagship Pages artifact and linked it
  from the Repolis runtime and top-level documentation.
- Made repository-local executable evidence the release authority. External
  catalogs and popularity counters are not inputs to the quality verdict.

## [0.5.1] - 2026-07-31

### Fixed

- Restored direct Markdown reachability from the reconstruction skill to all
  ten bundled reference documents, including the Render Integration Contract,
  so external Vally validation no longer classifies them as orphan files.
- Added a repository contract that fails when any bundled Skill reference is
  not directly linked from its `SKILL.md`.
- Aligned one consistent patch version across the Copilot, Codex,
  marketplace, capability-proof, and verified-release surfaces.

## [0.5.0] - 2026-07-31

### Added

- Integrated modular reconstruction workflow with v4 root manifests,
  independent module specs, adaptive v3.1 passes, content/interface-hash reuse,
  correction batches, multi-view review, and generated build/runtime receipts.
- Shared validation/generation geometry registry covering compound assemblies,
  curve sweeps, lathes, extrusions, section lofts, fitted shells, branch
  networks, masked scatter, bounded instancing, modifiers, welded sculpted
  surfaces, special surfaces, and specialized face/hand regions.
- Explicit compatibility dispatch for the published Sculpt DNA schema-v2
  production lane alongside the adaptive v3.1/v4 modular kernel.
- Machine-readable capability proof, read-only proof verifier, exact upstream
  source provenance, verified capability matrix, and same-input blinded
  comparison protocol.
- Read-only first-clone doctor, executable script policy audit, security policy,
  community conduct guidance, and duplicate Copilot plugin detection.
- Committed 4-cell production visual regression matrices for the Brick and
  Seoul base-plus-variant families, recomputed by the release gate.
- Read-only PR quality CI covering plugin/docs/skills/scripts, Python
  contracts, generated TypeScript parsing, four browser builds, capture tests,
  and dependency audits.
- Dependency-free deterministic visual regression matrix for a base sculpt and
  promoted curated variants, with fixed viewpoint plans, expected evidence
  paths, SHA-256 freshness, latest-per-pass review precedence, required layer
  scores, selected semantic feature gates, stable JSON classification, and
  explicit CLI exit codes.
- Additive manifest/report schema documentation that keeps AI vision as final
  authority and leaves existing `ObjectSculptSpec`, production, release, and
  evidence gates unchanged.
- Dependency-free Render Integration Contract v1 CLI for comparing immutable
  asset bindings and standalone/host runtime snapshots, with deterministic
  missing/stale/passing/failing checks, strict unsafe/non-finite input
  rejection, and explicit exit codes.
- Renderer/output-pass/color-space/exposure/DPR, render-target, selective
  layer/light and town-spill, fixed-view semantic/angle/town-exposure,
  camera-direction performance, and console/network integration gates.
- Copy/paste host-app workflow, full schema/browser-probe reference, and a
  public Repolis-bound deterministic demonstration with a golden report.

### Changed

- Replaced the above-the-fold star request with an evidence-first release state:
  stars are treated as attention, while executable gates determine repository
  claims.
- Centralized pass/review policy contracts and reject non-finite JSON or
  fidelity values at mutation boundaries.
- Emit portable relative PBR evidence paths instead of workstation-specific
  absolute paths.
- Isolate Repolis capture with ephemeral ports and owned locks; preserve the
  WebGL drawing buffer only in capture mode and dispose normal-page resources.
- Separate dependency-free Python contracts from Brick's npm-backed runtime
  probes, then execute those probes after the locked browser dependency install
  so clean clones and CI do not depend on an undeclared local `node_modules`.
- Updated all Vite toolchains to 7.3.6-compatible locks with patched PostCSS
  and zero known npm audit findings at publication preparation time.

### Registry status

- Version 0.5.0 was published as a GitHub release. External catalog acceptance
  remained pending and was not implied by the source release.

## [0.4.3] - 2026-07-12

### Added

- `sculpt-dna-variants` with deterministic semantic controls, invariants, provenance, and Coverage Curator.
- Evidence-backed production gates and explicit non-promotable preview mode.
- Repolis Living Archive flagship with generated branch geometry, runtime PBR, 2,600 instanced leaves, moss, code glyphs, energy paths, sockets, colliders, and destruction groups.
- Reproducible browser capture pipeline for hero PNG, rotating GIF, staged screenshots, comparison evidence, and SHA-256 artifact manifest.
- Original-to-variants-to-flagship README progression.
- Brick Off-Road and Seoul Palace challenge preview families.
- Copilot marketplace manifest and complete installation/user guide.
- GitHub Pages interactive demo.

### Changed

- Renamed the public repository to `threejs-sculpt-dna`.
- Branded the project as `threejs-sculpt-dna — A GitHub Copilot Plugin`.
- Strengthened SKILL reference linking for marketplace validation.

### Marketplace submissions

- [github/copilot-plugins PR #57](https://github.com/github/copilot-plugins/pull/57)
- [github/awesome-copilot external plugin issue #2274](https://github.com/github/awesome-copilot/issues/2274)

[0.4.3]: https://github.com/hyeonsangjeon/threejs-sculpt-dna/releases/tag/v0.4.3
[0.5.0]: https://github.com/hyeonsangjeon/threejs-sculpt-dna/compare/v0.4.3...v0.5.0
[0.5.1]: https://github.com/hyeonsangjeon/threejs-sculpt-dna/compare/v0.5.0...v0.5.1
[0.5.2]: https://github.com/hyeonsangjeon/threejs-sculpt-dna/compare/v0.5.1...v0.5.2
[0.6.0]: https://github.com/hyeonsangjeon/threejs-sculpt-dna/compare/v0.5.2...v0.6.0
[0.7.0]: https://github.com/hyeonsangjeon/threejs-sculpt-dna/compare/v0.6.0...v0.7.0
[Unreleased]: https://github.com/hyeonsangjeon/threejs-sculpt-dna/compare/v0.7.0...HEAD
