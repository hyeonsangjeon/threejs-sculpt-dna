#!/usr/bin/env python3
"""Offline local VLM preset registry, request builder, and strict verdict parser.

This module stays strictly offline (zero network imports, zero subprocess calls)
so local Ollama and Apple Silicon MLX reviewer payloads and verdicts can be
prepared, validated, and normalized deterministically under script-policy.json.
"""

from __future__ import annotations

import argparse
import base64
import copy
import json
import re
import sys
from collections.abc import Iterable
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

_SCRIPTS_DIR = str(Path(__file__).resolve().parent)
if _SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, _SCRIPTS_DIR)

from sculpt_contract import is_finite_number, parse_json, write_spec_atomic
from visual_evidence_hashes import file_sha256


REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_REGISTRY = REPO_ROOT / "presets" / "vlm" / "local-vlm-presets.json"
REGISTRY_SCHEMA_VERSION = "1.0"
REGISTRY_ARTIFACT_TYPE = "threejs-sculpt-dna-local-vlm-presets"
REQUEST_SCHEMA_VERSION = "1.0"

LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})
SUPPORTED_BACKENDS = frozenset({"ollama", "mlx"})
SUPPORTED_API_FORMATS = frozenset({"ollama-chat", "openai-chat-completions"})
BACKEND_API_FORMATS = {
    "ollama": "ollama-chat",
    "mlx": "openai-chat-completions",
}
SUPPORTED_TIERS = frozenset({"fast", "balanced", "reference-fidelity"})

REVIEW_ARTIFACT_TYPES = {
    "module": "threejs-sculpt-module-review",
    "pass": "threejs-sculpt-pass-review",
}
REQUIRED_LAYER_KEYS = (
    "silhouetteProportion",
    "componentStructure",
    "formDetail",
    "materialSurface",
    "lightingCamera",
)
VALID_ACTIONS = frozenset(
    {
        "continue",
        "refine",
        "refine-spec",
        "refine-code",
        "refine-batch",
        "strategy-reset",
        "request-input",
        "stop",
    }
)
CANONICAL_PROMPT_ACTIONS = (
    "continue",
    "refine-spec",
    "refine-code",
    "refine-batch",
    "strategy-reset",
    "request-input",
    "stop",
)
ISSUE_FAILURE_CLASSES = (
    "topology",
    "geometry",
    "proportion",
    "attachment",
    "material",
    "surface",
    "lighting",
    "evidence",
    "performance",
    "other",
)

_SHA256_PATTERN = re.compile(r"^[0-9a-fA-F]{64}$")
_FENCED_JSON_PATTERN = re.compile(r"```(?:json|JSON)?\s*\n(.*?)```", re.DOTALL)
_SUFFIX_TO_MIME = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
}


def _normalize_sha256(value: Any, label: str = "comparisonSha256") -> str:
    if not isinstance(value, str) or not _SHA256_PATTERN.fullmatch(value.strip()):
        raise ValueError(f"{label} must be a 64-character hexadecimal SHA-256 digest")
    return value.strip().lower()


def _validate_score(value: Any, label: str) -> float:
    if not is_finite_number(value):
        raise ValueError(f"{label} must be a finite number from 0.0 to 1.0")
    numeric = float(value)
    if not (0.0 <= numeric <= 1.0):
        raise ValueError(f"{label} must be between 0.0 and 1.0 (got {numeric})")
    return numeric


def validate_loopback_endpoint(
    endpoint: Any,
    *,
    allowed_hosts: Iterable[str] = LOOPBACK_HOSTS,
) -> list[str]:
    """Validate that an endpoint URL targets HTTP loopback with an explicit port and no credentials."""

    errors: list[str] = []
    if not isinstance(endpoint, str) or not endpoint:
        return ["endpoint must be a non-empty string"]
    if endpoint != endpoint.strip() or any(ch.isspace() for ch in endpoint):
        return ["endpoint must not contain whitespace"]

    parsed = urlparse(endpoint)
    if parsed.scheme.lower() != "http":
        errors.append(
            f"endpoint scheme must be 'http' for loopback-only local VLM presets (got {parsed.scheme!r})"
        )
    if parsed.username is not None or parsed.password is not None or "@" in parsed.netloc:
        errors.append("endpoint must not contain embedded credentials")
    if "\\" in parsed.netloc:
        errors.append("endpoint netloc must not contain backslashes")

    effective_hosts = {
        str(host).strip().lower()
        for host in allowed_hosts
        if isinstance(host, str) and str(host).strip().lower() in LOOPBACK_HOSTS
    }
    if not effective_hosts:
        effective_hosts = set(LOOPBACK_HOSTS)

    hostname = parsed.hostname
    if hostname is None or hostname.lower() not in effective_hosts:
        errors.append(
            f"endpoint hostname must be a loopback address in {sorted(effective_hosts)} "
            f"(got {hostname!r})"
        )

    try:
        port = parsed.port
    except ValueError as exc:
        errors.append(f"endpoint has invalid port: {exc}")
    else:
        if port is None or not (1 <= port <= 65535):
            errors.append("endpoint must specify an explicit TCP port (1-65535)")

    if not parsed.path or not parsed.path.startswith("/"):
        errors.append("endpoint must include a request path starting with '/'")
    if parsed.fragment:
        errors.append("endpoint must not contain a URL fragment")
    return errors


