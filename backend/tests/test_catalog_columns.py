"""Undocumented columns from catalog.json (plan 35): app/dbt/catalog_columns.py."""

import json
import os
from pathlib import Path

import pytest

from app.config import settings
from app.dbt.catalog_columns import (
    load_catalog,
    merge_columns,
    newest_catalog,
    parse_catalog,
    project_catalog,
)
from app.dbt.manifest import ColumnInfo

CATALOG = {
    "metadata": {"generated_at": "2026-12-01T10:00:00Z"},
    "nodes": {
        "model.p.orders": {"columns": {
            "AMOUNT": {"name": "AMOUNT", "type": "NUMBER", "index": 3},
            "ID": {"name": "ID", "type": "INTEGER", "index": 1},
            "CUSTOMER_ID": {"name": "CUSTOMER_ID", "type": "INTEGER", "index": 2},
        }},
    },
    "sources": {"source.p.raw.orders": {"columns": {"id": {"name": "id", "type": "int", "index": 1}}}},
}


def test_parse_catalog_orders_columns_by_index() -> None:
    parsed = parse_catalog(CATALOG)
    assert parsed.generated_at == "2026-12-01T10:00:00Z"
    assert parsed.by_node["model.p.orders"] == (("ID", "INTEGER"), ("CUSTOMER_ID", "INTEGER"), ("AMOUNT", "NUMBER"))
    assert parsed.by_node["source.p.raw.orders"] == (("id", "int"),)


def test_parse_catalog_tolerates_junk() -> None:
    assert parse_catalog(["nope"]).by_node == {}
    assert parse_catalog({"nodes": {"model.p.x": {"columns": "bad"}}}).by_node == {"model.p.x": ()}


def test_merge_adds_undocumented_catalog_columns_case_insensitively() -> None:
    documented = (ColumnInfo(name="id", description="Key", data_type=""),)
    merged = merge_columns(documented, parse_catalog(CATALOG).by_node["model.p.orders"], ("from_sql",))
    assert [(c.name, c.source, c.data_type) for c in merged] == [
        ("id", "manifest", ""), ("CUSTOMER_ID", "catalog", "INTEGER"), ("AMOUNT", "catalog", "NUMBER"),
    ]


def test_merge_falls_back_to_lineage_only_without_a_catalog_entry() -> None:
    documented = (ColumnInfo(name="id", description="", data_type=""),)
    merged = merge_columns(documented, None, ("id", "total"))
    assert [(c.name, c.source) for c in merged] == [("id", "manifest"), ("total", "lineage")]
    assert merge_columns(documented, (), ("total",)) == documented
    assert merge_columns(documented, None, None) == documented


def test_newest_catalog_prefers_the_latest_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "data_dir", tmp_path / "data")
    project = tmp_path / "proj"
    (project / "target").mkdir(parents=True)
    assert newest_catalog(project, 7) is None
    target_catalog = project / "target" / "catalog.json"
    target_catalog.write_text(json.dumps(CATALOG))
    assert newest_catalog(project, 7) == target_catalog
    docs = tmp_path / "data" / "docs" / "7"
    docs.mkdir(parents=True)
    docs_catalog = docs / "catalog.json"
    docs_catalog.write_text(json.dumps({"nodes": {}}))
    os.utime(target_catalog, (1, 1))
    assert newest_catalog(project, 7) == docs_catalog
    assert project_catalog(project, 7).by_node == {}


def test_load_catalog_caches_and_rereads_on_change(tmp_path: Path) -> None:
    path = tmp_path / "catalog.json"
    assert load_catalog(path) is None
    path.write_text(json.dumps(CATALOG))
    first = load_catalog(path)
    assert load_catalog(path) is first
    path.write_text(json.dumps({"nodes": {"model.p.x": {"columns": {}}}, "metadata": {}}))
    assert set(load_catalog(path).by_node) == {"model.p.x"}
    path.write_text("{broken")
    assert load_catalog(path) is None


def test_column_names_by_node() -> None:
    from app.dbt.catalog_columns import column_names, parse_catalog

    parsed = parse_catalog({"nodes": {"model.p.a": {"columns": {
        "B": {"name": "B", "index": 2, "type": "int"}, "a": {"name": "a", "index": 1, "type": "text"}}}},
        "sources": {"source.p.s.t": {"columns": {}}}})
    assert column_names(parsed) == {"model.p.a": ("a", "B")}
    assert column_names(None) is None
