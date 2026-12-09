"""Collect the third-party components bundled into the wickd desktop app.

Four sources, matching what ships in the .app:
  - python: the PyInstaller backend (runtime closure of wickd-backend and, in
    Pro builds, wickd-pro, plus PyInstaller's own bootloader)
  - npm: production packages bundled into frontend/dist
  - cargo: runtime crates compiled into the Tauri shell
  - native: CPython and the C libraries PyInstaller copies in, and llama.cpp
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from email.message import Message
from importlib.metadata import Distribution, PackageNotFoundError, distribution
from pathlib import Path

from license_policy import Component, normalize
from packaging.markers import default_environment
from packaging.requirements import Requirement

_LICENSE_FILE_RE = re.compile(r"^(LICEN[CS]E|COPYING|COPYRIGHT|NOTICE|UNLICENSE)([-_.].*)?$", re.IGNORECASE)

# Our own packages: covered by wickd's LICENSE (or proprietary), not notices.
OWN_PYTHON = frozenset({"wickd-backend", "wickd-pro"})
PYTHON_ROOTS = ("wickd-backend", "wickd-pro")
# Ship code in the bundle (bootloader, runtime hooks) but their own
# dependencies are build-time only, so they're listed without walking.
PYTHON_STANDALONE = ("pyinstaller", "pyinstaller-hooks-contrib")


class SourceError(RuntimeError):
    """A source couldn't be read (missing tool, missing lockfile, …)."""


_CODE_SUFFIXES = (".py", ".pyc", ".js", ".cjs", ".mjs", ".ts", ".d.ts", ".rs", ".json", ".map", ".html")


def is_license_file(name: str) -> bool:
    return bool(_LICENSE_FILE_RE.match(name)) and not name.lower().endswith(_CODE_SUFFIXES)


def read_license_texts(directory: Path) -> tuple[str, ...]:
    """Texts of the license files directly in `directory`, sorted by name."""
    if not directory.is_dir():
        return ()
    files = sorted(p for p in directory.iterdir() if p.is_file() and is_license_file(p.name))
    return tuple(p.read_text(errors="replace").strip() for p in files)


# ---- python ----


def python_license(meta: Message) -> str:
    """SPDX-ish license of a distribution: License-Expression, else its
    license classifiers (as alternatives), else the License field's first line."""
    expression = (meta.get("License-Expression") or "").strip()
    if expression:
        return expression
    classifiers = [
        normalize(c.split("::")[-1]) for c in meta.get_all("Classifier") or [] if c.startswith("License ::")
    ]
    if classifiers:
        return " OR ".join(dict.fromkeys(classifiers))
    lines = (meta.get("License") or "").strip().splitlines()
    first = normalize(lines[0]) if lines else ""
    return "" if first.upper() == "UNKNOWN" else first