def require_loopback_endpoint(
    endpoint: Any,
    *,
    allowed_hosts: Iterable[str] = LOOPBACK_HOSTS,
) -> str:
    errors = validate_loopback_endpoint(endpoint, allowed_hosts=allowed_hosts)
    if errors:
        raise ValueError("invalid loopback endpoint: " + "; ".join(errors))
    return str(endpoint)


def _read_registry_document(registry_path: Path | str) -> dict[str, Any]:
    path = Path(registry_path)
    try:
        raw = path.read_text(encoding="utf-8")
    except OSError as exc:
        raise ValueError(f"cannot read preset registry {path}: {exc}") from exc
    payload = parse_json(raw, "local VLM preset registry")
    if not isinstance(payload, dict):
        raise ValueError("local VLM preset registry must be a JSON object")
    return payload


def validate_preset_registry(
    registry_path: Path | str = DEFAULT_REGISTRY,
) -> dict[str, Any]:
    """Validate the local VLM preset registry and enforce loopback-only policy."""

    try:
        registry = _read_registry_document(registry_path)
    except ValueError as exc:
        return {
            "ok": False,
            "presetCount": 0,
            "backends": [],
            "errors": [str(exc)],
        }

    errors: list[str] = []
    if registry.get("schemaVersion") != REGISTRY_SCHEMA_VERSION:
        errors.append(
            f"schemaVersion must be {REGISTRY_SCHEMA_VERSION!r} "
            f"(got {registry.get('schemaVersion')!r})"
        )
    if registry.get("artifactType") != REGISTRY_ARTIFACT_TYPE:
        errors.append(
            f"artifactType must be {REGISTRY_ARTIFACT_TYPE!r} "
            f"(got {registry.get('artifactType')!r})"
        )
    if registry.get("loopbackOnly") is not True:
        errors.append("loopbackOnly must be true")

    raw_allowed_hosts = registry.get("allowedHosts")
    allowed_hosts: list[str] = []
    if not isinstance(raw_allowed_hosts, list) or not raw_allowed_hosts:
        errors.append("allowedHosts must be a non-empty array of loopback hosts")
    else:
        for index, host in enumerate(raw_allowed_hosts):
            if not isinstance(host, str) or host.lower() not in LOOPBACK_HOSTS:
                errors.append(
                    f"allowedHosts[{index}] must be a loopback host in "
                    f"{sorted(LOOPBACK_HOSTS)} (got {host!r})"
                )
            else:
                allowed_hosts.append(host.lower())

    presets = registry.get("presets")
    if not isinstance(presets, list) or not presets:
        errors.append("presets must be a non-empty array")
        presets = []

    seen_ids: set[str] = set()
    backends_found: set[str] = set()
    for index, preset in enumerate(presets):
        label = f"presets[{index}]"
        if not isinstance(preset, dict):
            errors.append(f"{label} must be an object")
            continue

        preset_id = preset.get("id")
        if not isinstance(preset_id, str) or not preset_id.strip():
            errors.append(f"{label}.id must be a non-empty string")
        elif preset_id in seen_ids:
            errors.append(f"duplicate preset id {preset_id!r}")
        else:
            seen_ids.add(preset_id)

        for text_field in (
            "displayName",
            "model",
            "installCommand",
            "serveCommand",
            "notes",
        ):
            value = preset.get(text_field)
            if not isinstance(value, str) or not value.strip():
                errors.append(f"{label}.{text_field} must be a non-empty string")

        backend = preset.get("backend")
        if backend not in SUPPORTED_BACKENDS:
            errors.append(
                f"{label}.backend must be one of {sorted(SUPPORTED_BACKENDS)} "
                f"(got {backend!r})"
            )
        else:
            backends_found.add(backend)

        api_format = preset.get("apiFormat")
        if api_format not in SUPPORTED_API_FORMATS:
            errors.append(
                f"{label}.apiFormat must be one of {sorted(SUPPORTED_API_FORMATS)} "
                f"(got {api_format!r})"
            )
        elif backend in BACKEND_API_FORMATS and api_format != BACKEND_API_FORMATS[backend]:
            errors.append(
                f"{label}.apiFormat {api_format!r} does not match backend {backend!r} "
                f"(expected {BACKEND_API_FORMATS[backend]!r})"
            )

        tier = preset.get("tier")
        if tier not in SUPPORTED_TIERS:
            errors.append(
                f"{label}.tier must be one of {sorted(SUPPORTED_TIERS)} (got {tier!r})"
            )

        ram_gb = preset.get("recommendedRamGb")
        if not isinstance(ram_gb, int) or isinstance(ram_gb, bool) or ram_gb <= 0:
            errors.append(f"{label}.recommendedRamGb must be a positive integer")

        apple_silicon_only = preset.get("appleSiliconOnly")
        if not isinstance(apple_silicon_only, bool):
            errors.append(f"{label}.appleSiliconOnly must be a boolean")
        elif backend == "mlx" and apple_silicon_only is not True:
            errors.append(f"{label}.appleSiliconOnly must be true for mlx presets")

        if preset.get("requiresCloudApi") is not False:
            errors.append(f"{label}.requiresCloudApi must be false")

        temperature = preset.get("temperature")
        if not is_finite_number(temperature) or not (0.0 <= float(temperature) <= 2.0):
            errors.append(f"{label}.temperature must be a finite number in [0.0, 2.0]")

        max_tokens = preset.get("maxTokens")
        if not isinstance(max_tokens, int) or isinstance(max_tokens, bool) or max_tokens <= 0:
            errors.append(f"{label}.maxTokens must be a positive integer")

        endpoint_errors = validate_loopback_endpoint(
            preset.get("endpoint"),
            allowed_hosts=allowed_hosts or LOOPBACK_HOSTS,
        )
        for err in endpoint_errors:
            errors.append(f"{label}: {err}")

    defaults = registry.get("defaultPresetByPlatform")
    if not isinstance(defaults, dict) or not defaults:
        errors.append("defaultPresetByPlatform must be a non-empty object")
    else:
        if "default" not in defaults:
            errors.append("defaultPresetByPlatform must define a 'default' entry")
        for platform_key, target_id in defaults.items():
            if not isinstance(platform_key, str) or not platform_key.strip():
                errors.append("defaultPresetByPlatform keys must be non-empty strings")
            if not isinstance(target_id, str) or target_id not in seen_ids:
                errors.append(
                    f"defaultPresetByPlatform[{platform_key!r}] references unknown preset {target_id!r}"
                )

    return {
        "ok": not errors,
        "presetCount": len(presets),
        "backends": sorted(backends_found),
        "errors": errors,
    }


