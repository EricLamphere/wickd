"""Macro locations for the Files editor's ⌘-click on macro calls."""
import json
from pathlib import Path

from httpx import ASGITransport, AsyncClient

from app.db.engine import get_session
from app.db.models import Project
from app.dbt.macro_index import macro_locations
from app.main import app


def _macro(name: str, package: str, path: str) -> dict:
    return {"name": name, "package_name": package, "original_file_path": path, "path": path}


MANIFEST = {
    "metadata": {"project_name": "proj"},
    "macros": {
        "macro.proj.cents": _macro("cents", "proj", "macros/cents.sql"),
        "macro.dbt_utils.star": _macro("star", "dbt_utils", "macros/sql/star.sql"),
        "macro.dbt.current_timestamp": _macro("current_timestamp", "dbt", "macros/adapters/timestamps.sql"),
    },
}


def _project_dir(tmp_path: Path) -> Path:
    root = tmp_path / "proj"
    (root / "macros").mkdir(parents=True)
    (root / "dbt_project.yml").write_text("name: proj\n")
    (root / "macros" / "cents.sql").write_text("{% macro cents(x) %}{{ x }} / 100{% endmacro %}\n")
    pkg = root / "dbt_packages" / "utils_dir"
    (pkg / "macros" / "sql").mkdir(parents=True)
    (pkg / "dbt_project.yml").write_text("name: dbt_utils\n")
    (pkg / "macros" / "sql" / "star.sql").write_text("{% macro star() %}{% endmacro %}\n")
    return root


def test_project_and_package_macros_resolve_to_project_paths(tmp_path: Path):
    root = _project_dir(tmp_path)
    locations = {m.unique_id: m for m in macro_locations(MANIFEST, root)}
    assert locations["macro.proj.cents"].path == "macros/cents.sql"
    # the package folder name differs from its package name: found by its dbt_project.yml
    assert locations["macro.dbt_utils.star"].path == "dbt_packages/utils_dir/macros/sql/star.sql"


def test_macros_outside_the_project_are_left_out(tmp_path: Path):
    root = _project_dir(tmp_path)
    ids = {m.unique_id for m in macro_locations(MANIFEST, root)}
    assert "macro.dbt.current_timestamp" not in ids


def test_a_missing_file_is_left_out(tmp_path: Path):
    root = _project_dir(tmp_path)
    (root / "macros" / "cents.sql").unlink()
    ids = {m.unique_id for m in macro_locations(MANIFEST, root)}
    assert ids == {"macro.dbt_utils.star"}


def test_custom_packages_install_path(tmp_path: Path):
    root = _project_dir(tmp_path)
    (root / "dbt_packages").rename(root / "vendor")
    (root / "dbt_project.yml").write_text("name: proj\npackages-install-path: vendor\n")
    locations = {m.unique_id: m for m in macro_locations(MANIFEST, root)}
    assert locations["macro.dbt_utils.star"].path == "vendor/utils_dir/macros/sql/star.sql"


async def _project(root: Path) -> Project:
    async for session in app.dependency_overrides[get_session]():
        project = Project(name="proj", path=str(root), platform="duckdb")
        session.add(project)
        await session.commit()
        await session.refresh(project)
        return project
    raise AssertionError("no session")


async def test_macros_endpoint(tmp_path: Path):
    root = _project_dir(tmp_path)
    (root / "target").mkdir()
    (root / "target" / "manifest.json").write_text(json.dumps(MANIFEST))
    project = await _project(root)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get(f"/api/projects/{project.id}/macros")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["root_package"] == "proj"
    assert {(m["package_name"], m["name"], m["path"]) for m in body["macros"]} == {
        ("proj", "cents", "macros/cents.sql"),
        ("dbt_utils", "star", "dbt_packages/utils_dir/macros/sql/star.sql"),
    }


async def test_macros_endpoint_without_manifest(tmp_path: Path):
    project = await _project(_project_dir(tmp_path))
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get(f"/api/projects/{project.id}/macros")
    assert res.status_code == 200
    assert res.json() == {"root_package": None, "macros": []}


async def test_macros_endpoint_unknown_project():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get("/api/projects/999/macros")
    assert res.status_code == 404
