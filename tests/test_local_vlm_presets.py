from __future__ import annotations

import ast
import base64
import copy
import io
import json
import os
import shutil
import subprocess
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
sys.path.insert(0, str(SCRIPTS))

import audit_script_policy  # noqa: E402
import local_vlm_preset as lvp  # noqa: E402
from sculpt_module_review import review_contract_failures  # noqa: E402
from visual_evidence_hashes import file_sha256  # noqa: E402


COMMITTED_REGISTRY = ROOT / "presets" / "vlm" / "local-vlm-presets.json"
COMMITTED_PNG = ROOT / "assets" / "repolis-tree-sculpt-dna-result.png"
COMMITTED_JPEG = ROOT / "assets" / "repolis-tree-reference.jpeg"


class LocalVlmPresetTests(unittest.TestCase):
    _scratch_counter = 0

    def make_scratch_dir(self) -> Path:
        type(self)._scratch_counter += 1
        scratch = (
            ROOT
            / ".sculpt-cache"
            / f"test-local-vlm-{os.getpid()}-{type(self)._scratch_counter}"
        )
        scratch.mkdir(parents=True, exist_ok=True)
        self.addCleanup(shutil.rmtree, scratch, True)
        return scratch

    def run_cli(
        self, argv: list[str], *, stdin_text: str | None = None
    ) -> tuple[int, str, str]:
        stdout_buf = io.StringIO()
        stderr_buf = io.StringIO()
        old_stdin = sys.stdin
        if stdin_text is not None:
            sys.stdin = io.StringIO(stdin_text)
        try:
            with redirect_stdout(stdout_buf), redirect_stderr(stderr_buf):
                code = lvp.main(argv)
        finally:
            sys.stdin = old_stdin
        return code, stdout_buf.getvalue(), stderr_buf.getvalue()

    def sample_verdict_dict(
        self,
        comparison_sha256: str,
        *,
        review_type: str = "module",
        action: str = "continue",
        pass_id: str | None = None,
        spec_hash: str | None = None,
        overall_score: float = 0.87,
    ) -> dict:
        payload: dict = {
            "artifactType": (
                "threejs-sculpt-pass-review"
                if review_type == "pass"
                else "threejs-sculpt-module-review"
            ),
            "version": 1,
            "reviewId": "local-vlm-test-r1",
            "action": action,
            "comparisonSha256": comparison_sha256,
            "overallScore": overall_score,
            "layerScores": {
                "silhouetteProportion": 0.90,
                "componentStructure": 0.88,
                "formDetail": 0.85,
                "materialSurface": 0.86,
                "lightingCamera": 0.84,
            },
            "featureReviews": [
                {
                    "id": "canopy-silhouette",
                    "score": 0.89,
                    "visible": True,
                    "viewIds": ["primary"],
                }
            ],
            "issues": [],
            "corrections": [],
            "resolvedIssueIds": [],
            "resolvedRootCauseKeys": [],
            "summary": "Canopy silhouette, branching structure, and palette match the reference contact sheet.",
        }
        if review_type == "pass":
            payload["passId"] = pass_id or "lookdev"
            payload["specHash"] = spec_hash or "0123456789abcdef"
        return payload

    def test_committed_registry_validates_all_seven_presets(self) -> None:
        report = lvp.validate_preset_registry(COMMITTED_REGISTRY)
        self.assertTrue(report["ok"], report)
        self.assertEqual(report["presetCount"], 7)
        self.assertEqual(report["backends"], ["mlx", "ollama"])
        self.assertEqual(report["errors"], [])

        all_presets = lvp.list_presets(registry_path=COMMITTED_REGISTRY)
        expected_ids = {
            "ollama-qwen2.5vl-7b",
            "ollama-qwen2.5vl-32b",
            "ollama-llama3.2-vision-11b",
            "ollama-gemma3-12b",
            "mlx-qwen2.5vl-7b-4bit",
            "mlx-qwen2.5vl-32b-4bit",
            "mlx-gemma3-12b-4bit",
        }
        self.assertEqual({item["id"] for item in all_presets}, expected_ids)

        ollama_presets = lvp.list_presets(backend="ollama", registry_path=COMMITTED_REGISTRY)
        mlx_presets = lvp.list_presets(backend="mlx", registry_path=COMMITTED_REGISTRY)
        self.assertEqual(len(ollama_presets), 4)
        self.assertEqual(len(mlx_presets), 3)
        self.assertTrue(all(item["apiFormat"] == "ollama-chat" for item in ollama_presets))
        self.assertTrue(all(item["appleSiliconOnly"] is False for item in ollama_presets))
        self.assertTrue(all(item["requiresCloudApi"] is False for item in all_presets))
        self.assertTrue(all(item["apiFormat"] == "openai-chat-completions" for item in mlx_presets))
        self.assertTrue(all(item["appleSiliconOnly"] is True for item in mlx_presets))

        raw_registry = json.loads(COMMITTED_REGISTRY.read_text(encoding="utf-8"))
        self.assertEqual(
            raw_registry["defaultPresetByPlatform"],
            {
                "darwin-arm64": "mlx-qwen2.5vl-7b-4bit",
                "default": "ollama-qwen2.5vl-7b",
            },
        )

        mlx_default = lvp.get_preset("mlx-qwen2.5vl-7b-4bit", registry_path=COMMITTED_REGISTRY)
        self.assertEqual(mlx_default["model"], "mlx-community/Qwen2.5-VL-7B-Instruct-4bit")
        with self.assertRaises(ValueError):
            lvp.get_preset("does-not-exist", registry_path=COMMITTED_REGISTRY)
        with self.assertRaises(ValueError):
            lvp.list_presets(backend="openai", registry_path=COMMITTED_REGISTRY)

    def test_script_has_zero_network_and_zero_subprocess_imports(self) -> None:
        script_path = SCRIPTS / "local_vlm_preset.py"
        tree = ast.parse(script_path.read_text(encoding="utf-8"), filename=str(script_path))
        imports = audit_script_policy.imported_modules(tree)
        forbidden_network = {
            module
            for module in imports
            if module in audit_script_policy.NETWORK_MODULES
            or any(
                module.startswith(f"{prefix}.")
                for prefix in audit_script_policy.NETWORK_MODULES
            )
        }
        self.assertEqual(forbidden_network, set())
        self.assertNotIn("subprocess", imports)
        self.assertFalse(any(module.startswith("subprocess.") for module in imports))

    def test_loopback_endpoint_security_enforcement(self) -> None:
        valid_endpoints = [
            "http://127.0.0.1:11434/api/chat",
            "http://localhost:8080/v1/chat/completions",
            "http://[::1]:8080/v1/chat/completions",
        ]
        for url in valid_endpoints:
            self.assertEqual(lvp.validate_loopback_endpoint(url), [], url)

        rejected_endpoints = [
            "https://api.openai.com",
            "https://api.openai.com/v1/chat/completions",
            "http://10.0.0.1:11434/api/chat",
            "http://user:pass@127.0.0.1:11434/api/chat",
            "http://@127.0.0.1:11434/api/chat",
            "https://127.0.0.1:11434/api/chat",
            "ftp://127.0.0.1:21/api/chat",
            "file:///etc/passwd",
            "ws://localhost:8080/v1/chat/completions",
            "http://127.0.0.1/api/chat",
            "http://0.0.0.0:11434/api/chat",
            "http://127.0.0.1:11434",
            "http://127.0.0.1:99999/api/chat",
        ]
        for url in rejected_endpoints:
            errors = lvp.validate_loopback_endpoint(url)
            self.assertTrue(errors, f"expected endpoint to be rejected: {url}")
            with self.assertRaises(ValueError):
                lvp.build_request_payload(
                    "ollama-qwen2.5vl-7b",
                    COMMITTED_PNG,
                    endpoint_override=url,
                )

    def test_validate_preset_registry_rejects_tampered_registries(self) -> None:
        scratch = self.make_scratch_dir()
        base = json.loads(COMMITTED_REGISTRY.read_text(encoding="utf-8"))

        # 1. Remote endpoint in preset
        tampered_remote = copy.deepcopy(base)
        tampered_remote["presets"][0]["endpoint"] = "https://api.openai.com/v1/chat/completions"
        remote_path = scratch / "remote.json"
        remote_path.write_text(json.dumps(tampered_remote), encoding="utf-8")
        result = lvp.validate_preset_registry(remote_path)
        self.assertFalse(result["ok"])
        self.assertTrue(result["errors"])

        # 2. requiresCloudApi = true
        tampered_cloud = copy.deepcopy(base)
        tampered_cloud["presets"][0]["requiresCloudApi"] = True
        cloud_path = scratch / "cloud.json"
        cloud_path.write_text(json.dumps(tampered_cloud), encoding="utf-8")
        result = lvp.validate_preset_registry(cloud_path)
        self.assertFalse(result["ok"])
        self.assertTrue(any("requiresCloudApi" in err for err in result["errors"]))

        # 3. Duplicate preset IDs
        tampered_dup = copy.deepcopy(base)
        tampered_dup["presets"][1]["id"] = tampered_dup["presets"][0]["id"]
        dup_path = scratch / "dup.json"
        dup_path.write_text(json.dumps(tampered_dup), encoding="utf-8")
        result = lvp.validate_preset_registry(dup_path)
        self.assertFalse(result["ok"])
        self.assertTrue(any("duplicate preset id" in err for err in result["errors"]))

        # 4. Non-loopback allowedHosts
        tampered_hosts = copy.deepcopy(base)
        tampered_hosts["allowedHosts"].append("10.0.0.1")
        hosts_path = scratch / "hosts.json"
        hosts_path.write_text(json.dumps(tampered_hosts), encoding="utf-8")
        result = lvp.validate_preset_registry(hosts_path)
        self.assertFalse(result["ok"])

        # 5. Wrong schemaVersion
        tampered_ver = copy.deepcopy(base)
        tampered_ver["schemaVersion"] = "2.0"
        ver_path = scratch / "ver.json"
        ver_path.write_text(json.dumps(tampered_ver), encoding="utf-8")
        result = lvp.validate_preset_registry(ver_path)
        self.assertFalse(result["ok"])

    def test_build_request_payload_ollama_and_mlx_for_committed_sheet(self) -> None:
        expected_sha = file_sha256(COMMITTED_PNG)
        expected_b64 = base64.b64encode(COMMITTED_PNG.read_bytes()).decode("ascii")

        # Ollama module review
        ollama_req = lvp.build_request_payload(
            "ollama-qwen2.5vl-7b",
            COMMITTED_PNG,
            review_type="module",
            review_id="tree-mod-r1",
            feature_ids=("canopy-silhouette", "trunk-bark"),
        )
        self.assertEqual(ollama_req["schemaVersion"], "1.0")
        self.assertEqual(ollama_req["presetId"], "ollama-qwen2.5vl-7b")
        self.assertEqual(ollama_req["backend"], "ollama")
        self.assertEqual(ollama_req["apiFormat"], "ollama-chat")
        self.assertEqual(ollama_req["endpoint"], "http://127.0.0.1:11434/api/chat")
        self.assertEqual(ollama_req["model"], "qwen2.5vl:7b")
        self.assertEqual(ollama_req["comparisonSha256"], expected_sha)
        self.assertEqual(ollama_req["headers"], {"Content-Type": "application/json"})

        ollama_body = ollama_req["body"]
        self.assertEqual(ollama_body["model"], "qwen2.5vl:7b")
        self.assertIs(ollama_body["stream"], False)
        self.assertEqual(ollama_body["format"], "json")
        self.assertEqual(ollama_body["options"], {"temperature": 0.0, "num_predict": 1400})
        self.assertEqual(len(ollama_body["messages"]), 2)
        self.assertEqual(ollama_body["messages"][0]["role"], "system")
        self.assertEqual(ollama_body["messages"][1]["role"], "user")
        self.assertEqual(ollama_body["messages"][1]["images"], [expected_b64])
        for layer in lvp.REQUIRED_LAYER_KEYS:
            self.assertIn(layer, ollama_body["messages"][0]["content"])
            self.assertIn(layer, ollama_body["messages"][1]["content"])
        self.assertIn(expected_sha, ollama_body["messages"][1]["content"])
        self.assertIn("threejs-sculpt-module-review", ollama_body["messages"][1]["content"])
        self.assertIn("canopy-silhouette", ollama_body["messages"][1]["content"])
        self.assertIn("independent-reviewer", ollama_body["messages"][0]["content"])

        # MLX pass review with explicit matching SHA-256 and loopback IPv6 override
        mlx_req = lvp.build_request_payload(
            "mlx-qwen2.5vl-7b-4bit",
            COMMITTED_PNG,
            comparison_sha256=expected_sha,
            review_type="pass",
            pass_id="lookdev",
            spec_hash="deadbeef01234567",
            review_id="tree-pass-r2",
            endpoint_override="http://[::1]:8081/v1/chat/completions",
        )
        self.assertEqual(mlx_req["backend"], "mlx")
        self.assertEqual(mlx_req["apiFormat"], "openai-chat-completions")
        self.assertEqual(mlx_req["endpoint"], "http://[::1]:8081/v1/chat/completions")
        self.assertEqual(mlx_req["comparisonSha256"], expected_sha)

        mlx_body = mlx_req["body"]
        self.assertEqual(mlx_body["model"], "mlx-community/Qwen2.5-VL-7B-Instruct-4bit")
        self.assertEqual(mlx_body["temperature"], 0.0)
        self.assertEqual(mlx_body["max_tokens"], 1400)
        self.assertEqual(mlx_body["response_format"], {"type": "json_object"})
        user_content = mlx_body["messages"][1]["content"]
        self.assertIsInstance(user_content, list)
        self.assertEqual(user_content[0]["type"], "text")
        self.assertIn("threejs-sculpt-pass-review", user_content[0]["text"])
        self.assertIn("lookdev", user_content[0]["text"])
        self.assertIn("deadbeef01234567", user_content[0]["text"])
        self.assertEqual(user_content[1]["type"], "image_url")
        self.assertEqual(
            user_content[1]["image_url"]["url"],
            f"data:image/png;base64,{expected_b64}",
        )

        # JPEG MIME detection on committed JPEG asset
        jpeg_req = lvp.build_request_payload("mlx-gemma3-12b-4bit", COMMITTED_JPEG)
        jpeg_url = jpeg_req["body"]["messages"][1]["content"][1]["image_url"]["url"]
        self.assertTrue(jpeg_url.startswith("data:image/jpeg;base64,"))

        # WebP magic-byte MIME detection
        scratch = self.make_scratch_dir()
        webp_path = scratch / "sheet.bin"
        webp_path.write_bytes(b"RIFF\x14\x00\x00\x00WEBPVP8 \x08\x00\x00\x00\x00\x00\x00\x00")
        webp_req = lvp.build_request_payload("mlx-gemma3-12b-4bit", webp_path)
        webp_url = webp_req["body"]["messages"][1]["content"][1]["image_url"]["url"]
        self.assertTrue(webp_url.startswith("data:image/webp;base64,"))

        # Mismatched supplied comparison_sha256 fails closed
        with self.assertRaises(ValueError):
            lvp.build_request_payload(
                "ollama-qwen2.5vl-7b",
                COMMITTED_PNG,
                comparison_sha256="0" * 64,
            )

    def test_parse_verdict_response_supports_all_envelopes_and_matches_repo_contract(self) -> None:
        sheet_sha = file_sha256(COMMITTED_PNG)
        raw_module = self.sample_verdict_dict(sheet_sha, review_type="module")
        raw_module["builder"] = {"contextId": "builder-task-42"}

        # 1. Raw JSON string
        parsed_raw = lvp.parse_verdict_response(
            "ollama-qwen2.5vl-7b",
            json.dumps(raw_module),
            comparison_sha256=sheet_sha,
            review_type="module",
        )
        self.assertEqual(parsed_raw["artifactType"], "threejs-sculpt-module-review")
        self.assertEqual(parsed_raw["version"], 1)
        self.assertEqual(
            parsed_raw["reviewer"],
            {
                "contextId": "local-vlm:ollama-qwen2.5vl-7b",
                "role": "independent-reviewer",
                "model": "qwen2.5vl:7b",
                "backend": "ollama",
            },
        )
        self.assertEqual(parsed_raw["comparisonSha256"], sheet_sha)
        self.assertEqual(parsed_raw["overallScore"], 0.87)
        # Verify 100% compatibility with sculpt_module_review.review_contract_failures
        contract_errors = review_contract_failures(
            parsed_raw,
            {"comparisonSha256": sheet_sha},
        )
        self.assertEqual(contract_errors, [], contract_errors)

        # 2. Ollama response envelope
        ollama_envelope = {
            "model": "qwen2.5vl:32b",
            "message": {
                "role": "assistant",
                "content": json.dumps(self.sample_verdict_dict(sheet_sha, action="refine-batch")),
            },
            "done": True,
        }
        parsed_ollama = lvp.parse_verdict_response(
            "ollama-qwen2.5vl-32b",
            json.dumps(ollama_envelope),
            comparison_sha256=sheet_sha,
        )
        self.assertEqual(parsed_ollama["action"], "refine-batch")
        self.assertEqual(parsed_ollama["reviewer"]["contextId"], "local-vlm:ollama-qwen2.5vl-32b")
        self.assertEqual(parsed_ollama["reviewer"]["model"], "qwen2.5vl:32b")
        self.assertEqual(parsed_ollama["reviewer"]["backend"], "ollama")

        # 3. MLX OpenAI chat-completions envelope (pass review)
        pass_verdict_json = self.sample_verdict_dict(
            sheet_sha,
            review_type="pass",
            pass_id="lookdev",
            spec_hash="a1b2c3d4e5f60718",
        )
        mlx_envelope = {
            "id": "chatcmpl-local-1",
            "choices": [
                {
                    "index": 0,
                    "message": {
                        "role": "assistant",
                        "content": json.dumps(pass_verdict_json),
                    },
                }
            ],
        }
        parsed_mlx = lvp.parse_verdict_response(
            "mlx-qwen2.5vl-32b-4bit",
            json.dumps(mlx_envelope),
            comparison_sha256=sheet_sha,
            review_type="pass",
            pass_id="lookdev",
            spec_hash="a1b2c3d4e5f60718",
            review_id="override-r9",
        )
        self.assertEqual(parsed_mlx["artifactType"], "threejs-sculpt-pass-review")
        self.assertEqual(parsed_mlx["passId"], "lookdev")
        self.assertEqual(parsed_mlx["specHash"], "a1b2c3d4e5f60718")
        self.assertEqual(parsed_mlx["reviewId"], "override-r9")
        self.assertEqual(parsed_mlx["reviewer"]["backend"], "mlx")
        self.assertEqual(
            parsed_mlx["reviewer"]["model"],
            "mlx-community/Qwen2.5-VL-32B-Instruct-4bit",
        )

        # 4. Markdown-fenced JSON (both raw and inside OpenAI envelope)
        fenced_text = (
            "Independent review result:\n```json\n"
            + json.dumps(self.sample_verdict_dict(sheet_sha, action="refine"))
            + "\n```\n"
        )
        parsed_fenced = lvp.parse_verdict_response(
            "ollama-gemma3-12b",
            fenced_text,
            comparison_sha256=sheet_sha,
        )
        self.assertEqual(parsed_fenced["action"], "refine")

        fenced_in_mlx = {
            "choices": [{"message": {"role": "assistant", "content": fenced_text}}]
        }
        parsed_fenced_mlx = lvp.parse_verdict_response(
            "mlx-gemma3-12b-4bit",
            json.dumps(fenced_in_mlx),
            comparison_sha256=sheet_sha,
        )
        self.assertEqual(parsed_fenced_mlx["action"], "refine")

    def test_parse_verdict_response_fails_closed_on_invalid_inputs(self) -> None:
        sheet_sha = file_sha256(COMMITTED_PNG)
        wrong_sha = "f" * 64

        # 1. Hallucinated / mismatched comparisonSha256
        bad_hash = self.sample_verdict_dict(wrong_sha)
        with self.assertRaisesRegex(ValueError, "comparisonSha256 mismatch"):
            lvp.parse_verdict_response(
                "ollama-qwen2.5vl-7b",
                json.dumps(bad_hash),
                comparison_sha256=sheet_sha,
            )

        # 2. Missing comparisonSha256
        missing_hash = self.sample_verdict_dict(sheet_sha)
        del missing_hash["comparisonSha256"]
        with self.assertRaisesRegex(ValueError, "comparisonSha256 is required"):
            lvp.parse_verdict_response(
                "ollama-qwen2.5vl-7b",
                json.dumps(missing_hash),
                comparison_sha256=sheet_sha,
            )

        # 3. Out-of-range overallScore (> 1.0 and < 0.0 and boolean)
        for bad_score in (1.05, -0.1, True):
            payload = self.sample_verdict_dict(sheet_sha)
            payload["overallScore"] = bad_score
            with self.assertRaises(ValueError):
                lvp.parse_verdict_response(
                    "ollama-qwen2.5vl-7b",
                    json.dumps(payload),
                    comparison_sha256=sheet_sha,
                )

        # 4. Non-finite scores (NaN / Infinity)
        nan_raw = (
            '{"action": "continue", "comparisonSha256": "'
            + sheet_sha
            + '", "overallScore": NaN, "layerScores": {"silhouetteProportion": 0.9}}'
        )
        with self.assertRaises(ValueError):
            lvp.parse_verdict_response(
                "ollama-qwen2.5vl-7b",
                nan_raw,
                comparison_sha256=sheet_sha,
            )

        inf_layer_raw = (
            '{"action": "continue", "comparisonSha256": "'
            + sheet_sha
            + '", "overallScore": 0.8, "layerScores": {"silhouetteProportion": Infinity}}'
        )
        with self.assertRaises(ValueError):
            lvp.parse_verdict_response(
                "ollama-qwen2.5vl-7b",
                inf_layer_raw,
                comparison_sha256=sheet_sha,
            )

        # 5. Out-of-range layer score
        bad_layer = self.sample_verdict_dict(sheet_sha)
        bad_layer["layerScores"]["materialSurface"] = 1.2
        with self.assertRaises(ValueError):
            lvp.parse_verdict_response(
                "ollama-qwen2.5vl-7b",
                json.dumps(bad_layer),
                comparison_sha256=sheet_sha,
            )

        # 6. Invalid action
        bad_action = self.sample_verdict_dict(sheet_sha, action="approve-ship-it")
        with self.assertRaisesRegex(ValueError, "verdict action"):
            lvp.parse_verdict_response(
                "ollama-qwen2.5vl-7b",
                json.dumps(bad_action),
                comparison_sha256=sheet_sha,
            )

        # 7. Malformed JSON and non-object JSON
        for malformed in ("{not valid json", "[]", "   ", "plain text with no json"):
            with self.assertRaises(ValueError):
                lvp.parse_verdict_response(
                    "ollama-qwen2.5vl-7b",
                    malformed,
                    comparison_sha256=sheet_sha,
                )

        # 8. Pass review mismatched passId / specHash
        pass_payload = self.sample_verdict_dict(
            sheet_sha, review_type="pass", pass_id="blockout", spec_hash="1111222233334444"
        )
        with self.assertRaisesRegex(ValueError, "passId mismatch"):
            lvp.parse_verdict_response(
                "mlx-qwen2.5vl-7b-4bit",
                json.dumps(pass_payload),
                comparison_sha256=sheet_sha,
                review_type="pass",
                pass_id="lookdev",
                spec_hash="1111222233334444",
            )
        with self.assertRaisesRegex(ValueError, "specHash mismatch"):
            lvp.parse_verdict_response(
                "mlx-qwen2.5vl-7b-4bit",
                json.dumps(pass_payload),
                comparison_sha256=sheet_sha,
                review_type="pass",
                pass_id="blockout",
                spec_hash="9999888877776666",
            )

    def test_cli_main_and_subprocess_end_to_end(self) -> None:
        scratch = self.make_scratch_dir()
        sheet_sha = file_sha256(COMMITTED_PNG)

        # Subprocess validate --json
        proc = subprocess.run(
            [sys.executable, str(SCRIPTS / "local_vlm_preset.py"), "validate", "--json"],
            cwd=ROOT,
            check=False,
            capture_output=True,
            text=True,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        val_out = json.loads(proc.stdout)
        self.assertTrue(val_out["ok"])
        self.assertEqual(val_out["presetCount"], 7)

        # CLI list & show via main()
        code, out, err = self.run_cli(["list", "--backend", "mlx", "--json"])
        self.assertEqual(code, 0, err)
        listed = json.loads(out)
        self.assertEqual(listed["presetCount"], 3)
        self.assertEqual(listed["backends"], ["mlx"])

        code, out, err = self.run_cli(["show", "ollama-qwen2.5vl-7b", "--json"])
        self.assertEqual(code, 0, err)
        shown = json.loads(out)
        self.assertEqual(shown["model"], "qwen2.5vl:7b")

        # CLI build-request --out --json
        req_file = scratch / "request.json"
        code, out, err = self.run_cli(
            [
                "build-request",
                "mlx-qwen2.5vl-7b-4bit",
                "--sheet",
                str(COMMITTED_PNG),
                "--review-type",
                "pass",
                "--pass-id",
                "lookdev",
                "--spec-hash",
                "abcdef0123456789",
                "--features",
                "canopy-silhouette,trunk-bark",
                "--out",
                str(req_file),
                "--json",
            ]
        )
        self.assertEqual(code, 0, err)
        summary = json.loads(out)
        self.assertTrue(summary["ok"])
        self.assertEqual(summary["comparisonSha256"], sheet_sha)
        written_req = json.loads(req_file.read_text(encoding="utf-8"))
        self.assertEqual(written_req["apiFormat"], "openai-chat-completions")
        self.assertEqual(written_req["comparisonSha256"], sheet_sha)

        # CLI build-request rejects remote endpoint with exit code 1
        code, out, _ = self.run_cli(
            [
                "build-request",
                "ollama-qwen2.5vl-7b",
                "--sheet",
                str(COMMITTED_PNG),
                "--endpoint",
                "https://api.openai.com/v1/chat/completions",
                "--json",
            ]
        )
        self.assertEqual(code, 1)
        self.assertFalse(json.loads(out)["ok"])

        # CLI parse-verdict from file with --out and --json
        raw_resp_file = scratch / "ollama-response.json"
        raw_resp_file.write_text(
            json.dumps(
                {
                    "model": "qwen2.5vl:7b",
                    "message": {
                        "role": "assistant",
                        "content": json.dumps(self.sample_verdict_dict(sheet_sha)),
                    },
                }
            ),
            encoding="utf-8",
        )
        verdict_file = scratch / "verdict.json"
        code, out, err = self.run_cli(
            [
                "parse-verdict",
                "ollama-qwen2.5vl-7b",
                "--response",
                str(raw_resp_file),
                "--comparison-sha256",
                sheet_sha,
                "--out",
                str(verdict_file),
                "--json",
            ]
        )
        self.assertEqual(code, 0, err)
        cli_verdict = json.loads(out)
        written_verdict = json.loads(verdict_file.read_text(encoding="utf-8"))
        self.assertEqual(cli_verdict, written_verdict)
        self.assertEqual(written_verdict["comparisonSha256"], sheet_sha)

        # CLI parse-verdict from stdin ("-")
        stdin_payload = json.dumps(
            {
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": json.dumps(
                                self.sample_verdict_dict(
                                    sheet_sha,
                                    review_type="pass",
                                    pass_id="form",
                                    spec_hash="fedcba9876543210",
                                )
                            ),
                        }
                    }
                ]
            }
        )
        code, out, err = self.run_cli(
            [
                "parse-verdict",
                "mlx-qwen2.5vl-7b-4bit",
                "--response",
                "-",
                "--comparison-sha256",
                sheet_sha,
                "--review-type",
                "pass",
                "--pass-id",
                "form",
                "--spec-hash",
                "fedcba9876543210",
                "--json",
            ],
            stdin_text=stdin_payload,
        )
        self.assertEqual(code, 0, err)
        stdin_verdict = json.loads(out)
        self.assertEqual(stdin_verdict["artifactType"], "threejs-sculpt-pass-review")
        self.assertEqual(stdin_verdict["passId"], "form")
        self.assertEqual(stdin_verdict["specHash"], "fedcba9876543210")


if __name__ == "__main__":
    unittest.main()
