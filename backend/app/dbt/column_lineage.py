"""Column-level lineage — wickd Pro feature.

The actual sqlglot-based tracing algorithm lives in the private `wickd_pro`
package (not in this public repo — see the wickd-pro repo, and the
open-core split discussed when this feature was added). This module is a
thin shim: it exposes the same names the API layer imports
(LineageJob, prepare_lineage_jobs, trace_job) and raises a clear error if
wickd_pro isn't installed, so:

  - a contributor building from this public repo alone gets a working
    wickd with column lineage simply unavailable, not a broken import;
  - the entitlement check (api/column_lineage.py, app/licensing/) still
    lives in the public repo, since it must run inside the distributed app
    regardless of who can read the source.

wickd_pro is only installed into the builds the maintainer distributes —
see backend/pyproject.toml's comment near the pro extra, and the packaging
Taskfile target that installs it from the private repo.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path


class ColumnLineageUnavailable(Exception):
    """wickd_pro isn't installed — column lineage can't run in this build."""


@dataclass(frozen=True)
class ColumnRef:
    """Public so api/column_lineage.py (imported unconditionally at server
    startup) can reference it without requiring wickd_pro to be installed —
    only the tracing algorithm that PRODUCES these is private, not the shape
    of the result. wickd_pro imports this definition rather than defining
    its own, so a job built here and one built there are the same type."""
    node: str    # unique_id of the upstream model
    column: str  # column name in the upstream model


@dataclass(frozen=True)
class LineageJob:
    """Everything trace_job() needs to compute lineage for one model's
    columns. Public for the same reason as ColumnRef above — api/column_lineage.py
    imports this as a type annotation unconditionally at server startup, and
    prepare_lineage_jobs() (wickd_pro, gated) must return real instances of
    it. Kept flat and made of only plain str/tuple/dict values so instances
    can be pickled across a ProcessPoolExecutor boundary cheaply.
    """
    uid: str
    columns: tuple[str, ...]
    sql: str
    dialect: str | None
    parent_short_names: tuple[str, ...]
    name_to_uid: dict[str, str]
    sources: dict[str, str]
    parent_columns: dict[str, tuple[str, ...]] = field(default_factory=dict)
    name: str = field(default="")


def _pro():
    try:
        from wickd_pro import column_lineage as pro_column_lineage
    except ImportError as exc:
        raise ColumnLineageUnavailable(
            "Column-level lineage requires the wickd Pro package, which isn't "
            "installed in this build."
        ) from exc
    return pro_column_lineage


def prepare_lineage_jobs(manifest_path: Path, catalog: Mapping[str, Sequence[str]] | None = None) -> list:
    """`catalog`: unique_id → warehouse column names from catalog.json (catalog_columns.column_names()).
    Older Pro builds, which can't use it, get the manifest alone."""
    pro = _pro()
    if getattr(pro, "SUPPORTS_CATALOG", False):
        return pro.prepare_lineage_jobs(manifest_path, catalog)
    return pro.prepare_lineage_jobs(manifest_path)


def supports_catalog() -> bool:
    """Whether the installed wickd_pro reads catalog.json's columns (undocumented sources, `select *`)."""
    try:
        return bool(getattr(_pro(), "SUPPORTS_CATALOG", False))
    except ColumnLineageUnavailable:
        return False


def trace_job(job) -> tuple:
    """Module-level so it can be pickled and submitted to a
    ProcessPoolExecutor — see api/column_lineage.py. Delegates to
    wickd_pro.column_lineage.trace_job, which is itself a plain
    module-level function in an installed package, so it pickles/imports
    correctly in worker subprocesses the same way this shim does.
    """
    return _pro().trace_job(job)


def trace_job_full(job) -> tuple:
    """Projection lineage plus row dependencies for one model:
    (uid, {column: [ColumnRef]}, [ColumnRef]). Row dependencies are the
    upstream columns the model filters / joins / groups on, which decide
    which rows it produces. Module-level for the same pickling reason as
    trace_job(). Older wickd_pro builds without row-dependency tracing get
    an empty list — see supports_row_dependencies()."""
    pro = _pro()
    full = getattr(pro, "trace_job_full", None)
    if full is not None:
        return full(job)
    uid, col_lineage = pro.trace_job(job)
    return uid, col_lineage, []


def supports_row_dependencies() -> bool:
    """Whether the installed wickd_pro traces row dependencies (False if it's
    missing or predates them), so snapshots can record what they contain."""
    try:
        return hasattr(_pro(), "trace_job_full")
    except ColumnLineageUnavailable:
        return False


def trace_job_kinds(job) -> tuple:
    """trace_job_full() with each projection ref's transform kind:
    (uid, {column: [(ColumnRef, kind | None)]}, [ColumnRef]), kind one of
    identity / rename / cast / derived. Older wickd_pro builds without kinds
    get None for every kind — see supports_transform_kinds()."""
    pro = _pro()
    with_kinds = getattr(pro, "trace_job_kinds", None)
    if with_kinds is not None:
        return with_kinds(job)
    uid, col_lineage, row_refs = trace_job_full(job)
    return uid, {col: [(ref, None) for ref in refs] for col, refs in col_lineage.items()}, row_refs


def supports_transform_kinds() -> bool:
    """Whether the installed wickd_pro records how each column is derived."""
    try:
        return hasattr(_pro(), "trace_job_kinds")
    except ColumnLineageUnavailable:
        return False


def trace_job_structure(job) -> tuple:
    """trace_job_kinds() plus the model's join pairs and grain, used by test
    suggestions: (uid, {column: [(ColumnRef, kind | None)]}, [ColumnRef],
    {"join_pairs": [{left, right, type}], "grain": {columns, via} | None}).
    Older wickd_pro builds get no structure — see supports_structure()."""
    pro = _pro()
    with_structure = getattr(pro, "trace_job_structure", None)
    if with_structure is not None:
        return with_structure(job)
    uid, col_lineage, row_refs = trace_job_kinds(job)
    return uid, col_lineage, row_refs, {"join_pairs": [], "grain": None}


def supports_structure() -> bool:
    """Whether the installed wickd_pro traces join pairs and grain."""
    try:
        return hasattr(_pro(), "trace_job_structure")
    except ColumnLineageUnavailable:
        return False


def build_column_lineage(manifest_path: Path) -> dict:
    return _pro().build_column_lineage(manifest_path)


# Bumped whenever snapshots gain data older ones lack, so a saved snapshot isn't
# served as current. 2 = row dependencies, 3 = transform kinds on projection refs
# (identity / rename / cast / derived), 4 = join pairs and grain per model
# (join_keys_json, for test suggestions).
LINEAGE_VERSION = 4


def current_lineage_version() -> int:
    """What a scan run now would produce (older Pro builds lack structure / kinds / row dependencies)."""
    if supports_structure():
        return LINEAGE_VERSION
    if supports_transform_kinds():
        return 3
    return 2 if supports_row_dependencies() else 1
