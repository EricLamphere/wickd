import json
import os
import textwrap
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app.config import settings
from app.main import app
from app.projects import search
from app.projects.search import IndexedNode, ProjectIndex, build_index, manifest_index, search_nodes


@pytest.fixture
async def client():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def _write_manifest(project: Path, data: dict) -> Path:
    target = project / "target"
    target.mkdir(parents=True, exist_ok=True)
    path = target / "manifest.json"
    path.write_text(json.dumps(data))
    return path


def _make_project(root: Path, subdir: str, name: str) -> Path:
    d = root / subdir
    d.mkdir(parents=True)
    (d / "dbt_project.yml").write_text(textwrap.dedent(f"name: {name}\nprofile: p\n"))
    return d


def _model(name: str, package: str = "shop", columns: tuple[str, ...] = (), description: str = "") -> dict:
    return {
        "resource_type": "model",
        "name": name,
        "package_name": package,
        "original_file_path": f"models/{name}.sql",
        "description": description,
        "columns": {c: {"name": c, "description": "", "data_type": None} for c in columns},
    }


MANIFEST = {
    "nodes": {
        "model.shop.fct_orders": _model("fct_orders", columns=("order_id", "customer_id"), description="One row per order"),
        "model.shop.dim_customers": _model("dim_customers", columns=("customer_id", "email")),
        "model.shop.stg_orders": _model("stg_orders", columns=("id",)),
        "model.dbt_utils.orders_util": _model("orders_util", package="dbt_utils"),
        "seed.shop.country_codes": {"resource_type": "seed", "name": "country_codes", "package_name": "shop"},
        "test.shop.not_null_fct_orders_order_id": {
            "resource_type": "test",
            "name": "not_null_fct_orders_order_id",
            "package_name": "shop",
            "original_file_path": "models/schema.yml",
            "columns": {"order_id": {"name": "order_id"}},
        },
        "analysis.shop.orders_scratch": {"resource_type": "analysis", "name": "orders_scratch"},
    },
    "sources": {
        "source.shop.raw.orders": {
            "name": "orders",
            "source_name": "raw",
            "package_name": "shop",
            "original_file_path": "models/sources.yml",
            "columns": {"ORDER_ID": {"name": "ORDER_ID"}},
        },
    },
    "exposures": {
        "exposure.shop.orders_dashboard": {"name": "orders_dashboard", "package_name": "shop"},
    },
    "semantic_models": {"semantic_model.shop.order_facts": {"name": "order_facts", "package_name": "shop"}},
    "metrics": {"metric.shop.revenue": {"name": "revenue", "package_name": "shop", "label": "Revenue"}},
    "saved_queries": {"saved_query.shop.weekly": {"name": "weekly", "package_name": "shop"}},
    "unit_tests": {
        "unit_test.shop.fct_orders.test_order_totals": {
            "name": "test_order_totals",
            "package_name": "shop",
            "original_file_path": "models/schema.yml",
            "depends_on": {"nodes": ["model.shop.fct_orders"]},
        },
    },
}


# ── build_index ───────────────────────────────────────────────────────────────


def test_build_index_keeps_searchable_types_only() -> None:
    index = build_index(MANIFEST)
    types = {n.unique_id: n.resource_type for n in index}
    assert types == {
        "model.shop.fct_orders": "model",
        "model.shop.dim_customers": "model",
        "model.shop.stg_orders": "model",
        "model.dbt_utils.orders_util": "model",
        "seed.shop.country_codes": "seed",
        "test.shop.not_null_fct_orders_order_id": "test",
        "unit_test.shop.fct_orders.test_order_totals": "unit_test",
        "source.shop.raw.orders": "source",
        "exposure.shop.orders_dashboard": "exposure",
        "semantic_model.shop.order_facts": "semantic_model",
        "metric.shop.revenue": "metric",
        "saved_query.shop.weekly": "saved_query",
    }


