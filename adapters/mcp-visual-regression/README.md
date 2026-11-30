# Three.js Sculpt DNA — MCP Visual Regression Server

`@threejs-sculpt-dna/mcp-visual-regression` is a **zero-dependency** Model Context Protocol (MCP) stdio server for Three.js Sculpt DNA. It exposes the repository's reference probing, deterministic headless Chrome WebGL capture, hash-bound visual comparison sheets, variant regression matrices, offline proof checks, and loopback-only local VLM evaluation to MCP-compatible coding agents.

## 3-Line Client Setup

### Claude Code

```bash
claude mcp add threejs-sculpt-dna-visual-regression \
  -- node /path/to/threejs-sculpt-dna/adapters/mcp-visual-regression/bin/server.mjs
# Verify: /mcp
```

### OpenAI Codex

```toml
# ~/.codex/config.toml
[mcp_servers.threejs_sculpt_dna]
command = "node"
args = ["/path/to/threejs-sculpt-dna/adapters/mcp-visual-regression/bin/server.mjs"]
```

### GitHub Copilot CLI

```json
// ~/.copilot/mcp-config.json
{
  "mcpServers": {
    "threejs-sculpt-dna": { "command": "node", "args": ["/path/to/threejs-sculpt-dna/adapters/mcp-visual-regression/bin/server.mjs"] }
  }
}
```

> Optional environment variables:
> - `CHROME_BIN`: explicit Chrome/Chromium binary path for `sculpt_render_preview`
> - `SCULPT_DNA_REPO_ROOT`: override the Three.js Sculpt DNA checkout root
> - `SCULPT_DNA_PYTHON_BIN`: override the `python3` executable path

## Tool Schema Reference

| Tool | Backing Script / Module | Key Inputs | Structured Output |
| --- | --- | --- | --- |
| `sculpt_probe_reference` | `scripts/probe_reference_image.py` | `imagePath` | `ok`, `probe` (`type`, `width`, `height`, `aspectRatio`, `technicalSuitability`, `warnings`) |
| `sculpt_render_preview` | `src/headless-renderer.mjs` | `targetPath`, `targetType` (`html-dir` \| `factory-module`), `outPath`, `viewport`, `queryParams`, `readyGlobal`, `camera`, `seed`, `variant`, `timeoutMs` | `ok`, `outPath`, `sha256`, `bytes`, `viewport`, `readyGlobalMatched`, `stats` |
| `sculpt_compare_visual` | `scripts/make_visual_comparison_sheet.py` (+ optional `src/vlm-client.mjs`) | `referencePath`, `renderPath`, `outSheetPath`, `includeDiagnostics`, `vlmPreset`, `runLocalVlm`, `reviewId`, `reviewType`, `passId`, `features` | `ok`, `comparisonImage`, `comparisonSha256`, `referenceSha256`, `renderSha256`, `fitDiagnostics`, optional `localVlm` verdict |
| `sculpt_check_regression_matrix` | `scripts/visual_regression_matrix.py` | `baseSpecPath`, `manifestPath`, `outReportPath`, `viewpoints`, `renderTemplate`, `comparisonTemplate`, `featureIds` | `ok`, `exitCode`, `outReportPath`, `report` (`cells`, `summary`, `authority`) |
| `sculpt_run_proof` | `scripts/prove.py` / `scripts/validate_sculpt_spec.py` | `mode` (`full-proof` \| `validate-spec`), `specPath`, `strictQuality`, `forPass` | `ok`, `mode`, `exitCode`, `result` |
| `sculpt_vlm_preset` | `scripts/local_vlm_preset.py` | `action` (`list` \| `show` \| `validate` \| `build-request` \| `parse-verdict`), `presetId`, `backend`, `comparisonSheetPath`, `comparisonSha256`, `rawResponse`, `reviewType`, `passId`, `specHash`, `reviewId` | `ok`, `action`, `exitCode`, `result` |

## Zero-Dependency Design

This package declares **zero runtime dependencies** and **zero devDependencies**. It runs directly on Node.js 22+ ESM using only built-in modules and globals:

- `node:readline`, `node:http`, `node:child_process` (`execFile` / `spawn`, shell-free), `node:crypto`, `node:fs/promises`, `node:path`, `node:test`, `node:assert`
- Built-in `globalThis.WebSocket` to drive Chrome DevTools Protocol (CDP) directly without Puppeteer or Playwright
- Built-in `globalThis.fetch` and `AbortSignal.timeout` for loopback-only local VLM requests
- Isolated ephemeral `127.0.0.1:0` static file serving with strict path traversal, symlink escape, and dotfile (`.git`) rejection

## Loopback-Only Local VLM Safety (Ollama & Apple Silicon MLX)

All Python scripts under `scripts/*.py` remain strictly offline and network-free under `script-policy.json`. When optional local VLM review is enabled (`runLocalVlm: true`), `src/vlm-client.mjs` enforces a strict loopback-only boundary in `parseLoopbackUrl(url)`:

- Only `http://` endpoints targeting `127.0.0.1`, `localhost`, or `[::1]` are accepted (e.g. Ollama `http://127.0.0.1:11434/api/chat` or Apple Silicon MLX `http://127.0.0.1:8080/v1/chat/completions`).
- All remote hosts, cloud APIs (`https://api.openai.com`), cloud metadata IPs (`http://169.254.169.254`), non-`http:` schemes, embedded credentials, and HTTP redirects (`redirect: "error"`) are rejected before any socket is opened.

## Running Tests

```bash
node --test adapters/mcp-visual-regression/test/server.test.mjs
```