def _load_validated_registry(registry_path: Path | str = DEFAULT_REGISTRY) -> dict[str, Any]:
    report = validate_preset_registry(registry_path)
    if not report["ok"]:
        raise ValueError(
            "invalid local VLM preset registry: " + "; ".join(report["errors"])
        )
    return _read_registry_document(registry_path)


def list_presets(
    backend: str | None = None,
    registry_path: Path | str = DEFAULT_REGISTRY,
) -> list[dict[str, Any]]:
    """Return validated presets, optionally filtered by backend ('ollama' or 'mlx')."""

    registry = _load_validated_registry(registry_path)
    presets = registry["presets"]
    if backend is not None:
        normalized_backend = backend.strip().lower()
        if normalized_backend not in SUPPORTED_BACKENDS:
            raise ValueError(
                f"unsupported backend {backend!r}; expected one of: "
                + ", ".join(sorted(SUPPORTED_BACKENDS))
            )
        presets = [item for item in presets if item["backend"] == normalized_backend]
    return [copy.deepcopy(item) for item in presets]


def get_preset(
    preset_id: str,
    registry_path: Path | str = DEFAULT_REGISTRY,
) -> dict[str, Any]:
    """Return one validated preset definition by exact ID."""

    if not isinstance(preset_id, str) or not preset_id.strip():
        raise ValueError("preset_id must be a non-empty string")
    registry = _load_validated_registry(registry_path)
    for item in registry["presets"]:
        if item["id"] == preset_id:
            return copy.deepcopy(item)
    available = ", ".join(item["id"] for item in registry["presets"])
    raise ValueError(f"unknown preset {preset_id!r}; available presets: {available}")


def _normalize_feature_ids(feature_ids: Iterable[str]) -> list[str]:
    normalized: list[str] = []
    seen: set[str] = set()
    for item in feature_ids:
        if not isinstance(item, str):
            raise ValueError("feature_ids must contain strings")
        trimmed = item.strip()
        if not trimmed or trimmed in seen:
            continue
        seen.add(trimmed)
        normalized.append(trimmed)
    return normalized


