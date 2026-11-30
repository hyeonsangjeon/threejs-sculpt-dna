# Local Ollama & Apple Silicon MLX VLM Presets

Run independent visual reviews completely offline on your own machine with **zero cloud APIs**, **zero API keys**, and **zero reference-image egress**.

Because `scripts/audit_script_policy.py` keeps every script under `scripts/*.py` strictly network-disabled, `scripts/local_vlm_preset.py` never imports HTTP/socket clients or calls remote endpoints. Instead, it resolves curated Ollama and Apple Silicon MLX presets from `presets/vlm/local-vlm-presets.json`, builds deterministic loopback HTTP JSON request envelopes (`build-request`) bound to your comparison contact sheet and `comparisonSha256`, and parses raw local model responses into canonical SHA-bound verdict JSON (`parse-verdict`).

## Preset Catalog

### Ollama (Cross-Platform macOS / Linux / Windows)

| Preset ID | Tier | Recommended RAM | Best For |
| --- | --- | --- | --- |
| `ollama-qwen2.5vl-7b` | `balanced` | `16 GB` | Default cross-platform local VLM for balanced silhouette, component structure, and material review via Ollama |
| `ollama-qwen2.5vl-32b` | `reference-fidelity` | `32 GB` | High-precision Ollama preset for `reference-fidelity` surface detail, material response, and multi-view visual gates |
| `ollama-llama3.2-vision-11b` | `balanced` | `16 GB` | Alternative balanced cross-platform Ollama vision preset for independent comparison-sheet inspection |
| `ollama-gemma3-12b` | `fast` | `16 GB` | Fast local multimodal critique via Ollama suited to blockout silhouettes and rapid structural iteration |

### Apple Silicon MLX (`mlx-vlm`, 4-bit Quantized)

| Preset ID | Tier | Recommended RAM | Best For |
| --- | --- | --- | --- |
| `mlx-qwen2.5vl-7b-4bit` | `balanced` | `16 GB` | Default Apple Silicon unified-memory MLX preset serving 4-bit Qwen2.5-VL over a loopback OpenAI-compatible endpoint |
| `mlx-qwen2.5vl-32b-4bit` | `reference-fidelity` | `32 GB` | High-precision 4-bit Apple Silicon MLX preset for `reference-fidelity` form, material, and lighting verification |
| `mlx-gemma3-12b-4bit` | `fast` | `16 GB` | Fast 4-bit Apple Silicon MLX preset optimized for low-latency blockout and geometry checks on unified memory |

## CLI Workflow (`scripts/local_vlm_preset.py`)

From `skills/object-to-threejs-procedural/` (or repository root using `scripts/local_vlm_preset.py`):

```bash
# Inspect preset commands, flags, and available local presets
python3 ../../scripts/local_vlm_preset.py --help
python3 ../../scripts/local_vlm_preset.py list

# Build an offline loopback HTTP JSON request envelope bound to comparison.png
python3 ../../scripts/local_vlm_preset.py build-request ollama-qwen2.5vl-7b \
  --sheet comparison.png \
  --comparison-sha256 <hex> \
  --out request.json

# After posting request.json's `body` to its loopback `endpoint` and saving response.json,
# parse and validate the raw local VLM response into a canonical SHA-bound verdict JSON
python3 ../../scripts/local_vlm_preset.py parse-verdict ollama-qwen2.5vl-7b \
  --response response.json \
  --comparison-sha256 <hex> \
  --out verdict.json
```

1. **Generate hash-bound comparison evidence first** via `sculpt.py compare` (or MCP `sculpt_compare_visual`) and pass deterministic preflight (`module preflight` or `review --preflight-only`).
2. **Build a loopback HTTP request envelope** by exact preset ID (`ollama-qwen2.5vl-7b`, `ollama-qwen2.5vl-32b`, `ollama-llama3.2-vision-11b`, `ollama-gemma3-12b`, `mlx-qwen2.5vl-7b-4bit`, `mlx-qwen2.5vl-32b-4bit`, or `mlx-gemma3-12b-4bit`) using `scripts/local_vlm_preset.py build-request <preset-id> --sheet <comparison.png> --comparison-sha256 <hex> --out request.json`, which embeds the exact `comparisonSha256`, required views, and verdict JSON schema in the HTTP payload.
3. **Run local loopback inference and normalize the verdict**: POST the envelope's `body` to your local loopback Ollama (`http://127.0.0.1:11434/api/chat`) or `mlx_vlm.server` (`http://127.0.0.1:8080/v1/chat/completions`) endpoint and normalize the raw reply via `scripts/local_vlm_preset.py parse-verdict <preset-id> --response response.json --comparison-sha256 <hex> --out verdict.json` — or execute live loopback review directly through MCP `sculpt_compare_visual` with `vlmPreset` and `runLocalVlm: true`.
4. **Record the returned JSON verdict unchanged** through `sculpt.py module review` or `sculpt.py review --verdict-json`.

## MCP Workflow (`sculpt_compare_visual` + `sculpt_vlm_preset`)

When using the `threejs-sculpt-dna-visual-regression` MCP server (see [MCP headless visual regression](mcp-visual-regression.md)):

1. Call `sculpt_vlm_preset` (`action: "list" | "show" | "validate" | "build-request" | "parse-verdict"`) to discover presets, inspect setup commands, build an offline HTTP request envelope, or parse a raw local VLM response.
2. Call `sculpt_compare_visual` with your reference image, rendered screenshot, and optional `vlmPreset` (add `runLocalVlm: true` for live loopback-only invocation against `127.0.0.1` / `localhost` / `[::1]` with redirects disabled) to produce the no-crop comparison contact sheet, SHA-256 evidence manifest, veto-only silhouette diagnostics, and local VLM verdict.
3. Keep the reviewer context fresh without builder rationale or proposed scores, then feed its verbatim JSON verdict into the review gate.

## Independence & Verification Rules

- **Distinct reviewer context:** Set `reviewer.contextId` to a fresh reviewer session ID (never equal to `builder.contextId`) and record the local preset/model ID in `reviewer.model`.
- **Exact hash binding:** Keep `comparisonSha256` identical to the current `evidence.json`; stale or re-encoded sheets fail closed.
- **No builder score overrides:** Never rewrite, smooth, or inflate the local VLM's `overallScore`, `layerScores`, or `featureReviews` before recording the verdict.
- **Zero-cloud guarantee:** All weights and inference stay local to Ollama or Apple Silicon MLX; `scripts/local_vlm_preset.py` performs zero network I/O.
