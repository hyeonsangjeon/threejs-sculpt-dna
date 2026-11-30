from __future__ import annotations

import json
import shutil
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
ADAPTER = ROOT / "adapters" / "mcp-visual-regression"
EXPECTED_TOOLS = (
    "sculpt_probe_reference",
    "sculpt_render_preview",
    "sculpt_compare_visual",
    "sculpt_check_regression_matrix",
    "sculpt_run_proof",
    "sculpt_vlm_preset",
)


def _node_major_version() -> int | None:
    node_bin = shutil.which("node")
    if not node_bin:
        return None
    completed = subprocess.run(
        [node_bin, "-p", "process.versions.node"],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
        timeout=15,
    )
    if completed.returncode != 0:
        return None
    raw = completed.stdout.strip()
    try:
        return int(raw.split(".", 1)[0])
    except ValueError:
        return None


class McpVisualRegressionAdapterTests(unittest.TestCase):
    def test_package_manifest_is_zero_dependency_and_version_synced(self) -> None:
        package = json.loads((ADAPTER / "package.json").read_text(encoding="utf-8"))
        plugin = json.loads((ROOT / "plugin.json").read_text(encoding="utf-8"))

        self.assertEqual(package["name"], "@threejs-sculpt-dna/mcp-visual-regression")
        self.assertEqual(package["version"], plugin["version"])
        self.assertEqual(package["type"], "module")
        self.assertEqual(package["license"], "MIT")
        self.assertNotIn("dependencies", package)
        self.assertNotIn("devDependencies", package)
        self.assertEqual(package["engines"]["node"], ">=22.0.0")
        self.assertEqual(
            package["bin"]["threejs-sculpt-dna-mcp"],
            "./bin/server.mjs",
        )

        bin_path = ADAPTER / "bin" / "server.mjs"
        self.assertTrue(bin_path.is_file())
        first_line = bin_path.read_text(encoding="utf-8").splitlines()[0]
        self.assertEqual(first_line, "#!/usr/bin/env node")

    def test_all_six_tools_are_declared(self) -> None:
        tools_source = (ADAPTER / "src" / "tools.mjs").read_text(encoding="utf-8")
        for tool_name in EXPECTED_TOOLS:
            self.assertIn(f"'{tool_name}'", tools_source)

    def test_loopback_only_guard_exists_in_vlm_client(self) -> None:
        vlm_source = (ADAPTER / "src" / "vlm-client.mjs").read_text(encoding="utf-8")
        for token in (
            "parseLoopbackUrl",
            "127.0.0.1",
            "localhost",
            "::1",
            "parsed.protocol !== 'http:'",
            "redirect: 'error'",
        ):
            self.assertIn(token, vlm_source)

    def test_node_test_suite_passes_when_node_22_is_available(self) -> None:
        major = _node_major_version()
        if major is None or major < 22:
            self.skipTest(f"Node >= 22 required for MCP server tests (found {major})")
        completed = subprocess.run(
            ["node", "--test", "adapters/mcp-visual-regression/test/server.test.mjs"],
            cwd=ROOT,
            check=False,
            capture_output=True,
            text=True,
            timeout=180,
        )
        self.assertEqual(
            completed.returncode,
            0,
            f"Node MCP tests failed:\nSTDOUT:\n{completed.stdout}\nSTDERR:\n{completed.stderr}",
        )


if __name__ == "__main__":
    unittest.main()