def build_review_prompt(
    review_type: str,
    comparison_sha256: str,
    pass_id: str | None = None,
    spec_hash: str | None = None,
    review_id: str | None = None,
    feature_ids: Iterable[str] = (),
) -> dict[str, str]:
    """Build strict independent-reviewer system and user prompts bound to comparisonSha256."""

    if review_type not in REVIEW_ARTIFACT_TYPES:
        raise ValueError(
            f"review_type must be one of {sorted(REVIEW_ARTIFACT_TYPES)} (got {review_type!r})"
        )
    bound_hash = _normalize_sha256(comparison_sha256, "comparison_sha256")
    artifact_type = REVIEW_ARTIFACT_TYPES[review_type]

    resolved_pass_id: str | None = None
    resolved_spec_hash: str | None = None
    if review_type == "pass":
        if not isinstance(pass_id, str) or not pass_id.strip():
            raise ValueError("pass_id is required when review_type='pass'")
        if not isinstance(spec_hash, str) or not spec_hash.strip():
            raise ValueError("spec_hash is required when review_type='pass'")
        resolved_pass_id = pass_id.strip()
        resolved_spec_hash = spec_hash.strip()

    resolved_review_id = (
        review_id.strip()
        if isinstance(review_id, str) and review_id.strip()
        else "local-vlm-r1"
    )
    features = _normalize_feature_ids(feature_ids)

    layer_list = ", ".join(REQUIRED_LAYER_KEYS)
    action_list = ", ".join(CANONICAL_PROMPT_ACTIONS)
    failure_class_list = ", ".join(ISSUE_FAILURE_CLASSES)

    system_prompt = (
        "You are an independent visual reviewer (role: independent-reviewer) auditing a "
        "Three.js procedural sculpt contact sheet comparing observed reference image(s) "
        "against rendered 3D view(s).\n"
        "Independence rules:\n"
        "- No builder rationale, builder score, defense, or proposed verdict is provided. "
        "Base your judgment strictly on the pixels visible in the contact sheet.\n"
        "- Inspect every required and diagnostic view once and report all currently visible "
        "actionable defects in a single verdict; do not defer known defects.\n"
        "- Return ONLY one strict JSON object matching the schema below (no markdown prose, "
        "no comments, no trailing text, no NaN/Infinity values).\n"
        "Scoring rubric (0.0 to 1.0):\n"
        "- 0.20: rough primitive placeholder\n"
        "- 0.40: silhouette recognizable, structure incomplete\n"
        "- 0.60: macro and meso forms mostly correct, material/detail weak\n"
        "- 0.75: object reads correctly, local details approximate\n"
        "- 0.85: strong procedural match for real-time use\n"
        "- 0.95: near-reference match (do not claim 0.9+ from a single ambiguous view unless "
        "the object is simple and symmetrical)\n"
        "Strict JSON contract:\n"
        f"- artifactType: {artifact_type!r}, version: 1\n"
        f"- comparisonSha256: must equal {bound_hash!r} verbatim\n"
        f"- action: exactly one of [{action_list}]\n"
        "- overallScore: finite float in [0.0, 1.0]\n"
        f"- layerScores: object with ALL 5 exact finite floats in [0.0, 1.0]: {layer_list}\n"
        "- featureReviews: array of {id, score (0..1), visible (bool), viewIds (string[])}\n"
        "- issues: array of {id, rootCauseKey, failureClass ("
        f"{failure_class_list}), severity (critical|major|minor), status (open|resolved), "
        "target, reason, evidenceCheck}\n"
        "- corrections: array of {issueId, scope (spec|code; required for refine-batch), "
        "target, parameterPath, change, expectedDelta}\n"
        "- resolvedIssueIds: string[], resolvedRootCauseKeys: string[], summary: concrete "
        "visual comparison summary (>= 12 chars).\n"
        "- For refine-spec / refine-code / refine-batch, every open issue must have a "
        "matching correction (and refine-batch must cover both spec and code scopes). "
        "For strategy-reset, include strategyId, strategyChange, rootCauseKeys, and "
        "falsifyingCheck. For request-input, include an open failureClass='evidence' issue "
        "and non-empty requiredEvidence[]. For stop, include stopReason and stopEvidence[]."
    )

    template: dict[str, Any] = {
        "artifactType": artifact_type,
        "version": 1,
        "reviewId": resolved_review_id,
        "action": "continue",
    }
    if review_type == "pass":
        template["passId"] = resolved_pass_id
        template["specHash"] = resolved_spec_hash
    template.update(
        {
            "comparisonSha256": bound_hash,
            "overallScore": 0.0,
            "layerScores": {layer: 0.0 for layer in REQUIRED_LAYER_KEYS},
            "featureReviews": [
                {
                    "id": feature_id,
                    "score": 0.0,
                    "visible": True,
                    "viewIds": ["primary"],
                }
                for feature_id in features
            ],
            "issues": [],
            "corrections": [],
            "resolvedIssueIds": [],
            "resolvedRootCauseKeys": [],
            "summary": "Concrete visual comparison summary citing observed reference vs render matches and gaps.",
        }
    )

    binding_lines = [
        "Inspect the attached side-by-side comparison contact sheet independently.",
        f"- artifactType: {artifact_type}",
        "- version: 1",
        f"- reviewId: {resolved_review_id}",
        f"- comparisonSha256: {bound_hash}",
    ]
    if review_type == "pass":
        binding_lines.append(f"- passId: {resolved_pass_id}")
        binding_lines.append(f"- specHash: {resolved_spec_hash}")
    if features:
        binding_lines.append(
            "- required featureReviews IDs: " + ", ".join(features)
        )
    binding_lines.append(
        "Score overallScore and all 5 layerScores "
        f"({layer_list}) in [0.0, 1.0], choose one valid action, and respond with ONLY "
        "a single valid JSON object matching this exact structure:"
    )
    binding_lines.append(json.dumps(template, indent=2, ensure_ascii=False))

    return {
        "system": system_prompt,
        "user": "\n".join(binding_lines),
    }


def _detect_image_mime(image_bytes: bytes, path: Path) -> str:
    if image_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if image_bytes.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if len(image_bytes) >= 12 and image_bytes[:4] == b"RIFF" and image_bytes[8:12] == b"WEBP":
        return "image/webp"
    fallback = _SUFFIX_TO_MIME.get(path.suffix.lower())
    if fallback is not None:
        return fallback
    raise ValueError(
        f"unsupported comparison sheet image format for {path}; expected PNG, JPEG, or WebP"
    )


