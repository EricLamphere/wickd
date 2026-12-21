"""Search model / source / seed / snapshot / exposure names and column names across projects.

Backs the home page search: "which project has fct_orders?" or "where is
customer_id?". Each project's manifest.json is reduced to a small index
(cached by mtime/size, like `summary.py`), so repeat searches never re-parse.
Only projects that have been compiled (have a manifest) are searchable.

Matching is fuzzy (app/projects/fuzzy.py, shared with the DAG's search bar) and covers
undocumented columns too: the API adds them with with_undocumented() (plan 35).
"""

import json
from collections.abc import Mapping
from dataclasses import dataclass, replace
from pathlib import Path
from threading import Lock

from app.logging_setup import get_logger
from app.projects.fuzzy import COLUMN_OFFSET, EXACT, match_tier

log = get_logger(__name__)

SEARCHABLE_NODE_TYPES = frozenset({"model", "seed", "snapshot", "test"})
# Data and unit tests match on their name only, and rank after every other node unless the name
# is an exact match: their names repeat column names (not_null_orders_customer_id), so a column
# search would otherwise list a page of tests before the models that have the column.
TEST_TYPES = frozenset({"test", "unit_test"})
MAX_DESCRIPTION = 160

MANIFEST = "manifest"


@dataclass(frozen=True)
class IndexedNode:
    unique_id: str
    name: str  # sources: "<source_name>.<table>"
    resource_type: str
    package_name: str | None
    original_file_path: str | None
    description: str
    columns: tuple[str, ...]
    depends_on: tuple[str, ...] = ()
    # undocumented columns: (name, source) with source "catalog" or "lineage"
    extra_columns: tuple[tuple[str, str], ...] = ()


@dataclass(frozen=True)
class ProjectIndex:
    project_id: int
    project_name: str
    nodes: tuple[IndexedNode, ...]


@dataclass(frozen=True)
class SearchHit:
    project_id: int
    project_name: str
    unique_id: str
    name: str
    resource_type: str
    original_file_path: str | None
    description: str
    matched_column: str | None  # None when the node's name matched
    # where the matched column comes from: manifest (documented), catalog or lineage (undocumented)
    matched_column_source: str | None = None
    # unit tests: the model it tests, which the hit opens (unit tests aren't DAG nodes)
    parent_unique_id: str | None = None


def _parent_of(node: IndexedNode) -> str | None:
    if node.resource_type != "unit_test":
        return None
    return next((uid for uid in node.depends_on if uid.startswith(("model.", "snapshot."))), None)


def _str_or_none(value: object) -> str | None:
    return value if isinstance(value, str) and value else None


def _column_names(raw: dict) -> tuple[str, ...]:
    columns = raw.get("columns")
    if not isinstance(columns, dict):
        return ()
    return tuple(name for name in columns if isinstance(name, str))


def _depends_on(raw: dict) -> tuple[str, ...]:
    depends_on = raw.get("depends_on")
    nodes = depends_on.get("nodes") if isinstance(depends_on, dict) else None
    return tuple(n for n in nodes if isinstance(n, str)) if isinstance(nodes, list) else ()


def _indexed(unique_id: str, raw: dict, resource_type: str) -> IndexedNode | None:
    name = _str_or_none(raw.get("name"))
    if name is None:
        return None
    source_name = _str_or_none(raw.get("source_name"))
    description = raw.get("description") if isinstance(raw.get("description"), str) else ""
    if len(description) > MAX_DESCRIPTION:
        description = description[:MAX_DESCRIPTION].rstrip() + "…"
    return IndexedNode(
        unique_id=unique_id,
        name=f"{source_name}.{name}" if resource_type == "source" and source_name else name,
        resource_type=resource_type,
        package_name=_str_or_none(raw.get("package_name")),
        original_file_path=_str_or_none(raw.get("original_file_path")),
        description=description,
        columns=() if resource_type in TEST_TYPES else _column_names(raw),
        depends_on=_depends_on(raw),
    )


def _section(data: dict, key: str) -> dict:
    section = data.get(key)
    return section if isinstance(section, dict) else {}


def build_index(data: dict) -> tuple[IndexedNode, ...]:
    """The searchable nodes of a parsed manifest.json. Analyses and operations are left out."""
    entries: list[IndexedNode] = []
    for unique_id, raw in _section(data, "nodes").items():
        if isinstance(raw, dict) and raw.get("resource_type") in SEARCHABLE_NODE_TYPES:
            node = _indexed(unique_id, raw, raw["resource_type"])
            if node is not None:
                entries.append(node)
    sections = (
        ("sources", "source"),
        ("exposures", "exposure"),
        ("semantic_models", "semantic_model"),
        ("metrics", "metric"),
        ("saved_queries", "saved_query"),
        ("unit_tests", "unit_test"),
    )
    for key, resource_type in sections:
        for unique_id, raw in _section(data, key).items():
            if isinstance(raw, dict):
                node = _indexed(unique_id, raw, resource_type)
                if node is not None:
                    entries.append(node)
    return tuple(entries)


