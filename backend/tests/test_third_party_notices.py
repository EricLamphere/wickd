"""packaging/notice_sources.py + third_party_notices.py: collect bundled
third-party components, apply overrides, and render the notices file."""

import importlib.util
import json
import sys
from email.message import Message
from pathlib import Path

_DIR = Path(__file__).parents[1] / "packaging"
sys.path.insert(0, str(_DIR))


def _load(name: str):
    spec = importlib.util.spec_from_file_location(name, _DIR / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


policy = _load("license_policy")
sources = _load("notice_sources")
notices = _load("third_party_notices")


def _meta(**fields: object) -> Message:
    msg = Message()
    for key, value in fields.items():
        for v in value if isinstance(value, list) else [value]:
            msg[key.replace("_", "-")] = v
    return msg


def _write(path: Path, text: str) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    return path


# ---- python license resolution ----


def test_python_license_prefers_license_expression() -> None:
    meta = _meta(License_Expression="MIT", Classifier="License :: OSI Approved :: Apache Software License")
    assert sources.python_license(meta) == "MIT"


def test_python_license_falls_back_to_classifiers_joined_with_or() -> None:
    meta = _meta(
        License="UNKNOWN",
        Classifier=[
            "License :: OSI Approved :: MIT License",
            "License :: OSI Approved :: Apache Software License",
            "Programming Language :: Python",
        ],
    )
    assert sources.python_license(meta) == "MIT OR Apache-2.0"


def test_python_license_uses_license_field_last() -> None:
    assert sources.python_license(_meta(License="BSD-3-Clause\nlong text")) == "BSD-3-Clause"
    assert sources.python_license(_meta(License="UNKNOWN")) == ""
    assert sources.python_license(_meta()) == ""


# ---- license files ----


def test_is_license_file_matches_common_names() -> None:
    for name in ("LICENSE", "LICENSE-MIT", "license.md", "COPYING", "LICENCE.txt", "NOTICE"):
        assert sources.is_license_file(name), name
    for name in ("README.md", "license_policy.py", "package.json"):
        assert not sources.is_license_file(name), name


def test_read_license_texts_reads_matching_files_in_order(tmp_path: Path) -> None:
    _write(tmp_path / "LICENSE-MIT", "mit text\n")
    _write(tmp_path / "LICENSE-APACHE", "apache text\n")
    _write(tmp_path / "README.md", "nope")
    assert sources.read_license_texts(tmp_path) == ("apache text", "mit text")


def test_read_license_texts_missing_dir_is_empty(tmp_path: Path) -> None:
    assert sources.read_license_texts(tmp_path / "missing") == ()


# ---- npm ----


def _lock(packages: dict) -> dict:
    return {"packages": {"": {"name": "frontend"}, **packages}}


def test_npm_components_skip_dev_and_read_license(tmp_path: Path) -> None:
    _write(tmp_path / "node_modules/react/LICENSE", "react license")
    _write(tmp_path / "node_modules/react/package.json", json.dumps({"homepage": "https://react.dev"}))
    lock = _lock(
        {
            "node_modules/react": {"version": "18.3.1", "license": "MIT"},
            "node_modules/eslint": {"version": "10.0.0", "license": "MIT", "dev": True},
            "node_modules/maybe": {"version": "1.0.0", "license": "MIT", "devOptional": True},
        }
    )
    comps = sources.npm_components(lock, tmp_path)
    assert [(c.name, c.version, c.license) for c in comps] == [("react", "18.3.1", "MIT")]
    assert comps[0].texts == ("react license",)
    assert comps[0].url == "https://react.dev"


def test_npm_components_read_license_from_package_json_when_lock_lacks_it(tmp_path: Path) -> None:
    _write(tmp_path / "node_modules/@scope/pkg/package.json", json.dumps({"license": "ISC"}))
    comps = sources.npm_components(_lock({"node_modules/@scope/pkg": {"version": "2.0.0"}}), tmp_path)
    assert [(c.name, c.license) for c in comps] == [("@scope/pkg", "ISC")]


def test_npm_components_skip_uninstalled_optional_platform_packages(tmp_path: Path) -> None:
    lock = _lock({"node_modules/@rollup/linux": {"version": "4.0.0", "license": "MIT", "optional": True}})
    assert sources.npm_components(lock, tmp_path) == []


# ---- cargo ----


def _cargo_meta(tmp_path: Path) -> dict:
    serde_dir = tmp_path / "serde"
    _write(serde_dir / "LICENSE-MIT", "serde mit")
    pkg = lambda pid, name, lic, d: {
        "id": pid, "name": name, "version": "1.0.0", "license": lic,
        "repository": f"https://github.com/x/{name}", "manifest_path": str(d / "Cargo.toml"),
    }
    return {
        "packages": [
            pkg("app", "wickd", None, tmp_path / "app"),
            pkg("serde", "serde", "MIT OR Apache-2.0", serde_dir),
            pkg("cc", "cc", "MIT", tmp_path / "cc"),
        ],
        "resolve": {
            "root": "app",
            "nodes": [
                {"id": "app", "deps": [
                    {"pkg": "serde", "dep_kinds": [{"kind": None}]},
                    {"pkg": "cc", "dep_kinds": [{"kind": "build"}]},
                ]},
                {"id": "serde", "deps": []},
                {"id": "cc", "deps": []},
            ],
        },
    }


def test_cargo_components_follow_runtime_deps_only_and_skip_root(tmp_path: Path) -> None:
    comps = sources.cargo_components(_cargo_meta(tmp_path))
    assert [(c.name, c.license) for c in comps] == [("serde", "MIT OR Apache-2.0")]
    assert comps[0].texts == ("serde mit",)


# ---- overrides + render ----


def test_apply_overrides_replaces_license_and_adds_note() -> None:
    comp = policy.Component("python", "pyinstaller", "6.0", "GPLv2")
    [out] = notices.apply_overrides([comp])
    assert policy.classify(out.license) == policy.OK
    assert "bootloader" in out.note.lower()
    assert comp.license == "GPLv2"  # input not mutated


def test_render_lists_components_and_dedupes_identical_texts() -> None:
    comps = [
        policy.Component("npm", "a", "1.0", "MIT", texts=("same text",)),
        policy.Component("npm", "b", "2.0", "MIT", texts=("same text",)),
        policy.Component("cargo", "c", "3.0", "ISC", url="https://c.dev"),
    ]
    out = notices.render(comps)
    assert "a 1.0" in out and "b 2.0" in out and "c 3.0" in out
    assert out.count("same text") == 1
    assert "https://c.dev" in out


# ---- main ----


def test_main_fails_on_copyleft_and_writes_nothing(tmp_path: Path, monkeypatch) -> None:
    bad = [policy.Component("npm", "gpl-thing", "1.0", "GPL-3.0-only")]
    monkeypatch.setattr(notices, "collect", lambda repo: bad)
    out = tmp_path / "out"
    assert notices.main(["--repo", str(tmp_path), "--out-dir", str(out)]) == 1
    assert not out.exists()


def test_main_writes_notices_when_clean(tmp_path: Path, monkeypatch) -> None:
    good = [policy.Component("npm", "ok", "1.0", "MIT", texts=("mit text",))]
    monkeypatch.setattr(notices, "collect", lambda repo: good)
    _write(tmp_path / "LICENSE", "MIT License (wickd)")
    out = tmp_path / "out"
    assert notices.main(["--repo", str(tmp_path), "--out-dir", str(out)]) == 0
    assert "mit text" in (out / "THIRD_PARTY_NOTICES.txt").read_text()
    data = json.loads((out / "THIRD_PARTY_NOTICES.json").read_text())
    assert data["components"][0]["name"] == "ok"
    assert data["project_license"] == "MIT License (wickd)"


def test_main_reports_unreadable_source(tmp_path: Path, monkeypatch) -> None:
    def boom(repo: Path) -> list:
        raise sources.SourceError("node_modules is missing")

    monkeypatch.setattr(notices, "collect", boom)
    assert notices.main(["--repo", str(tmp_path), "--check"]) == 2


def test_render_json_shares_text_ids_between_components() -> None:
    comps = [
        policy.Component("npm", "a", "1.0", "MIT", url="https://a.dev", texts=("same text",)),
        policy.Component("cargo", "b", "2.0", "MIT", texts=("same text", "notice")),
        policy.Component("native", "c", "3", "Public-Domain", note="no file"),
    ]
    data = notices.render_json(comps, project_license="MIT (wickd)", generated_at="2026-12-09T00:00:00Z")
    a, b, c = data["components"]
    assert a == {
        "ecosystem": "npm", "name": "a", "version": "1.0", "license": "MIT",
        "url": "https://a.dev", "note": "", "texts": a["texts"],
    }
    assert a["texts"][0] == b["texts"][0] and len(b["texts"]) == 2
    assert c["texts"] == [] and c["note"] == "no file"
    assert sorted(data["texts"].values()) == ["notice", "same text"]
    assert data["project_license"] == "MIT (wickd)"
    assert data["format"] == 1
