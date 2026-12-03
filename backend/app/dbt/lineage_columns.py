"""Pro fallback for undocumented columns: output columns from column lineage (plan 35).

When a node isn't in catalog.json (docs never generated, or generated before the model existed),
Pro users still see its undocumented columns: the latest finished column lineage snapshot knows
every model's output columns from its compiled SQL. Never starts a scan; uses the cache if any.
The parsed column lists are cached per snapshot id, so a graph request only reads the id.
"""

import asyncio
import json
from collections.abc import Mapping
from threading import Lock

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ColumnLineageSnapshot
from app.licensing.entitlements import get_cached_state
from app.logging_setup import get_logger

log = get_logger(__name__)

LineageColumns = Mapping[str, tuple[str, ...]]

# Nodes that build a relation; a test's traced "columns" are its query's, not a table's
_TABLE_PREFIXES = ("model.", "snapshot.")

_cache: dict[int, tuple[int, LineageColumns]] = {}  # project_id -> (snapshot id, columns)
_lock = Lock()


def parse_results(results_json: str | None) -> dict[str, tuple[str, ...]]:
    """`results_json` (unique_id → column → upstream refs) → unique_id → output column names."""
    try:
        results = json.loads(results_json or "{}")
    except ValueError:
        return {}
    if not isinstance(results, dict):
        return {}
    return {
        uid: tuple(col for col in cols if isinstance(col, str))
        for uid, cols in results.items()
        if isinstance(uid, str) and uid.startswith(_TABLE_PREFIXES) and isinstance(cols, dict)
    }


async def _entitled(session: AsyncSession) -> bool:
    """The cached license state: never contacts Polar (this runs on every graph load)."""
    state = await get_cached_state(session)
    return bool(state.license_key and state.entitled)


async def lineage_columns(session: AsyncSession, project_id: int) -> LineageColumns:
    """Output columns per node from the latest finished snapshot; empty without Pro or a snapshot."""
    if not await _entitled(session):
        return {}
    snap_id = (await session.execute(
        select(ColumnLineageSnapshot.id)
        .where(ColumnLineageSnapshot.project_id == project_id, ColumnLineageSnapshot.status == "done")
        .order_by(ColumnLineageSnapshot.id.desc())
        .limit(1)
    )).scalar_one_or_none()
    if snap_id is None:
        return {}
    with _lock:
        hit = _cache.get(project_id)
    if hit is not None and hit[0] == snap_id:
        return hit[1]
    raw = (await session.execute(
        select(ColumnLineageSnapshot.results_json).where(ColumnLineageSnapshot.id == snap_id)
    )).scalar_one_or_none()
    columns = await asyncio.to_thread(parse_results, raw)
    with _lock:
        _cache[project_id] = (snap_id, columns)
    return columns
