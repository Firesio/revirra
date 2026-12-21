#!/usr/bin/env python3
"""Markdown link, heading anchor, and §-section reference validator for Revirra docs."""

from __future__ import annotations

import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {".git", "node_modules", "dist", "build", ".wrangler", ".vitest", "coverage"}
LINK_RE = re.compile(r"(?<!!)\[([^\]]+)\]\(([^)]+)\)(?:\s*§(\d+(?:\.\d+)?))?")
HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*$")
FENCE_RE = re.compile(r"^\s*```")


def slugify_heading(text: str) -> str:
    """GitHub-style heading anchor slug."""
    cleaned = re.sub(r"[`*_~]", "", text)
    cleaned = re.sub(r"[^\w\s-]", "", cleaned, flags=re.UNICODE).strip().lower()
    return re.sub(r"\s+", "-", cleaned)


def extract_headings(md_path: Path) -> tuple[set[str], set[str]]:
    """Return (slugs, numbered_sections) for a markdown file, skipping fenced code blocks."""
    slugs: set[str] = set()
    sections: set[str] = set()
    counts: dict[str, int] = {}
    in_fence = False
    for line in md_path.read_text(encoding="utf-8").splitlines():
        if FENCE_RE.match(line):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        match = HEADING_RE.match(line)
        if not match:
            continue
        title = match.group(2).strip()
        base = slugify_heading(title)
        if base in counts:
            counts[base] += 1
            slugs.add(f"{base}-{counts[base]}")
        else:
            counts[base] = 0
            slugs.add(base)
        sec_match = re.match(r"^(\d+(?:\.\d+)?)\b", title)
        if sec_match:
            sections.add(sec_match.group(1))
    return slugs, sections


def collect_markdown_files(root: Path) -> list[Path]:
    """Collect tracked/workspace markdown files while excluding build and vendor dirs."""
    files: list[Path] = []
    for path in sorted(root.rglob("*.md")):
        if any(part in SKIP_DIRS for part in path.relative_to(root).parts):
            continue
        files.append(path)
    return files


def _check_link_target(
    src_path: Path,
    raw_target: str,
    section_ref: str | None,
    root: Path,
    heading_cache: dict[Path, tuple[set[str], set[str]]],
    line_no: int,
) -> str | None:
    target = raw_target.strip()
    if not target or target.startswith(("http://", "https://", "mailto:")):
        return None
    root_res = root.resolve()
    src_rel = src_path.resolve().relative_to(root_res)
    path_part, _, anchor = target.partition("#")
    resolved = src_path.resolve() if not path_part else (src_path.parent / path_part).resolve()
    try:
        target_rel = resolved.relative_to(root_res)
    except ValueError:
        return f"{src_rel}:{line_no}: link escapes repo root ({target})"
    if not resolved.exists():
        return f"{src_rel}:{line_no}: broken relative link ({target})"
    if resolved.suffix == ".md":
        if resolved not in heading_cache:
            heading_cache[resolved] = extract_headings(resolved)
        slugs, sections = heading_cache[resolved]
        if anchor and anchor.lower() not in slugs:
            return f"{src_rel}:{line_no}: missing anchor #{anchor} in {target_rel}"
        if section_ref and section_ref not in sections:
            return f"{src_rel}:{line_no}: missing §{section_ref} in {target_rel}"
    return None


def check_markdown_file(
    md_path: Path, root: Path, heading_cache: dict[Path, tuple[set[str], set[str]]]
) -> list[str]:
    """Validate all relative links, anchors, and §N/§N.M references in one markdown file."""
    errors: list[str] = []
    in_fence = False
    for line_no, line in enumerate(md_path.read_text(encoding="utf-8").splitlines(), start=1):
        if FENCE_RE.match(line):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        # Strip inline code spans so example markdown syntax doesn't trigger false links
        scrubbed = re.sub(r"`[^`]*`", "", line)
        for match in LINK_RE.finditer(scrubbed):
            err = _check_link_target(md_path, match.group(2), match.group(3), root, heading_cache, line_no)
            if err:
                errors.append(err)
    return errors


def check_docs(root: Path = REPO_ROOT) -> list[str]:
    """Run link, anchor, and §-section validation across all markdown files under root."""
    heading_cache: dict[Path, tuple[set[str], set[str]]] = {}
    errors: list[str] = []
    for md_path in collect_markdown_files(root):
        errors.extend(check_markdown_file(md_path, root, heading_cache))
    return errors


def main(argv: list[str] | None = None) -> int:
    root = Path(argv[0]).resolve() if argv else REPO_ROOT
    files = collect_markdown_files(root)
    errors = check_docs(root)
    if errors:
        print(f"Doc validation FAILED ({len(errors)} error(s) across {len(files)} files):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print(f"Doc validation PASSED: {len(files)} markdown files checked, 0 errors.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
