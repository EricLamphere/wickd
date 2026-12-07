"""Undocumented columns: in the warehouse but not in the schema YAML (plan 35).

`catalog.json` (written by `dbt docs generate`) lists every warehouse column per node. wickd's own
docs generation writes it to `<data_dir>/docs/<project_id>/`; a docs generate run from the CLI
writes `<project>/target/`. The newer of the two is used, parsed once per file version.

For Pro users, a node missing from the catalog falls back to its output columns from the latest
column lineage snapshot (compiled SQL; app/dbt/lineage_columns.py).
"""

import json
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from threading import Lock

from app.config import settings
from app.dbt.manifest import ColumnInfo
from app.logging_setup import get_logger

log = get_logger(__name__)

CATALOG = "catalog"
LINEAGE = "lineage"


@dataclass(frozen=True)
class CatalogColumns:
    generated_at: str | None
    # unique_id -> ((name, data_type), …) in the warehouse's column order
    by_node: Mapping[str, tuple[tuple[str, str], ...]]


_CacheKey = tuple[int, int]
_cache: dict[str, tuple[_CacheKey, CatalogColumns]] = {}
_lock = Lock()


def catalog_candidates(project_path: Path, project_id: int) -> tuple[Path, ...]:
    return (project_path / "target" / "catalog.json", settings.data_dir / "docs" / str(project_id) / "catalog.json")


def newest_catalog(project_path: Path, project_id: int) -> Path | None:
    found: list[tuple[int, Path]] = []
    for path in catalog_candidates(project_path, project_id):
        try:
            found.append((path.stat().st_mtime_ns, path))
        except OSError:
            continue
    return max(found)[1] if found else None


def _node_columns(raw: object) -> tuple[tuple[str, str], ...]:
    columns = raw.get("columns") if isinstance(raw, dict) else None
    if not isinstance(columns, dict):
        return ()
    entries: list[tuple[int, str, str]] = []
    for position, (key, col) in enumerate(columns.items()):
        if not isinstance(col, dict):
            continue
        name = col.get("name") if isinstance(col.get("name"), str) else key
        index = col.get("index") if isinstance(col.get("index"), int) else position
        data_type = col.get("type") if isinstance(col.get("type"), str) else ""
        entries.append((index, name, data_type))
    entries.sort(key=lambda e: e[0])
    return tuple((name, data_type) for _, name, data_type in entries)


def parse_catalog(data: object) -> CatalogColumns:
    if not isinstance(data, dict):
        return CatalogColumns(generated_at=None, by_node={})
    metadata = data.get("metadata") if isinstance(data.get("metadata"), dict) else {}
    generated_at = metadata.get("generated_at") if isinstance(metadata.get("generated_at"), str) else None
    by_node: dict[str, tuple[tuple[str, str], ...]] = {}
    for section in ("nodes", "sources"):
        raw = data.get(section)
        if not isinstance(raw, dict):
            continue
        for uid, node in raw.items():
            if isinstance(uid, str):
                by_node[uid] = _node_columns(node)
    return CatalogColumns(generated_at=generated_at, by_node=by_node)


def load_catalog(path: Path) -> CatalogColumns | None:
    """Blocking (parses JSON): run in a thread. None when the file is missing or unreadable."""
    try:
        stat = path.stat()
    except OSError:
        return None
    key: _CacheKey = (stat.st_mtime_ns, stat.st_size)
    with _lock:
        hit = _cache.get(str(path))
    if hit is not None and hit[0] == key:
        return hit[1]
    try:
        parsed = parse_catalog(json.loads(path.read_bytes()))
    except (OSError, ValueError) as exc:
        log.warning("catalog_read_failed", path=str(path), error=str(exc))
        return None
    with _lock:
        _cache[str(path)] = (key, parsed)
    return parsed


def column_names(catalog: CatalogColumns | None) -> dict[str, tuple[str, ...]] | None:
    """unique_id → its warehouse column names, in table order (nodes the catalog lists without
    columns are left out). None without a catalog. Column lineage (Pro) reads these."""
    if catalog is None:
        return None
    return {uid: tuple(name for name, _type in cols) for uid, cols in catalog.by_node.items() if cols}


def project_catalog(project_path: Path, project_id: int) -> CatalogColumns | None:
    """Blocking: the newest catalog.json for the project, or None."""
    path = newest_catalog(project_path, project_id)
    return load_catalog(path) if path is not None else None


def merge_columns(
    documented: tuple[ColumnInfo, ...],
    catalog: tuple[tuple[str, str], ...] | None,
    lineage: tuple[str, ...] | None,
) -> tuple[ColumnInfo, ...]:
    """The documented columns, then undocumented ones from the catalog, or (only when the catalog
    doesn't have the node) from column lineage. Names compare case-insensitively (warehouses
    such as Snowflake report them upper-case)."""
    known = {c.name.lower() for c in documented}
    extra: list[ColumnInfo] = []
    if catalog is not None:
        candidates = [(name, data_type, CATALOG) for name, data_type in catalog]
    else:
        candidates = [(name, "", LINEAGE) for name in lineage or ()]
    for name, data_type, source in candidates:
        if name.lower() in known:
            continue
        known.add(name.lower())
        extra.append(ColumnInfo(name=name, description="", data_type=data_type, source=source))
    return documented + tuple(extra) if extra else documented