def build_request_payload(
    preset_id: str,
    sheet_path: Path | str,
    *,
    comparison_sha256: str | None = None,
    review_type: str = "module",
    pass_id: str | None = None,
    spec_hash: str | None = None,
    review_id: str = "local-vlm-r1",
    feature_ids: Iterable[str] = (),
    endpoint_override: str | None = None,
    registry_path: Path | str = DEFAULT_REGISTRY,
) -> dict[str, Any]:
    """Build an offline HTTP request payload envelope for a local Ollama or MLX VLM."""

    preset = get_preset(preset_id, registry_path=registry_path)
    endpoint = endpoint_override if endpoint_override is not None else preset["endpoint"]
    validated_endpoint = require_loopback_endpoint(endpoint)

    sheet = Path(sheet_path).expanduser()
    if not sheet.is_file():
        raise FileNotFoundError(f"comparison sheet does not exist: {sheet}")

    actual_sha256 = file_sha256(sheet)
    if comparison_sha256 is not None:
        expected_sha256 = _normalize_sha256(comparison_sha256, "comparison_sha256")
        if expected_sha256 != actual_sha256:
            raise ValueError(
                f"comparison_sha256 mismatch for {sheet}: "
                f"expected {expected_sha256}, actual {actual_sha256}"
            )
    bound_sha256 = actual_sha256

    image_bytes = sheet.read_bytes()
    if not image_bytes:
        raise ValueError(f"comparison sheet is empty: {sheet}")
    mime_type = _detect_image_mime(image_bytes, sheet)
    image_b64 = base64.b64encode(image_bytes).decode("ascii")

    prompts = build_review_prompt(
        review_type,
        bound_sha256,
        pass_id=pass_id,
        spec_hash=spec_hash,
        review_id=review_id,
        feature_ids=feature_ids,
    )

    api_format = preset["apiFormat"]
    temperature = float(preset["temperature"])
    max_tokens = int(preset["maxTokens"])

    if api_format == "ollama-chat":
        body: dict[str, Any] = {
            "model": preset["model"],
            "stream": False,
            "format": "json",
            "options": {
                "temperature": temperature,
                "num_predict": max_tokens,
            },
            "messages": [
                {"role": "system", "content": prompts["system"]},
                {
                    "role": "user",
                    "content": prompts["user"],
                    "images": [image_b64],
                },
            ],
        }
    elif api_format == "openai-chat-completions":
        body = {
            "model": preset["model"],
            "temperature": temperature,
            "max_tokens": max_tokens,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": prompts["system"]},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompts["user"]},
                        {
                            "type": "image_url",
                            "image_url": {
                                "url": f"data:{mime_type};base64,{image_b64}",
                            },
                        },
                    ],
                },
            ],
        }
    else:
        raise ValueError(f"unsupported apiFormat {api_format!r}")

    return {
        "schemaVersion": REQUEST_SCHEMA_VERSION,
        "presetId": preset["id"],
        "backend": preset["backend"],
        "apiFormat": api_format,
        "endpoint": validated_endpoint,
        "model": preset["model"],
        "comparisonSha256": bound_sha256,
        "headers": {"Content-Type": "application/json"},
        "body": body,
    }


def _extract_json_object(raw_text: str, label: str = "verdict JSON") -> dict[str, Any]:
    if not isinstance(raw_text, str) or not raw_text.strip():
        raise ValueError(f"{label} must be a non-empty string")
    stripped = raw_text.strip()
    try:
        parsed = parse_json(stripped, label)
    except ValueError as direct_error:
        matches = list(_FENCED_JSON_PATTERN.finditer(stripped))
        parsed = None
        for match in matches:
            candidate_text = match.group(1).strip()
            try:
                candidate = parse_json(candidate_text, label)
            except ValueError:
                continue
            if isinstance(candidate, dict):
                parsed = candidate
                break
        if parsed is None:
            raise ValueError(f"failed to parse {label}: {direct_error}") from direct_error

    if not isinstance(parsed, dict):
        raise ValueError(f"{label} must decode to a JSON object")
    return parsed


def _unwrap_response_envelope(outer: dict[str, Any]) -> dict[str, Any]:
    # OpenAI / MLX chat-completions envelope: {"choices": [{"message": {"content": ...}}]}
    if "choices" in outer and isinstance(outer["choices"], list):
        choices = outer["choices"]
        if not choices or not isinstance(choices[0], dict):
            raise ValueError("OpenAI/MLX response envelope has empty or invalid choices[0]")
        message = choices[0].get("message")
        if not isinstance(message, dict):
            raise ValueError("OpenAI/MLX response envelope missing choices[0].message")
        content = message.get("content")
        if isinstance(content, str):
            return _extract_json_object(content, "OpenAI/MLX verdict content")
        if isinstance(content, dict):
            return content
        if isinstance(content, list):
            text_parts = [
                part["text"]
                for part in content
                if isinstance(part, dict)
                and part.get("type") == "text"
                and isinstance(part.get("text"), str)
            ]
            if not text_parts:
                raise ValueError("OpenAI/MLX response content blocks contain no text")
            return _extract_json_object("\n".join(text_parts), "OpenAI/MLX verdict content")
        raise ValueError("OpenAI/MLX response choices[0].message.content is missing or invalid")

    # Ollama chat envelope: {"message": {"role": "assistant", "content": "..."}}
    if (
        "message" in outer
        and isinstance(outer["message"], dict)
        and "content" in outer["message"]
        and "action" not in outer
        and "overallScore" not in outer
    ):
        content = outer["message"].get("content")
        if isinstance(content, str):
            return _extract_json_object(content, "Ollama verdict content")
        if isinstance(content, dict):
            return content
        raise ValueError("Ollama response message.content is missing or invalid")

    return outer


def _validate_string_list(value: Any, label: str) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list) or not all(
        isinstance(item, str) and item.strip() for item in value
    ):
        raise ValueError(f"{label} must be an array of non-empty strings")
    return [item.strip() for item in value]


def _validate_dict_list(value: Any, label: str) -> list[dict[str, Any]]:
    if value is None:
        return []
    if not isinstance(value, list) or not all(isinstance(item, dict) for item in value):
        raise ValueError(f"{label} must be an array of objects")
    return [copy.deepcopy(item) for item in value]