def test_build_index_names_sources_with_source_name() -> None:
    by_id = {n.unique_id: n for n in build_index(MANIFEST)}
    src = by_id["source.shop.raw.orders"]
    assert src.name == "raw.orders"
    assert src.columns == ("ORDER_ID",)
    assert by_id["model.shop.fct_orders"].columns == ("order_id", "customer_id")
    assert by_id["model.shop.fct_orders"].description == "One row per order"


def test_build_index_tolerates_malformed_entries() -> None:
    data = {
        "nodes": {"model.x.a": "not a dict", "model.x.b": {"resource_type": "model"}, "model.x.c": {"resource_type": "model", "name": "c", "columns": []}},
        "sources": None,
    }
    index = build_index(data)
    assert [n.name for n in index] == ["c"]
    assert index[0].columns == ()


def test_build_index_truncates_long_descriptions() -> None:
    data = {"nodes": {"model.x.a": {"resource_type": "model", "name": "a", "description": "x" * 1000}}}
    assert len(build_index(data)[0].description) <= search.MAX_DESCRIPTION + 1


# ── search_nodes ──────────────────────────────────────────────────────────────


def _projects() -> list[ProjectIndex]:
    return [ProjectIndex(project_id=1, project_name="shop", nodes=build_index(MANIFEST))]


def test_search_ranks_exact_then_prefix_then_substring() -> None:
    hits = search_nodes(_projects(), "orders", limit=50)
    names = [h.name for h in hits]
    # exact source table name first, then prefix (orders_*), then substrings; tests last
    assert names[0] == "raw.orders"
    assert names.index("orders_dashboard") < names.index("fct_orders")
    assert names[:-1] == [n for n in names if n != "not_null_fct_orders_order_id"]
    assert set(names) == {"raw.orders", "orders_dashboard", "orders_util", "fct_orders", "stg_orders", "not_null_fct_orders_order_id"}


def test_search_matches_columns_case_insensitively() -> None:
    hits = search_nodes(_projects(), "CUSTOMER_ID", limit=50)
    assert {(h.name, h.matched_column) for h in hits} == {
        ("fct_orders", "customer_id"),
        ("dim_customers", "customer_id"),
    }


def test_name_match_beats_column_match_and_has_no_column() -> None:
    hits = search_nodes(_projects(), "order_id", limit=50)
    assert all(h.matched_column is not None for h in hits if h.resource_type != "test")
    hits = search_nodes(_projects(), "fct_orders", limit=50)
    assert hits[0].name == "fct_orders"
    assert hits[0].matched_column is None


def test_search_prefers_root_package_on_ties() -> None:
    hits = search_nodes(_projects(), "orders_", limit=50)
    names = [h.name for h in hits]
    assert names.index("orders_dashboard") < names.index("orders_util")


def test_search_across_projects_and_limit() -> None:
    projects = [
        ProjectIndex(project_id=1, project_name="shop", nodes=build_index(MANIFEST)),
        ProjectIndex(
            project_id=2,
            project_name="other",
            nodes=(IndexedNode("model.other.fct_orders", "fct_orders", "model", "other", None, "", ()),),
        ),
    ]
    hits = search_nodes(projects, "fct_orders", limit=50)
    assert {(h.project_id, h.name) for h in hits} == {(1, "fct_orders"), (2, "fct_orders"), (1, "not_null_fct_orders_order_id")}
    assert len(search_nodes(projects, "o", limit=3)) == 3


def test_blank_query_returns_nothing() -> None:
    assert search_nodes(_projects(), "   ", limit=50) == []


# ── manifest_index cache ──────────────────────────────────────────────────────


def test_manifest_index_missing_or_bad(tmp_path: Path) -> None:
    assert manifest_index(tmp_path) is None
    (tmp_path / "target").mkdir()
    (tmp_path / "target" / "manifest.json").write_text("{not json")
    assert manifest_index(tmp_path) is None


