"""Read-only `dbt show` queries fail on the first error: dbt-athena retries every failed query with
exponential backoff, so a type mismatch took minutes to be reported."""

from pathlib import Path
from unittest.mock import patch

import pytest
import yaml
from httpx import ASGITransport, AsyncClient

from app.db import engine as db_engine
from app.db.models import Project
from app.dbt.fail_fast import fail_fast_profiles
from app.dbt.runner import RunRequest, runner
from app.main import app

ATHENA = """
shop:
  target: dev
  outputs:
    dev:
      type: athena
      threads: 4
      schema: "{{ env_var('SCHEMA') }}"
    prod:
      type: athena
      num_retries: 2
    tuned:
      type: athena
      num_retries: 3
      num_boto3_retries: 9
    local:
      type: duckdb
      path: shop.duckdb
"""
DUCKDB = "shop:\n  target: dev\n  outputs:\n    dev:\n      type: duckdb\n"


@pytest.fixture(autouse=True)
def fake_dbt(monkeypatch: pytest.MonkeyPatch) -> None:
    """These tests only look at dbt's arguments; CI has no dbt installed."""
    monkeypatch.setattr("app.dbt.runner.venv_dbt", lambda: Path("/venv/bin/dbt"))


def _profiles(directory: Path, text: str) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "profiles.yml").write_text(text)
    return directory


def _outputs(directory: Path) -> dict:
    return yaml.safe_load((directory / "profiles.yml").read_text())["shop"]["outputs"]


def test_athena_outputs_stop_retrying_queries_but_keep_api_retries(tmp_path: Path) -> None:
    source = _profiles(tmp_path, ATHENA)
    with fail_fast_profiles([source]) as directory:
        assert directory is not None and directory != source
        out = _outputs(directory)
        assert (directory / "profiles.yml").stat().st_mode & 0o077 == 0  # may hold credentials
    assert out["dev"] == {"type": "athena", "threads": 4, "schema": "{{ env_var('SCHEMA') }}",
                          "num_retries": 0, "num_boto3_retries": 5}
    assert (out["prod"]["num_retries"], out["prod"]["num_boto3_retries"]) == (0, 2)
    assert (out["tuned"]["num_retries"], out["tuned"]["num_boto3_retries"]) == (0, 9)
    assert out["local"] == {"type": "duckdb", "path": "shop.duckdb"}
    assert not directory.exists()
    assert (source / "profiles.yml").read_text() == ATHENA


def test_removed_when_the_query_raises(tmp_path: Path) -> None:
    with pytest.raises(RuntimeError), fail_fast_profiles([_profiles(tmp_path, ATHENA)]) as directory:
        raise RuntimeError("stopped")
    assert directory is not None and not directory.exists()


@pytest.mark.parametrize("text", [DUCKDB, "", "- a list", "shop: [unclosed", "shop:\n  outputs: nope\n"])
def test_other_or_unreadable_profiles_are_left_to_dbt(tmp_path: Path, text: str) -> None:
    with fail_fast_profiles([_profiles(tmp_path, text)]) as directory:
        assert directory is None


def test_uses_the_first_directory_that_has_a_profile(tmp_path: Path) -> None:
    first, second = _profiles(tmp_path / "a", DUCKDB), _profiles(tmp_path / "b", ATHENA)
    with fail_fast_profiles([tmp_path / "missing", first, second]) as directory:
        assert directory is None  # dbt reads `first`, which isn't Athena


def _req(project: Path, command: str = "show", **kwargs) -> RunRequest:
    return RunRequest(project_id=1, project_path=project, command=command, **kwargs)


def _profiles_dir(args: list[str]) -> str | None:
    return args[args.index("--profiles-dir") + 1] if "--profiles-dir" in args else None


def test_runner_uses_the_fail_fast_profile_for_show_only(tmp_path: Path) -> None:
    project = _profiles(tmp_path, ATHENA)
    with runner.invocation(_req(project)) as args:
        directory = _profiles_dir(args)
        assert args.count("--profiles-dir") == 1
        assert directory is not None and _outputs(Path(directory))["dev"]["num_retries"] == 0
    with runner.invocation(_req(project, "run")) as args:
        assert _profiles_dir(args) == str(project)


def test_runner_finds_the_profile_in_dbt_profiles_dir(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    env = {"DBT_PROFILES_DIR": str(_profiles(tmp_path / "conf", ATHENA))}
    with runner.invocation(_req(project, env=env)) as args:
        directory = _profiles_dir(args)
        assert directory is not None and _outputs(Path(directory))["dev"]["num_retries"] == 0


def test_a_typed_profiles_dir_is_respected(tmp_path: Path) -> None:
    project = _profiles(tmp_path, ATHENA)
    req = _req(project, extra=("--profiles-dir", "/mine"), inject_profiles_dir=False)
    with runner.invocation(req) as args:
        assert args.count("--profiles-dir") == 1 and _profiles_dir(args) == "/mine"


async def test_workspace_run_fails_fast_and_skips_the_relation_cache(tmp_path: Path) -> None:
    _profiles(tmp_path, ATHENA)
    async with db_engine.SessionLocal() as session:
        project = Project(name="shop", path=str(tmp_path), platform="athena")
        session.add(project)
        await session.commit()
        project_id = project.id

    seen: dict = {}

    class _Proc:
        returncode = 1

        async def communicate(self):
            return (b"15:57:24  Running with dbt=1.10.13\n15:57:24  Encountered an error:\nRuntime Error\n"
                    b"  TYPE_MISMATCH: line 1:8"), b"Exception ignored in: <function Pool.__del__>"

    async def _exec(*args, **kwargs):
        seen.update(env=kwargs["env"], outputs=_outputs(Path(_profiles_dir(list(args)))))
        return _Proc()

    async def _env(_project_id: int) -> dict[str, str]:
        return {"A": "1"}

    with (patch("app.api.workspace.asyncio.create_subprocess_exec", _exec),
          patch("app.api.workspace.load_project_env", _env)):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(f"/api/projects/{project_id}/workspace/run", json={"sql": "select 1 = 'a'"})

    assert response.status_code == 422
    assert response.json()["detail"] == "dbt show failed:\nRuntime Error\n  TYPE_MISMATCH: line 1:8"
    assert seen["outputs"]["dev"]["num_retries"] == 0
    assert seen["env"]["DBT_POPULATE_CACHE"] == "false"