def parse_verdict_response(
    preset_id: str,
    raw_text: str,
    *,
    comparison_sha256: str,
    review_type: str = "module",
    pass_id: str | None = None,
    spec_hash: str | None = None,
    review_id: str | None = None,
    registry_path: Path | str = DEFAULT_REGISTRY,
) -> dict[str, Any]:
    """Parse, validate, and normalize a local VLM response into a canonical review verdict."""

    preset = get_preset(preset_id, registry_path=registry_path)
    if review_type not in REVIEW_ARTIFACT_TYPES:
        raise ValueError(
            f"review_type must be one of {sorted(REVIEW_ARTIFACT_TYPES)} (got {review_type!r})"
        )
    expected_artifact_type = REVIEW_ARTIFACT_TYPES[review_type]
    expected_hash = _normalize_sha256(comparison_sha256, "comparison_sha256")

    outer = _extract_json_object(raw_text, "local VLM response")
    payload = _unwrap_response_envelope(outer)

    # Reject explicit artifactType/version contradictions while normalizing minimal outputs.
    raw_artifact_type = payload.get("artifactType")
    if raw_artifact_type is not None:
        if not isinstance(raw_artifact_type, str) or raw_artifact_type != expected_artifact_type:
            raise ValueError(
                f"verdict artifactType must be {expected_artifact_type!r} "
                f"(got {raw_artifact_type!r})"
            )

    raw_version = payload.get("version")
    if raw_version is not None:
        if isinstance(raw_version, bool) or raw_version != 1:
            raise ValueError(f"verdict version must be 1 (got {raw_version!r})")

    # Fail closed on missing or hallucinated comparisonSha256.
    model_hash_raw = payload.get("comparisonSha256")
    if not isinstance(model_hash_raw, str) or not model_hash_raw.strip():
        raise ValueError("verdict comparisonSha256 is required and must match the reviewed sheet")
    model_hash = _normalize_sha256(model_hash_raw, "verdict.comparisonSha256")
    if model_hash != expected_hash:
        raise ValueError(
            "verdict comparisonSha256 mismatch: "
            f"expected {expected_hash}, model returned {model_hash}"
        )

    action = payload.get("action")
    if not isinstance(action, str) or action not in VALID_ACTIONS:
        raise ValueError(
            f"verdict action must be one of {sorted(VALID_ACTIONS)} (got {action!r})"
        )

    overall_score = _validate_score(payload.get("overallScore"), "overallScore")

    raw_layers = payload.get("layerScores")
    if not isinstance(raw_layers, dict) or not raw_layers:
        raise ValueError("layerScores must be a non-empty object of finite scores in [0.0, 1.0]")
    normalized_layers: dict[str, float] = {}
    for layer_key, layer_val in raw_layers.items():
        if not isinstance(layer_key, str) or not layer_key.strip():
            raise ValueError("layerScores keys must be non-empty strings")
        normalized_layers[layer_key] = _validate_score(
            layer_val, f"layerScores.{layer_key}"
        )

    resolved_pass_id: str | None = None
    resolved_spec_hash: str | None = None
    if review_type == "pass":
        model_pass_id = payload.get("passId")
        if pass_id is not None:
            if not isinstance(pass_id, str) or not pass_id.strip():
                raise ValueError("pass_id must be a non-empty string")
            resolved_pass_id = pass_id.strip()
            if (
                isinstance(model_pass_id, str)
                and model_pass_id.strip()
                and model_pass_id.strip() != resolved_pass_id
            ):
                raise ValueError(
                    f"verdict passId mismatch: expected {resolved_pass_id!r}, "
                    f"model returned {model_pass_id!r}"
                )
        elif isinstance(model_pass_id, str) and model_pass_id.strip():
            resolved_pass_id = model_pass_id.strip()
        else:
            raise ValueError("pass review requires pass_id")

        model_spec_hash = payload.get("specHash")
        if spec_hash is not None:
            if not isinstance(spec_hash, str) or not spec_hash.strip():
                raise ValueError("spec_hash must be a non-empty string")
            resolved_spec_hash = spec_hash.strip()
            if (
                isinstance(model_spec_hash, str)
                and model_spec_hash.strip()
                and model_spec_hash.strip().lower() != resolved_spec_hash.lower()
            ):
                raise ValueError(
                    f"verdict specHash mismatch: expected {resolved_spec_hash!r}, "
                    f"model returned {model_spec_hash!r}"
                )
        elif isinstance(model_spec_hash, str) and model_spec_hash.strip():
            resolved_spec_hash = model_spec_hash.strip()
        else:
            raise ValueError("pass review requires spec_hash")

    if isinstance(review_id, str) and review_id.strip():
        resolved_review_id = review_id.strip()
    elif isinstance(payload.get("reviewId"), str) and payload["reviewId"].strip():
        resolved_review_id = payload["reviewId"].strip()
    else:
        resolved_review_id = "local-vlm-r1"

    reviewer = {
        "contextId": f"local-vlm:{preset['id']}",
        "role": "independent-reviewer",
        "model": preset["model"],
        "backend": preset["backend"],
    }

    builder_value: dict[str, Any] | None = None
    if "builder" in payload and payload["builder"] is not None:
        if not isinstance(payload["builder"], dict):
            raise ValueError("verdict.builder must be an object when present")
        builder_context = payload["builder"].get("contextId")
        if (
            isinstance(builder_context, str)
            and builder_context.strip() == reviewer["contextId"]
        ):
            raise ValueError("builder and reviewer contextId must differ")
        builder_value = copy.deepcopy(payload["builder"])

    feature_reviews = _validate_dict_list(payload.get("featureReviews"), "featureReviews")
    for index, feature in enumerate(feature_reviews):
        if "score" in feature:
            feature["score"] = _validate_score(
                feature["score"], f"featureReviews[{index}].score"
            )

    issues = _validate_dict_list(payload.get("issues"), "issues")
    corrections = _validate_dict_list(payload.get("corrections"), "corrections")
    resolved_issue_ids = _validate_string_list(
        payload.get("resolvedIssueIds"), "resolvedIssueIds"
    )
    resolved_root_cause_keys = _validate_string_list(
        payload.get("resolvedRootCauseKeys"), "resolvedRootCauseKeys"
    )

    raw_summary = payload.get("summary")
    if raw_summary is None:
        summary = f"Local VLM ({preset['model']}) independent review verdict: {action}."
    elif isinstance(raw_summary, str) and raw_summary.strip():
        summary = raw_summary.strip()
    else:
        raise ValueError("verdict.summary must be a non-empty string")

    verdict: dict[str, Any] = {
        "artifactType": expected_artifact_type,
        "version": 1,
        "reviewId": resolved_review_id,
        "action": action,
    }
    if review_type == "pass":
        verdict["passId"] = resolved_pass_id
        verdict["specHash"] = resolved_spec_hash
    if builder_value is not None:
        verdict["builder"] = builder_value
    verdict.update(
        {
            "reviewer": reviewer,
            "comparisonSha256": expected_hash,
            "overallScore": overall_score,
            "layerScores": normalized_layers,
            "featureReviews": feature_reviews,
            "issues": issues,
            "corrections": corrections,
            "resolvedIssueIds": resolved_issue_ids,
            "resolvedRootCauseKeys": resolved_root_cause_keys,
            "summary": summary,
        }
    )

    for extra_key in (
        "strategyId",
        "strategyChange",
        "rootCauseKeys",
        "falsifyingCheck",
        "requiredEvidence",
        "stopReason",
        "stopEvidence",
    ):
        if extra_key in payload and payload[extra_key] is not None:
            verdict[extra_key] = copy.deepcopy(payload[extra_key])

    return verdict