_CacheKey = tuple[int, int]  # (mtime_ns, size)

_cache: dict[str, tuple[_CacheKey, tuple[IndexedNode, ...]]] = {}
_cache_lock = Lock()


def manifest_index(project_path: Path) -> tuple[IndexedNode, ...] | None:
    """Search index for `<project>/target/manifest.json`, or None if it is missing/unreadable."""
    manifest_path = project_path / "target" / "manifest.json"
    try:
        stat = manifest_path.stat()
    except OSError:
        return None
    key: _CacheKey = (stat.st_mtime_ns, stat.st_size)
    cache_id = str(manifest_path)
    with _cache_lock:
        hit = _cache.get(cache_id)
    if hit is not None and hit[0] == key:
        return hit[1]
    try:
        data = json.loads(manifest_path.read_bytes())
    except (OSError, json.JSONDecodeError) as exc:
        log.warning("search_manifest_read_failed", path=cache_id, error=str(exc))
        return None
    if not isinstance(data, dict):
        return None
    index = build_index(data)
    with _cache_lock:
        _cache[cache_id] = (key, index)
    return index


def with_undocumented(
    nodes: tuple[IndexedNode, ...],
    catalog: Mapping[str, tuple[tuple[str, str], ...]] | None,
    lineage: Mapping[str, tuple[str, ...]] | None,
) -> tuple[IndexedNode, ...]:
    """The index with each node's undocumented columns: from the catalog, or (Pro, only for
    nodes the catalog lacks) from column lineage. Names compare case-insensitively."""
    if not catalog and not lineage:
        return nodes
    out: list[IndexedNode] = []
    for node in nodes:
        if catalog and node.unique_id in catalog:
            candidates = [(name, "catalog") for name, _ in catalog[node.unique_id]]
        else:
            candidates = [(name, "lineage") for name in (lineage or {}).get(node.unique_id, ())]
        known = {c.lower() for c in node.columns}
        extra: list[tuple[str, str]] = []
        for name, source in candidates:
            if name.lower() not in known:
                known.add(name.lower())
                extra.append((name, source))
        out.append(replace(node, extra_columns=tuple(extra)) if extra else node)
    return tuple(out)


def _score(node: IndexedNode, q: str) -> tuple[int, str | None, str | None] | None:
    """(score, matched column, its source) for a query, or None if the node doesn't match."""
    # A source also matches on its bare table name ("orders" for "raw.orders").
    table = node.name.rsplit(".", 1)[-1] if node.resource_type == "source" else node.name
    tiers = [t for t in (match_tier(table, q), match_tier(node.name, q) if table != node.name else None) if t is not None]
    if tiers:
        return min(tiers), None, None
    best: tuple[int, str | None, str | None] | None = None
    columns = [(c, MANIFEST) for c in node.columns] + list(node.extra_columns)
    for column, source in columns:
        tier = match_tier(column, q)
        if tier is not None and (best is None or tier + COLUMN_OFFSET < best[0]):
            best = (tier + COLUMN_OFFSET, column, source)
            if tier == 0:
                break
    return best


def search_nodes(projects: list[ProjectIndex], query: str, limit: int) -> list[SearchHit]:
    """Best matches first: exact > prefix > substring > fuzzy, names before columns, tests after
    everything else (unless named exactly), then the project's own nodes before installed
    packages', then shorter names."""
    q = query.strip().lower()
    if not q:
        return []
    ranked: list[tuple[tuple, SearchHit]] = []
    for project in projects:
        for node in project.nodes:
            scored = _score(node, q)
            if scored is None:
                continue
            score, column, column_source = scored
            is_package = node.package_name is not None and node.package_name != project.project_name
            demoted = node.resource_type in TEST_TYPES and score != EXACT
            sort_key = (demoted, score, is_package, len(node.name), node.name.lower(), project.project_name.lower())
            ranked.append((sort_key, SearchHit(
                project_id=project.project_id,
                project_name=project.project_name,
                unique_id=node.unique_id,
                name=node.name,
                resource_type=node.resource_type,
                original_file_path=node.original_file_path,
                description=node.description,
                matched_column=column,
                matched_column_source=column_source,
                parent_unique_id=_parent_of(node),
            )))
    ranked.sort(key=lambda pair: pair[0])
    return [hit for _, hit in ranked[:limit]]
