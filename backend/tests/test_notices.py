"""app/notices.py + GET /api/app/third-party: the About page's third-party list."""

import json
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app import notices
from app.main import app

SAMPLE = {
    "format": 1,
    "generated_at": "2026-12-09T12:00:00Z",
    "project_license": "MIT License\n\nCopyright (c) 2026",
    "components": [
        {
            "ecosystem": "npm", "name": "react", "version": "18.3.1", "license": "MIT",
            "url": "https://react.dev", "note": "", "texts": ["abc"],
        }
    ],
    "texts": {"abc": "MIT text"},
}


@pytest.fixture
async def client():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def _write(tmp_path: Path, data: object) -> Path:
    path = tmp_path / "THIRD_PARTY_NOTICES.json"
    path.write_text(json.dumps(data) if not isinstance(data, str) else data)
    return path


def test_load_reads_a_valid_file(tmp_path: Path) -> None:
    loaded = notices.load_notices(_write(tmp_path, SAMPLE))
    assert loaded is not None
    assert loaded.components[0].name == "react"
    assert loaded.texts == {"abc": "MIT text"}


def test_load_missing_file_is_none(tmp_path: Path) -> None:
    assert notices.load_notices(tmp_path / "missing.json") is None


@pytest.mark.parametrize("bad", ["{not json", {"format": 1, "components": "nope"}])
def test_load_malformed_file_is_none(tmp_path: Path, bad: object) -> None:
    assert notices.load_notices(_write(tmp_path, bad)) is None


def test_default_path_in_dev_is_the_tauri_binaries_dir() -> None:
    path = notices.notices_path()
    assert path.parts[-3:] == ("src-tauri", "binaries", "THIRD_PARTY_NOTICES.json")


async def test_endpoint_returns_notices(client, tmp_path: Path, monkeypatch) -> None:
    path = _write(tmp_path, SAMPLE)
    monkeypatch.setattr(notices, "notices_path", lambda: path)
    res = await client.get("/api/app/third-party")
    assert res.status_code == 200
    body = res.json()
    assert body["available"] is True
    assert body["components"][0]["license"] == "MIT"
    assert body["texts"]["abc"] == "MIT text"
    assert body["project_license"].startswith("MIT License")


async def test_endpoint_reports_unavailable_without_a_file(client, tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(notices, "notices_path", lambda: tmp_path / "missing.json")
    res = await client.get("/api/app/third-party")
    assert res.status_code == 200
    assert res.json() == {
        "available": False, "generated_at": None, "project_license": None, "components": [], "texts": {},
    }
