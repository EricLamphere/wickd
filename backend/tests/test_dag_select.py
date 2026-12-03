"""POST /api/projects/{id}/dag/dbt-select: dbt ls for state: selectors (plan 35)."""

from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.api.dag_select import validate_select_args
from app.config import settings
from app.db.engine import get_session
from app.db.models import Project
from app.dbt.runner import runner
from app.dbt.state import StateDir, StateError
from app.main import app


@pytest.fixture
async def client():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


@pytest.mark.parametrize("args", [
    ["--select", "state:modified+", "tag:x", "--exclude", "y"],
    ["--selector", "nightly", "--indirect-selection", "cautious"],
    ["--select", "a", "--resource-type", "model", "--exclude-resource-type", "test"],
])
def test_validate_accepts_selection_flags(args: list[str]) -> None:
    assert validate_select_args(args) == tuple(args)


@pytest.mark.parametrize("args", [
    ["state:modified"],  # a value without a flag
    ["--select", "a", "--target", "prod"],
    ["--select"],
    ["--select", "--exclude", "x"],
    ["--selector", "a", "b"],
    ["--vars", "{}"],
])
def test_validate_rejects_anything_else(args: list[str]) -> None:
    with pytest.raises(ValueError):
        validate_select_args(args)


def _state(tmp_path: Path) -> StateDir:
    return StateDir(
        path=tmp_path / "prod", kind="git", ref="main", folder=None, sha="abc", target=None,
        generated_at=None, dbt_version=None,
    )


async def _project(tmp_path: Path) -> int:
    gen = app.dependency_overrides[get_session]()
    session = await gen.__anext__()
    session.add(Project(id=5, name="p", path=str(tmp_path)))
    await session.commit()
    await gen.aclose()
    return 5


async def test_runs_dbt_ls_with_the_state_source(client: AsyncClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "data_dir", tmp_path / "data")
    pid = await _project(tmp_path)
    state = _state(tmp_path)
    out = b'12:00 Running\n{"unique_id": "model.p.a"}\n{"unique_id": "model.p.b"}\n'
    run = AsyncMock(return_value=(0, out, b""))
    with patch("app.api.dag_select.state_dir", AsyncMock(return_value=state)), patch.object(runner, "run", run):
        resp = await client.post(f"/api/projects/{pid}/dag/dbt-select", json={"args": ["--select", "state:modified+"]})
    assert resp.status_code == 200
    assert resp.json()["unique_ids"] == ["model.p.a", "model.p.b"]
    req = run.call_args.args[0]
    assert req.command == "ls"
    assert req.extra[:2] == ("--select", "state:modified+")
    assert "--state" in req.extra and str(tmp_path / "prod") in req.extra
    assert "--target-path" in req.extra


async def test_reports_dbt_and_state_errors(client: AsyncClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "data_dir", tmp_path / "data")
    pid = await _project(tmp_path)
    url = f"/api/projects/{pid}/dag/dbt-select"
    body = {"args": ["--select", "state:modified"]}
    with patch("app.api.dag_select.state_dir", AsyncMock(side_effect=StateError("no_state", "No state source"))):
        resp = await client.post(url, json=body)
    assert resp.status_code == 400 and resp.json()["detail"]["message"] == "No state source"

    state = _state(tmp_path)
    failed = AsyncMock(return_value=(1, b"Encountered an error:\nbad selector", b""))
    with patch("app.api.dag_select.state_dir", AsyncMock(return_value=state)), patch.object(runner, "run", failed):
        resp = await client.post(url, json=body)
    assert resp.status_code == 400 and resp.json()["detail"]["message"] == "bad selector"

    assert (await client.post(url, json={"args": ["--target", "prod"]})).status_code == 400
    assert (await client.post("/api/projects/999/dag/dbt-select", json=body)).status_code == 404
