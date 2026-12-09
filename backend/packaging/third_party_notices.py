"""Write THIRD_PARTY_NOTICES.txt for the desktop app and enforce the license policy.

Run by `task _package:app` before `cargo tauri build` (and on its own by
`task licenses:check`). Fails the build if any bundled third-party component is
under a copyleft license (GPL/AGPL/LGPL/SSPL) or an unrecognized one; see
license_policy.py. Base builds simply don't have wickd-pro installed, so the
same command works for both tiers.

Writes two files into --out-dir: THIRD_PARTY_NOTICES.txt (every license text,
for people) and THIRD_PARTY_NOTICES.json (the same, structured, read by the
About page via GET /api/app/third-party; see app/notices.py).

Usage:
  python packaging/third_party_notices.py --repo <wickd root> [--out-dir DIR] [--check]

Exit codes: 0 ok, 1 policy violation, 2 a source couldn't be read.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from dataclasses import replace
from datetime import UTC, datetime
from pathlib import Path

from license_policy import Component, problems
from notice_sources import (
    SourceError,
    cargo_components,
    native_components,
    npm_components,
    python_components,
    read_cargo_metadata,
    read_npm_lock,
)

# Reviewed by hand: (ecosystem, name) → (license, why).
OVERRIDES: dict[tuple[str, str], tuple[str, str]] = {
    ("python", "pyinstaller"): (
        "GPL-2.0-or-later WITH Bootloader-exception",
        "Only the bootloader ships in the app; its exception allows bundling it with any program.",
    ),
    ("python", "pyinstaller-hooks-contrib"): (
        "Apache-2.0",
        "Runtime hooks (the only part that ships) are Apache-2.0; the GPL covers build-time hooks.",
    ),
    ("npm", "khroma"): ("MIT", "package.json has no license field; its license file is MIT."),
}

TEXT_FILE = "THIRD_PARTY_NOTICES.txt"
JSON_FILE = "THIRD_PARTY_NOTICES.json"
JSON_FORMAT = 1

_RULE = "=" * 78
_ECOSYSTEMS = (
    ("native", "Runtime and native libraries"),
    ("python", "Python packages (backend)"),
    ("npm", "JavaScript packages (frontend)"),
    ("cargo", "Rust crates (desktop shell)"),
)


def apply_overrides(components: list[Component]) -> list[Component]:
    out = []
    for c in components:
        override = OVERRIDES.get((c.ecosystem, c.name))
        out.append(replace(c, license=override[0], note=override[1]) if override else c)
    return out


def collect(repo: Path) -> list[Component]:
    comps = native_components(repo) + python_components()
    comps += npm_components(read_npm_lock(repo / "frontend"), repo / "frontend")
    comps += cargo_components(read_cargo_metadata(repo / "src-tauri"))
    return apply_overrides(comps)


def _summary_line(c: Component) -> str:
    line = f"  {c.name} {c.version}".rstrip() + f" — {c.license}"
    if c.url:
        line += f"  <{c.url}>"
    if c.note:
        line += f"\n      ({c.note})"
    if not c.texts:
        line += "\n      (no license file in the package; see the license named above)"
    return line


def _text_id(text: str) -> str:
    return hashlib.sha1(text.encode()).hexdigest()[:12]


def _text_groups(components: list[Component]) -> list[tuple[list[str], str]]:
    groups: dict[str, tuple[list[str], str]] = {}
    for c in components:
        for text in c.texts:
            groups.setdefault(_text_id(text), ([], text))[0].append(f"{c.name} {c.version}".strip())
    return list(groups.values())


def render(components: list[Component]) -> str:
    parts = [
        "wickd — third-party software notices",
        "",
        "wickd includes the third-party software listed below. Each component is",
        "distributed under its own license, reproduced in the second part of this file.",
        "Source for the MPL-2.0 components is available from the linked projects.",
    ]
    for eco, title in _ECOSYSTEMS:
        group = [c for c in components if c.ecosystem == eco]
        if group:
            parts += ["", _RULE, f"{title} ({len(group)})", _RULE, *map(_summary_line, group)]
    parts += ["", "", _RULE, "License texts", _RULE]
    for names, text in _text_groups(components):
        parts += ["", "-" * 78, "Applies to: " + ", ".join(names), "-" * 78, "", text]
    return "\n".join(parts) + "\n"


def render_json(components: list[Component], project_license: str, generated_at: str) -> dict:
    """The notices as data: license texts stored once, referenced by id."""
    texts = {_text_id(t): t for c in components for t in c.texts}
    return {
        "format": JSON_FORMAT,
        "generated_at": generated_at,
        "project_license": project_license,
        "components": [
            {
                "ecosystem": c.ecosystem, "name": c.name, "version": c.version, "license": c.license,
                "url": c.url, "note": c.note, "texts": [_text_id(t) for t in c.texts],
            }
            for c in components
        ],
        "texts": texts,
    }


def write_outputs(components: list[Component], repo: Path, out_dir: Path) -> None:
    license_file = repo / "LICENSE"
    project_license = license_file.read_text().strip() if license_file.is_file() else ""
    generated_at = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / TEXT_FILE).write_text(render(components))
    data = render_json(components, project_license, generated_at)
    (out_dir / JSON_FILE).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(f"Wrote {out_dir / TEXT_FILE} and {JSON_FILE}")


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--repo", type=Path, required=True, help="wickd repository root")
    parser.add_argument("--out-dir", type=Path, help=f"where to write {TEXT_FILE} and {JSON_FILE}")
    parser.add_argument("--check", action="store_true", help="only enforce the license policy")
    return parser.parse_args(argv)


def main(argv: list[str]) -> int:
    args = _parse_args(argv)
    repo = args.repo.resolve()
    try:
        components = collect(repo)
    except (SourceError, OSError, ValueError) as exc:
        print(f"third_party_notices: {exc}", file=sys.stderr)
        return 2
    issues = problems(components)
    if issues:
        print("License policy violations (see backend/packaging/license_policy.py):", file=sys.stderr)
        print("\n".join(f"  {i}" for i in issues), file=sys.stderr)
        return 1
    print(f"License policy OK: {len(components)} third-party components, none copyleft.")
    if args.out_dir and not args.check:
        write_outputs(components, repo, args.out_dir)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
