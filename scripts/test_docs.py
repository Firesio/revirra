"""Stdlib-only unittest suite for scripts/check-docs.py."""

from __future__ import annotations

import importlib.util
import tempfile
import unittest
from pathlib import Path
from typing import Any

SCRIPTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPTS_DIR.parent


def load_checker() -> Any:
    spec = importlib.util.spec_from_file_location("check_docs", SCRIPTS_DIR / "check-docs.py")
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


CHECKER = load_checker()


class CheckDocsTests(unittest.TestCase):
    """Verify link, anchor, and §-section validation on real docs and synthetic fixtures."""

    def test_repo_docs_pass_cleanly(self) -> None:
        errors = CHECKER.check_docs(REPO_ROOT)
        self.assertEqual(errors, [])

    def test_detects_broken_relative_link(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "a.md").write_text("# Top\nSee [missing](nope.md).\n", encoding="utf-8")
            errors = CHECKER.check_docs(root)
            self.assertEqual(len(errors), 1)
            self.assertIn("broken relative link", errors[0])

    def test_detects_missing_anchor_and_section_ref(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "target.md").write_text("# Target\n## 1. Real Section\n### 1.1 Sub\n", encoding="utf-8")
            (root / "index.md").write_text(
                "Good: [T](target.md#1-real-section) and [T](target.md) §1.1.\n"
                "Bad anchor: [T](target.md#nonexistent).\n"
                "Bad section: [T](target.md) §9.4.\n",
                encoding="utf-8",
            )
            errors = CHECKER.check_docs(root)
            self.assertEqual(len(errors), 2)
            self.assertTrue(any("missing anchor #nonexistent" in e for e in errors))
            self.assertTrue(any("missing §9.4" in e for e in errors))

    def test_ignores_code_fences_and_inline_code(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "doc.md").write_text(
                "# Example\nInline `[fake](missing.md) §99`.\n```md\n[also-fake](missing.md)\n```\n",
                encoding="utf-8",
            )
            self.assertEqual(CHECKER.check_docs(root), [])

    def test_cli_exit_code(self) -> None:
        self.assertEqual(CHECKER.main([str(REPO_ROOT)]), 0)


if __name__ == "__main__":
    unittest.main()