def _canonical(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def _python_texts(dist: Distribution) -> tuple[str, ...]:
    files = [f for f in dist.files or [] if is_license_file(Path(str(f)).name) and ".dist-info" in str(f)]
    return tuple(Path(dist.locate_file(f)).read_text(errors="replace").strip() for f in sorted(files, key=str))


def _python_component(dist: Distribution) -> Component:
    meta = dist.metadata
    urls = [u.split(",", 1)[-1].strip() for u in meta.get_all("Project-URL") or []]
    url = (meta.get("Home-page") or "").strip() or (urls[0] if urls else "")
    return Component("python", meta["Name"], dist.version, python_license(meta), url, _python_texts(dist))


def _runtime_requirements(dist: Distribution, extras: tuple[str, ...]) -> list[Requirement]:
    env = default_environment()
    reqs = [Requirement(r) for r in dist.requires or []]
    return [
        r for r in reqs
        if r.marker is None or any(r.marker.evaluate({**env, "extra": e}) for e in ("", *extras))
    ]


def _walk_python(name: str, extras: tuple[str, ...], seen: dict[str, Distribution]) -> None:
    try:
        dist = distribution(name)
    except PackageNotFoundError:
        return
    key = _canonical(dist.metadata["Name"])
    if key in seen:
        return
    seen[key] = dist
    for req in _runtime_requirements(dist, extras):
        _walk_python(req.name, tuple(req.extras), seen)


def python_components() -> list[Component]:
    seen: dict[str, Distribution] = {}
    for root in PYTHON_ROOTS:
        _walk_python(root, (), seen)
    for name in PYTHON_STANDALONE:
        try:
            seen.setdefault(_canonical(name), distribution(name))
        except PackageNotFoundError:
            pass
    return [_python_component(d) for k, d in sorted(seen.items()) if k not in OWN_PYTHON]


# ---- npm ----


def _npm_component(path: str, entry: dict, frontend: Path) -> Component | None:
    pkg_dir = frontend / path
    pkg_json = pkg_dir / "package.json"
    if not pkg_json.is_file():
        return None  # optional package for another platform
    info = json.loads(pkg_json.read_text())
    license_ = entry.get("license") or info.get("license") or ""
    if isinstance(license_, dict):
        license_ = license_.get("type", "")
    repo = info.get("repository")
    url = info.get("homepage") or (repo.get("url", "") if isinstance(repo, dict) else repo or "")
    name = path.rsplit("node_modules/", 1)[-1]
    return Component("npm", name, entry.get("version", ""), license_, url, read_license_texts(pkg_dir))


def npm_components(lock: dict, frontend: Path) -> list[Component]:
    comps = []
    for path, entry in sorted(lock.get("packages", {}).items()):
        if not path or entry.get("dev") or entry.get("devOptional") or entry.get("link"):
            continue
        comp = _npm_component(path, entry, frontend)
        if comp is not None:
            comps.append(comp)
    return comps


def read_npm_lock(frontend: Path) -> dict:
    lock = frontend / "package-lock.json"
    if not (frontend / "node_modules").is_dir():
        raise SourceError(f"{frontend}/node_modules is missing; run npm ci first")
    return json.loads(lock.read_text())


# ---- cargo ----


def _runtime_crate_ids(resolve: dict) -> set[str]:
    nodes = {n["id"]: n for n in resolve["nodes"]}
    seen: set[str] = set()
    stack = [resolve["root"]]
    while stack:
        pid = stack.pop()
        if pid in seen:
            continue
        seen.add(pid)
        for dep in nodes[pid]["deps"]:
            if any(k["kind"] is None for k in dep["dep_kinds"]):
                stack.append(dep["pkg"])
    return seen - {resolve["root"]}


def cargo_components(meta: dict) -> list[Component]:
    ids = _runtime_crate_ids(meta["resolve"])
    comps = [
        Component(
            "cargo", p["name"], p["version"], p.get("license") or "",
            p.get("repository") or p.get("homepage") or "",
            read_license_texts(Path(p["manifest_path"]).parent),
        )
        for p in meta["packages"] if p["id"] in ids
    ]
    return sorted(comps, key=lambda c: (c.name, c.version))


def read_cargo_metadata(tauri_dir: Path) -> dict:
    try:
        host = subprocess.run(["rustc", "-vV"], capture_output=True, text=True, check=True).stdout
        triple = re.search(r"^host: (\S+)", host, re.MULTILINE).group(1)
        out = subprocess.run(
            ["cargo", "metadata", "--format-version", "1", "--locked", "--filter-platform", triple],
            cwd=tauri_dir, capture_output=True, text=True, check=True,
        ).stdout
    except (OSError, subprocess.CalledProcessError, AttributeError) as exc:
        detail = getattr(exc, "stderr", "") or str(exc)
        raise SourceError(f"cargo metadata failed in {tauri_dir}: {detail.strip()}") from exc
    return json.loads(out)


# ---- native ----


def _first_texts(*dirs: Path) -> tuple[str, ...]:
    for d in dirs:
        texts = read_license_texts(d)
        if texts:
            return texts
    return ()


def native_components(repo: Path, brew: Path = Path("/opt/homebrew/opt")) -> list[Component]:
    """CPython and the C libraries PyInstaller bundles with it, plus llama.cpp."""
    py = sys.version_info
    stdlib = Path(sys.base_prefix) / "lib" / f"python{py.major}.{py.minor}"
    llama = repo / "src-tauri" / "binaries" / "llama"
    llama_build = (llama / ".build").read_text().strip() if (llama / ".build").is_file() else ""
    return [
        Component("native", "CPython", f"{py.major}.{py.minor}.{py.micro}", "Python-2.0",
                  "https://www.python.org", _first_texts(stdlib)),
        Component("native", "OpenSSL", "3", "Apache-2.0", "https://www.openssl.org",
                  _first_texts(brew / "openssl@3")),
        Component("native", "SQLite", "3", "Public-Domain", "https://sqlite.org/copyright.html"),
        Component("native", "mpdecimal", "4", "BSD-2-Clause", "https://www.bytereef.org/mpdecimal/",
                  _first_texts(brew / "mpdecimal")),
        Component("native", "liblzma (XZ Utils)", "5", "0BSD", "https://tukaani.org/xz/",
                  _first_texts(brew / "xz")),
        Component("native", "llama.cpp", llama_build, "MIT", "https://github.com/ggml-org/llama.cpp",
                  read_license_texts(llama)),
    ]
