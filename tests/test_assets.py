from __future__ import annotations

import shutil
import subprocess
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
sys.path.insert(0, str(SCRIPTS))

from probe_reference_image import probe  # noqa: E402


class AssetTests(unittest.TestCase):
    def test_release_images_are_optimized_and_metadata_free(self) -> None:
        expected = {
            "brick-offroad-reference.jpeg": (1600, 1394, "pass"),
            "repolis-tree-reference.jpeg": (1024, 559, "pass"),
            "seoul-challenge-reference.jpeg": (842, 476, "conditional"),
        }
        for filename, (width, height, suitability) in expected.items():
            with self.subTest(filename=filename):
                path = ROOT / "assets" / filename
                result = probe(path)
                self.assertEqual((result["width"], result["height"]), (width, height))
                self.assertEqual(result["technicalSuitability"], suitability)
                self.assertLess(path.stat().st_size, 750_000)
                self.assertNotIn(b"Exif\x00\x00", path.read_bytes())

    def test_showcase_renders_have_readme_dimensions(self) -> None:
        for filename in (
            "brick-offroad-sculpt-dna-intermediate.png",
            "brick-offroad-sculpt-dna-result.png",
            "repolis-tree-sculpt-dna-result.png",
            "seoul-challenge-sculpt-dna-result.png",
        ):
            with self.subTest(filename=filename):
                path = ROOT / "assets" / filename
                result = probe(path)
                self.assertEqual((result["width"], result["height"]), (1200, 675))
                self.assertEqual(result["technicalSuitability"], "pass")
                self.assertLess(path.stat().st_size, 500_000)

    def test_copilot_prompt_example_is_readme_ready(self) -> None:
        path = ROOT / "assets" / "github-copilot-image-prompt-example.png"
        result = probe(path)
        self.assertEqual((result["width"], result["height"]), (1200, 760))
        self.assertEqual(result["technicalSuitability"], "pass")
        self.assertLess(path.stat().st_size, 500_000)

    def test_social_preview_matches_github_recommendation(self) -> None:
        path = ROOT / "assets" / "social-preview.png"
        result = probe(path)
        self.assertEqual((result["width"], result["height"]), (1280, 640))
        self.assertEqual(result["technicalSuitability"], "pass")
        self.assertLess(path.stat().st_size, 1_000_000)

    def test_workflow_preview_poster_is_readme_ready(self) -> None:
        path = ROOT / "assets" / "sculpt-dna-workflow-preview.png"
        self.assertTrue(path.is_file(), "missing workflow preview poster PNG")
        result = probe(path)
        self.assertEqual((result["width"], result["height"]), (1200, 675))
        self.assertEqual(result["technicalSuitability"], "pass")
        self.assertLess(path.stat().st_size, 400_000)
        raw = path.read_bytes()
        self.assertNotIn(b"Exif\x00\x00", raw)
        self.assertNotIn(b"eXIf", raw)

    def test_readme_limits_simultaneous_inline_gifs(self) -> None:
        import re

        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        without_details = re.sub(
            r"<details>.*?</details>",
            "",
            readme,
            flags=re.DOTALL | re.IGNORECASE,
        )
        inline_gifs = re.findall(r"assets/[^\s\"'()]+\.gif", without_details)
        self.assertLessEqual(
            len(inline_gifs),
            1,
            f"Keep at most 1 auto-playing GIF outside <details> to avoid Chrome decode jank: {inline_gifs}",
        )
        self.assertFalse(
            (ROOT / "assets" / "sculpt-dna-workflow-demo.gif").exists(),
            "Heavy 160-frame workflow GIF must not be tracked; use static storyboard + release MP4",
        )

    def test_no_large_video_binaries_committed(self) -> None:
        video_suffixes = {".mp4", ".mov", ".mkv", ".webm"}
        offending: list[str] = []

        for entry in ROOT.iterdir():
            if entry.is_file() and entry.suffix.lower() in video_suffixes:
                offending.append(entry.relative_to(ROOT).as_posix())

        for directory in ("assets", "examples", "docs"):
            base = ROOT / directory
            if not base.is_dir():
                continue
            for path in base.rglob("*"):
                if "node_modules" in path.parts:
                    continue
                if path.is_file() and path.suffix.lower() in video_suffixes:
                    offending.append(path.relative_to(ROOT).as_posix())

        if shutil.which("git") and (ROOT / ".git").exists():
            completed = subprocess.run(
                ["git", "ls-files"],
                cwd=ROOT,
                check=False,
                capture_output=True,
                text=True,
                timeout=30,
            )
            if completed.returncode == 0:
                for line in completed.stdout.splitlines():
                    if Path(line).suffix.lower() in video_suffixes:
                        offending.append(f"git-tracked:{line}")

        self.assertEqual(
            sorted(set(offending)),
            [],
            f"Large video binaries must not be committed: {sorted(set(offending))}",
        )

        gitignore_lines = {
            line.strip()
            for line in (ROOT / ".gitignore").read_text(encoding="utf-8").splitlines()
            if line.strip() and not line.strip().startswith("#")
        }
        for pattern in ("*.mp4", "*.mov", "*.webm"):
            self.assertIn(pattern, gitignore_lines)

    def test_flagship_reference_cards_share_one_contract(self) -> None:
        demos = {
            "repolis-hero": "repolis-tree-reference.jpeg",
            "brick-offroad-hero": "brick-offroad-reference.jpeg",
            "seoul-palace-hero": "seoul-challenge-reference.jpeg",
        }
        for demo, reference in demos.items():
            with self.subTest(demo=demo):
                root = ROOT / "examples" / demo
                html = (root / "index.html").read_text(encoding="utf-8")
                javascript = (root / "main.js").read_text(encoding="utf-8")
                stylesheet = (root / "style.css").read_text(encoding="utf-8")
                self.assertEqual(html.count('id="open-reference"'), 1)
                self.assertEqual(
                    html.count('aria-label="Open source reference"'),
                    1,
                )
                self.assertEqual(html.count("<span>Source reference</span>"), 1)
                self.assertEqual(html.count('id="reference-dialog"'), 1)
                self.assertEqual(html.count('id="close-reference"'), 1)
                self.assertIn("referenceDialog.showModal()", javascript)
                self.assertIn("referenceDialog.close()", javascript)
                self.assertIn(".reference-preview", stylesheet)
                self.assertIn(
                    'html[data-ui="hidden"] .reference-preview',
                    stylesheet,
                )
                self.assertTrue((root / "reference" / reference).is_file())

        seoul_reference = (
            ROOT / "examples" / "seoul-palace-hero" / "reference"
            / "seoul-challenge-reference.jpeg"
        )
        self.assertEqual(
            seoul_reference.read_bytes(),
            (ROOT / "assets" / "seoul-challenge-reference.jpeg").read_bytes(),
        )

    def test_public_demos_link_back_to_source_and_installation(self) -> None:
        canonical = "https://github.com/hyeonsangjeon/threejs-sculpt-dna"
        demos = (
            ROOT / "examples" / "repolis-hero" / "index.html",
            ROOT / "examples" / "brick-offroad-hero" / "index.html",
            ROOT / "examples" / "showcase" / "index.html",
            ROOT / "examples" / "proof-lab" / "index.html",
        )
        for path in demos:
            with self.subTest(path=path.relative_to(ROOT)):
                html = path.read_text(encoding="utf-8")
                self.assertEqual(html.count(f'href="{canonical}"'), 1)
                self.assertIn('target="_blank"', html)
                self.assertIn('rel="noopener"', html)
                self.assertRegex(
                    html,
                    r'aria-label="[^"]*(?:source|Source)[^"]*(?:install|installation)',
                )
                self.assertIn("Star on GitHub", html)

        seoul = (
            ROOT / "examples" / "seoul-palace-hero" / "index.html"
        ).read_text(encoding="utf-8")
        self.assertIn('href="../"', seoul)
        self.assertIn('data-flagship="tree"', seoul)

    def test_public_pages_have_complete_share_metadata(self) -> None:
        pages = {
            "repolis-hero": "https://hyeonsangjeon.github.io/threejs-sculpt-dna/",
            "brick-offroad-hero": "https://hyeonsangjeon.github.io/threejs-sculpt-dna/brick/",
            "showcase": "https://hyeonsangjeon.github.io/threejs-sculpt-dna/showcase/",
            "proof-lab": "https://hyeonsangjeon.github.io/threejs-sculpt-dna/proof/",
            "react-three-fiber": "https://hyeonsangjeon.github.io/threejs-sculpt-dna/react/",
        }
        social_image = (
            "https://hyeonsangjeon.github.io/threejs-sculpt-dna/"
            "social-preview.png"
        )
        for directory, canonical in pages.items():
            with self.subTest(directory=directory):
                html = (
                    ROOT / "examples" / directory / "index.html"
                ).read_text(encoding="utf-8")
                self.assertIn(f'<link rel="canonical" href="{canonical}"', html)
                self.assertIn(
                    f'<meta property="og:url" content="{canonical}"',
                    html,
                )
                self.assertIn(
                    f'<meta property="og:image" content="{social_image}"',
                    html,
                )
                self.assertIn(
                    '<meta name="twitter:card" content="summary_large_image"',
                    html,
                )

    def test_pages_publish_crawl_and_social_assets(self) -> None:
        public = ROOT / "examples" / "repolis-hero" / "public"
        robots = (public / "robots.txt").read_text(encoding="utf-8")
        sitemap = (public / "sitemap.xml").read_text(encoding="utf-8")
        workflow = (
            ROOT / ".github" / "workflows" / "deploy-repolis-hero.yml"
        ).read_text(encoding="utf-8")

        self.assertIn("Allow: /", robots)
        self.assertIn("sitemap.xml", robots)
        for route in ("/brick/", "/seoul/", "/showcase/", "/proof/", "/react/"):
            self.assertIn(
                f"https://hyeonsangjeon.github.io/threejs-sculpt-dna{route}",
                sitemap,
            )
        self.assertIn(
            'cp assets/social-preview.png "$PAGES_DIR/social-preview.png"',
            workflow,
        )

    def test_inherited_demo_images_are_not_released(self) -> None:
        for filename in (
            "ancient-autumn-tree-demo.png",
            "codex-prompt-example.png",
            "tower-ship-demo.png",
        ):
            with self.subTest(filename=filename):
                self.assertFalse((ROOT / "assets" / filename).exists())


if __name__ == "__main__":
    unittest.main()
