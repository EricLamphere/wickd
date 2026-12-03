"""Pro fallback for undocumented columns (plan 35): app/dbt/lineage_columns.py."""

import json

from app.db.engine import get_session
from app.db.models import ColumnLineageSnapshot, Project
from app.dbt import lineage_columns as lc
from app.licensing.entitlements import get_cached_state
from app.main import app


def test_parse_results() -> None:
    raw = json.dumps({
        "model.p.a": {"id": [], "total": [{"node": "x", "column": "y"}]},
        "snapshot.p.s": {"id": []},
        "test.p.unique_a_id": {"unique_field": []},
        "model.p.bad": [1],
    })
    assert lc.parse_results(raw) == {"model.p.a": ("id", "total"), "snapshot.p.s": ("id",)}
    assert lc.parse_results("not json") == {}
    assert lc.parse_results(None) == {}


async def _session():
    gen = app.dependency_overrides[get_session]()
    return gen, await gen.__anext__()


async def test_lineage_columns_needs_pro_and_a_finished_snapshot() -> None:
    lc._cache.clear()
    gen, session = await _session()
    try:
        session.add(Project(id=1, name="p", path="/tmp/p"))
        session.add(ColumnLineageSnapshot(project_id=1, status="done", results_json=json.dumps({"model.p.a": {"id": []}})))
        await session.commit()
        assert await lc.lineage_columns(session, 1) == {}  # no license

        state = await get_cached_state(session)  # created by the lookup above
        state.license_key, state.entitled = "key", True
        await session.commit()
        assert await lc.lineage_columns(session, 1) == {"model.p.a": ("id",)}
        assert await lc.lineage_columns(session, 2) == {}  # no snapshot

        session.add(ColumnLineageSnapshot(project_id=1, status="running", results_json="{}"))
        await session.commit()
        assert await lc.lineage_columns(session, 1) == {"model.p.a": ("id",)}  # running scans don't count
    finally:
        await gen.aclose()
