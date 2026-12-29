"""Where each manifest macro's file lives inside the project, for the Files editor's
⌘-click on a macro call (`{{ cents_to_dollars(...) }}`, `{{ dbt_utils.star(...) }}`).

Project macros sit at their `original_file_path`; a package's sit under the packages install
path in the folder whose dbt_project.yml names that package. dbt's own and the adapter's
macros live in site-packages, outside the project, and are left out.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.dbt.packages import install_path, installed_packages


@dataclass(frozen=True)
class MacroLocation:
    unique_id: str
    name: str
    package_name: str
    path: str  # relative to the project root, POSIX separators


def _package_dirs(root: Path) -> dict[str, str]:
    """Package name → its folder relative to the project root."""
    base = install_path(root)
    return {pkg.name: f"{base}/{dir_name}" for dir_name, pkg in installed_packages(root, base).items()}


def macro_locations(manifest: dict[str, Any], root: Path) -> list[MacroLocation]:
    """Macros whose file exists inside the project (packages included)."""
    root_package = (manifest.get("metadata") or {}).get("project_name")
    package_dirs = _package_dirs(root)
    out: list[MacroLocation] = []
    for uid, raw in (manifest.get("macros") or {}).items():
        if not isinstance(raw, dict):
            continue
        package = raw.get("package_name") or ""
        rel = raw.get("original_file_path") or raw.get("path")
        if not package or not rel:
            continue
        base = "" if package == root_package else package_dirs.get(package)
        if base is None:
            continue
        path = f"{base}/{rel}" if base else rel
        if not (root / path).is_file():
            continue
        out.append(MacroLocation(unique_id=uid, name=raw.get("name") or uid.split(".")[-1],
                                 package_name=package, path=path))
    return out


def read_macro_index(root: Path) -> tuple[str | None, list[MacroLocation]]:
    """(root package name, macro locations) from target/manifest.json; empty without one."""
    try:
        manifest = json.loads((root / "target" / "manifest.json").read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None, []
    if not isinstance(manifest, dict):
        return None, []
    return (manifest.get("metadata") or {}).get("project_name"), macro_locations(manifest, root)
