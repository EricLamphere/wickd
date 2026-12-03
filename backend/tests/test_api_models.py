import json
import textwrap
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app.config import settings
from app.main import app


@pytest.fixture
async def client():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def _make_project_with_manifest(root: Path, name: str = "test_project") -> tuple[Path, int]:
    """Returns (project_dir, project_id) after seeding DB."""
    d = root / name
    d.mkdir(parents=True)
    (d / "dbt_project.yml").write_text(
        textwrap.dedent(f"name: {name}\nprofile: p\nversion: '1.0'\n")
    )
    target = d / "target"
    target.mkdir()
    manifest = {
        "nodes": {
            "model.proj.orders": {
                "unique_id": "model.proj.orders",
                "name": "orders",
                "resource_type": "model",
                "schema": "analytics",
                "database": "warehouse",
                "config": {"materialized": "table"},
                "tags": [],
                "description": "Orders table",
                "original_file_path": "models/orders.sql",
            },
            "model.proj.customers": {
                "unique_id": "model.proj.customers",
                "name": "customers",
                "resource_type": "model",
                "schema": "analytics",
                "database": "warehouse",
                "config": {"materialized": "view"},
                "tags": ["pii"],
                "description": "",
                "original_file_path": "models/customers.sql",
            },
        },
        "sources": {},
        "unit_tests": {
            "unit_test.proj.orders.test_orders_totals": {
                "unique_id": "unit_test.proj.orders.test_orders_totals",
                "name": "test_orders_totals",
                "resource_type": "unit_test",
                "model": "orders",
                "original_file_path": "models/_unit_tests.yml",
            },
        },
        "parent_map": {
            "model.proj.orders": ["model.proj.customers"],
        },
    }
    (target / "manifest.json").write_text(json.dumps(manifest))
    return d, 0  # ID assigned after rescan


async def test_models_no_manifest(
    client: AsyncClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "dbt_projects_path", tmp_path)
    (tmp_path / "proj").mkdir()
    (tmp_path / "proj" / "dbt_project.yml").write_text("name: empty\nprofile: p\n")
    list_resp = await client.post("/api/projects/rescan")
    pid = list_resp.json()[0]["id"]
    resp = await client.get(f"/api/projects/{pid}/models")
    assert resp.status_code == 200
    assert resp.json() == {
        "nodes": [], "edges": [], "unit_tests": [], "project_name": None, "selectors": {}, "catalog_generated_at": None,
    }


async def test_models_endpoint_returns_graph(
    client: AsyncClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "dbt_projects_path", tmp_path)
    _make_project_with_manifest(tmp_path)
    list_resp = await client.post("/api/projects/rescan")
    pid = list_resp.json()[0]["id"]
    resp = await client.get(f"/api/projects/{pid}/models")
    assert resp.status_code == 200
    data = resp.json()
    names = {n["name"] for n in data["nodes"]}
    assert "orders" in names
    assert "customers" in names
    edges = data["edges"]
    assert len(edges) == 1
    assert edges[0]["source"] == "model.proj.customers"
    assert edges[0]["target"] == "model.proj.orders"
    assert "test_orders_totals" not in names
    assert data["unit_tests"] == [{
        "unique_id": "unit_test.proj.orders.test_orders_totals",
        "name": "test_orders_totals",
        "model": "orders",
        "original_file_path": "models/_unit_tests.yml",
        "model_unique_id": None,
        "description": "",
        "inputs": [],
        "expect_rows": None,
        "has_overrides": False,
        "status": "idle",
        "message": None,
        "diff": None,
    }]


async def test_models_project_not_found(client: AsyncClient) -> None:
    resp = await client.get("/api/projects/99999/models")
    assert resp.status_code == 404


async def test_models_retries_manifest_caught_mid_write(
    client: AsyncClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """dbt rewrites manifest.json on every invocation (e.g. `dbt show`); a read that lands
    mid-write is retried rather than answered with an empty graph."""
    import app.api.models as models_api

    monkeypatch.setattr(settings, "dbt_projects_path", tmp_path)
    _make_project_with_manifest(tmp_path)
    pid = (await client.post("/api/projects/rescan")).json()[0]["id"]

    real_load = models_api.load_manifest
    calls = {"n": 0}

    def flaky_load(path: Path):
        calls["n"] += 1
        return None if calls["n"] == 1 else real_load(path)

    monkeypatch.setattr(models_api, "load_manifest", flaky_load)
    monkeypatch.setattr(models_api, "MANIFEST_READ_RETRY_DELAY_S", 0)

    resp = await client.get(f"/api/projects/{pid}/models")
    assert resp.status_code == 200
    assert {n["name"] for n in resp.json()["nodes"]} == {"orders", "customers"}
    assert calls["n"] == 2


async def test_graph_carries_selector_fields_and_undocumented_columns(
    client: AsyncClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Plan 35: fqn / package / config / YAML selectors for the DAG's selector engine, and
    warehouse-only columns from catalog.json, labelled by source."""
    monkeypatch.setattr(settings, "dbt_projects_path", tmp_path)
    monkeypatch.setattr(settings, "data_dir", tmp_path / "data")
    project, _ = _make_project_with_manifest(tmp_path)
    manifest_path = project / "target" / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    orders = manifest["nodes"]["model.proj.orders"]
    orders.update({
        "fqn": ["proj", "marts", "orders"], "package_name": "proj",
        "config": {"materialized": "table", "unique_key": None, "meta": {"owner": "fin"}},
        "columns": {"id": {"name": "id", "description": "Key"}},
    })
    manifest["metadata"] = {"project_name": "proj"}
    manifest["selectors"] = {"nightly": {"name": "nightly", "definition": {"method": "tag", "value": "nightly"}}}
    manifest_path.write_text(json.dumps(manifest))
    (project / "target" / "catalog.json").write_text(json.dumps({
        "metadata": {"generated_at": "2026-12-01T00:00:00Z"},
        "nodes": {"model.proj.orders": {"columns": {
            "ID": {"name": "ID", "type": "INT", "index": 1}, "AMOUNT": {"name": "AMOUNT", "type": "NUMBER", "index": 2},
        }}},
    }))
    pid = (await client.post("/api/projects/rescan")).json()[0]["id"]

    data = (await client.get(f"/api/projects/{pid}/models")).json()
    assert data["project_name"] == "proj"
    assert data["selectors"] == {"nightly": {"definition": {"method": "tag", "value": "nightly"}, "description": ""}}
    assert data["catalog_generated_at"] == "2026-12-01T00:00:00Z"
    node = next(n for n in data["nodes"] if n["unique_id"] == "model.proj.orders")
    assert node["fqn"] == ["proj", "marts", "orders"]
    assert node["package_name"] == "proj"
    assert node["config"] == {"materialized": "table", "meta": {"owner": "fin"}}
    assert [(c["name"], c["source"], c["data_type"]) for c in node["columns"]] == [
        ("id", "manifest", ""), ("AMOUNT", "catalog", "NUMBER"),
    ]
