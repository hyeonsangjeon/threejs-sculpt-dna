# MCP Headless Visual Regression

Use the optional `threejs-sculpt-dna-visual-regression` stdio MCP server (`./adapters/mcp-visual-regression/bin/server.mjs`) to run reference probing, headless browser capture, side-by-side comparison sheets, Sculpt DNA matrix checks, capability proofs, and local VLM preset lookups directly from Claude Code, OpenAI Codex, or GitHub Copilot CLI.

The MCP server accelerates capture, hashing, and deterministic gates, but it does **not** weaken the review contract: deterministic diagnostics remain veto-only, and every visual acceptance (`continue`) still requires a fresh independent vision verdict bound to the exact `comparisonSha256`.

## 3-Line Setup Snippets

### Claude Code

```bash
claude plugin marketplace add hyeonsangjeon/threejs-sculpt-dna
claude plugin install threejs-sculpt-dna@threejs-sculpt-dna
# Auto-loads .claude-plugin/plugin.json (skills + ${CLAUDE_PLUGIN_ROOT} MCP server)
```

### OpenAI Codex

```bash
codex mcp add threejs-sculpt-dna-visual-regression -- \
  node ./adapters/mcp-visual-regression/bin/server.mjs
# Or load .codex-plugin/plugin.json, which references ./.mcp.json automatically
```

### GitHub Copilot CLI

```bash
copilot plugin install hyeonsangjeon/threejs-sculpt-dna
# Auto-loads skills and ./.mcp.json (threejs-sculpt-dna-visual-regression)
# Optional marketplace alias: threejs-sculpt-dna@threejs-copilot-plugins
```

## Tool Reference (6 Tools)

| Tool | Purpose | Backing Script / Runtime |
| --- | --- | --- |
| `sculpt_probe_reference` | Inspect a local reference image for dimensions, aspect ratio, sharpness, exposure, and `technicalSuitability` (`pass`/`conditional`/`reject`). | `scripts/probe_reference_image.py` |
| `sculpt_render_preview` | Capture headless browser screenshots of a procedural Three.js or React Three Fiber preview from named camera viewpoints without altering the scene contract. | Zero-dependency Node 22+ built-in `WebSocket` speaking Chrome DevTools Protocol (CDP) directly to local Chrome/Chromium (`CHROME_BIN` or standard macOS/Linux paths) over an ephemeral `127.0.0.1` static server (no Playwright or Puppeteer required; never silently downloads browsers) |
| `sculpt_compare_visual` | Build a no-crop side-by-side contact sheet, compute SHA-256 evidence digests, run veto-only silhouette/framing diagnostics, and optionally pair a local VLM review preset. | `scripts/make_visual_comparison_sheet.py` / `scripts/sculpt.py compare` |
| `sculpt_check_regression_matrix` | Verify deterministic base/variant viewpoint coverage, SHA-bound evidence manifests, and latest-per-pass reviews across a Sculpt DNA family. | `scripts/visual_regression_matrix.py` |
| `sculpt_run_proof` | Run the offline 6-check capability proof runner and return structured pass/fail statuses with output SHA-256 digests. | `scripts/prove.py` |
| `sculpt_vlm_preset` | List or resolve offline Ollama and Apple Silicon MLX VLM review presets and emit zero-cloud reviewer commands and verdict prompt envelopes. | `scripts/local_vlm_preset.py` |

## Practical Agent Loop

1. **Probe the source image** with `sculpt_probe_reference` before writing `assessment.json` or `object-sculpt.json`. Stop or ask for a clearer image when suitability is `reject`.
2. **Capture named views** after building a module or assembled pass via the host browser tool or `sculpt_render_preview` (zero-dependency Node 22+ built-in `WebSocket` speaking CDP directly to local Chrome/Chromium via `CHROME_BIN` or standard macOS/Linux paths over an ephemeral `127.0.0.1` static server — no Playwright or Puppeteer required).
3. **Package comparison evidence** with `sculpt_compare_visual` to produce the no-crop contact sheet, immutable SHA-256 evidence manifest, and veto-only silhouette diagnostics. Fix framing or silhouette vetoes before spawning any reviewer.
4. **Run independent vision review** using a fresh vision reviewer sub-agent or an offline local model resolved by `sculpt_vlm_preset` (see [local Ollama / Apple Silicon MLX VLM presets](local-vlm-presets.md)). Record the verdict unchanged through `sculpt.py module review` or `sculpt.py review --verdict-json`.
5. **Verify variant families** with `sculpt_check_regression_matrix` after Sculpt DNA `generate` or `curate` runs so every promoted variant carries fresh, SHA-bound multi-view evidence.
6. **Confirm repository health** with `sculpt_run_proof` before release or pull-request handoff.

## Policy & Safety Boundaries

- **Offline Python policy preserved:** Every script under `scripts/*.py` stays strictly network-disabled (`scripts/audit_script_policy.py`); the MCP adapter executes local scripts/runtimes only and never uploads references to external cloud APIs.
- **Veto-only diagnostics:** Pixel metrics, overlays, and runtime snapshots returned by `sculpt_compare_visual` or `sculpt_check_regression_matrix` can block a pass, never approve one.
- **Fail-closed independence:** Keep distinct `builder.contextId` and `reviewer.contextId` values and never let a builder rewrite or inflate a reviewer verdict.