def test_manifest_index_cached_until_file_changes(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path = _write_manifest(tmp_path, MANIFEST)
    first = manifest_index(tmp_path)
    assert first is not None

    calls = 0
    real_loads = search.json.loads

    def counting_loads(*args, **kwargs):
        nonlocal calls
        calls += 1
        return real_loads(*args, **kwargs)

    monkeypatch.setattr(search.json, "loads", counting_loads)
    assert manifest_index(tmp_path) == first
    assert calls == 0

    _write_manifest(tmp_path, {"nodes": {"model.p.only": _model("only")}})
    stat = path.stat()
    os.utime(path, ns=(stat.st_atime_ns, stat.st_mtime_ns + 1_000_000))
    assert [n.name for n in manifest_index(tmp_path) or ()] == ["only"]
    assert calls == 1


# ── endpoint ──────────────────────────────────────────────────────────────────


async def test_search_endpoint(client: AsyncClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "dbt_projects_path", tmp_path)
    shop = _make_project(tmp_path, "shop", "shop")
    _make_project(tmp_path, "fresh", "fresh")
    hidden = _make_project(tmp_path, "hidden", "hidden")
    _write_manifest(shop, MANIFEST)
    _write_manifest(hidden, MANIFEST)

    projects = (await client.get("/api/projects")).json()
    ids = {p["name"]: p["id"] for p in projects}
    await client.patch(f"/api/projects/{ids['hidden']}/ignore", json={"ignored": True})

    resp = await client.get("/api/projects/search", params={"q": "customer_id"})
    assert resp.status_code == 200
    body = resp.json()
    assert {(h["project_name"], h["name"], h["matched_column"]) for h in body["hits"]} == {
        ("shop", "fct_orders", "customer_id"),
        ("shop", "dim_customers", "customer_id"),
    }
    hit = body["hits"][0]
    assert hit["project_id"] == ids["shop"]
    assert hit["resource_type"] == "model"
    assert hit["original_file_path"].startswith("models/")
    assert body["unindexed_project_ids"] == [ids["fresh"]]
    assert body["truncated"] is False


async def test_search_endpoint_truncates(client: AsyncClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "dbt_projects_path", tmp_path)
    _write_manifest(_make_project(tmp_path, "shop", "shop"), MANIFEST)
    await client.get("/api/projects")

    body = (await client.get("/api/projects/search", params={"q": "o", "limit": 2})).json()
    assert len(body["hits"]) == 2
    assert body["truncated"] is True


async def test_search_endpoint_validates_query(client: AsyncClient) -> None:
    assert (await client.get("/api/projects/search")).status_code == 422
    assert (await client.get("/api/projects/search", params={"q": ""})).status_code == 422
    assert (await client.get("/api/projects/search", params={"q": "x" * 201})).status_code == 422


# ── fuzzy matching and undocumented columns (plan 35) ────────────────────────


def _project_index(nodes: tuple[IndexedNode, ...]) -> list[ProjectIndex]:
    return [ProjectIndex(project_id=1, project_name="shop", nodes=nodes)]


def test_search_matches_fuzzily_after_exact_prefix_and_substring() -> None:
    hits = search_nodes(_project_index(build_index(MANIFEST)), "fctord", 10)
    assert [h.name for h in hits] == ["fct_orders", "not_null_fct_orders_order_id"]


def test_with_undocumented_adds_catalog_columns_then_lineage() -> None:
    index = build_index(MANIFEST)
    catalog = {"model.shop.fct_orders": (("ORDER_ID", "int"), ("discount_code", "text"))}
    lineage = {"model.shop.stg_orders": ("id", "loaded_at"), "model.shop.fct_orders": ("ignored",)}
    by_id = {n.unique_id: n for n in search.with_undocumented(index, catalog, lineage)}
    assert by_id["model.shop.fct_orders"].extra_columns == (("discount_code", "catalog"),)
    assert by_id["model.shop.stg_orders"].extra_columns == (("loaded_at", "lineage"),)
    assert search.with_undocumented(index, None, None) is index


def test_search_reports_where_a_matched_column_comes_from() -> None:
    nodes = search.with_undocumented(build_index(MANIFEST), {"model.shop.fct_orders": (("discount_code", "text"),)}, None)
    [hit] = search_nodes(_project_index(nodes), "discount", 10)
    assert (hit.name, hit.matched_column, hit.matched_column_source) == ("fct_orders", "discount_code", "catalog")
    documented = search_nodes(_project_index(nodes), "email", 10)
    assert documented[0].matched_column_source == "manifest"


async def test_project_search_endpoint(client: AsyncClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "dbt_projects_path", tmp_path)
    monkeypatch.setattr(settings, "data_dir", tmp_path / "data")
    shop = _make_project(tmp_path, "shop", "shop")
    other = _make_project(tmp_path, "other", "other")
    _write_manifest(shop, MANIFEST)
    _write_manifest(other, MANIFEST)
    (shop / "target" / "catalog.json").write_text(json.dumps({
        "nodes": {"model.shop.dim_customers": {"columns": {"signup_source": {"name": "signup_source", "type": "text", "index": 1}}}},
    }))
    ids = {p["name"]: p["id"] for p in (await client.get("/api/projects")).json()}

    body = (await client.get(f"/api/projects/{ids['shop']}/search", params={"q": "signup"})).json()
    assert [(h["project_name"], h["name"], h["matched_column"], h["matched_column_source"]) for h in body["hits"]] == [
        ("shop", "dim_customers", "signup_source", "catalog"),
    ]
    assert (await client.get(f"/api/projects/{ids['other']}/search", params={"q": "signup"})).json()["hits"] == []
    assert (await client.get("/api/projects/999/search", params={"q": "x"})).status_code == 404

    _make_project(tmp_path, "fresh", "fresh")
    ids = {p["name"]: p["id"] for p in (await client.post("/api/projects/rescan")).json()}
    body = (await client.get(f"/api/projects/{ids['fresh']}/search", params={"q": "x"})).json()
    assert body["unindexed_project_ids"] == [ids["fresh"]]


# ── tests in search ──────────────────────────────────────────────────────────


def test_tests_are_indexed_by_name_only() -> None:
    by_id = {n.unique_id: n for n in build_index(MANIFEST)}
    data_test = by_id["test.shop.not_null_fct_orders_order_id"]
    assert data_test.columns == ()
    assert data_test.original_file_path == "models/schema.yml"
    assert by_id["unit_test.shop.fct_orders.test_order_totals"].name == "test_order_totals"


def test_tests_rank_after_other_nodes_unless_their_name_is_exact() -> None:
    projects = _project_index(build_index(MANIFEST))
    names = [h.name for h in search_nodes(projects, "order_id", 10)]
    # the test's name contains the query, but models and sources matching on a column come first
    assert names[-1] == "not_null_fct_orders_order_id"
    assert names.index("fct_orders") < names.index("not_null_fct_orders_order_id")
    [unit] = search_nodes(projects, "test_order_totals", 10)
    # unit tests aren't DAG nodes: the hit opens the model it tests
    assert (unit.resource_type, unit.parent_unique_id) == ("unit_test", "model.shop.fct_orders")
    [only] = search_nodes(projects, "not_null_fct", 10)
    assert (only.name, only.resource_type, only.matched_column) == ("not_null_fct_orders_order_id", "test", None)


async def test_search_endpoints_return_tests(client: AsyncClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "dbt_projects_path", tmp_path)
    monkeypatch.setattr(settings, "data_dir", tmp_path / "data")
    _write_manifest(_make_project(tmp_path, "shop", "shop"), MANIFEST)
    ids = {p["name"]: p["id"] for p in (await client.get("/api/projects")).json()}

    for url in ("/api/projects/search", f"/api/projects/{ids['shop']}/search"):
        hits = (await client.get(url, params={"q": "not_null"})).json()["hits"]
        assert [(h["name"], h["resource_type"], h["parent_unique_id"]) for h in hits] == [
            ("not_null_fct_orders_order_id", "test", None),
        ]