def _split_csv_items(value: str | None) -> list[str]:
    if not value:
        return []
    return [item.strip() for item in value.split(",") if item.strip()]


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Manage local Ollama/MLX VLM presets, build loopback requests, and parse verdicts."
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    list_parser = subparsers.add_parser("list", help="List available local VLM presets.")
    list_parser.add_argument(
        "--backend",
        choices=sorted(SUPPORTED_BACKENDS),
        help="Filter presets by local backend.",
    )
    list_parser.add_argument(
        "--registry",
        type=Path,
        default=DEFAULT_REGISTRY,
        help="Path to the local VLM preset registry JSON.",
    )
    list_parser.add_argument("--json", action="store_true", help="Print JSON output.")

    show_parser = subparsers.add_parser("show", help="Show details for one preset.")
    show_parser.add_argument("preset_id", help="Preset identifier.")
    show_parser.add_argument(
        "--registry",
        type=Path,
        default=DEFAULT_REGISTRY,
        help="Path to the local VLM preset registry JSON.",
    )
    show_parser.add_argument("--json", action="store_true", help="Print JSON output.")

    validate_parser = subparsers.add_parser(
        "validate", help="Validate the preset registry and loopback security rules."
    )
    validate_parser.add_argument(
        "--registry",
        type=Path,
        default=DEFAULT_REGISTRY,
        help="Path to the local VLM preset registry JSON.",
    )
    validate_parser.add_argument("--json", action="store_true", help="Print JSON output.")

    build_parser = subparsers.add_parser(
        "build-request",
        help="Build an offline local VLM HTTP request envelope for a comparison sheet.",
    )
    build_parser.add_argument("preset_id", help="Preset identifier.")
    build_parser.add_argument(
        "--sheet",
        type=Path,
        required=True,
        help="Path to the local comparison contact sheet image (PNG/JPEG/WebP).",
    )
    build_parser.add_argument(
        "--comparison-sha256",
        help="Optional expected SHA-256 hex digest of --sheet (verified against file bytes).",
    )
    build_parser.add_argument(
        "--review-type",
        choices=sorted(REVIEW_ARTIFACT_TYPES),
        default="module",
        help="Target review artifact schema (default: module).",
    )
    build_parser.add_argument("--pass-id", help="Pass ID (required when --review-type pass).")
    build_parser.add_argument(
        "--spec-hash", help="Spec hash (required when --review-type pass)."
    )
    build_parser.add_argument(
        "--review-id",
        default="local-vlm-r1",
        help="Review ID to embed in the reviewer prompt.",
    )
    build_parser.add_argument(
        "--features",
        help="Comma-separated critical feature IDs to request in featureReviews.",
    )
    build_parser.add_argument(
        "--endpoint",
        help="Optional loopback HTTP endpoint override (http://127.0.0.1|localhost|[::1]:port/...).",
    )
    build_parser.add_argument(
        "--registry",
        type=Path,
        default=DEFAULT_REGISTRY,
        help="Path to the local VLM preset registry JSON.",
    )
    build_parser.add_argument(
        "--out",
        type=Path,
        help="Write the request envelope JSON atomically to this path.",
    )
    build_parser.add_argument("--json", action="store_true", help="Print JSON output.")

    parse_parser = subparsers.add_parser(
        "parse-verdict",
        help="Parse and validate a raw local VLM response into a canonical verdict JSON.",
    )
    parse_parser.add_argument("preset_id", help="Preset identifier.")
    parse_parser.add_argument(
        "--response",
        required=True,
        help="Path to raw local VLM response file, or '-' to read from stdin.",
    )
    parse_parser.add_argument(
        "--comparison-sha256",
        required=True,
        help="Expected 64-char SHA-256 hex digest of the reviewed comparison sheet.",
    )
    parse_parser.add_argument(
        "--review-type",
        choices=sorted(REVIEW_ARTIFACT_TYPES),
        default="module",
        help="Target review artifact schema (default: module).",
    )
    parse_parser.add_argument("--pass-id", help="Expected pass ID (for --review-type pass).")
    parse_parser.add_argument("--spec-hash", help="Expected spec hash (for --review-type pass).")
    parse_parser.add_argument("--review-id", help="Optional normalized reviewId override.")
    parse_parser.add_argument(
        "--registry",
        type=Path,
        default=DEFAULT_REGISTRY,
        help="Path to the local VLM preset registry JSON.",
    )
    parse_parser.add_argument(
        "--out",
        type=Path,
        help="Write the normalized verdict JSON atomically to this path.",
    )
    parse_parser.add_argument("--json", action="store_true", help="Print JSON output.")

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(sys.argv[1:] if argv is None else argv)

    try:
        if args.command == "validate":
            result = validate_preset_registry(args.registry)
            if args.json:
                print(json.dumps(result, indent=2, ensure_ascii=False))
            elif result["ok"]:
                print(
                    f"PASS: {result['presetCount']} local VLM presets validated "
                    f"(backends: {', '.join(result['backends'])}; loopback-only)."
                )
            else:
                for error in result["errors"]:
                    print(f"FAIL: {error}", file=sys.stderr)
            return 0 if result["ok"] else 1

        if args.command == "list":
            presets = list_presets(backend=args.backend, registry_path=args.registry)
            if args.json:
                print(
                    json.dumps(
                        {
                            "ok": True,
                            "presetCount": len(presets),
                            "backends": sorted({item["backend"] for item in presets}),
                            "presets": presets,
                        },
                        indent=2,
                        ensure_ascii=False,
                    )
                )
            else:
                for item in presets:
                    print(
                        f"{item['id']:<28} {item['backend']:<7} {item['tier']:<18} "
                        f"{item['recommendedRamGb']:>2}GB  {item['model']}  ({item['endpoint']})"
                    )
            return 0

        if args.command == "show":
            preset = get_preset(args.preset_id, registry_path=args.registry)
            if args.json:
                print(json.dumps(preset, indent=2, ensure_ascii=False))
            else:
                print(f"{preset['id']} — {preset['displayName']}")
                print(f"  backend:    {preset['backend']} ({preset['apiFormat']})")
                print(f"  model:      {preset['model']}")
                print(f"  endpoint:   {preset['endpoint']}")
                print(f"  tier:       {preset['tier']} (recommended {preset['recommendedRamGb']} GB RAM)")
                print(f"  install:    {preset['installCommand']}")
                print(f"  serve:      {preset['serveCommand']}")
                print(f"  notes:      {preset['notes']}")
            return 0

        if args.command == "build-request":
            payload = build_request_payload(
                args.preset_id,
                args.sheet,
                comparison_sha256=args.comparison_sha256,
                review_type=args.review_type,
                pass_id=args.pass_id,
                spec_hash=args.spec_hash,
                review_id=args.review_id,
                feature_ids=_split_csv_items(args.features),
                endpoint_override=args.endpoint,
                registry_path=args.registry,
            )
            if args.out is not None:
                write_spec_atomic(args.out, payload)
                if args.json:
                    print(
                        json.dumps(
                            {
                                "ok": True,
                                "out": str(args.out),
                                "presetId": payload["presetId"],
                                "backend": payload["backend"],
                                "apiFormat": payload["apiFormat"],
                                "endpoint": payload["endpoint"],
                                "model": payload["model"],
                                "comparisonSha256": payload["comparisonSha256"],
                            },
                            indent=2,
                            ensure_ascii=False,
                        )
                    )
                else:
                    print(
                        f"Wrote {payload['apiFormat']} request for {payload['presetId']} "
                        f"to {args.out} (comparisonSha256={payload['comparisonSha256']})"
                    )
            elif args.json:
                print(json.dumps(payload, indent=2, ensure_ascii=False))
            else:
                print(
                    f"Built {payload['apiFormat']} request for {payload['presetId']} "
                    f"-> {payload['endpoint']} (comparisonSha256={payload['comparisonSha256']}). "
                    "Pass --json or --out <path> to emit the full envelope."
                )
            return 0

        if args.command == "parse-verdict":
            if args.response == "-":
                raw_text = sys.stdin.read()
            else:
                response_path = Path(args.response).expanduser()
                if not response_path.is_file():
                    raise FileNotFoundError(f"response file does not exist: {response_path}")
                raw_text = response_path.read_text(encoding="utf-8")

            verdict = parse_verdict_response(
                args.preset_id,
                raw_text,
                comparison_sha256=args.comparison_sha256,
                review_type=args.review_type,
                pass_id=args.pass_id,
                spec_hash=args.spec_hash,
                review_id=args.review_id,
                registry_path=args.registry,
            )
            if args.out is not None:
                write_spec_atomic(args.out, verdict)
            if args.json:
                print(json.dumps(verdict, indent=2, ensure_ascii=False))
            else:
                target = f" -> {args.out}" if args.out is not None else ""
                print(
                    f"Parsed {verdict['artifactType']} ({verdict['action']}, "
                    f"overallScore={verdict['overallScore']:.2f}, "
                    f"comparisonSha256={verdict['comparisonSha256']}){target}"
                )
            return 0

        raise ValueError(f"unknown command {args.command!r}")
    except (ValueError, FileNotFoundError, OSError) as exc:
        if getattr(args, "json", False):
            print(json.dumps({"ok": False, "error": str(exc)}, indent=2, ensure_ascii=False))
        else:
            print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
