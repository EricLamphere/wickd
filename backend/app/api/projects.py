import asyncio
import subprocess
from dataclasses import asdict
from datetime import UTC, datetime
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.engine import get_session
from app.db.models import Project, RunInvocation
from app.dbt.catalog_columns import CatalogColumns, project_catalog
from app.dbt.lineage_columns import lineage_columns
from app.projects.search import (
    IndexedNode,
    ProjectIndex,
    manifest_index,
    search_nodes,
    with_undocumented,
)
from app.projects.service import list_projects, rescan_projects, wait_for_startup_scan
from app.projects.summary import manifest_node_counts
from app.semantic.mode import PROJECT_MODES as METRICFLOW_PROJECT_MODES

router = APIRouter(prefix="/api/projects", tags=["projects"])

_README_NAMES = ("README.md", "README.mdx", "readme.md", "readme.mdx", "README.rst", "README.txt")


def _read_readme(project_path: str) -> str | None:
    root = Path(project_path)
    for name in _README_NAMES:
        candidate = root / name
        if candidate.is_file():
            try:
                return candidate.read_text(encoding="utf-8", errors="replace")
            except OSError:
                return None
    return None


def _read_file_text(path: Path) -> str | None:
    if path.is_file():
        try:
            return path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return None
    return None


class ProjectOut(BaseModel):
    id: int
    name: str
    path: str
    platform: str
    profile: str | None
    vscode_cmd: str | None
    init_script_path: str = ""
    ignored: bool = False
    pinned: bool = False
    pin_order: int | None = None
    last_opened_at: datetime | None = None
    last_init_status: str = "idle"
    last_init_started_at: datetime | None = None
    last_init_finished_at: datetime | None = None
    last_init_failed_step: str | None = None
    metricflow_mode: str = ""
    readme: str | None = None
    dbt_project_yml: str | None = None
    profiles_yml: str | None = None

    @classmethod
    def from_row(cls, row: Project, include_files: bool = False) -> "ProjectOut":
        root = Path(row.path)
        return cls(
            id=row.id,
            name=row.name,
            path=row.path,
            platform=row.platform,
            profile=row.profile,
            vscode_cmd=row.vscode_cmd,
            init_script_path=row.init_script_path,
            ignored=row.ignored,
            pinned=row.pinned,
            pin_order=row.pin_order,
            last_opened_at=row.last_opened_at,
            last_init_status=row.last_init_status,
            last_init_started_at=row.last_init_started_at,
            last_init_finished_at=row.last_init_finished_at,
            last_init_failed_step=row.last_init_failed_step,
            metricflow_mode=row.metricflow_mode or "",
            readme=_read_readme(row.path) if include_files else None,
            dbt_project_yml=_read_file_text(root / "dbt_project.yml") if include_files else None,
            profiles_yml=_read_file_text(root / "profiles.yml") if include_files else None,
        )


@router.get("", response_model=list[ProjectOut])
async def get_projects(session: AsyncSession = Depends(get_session)) -> list[ProjectOut]:
    await wait_for_startup_scan()
    rows = await list_projects(session)
    if not rows:
        rows = await rescan_projects(session)
    return [ProjectOut.from_row(r) for r in rows]


@router.post("/rescan", response_model=list[ProjectOut])
async def post_rescan(session: AsyncSession = Depends(get_session)) -> list[ProjectOut]:
    await wait_for_startup_scan()
    rows = await rescan_projects(session)
    return [ProjectOut.from_row(r) for r in rows]


class NodeCountsOut(BaseModel):
    models: int
    sources: int
    seeds: int
    tests: int
    semantic_models: int = 0
    metrics: int = 0
    saved_queries: int = 0
    macros: int = 0


class LatestRunOut(BaseModel):
    status: str
    finished_at: datetime | None


class ProjectSummaryOut(BaseModel):
    project_id: int
    counts: NodeCountsOut | None
    latest_run: LatestRunOut | None


async def _latest_runs(session: AsyncSession) -> dict[int, RunInvocation]:
    """Most recently started invocation per project, in one query."""
    latest_started = (
        select(RunInvocation.project_id, func.max(RunInvocation.started_at).label("started_at"))
        .group_by(RunInvocation.project_id)
        .subquery()
    )
    result = await session.execute(
        select(RunInvocation)
        .join(
            latest_started,
            (RunInvocation.project_id == latest_started.c.project_id)
            & (RunInvocation.started_at == latest_started.c.started_at),
        )
        .order_by(RunInvocation.id)
    )
    # Ties on started_at are possible; the highest id wins.
    return {inv.project_id: inv for inv in result.scalars().all()}


@router.get("/summaries", response_model=list[ProjectSummaryOut])
async def get_project_summaries(
    session: AsyncSession = Depends(get_session),
) -> list[ProjectSummaryOut]:
    """Node-type counts + latest run for every project, for the home page cards."""
    await wait_for_startup_scan()
    rows = await list_projects(session)
    latest = await _latest_runs(session)
    counts = await asyncio.gather(
        *(asyncio.to_thread(manifest_node_counts, Path(r.path)) for r in rows)
    )
    summaries: list[ProjectSummaryOut] = []
    for row, c in zip(rows, counts):
        inv = latest.get(row.id)
        summaries.append(
            ProjectSummaryOut(
                project_id=row.id,
                counts=NodeCountsOut(**asdict(c)) if c else None,
                latest_run=LatestRunOut(status=inv.status, finished_at=inv.finished_at) if inv else None,
            )
        )
    return summaries


class NodeSearchHitOut(BaseModel):
    project_id: int
    project_name: str
    unique_id: str
    name: str
    resource_type: str
    original_file_path: str | None
    description: str
    matched_column: str | None
    # manifest (documented) / catalog or lineage (undocumented); None when the name matched
    matched_column_source: str | None = None
    # unit tests: the tested model, which the hit opens
    parent_unique_id: str | None = None


class NodeSearchOut(BaseModel):
    hits: list[NodeSearchHitOut]
    truncated: bool
    # Active projects with no target/manifest.json yet — not searchable until compiled.
    unindexed_project_ids: list[int]


def _read_index(row: Project) -> tuple[tuple[IndexedNode, ...], CatalogColumns | None] | None:
    """Blocking: the project's manifest index and catalog, or None before its first compile."""
    path = Path(row.path)
    index = manifest_index(path)
    return None if index is None else (index, project_catalog(path, row.id))


async def _search(session: AsyncSession, rows: list[Project], q: str, limit: int) -> NodeSearchOut:
    read = await asyncio.gather(*(asyncio.to_thread(_read_index, r) for r in rows))
    projects: list[ProjectIndex] = []
    for row, found in zip(rows, read):
        if found is None:
            continue
        index, catalog = found
        lineage = await lineage_columns(session, row.id)  # one session: sequential
        nodes = with_undocumented(index, catalog.by_node if catalog else None, lineage)
        projects.append(ProjectIndex(project_id=row.id, project_name=row.name, nodes=nodes))
    # One past the limit tells us whether there were more matches.
    hits = await asyncio.to_thread(search_nodes, projects, q, limit + 1)
    return NodeSearchOut(
        hits=[NodeSearchHitOut(**asdict(h)) for h in hits[:limit]],
        truncated=len(hits) > limit,
        unindexed_project_ids=[row.id for row, found in zip(rows, read) if found is None],
    )


@router.get("/search", response_model=NodeSearchOut)
async def search_project_nodes(
    q: str = Query(min_length=1, max_length=200),
    limit: int = Query(50, ge=1, le=200),
    session: AsyncSession = Depends(get_session),
) -> NodeSearchOut:
    """Search node names and column names (documented or not) across every non-ignored project,
    for the home page."""
    await wait_for_startup_scan()
    rows = [r for r in await list_projects(session) if not r.ignored]
    return await _search(session, rows, q, limit)


@router.get("/{project_id}/search", response_model=NodeSearchOut)
async def search_one_project(
    project_id: int,
    q: str = Query(min_length=1, max_length=200),
    limit: int = Query(50, ge=1, le=200),
    session: AsyncSession = Depends(get_session),
) -> NodeSearchOut:
    """The same search within one project, for the project home page (plan 35)."""
    row = await session.get(Project, project_id)
    if row is None:
        raise HTTPException(status_code=404, detail="project not found")
    return await _search(session, [row], q, limit)


@router.get("/applications", response_model=list[str])
async def list_applications() -> list[str]:
    """Return names of installed .app bundles from /Applications and ~/Applications."""
    search_dirs = [Path("/Applications"), Path.home() / "Applications"]
    seen: set[str] = set()
    for apps_dir in search_dirs:
        if not apps_dir.is_dir():
            continue
        try:
            for p in apps_dir.iterdir():
                if p.suffix == ".app":
                    seen.add(p.stem)
        except OSError:
            continue
    return sorted(seen)


class OpenInAppDto(BaseModel):
    app_name: str
    path: str


@router.post("/open-in-app")
async def open_in_app(dto: OpenInAppDto) -> dict[str, bool]:
    """Open a path in the given macOS application using `open -a`."""
    # Validate path is absolute and exists
    target = Path(dto.path)
    if not target.exists():
        raise HTTPException(status_code=400, detail="path does not exist")
    # Sanitize app_name — only allow .app stem names (no slashes etc)
    app_name = dto.app_name.strip()
    if "/" in app_name or "\\" in app_name or not app_name:
        raise HTTPException(status_code=400, detail="invalid app name")
    subprocess.Popen(["open", "-a", app_name, str(target)])  # noqa: ASYNC220 — returns immediately; `open` exits on its own
    return {"ok": True}


class PinOrderDto(BaseModel):
    project_ids: list[int]


@router.put("/pin-order")
async def put_pin_order(
    dto: PinOrderDto,
    session: AsyncSession = Depends(get_session),
) -> dict:
    for idx, project_id in enumerate(dto.project_ids):
        row = await session.get(Project, project_id)
        if row is not None:
            row.pin_order = idx
    await session.commit()
    return {}


@router.get("/{project_id}", response_model=ProjectOut)
async def get_project(
    project_id: int, session: AsyncSession = Depends(get_session)
) -> ProjectOut:
    row = await session.get(Project, project_id)
    if row is None:
        raise HTTPException(status_code=404, detail="project not found")
    row.last_opened_at = datetime.now(UTC)
    await session.commit()
    await session.refresh(row)
    return ProjectOut.from_row(row, include_files=True)


@router.get("/by-path/{path:path}", response_model=ProjectOut)
async def get_project_by_path(
    path: str, session: AsyncSession = Depends(get_session)
) -> ProjectOut:
    result = await session.execute(select(Project).where(Project.path == f"/{path}"))
    row = result.scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="project not found")
    return ProjectOut.from_row(row)


class ProjectSettingsDto(BaseModel):
    init_script_path: str | None = None
    # '' = use the global default, auto, off
    metricflow_mode: str | None = None


@router.patch("/{project_id}/settings", response_model=ProjectOut)
async def patch_project_settings(
    project_id: int,
    dto: ProjectSettingsDto,
    session: AsyncSession = Depends(get_session),
) -> ProjectOut:
    row = await session.get(Project, project_id)
    if row is None:
        raise HTTPException(status_code=404, detail="project not found")
    if dto.init_script_path is not None:
        normalized = dto.init_script_path.strip().rstrip("/")
        if normalized and ".." in Path(normalized).parts:
            raise HTTPException(status_code=400, detail="invalid init_script_path")
        row.init_script_path = normalized
    if dto.metricflow_mode is not None:
        mode = dto.metricflow_mode.strip().lower()
        if mode not in METRICFLOW_PROJECT_MODES:
            raise HTTPException(status_code=400, detail="metricflow_mode must be '', 'auto' or 'off'")
        row.metricflow_mode = mode
    await session.commit()
    await session.refresh(row)
    return ProjectOut.from_row(row)


class ProjectPinDto(BaseModel):
    pinned: bool


@router.patch("/{project_id}/pin", response_model=ProjectOut)
async def patch_project_pin(
    project_id: int,
    dto: ProjectPinDto,
    session: AsyncSession = Depends(get_session),
) -> ProjectOut:
    row = await session.get(Project, project_id)
    if row is None:
        raise HTTPException(status_code=404, detail="project not found")
    row.pinned = dto.pinned
    if dto.pinned:
        result = await session.execute(
            select(func.max(Project.pin_order)).where(Project.pinned == True)
        )
        max_order = result.scalar_one_or_none()
        row.pin_order = (max_order + 1) if max_order is not None else 0
    else:
        row.pin_order = None
    await session.commit()
    await session.refresh(row)
    return ProjectOut.from_row(row)


class ProjectIgnoreDto(BaseModel):
    ignored: bool


@router.patch("/{project_id}/ignore", response_model=ProjectOut)
async def patch_project_ignore(
    project_id: int,
    dto: ProjectIgnoreDto,
    session: AsyncSession = Depends(get_session),
) -> ProjectOut:
    row = await session.get(Project, project_id)
    if row is None:
        raise HTTPException(status_code=404, detail="project not found")
    row.ignored = dto.ignored
    await session.commit()
    await session.refresh(row)
    return ProjectOut.from_row(row)


@router.post("/{project_id}/ensure-profiles-yml")
async def ensure_profiles_yml(
    project_id: int, session: AsyncSession = Depends(get_session)
) -> dict[str, bool]:
    """Write a minimal profiles.yml into the project dir if one does not already exist."""
    row = await session.get(Project, project_id)
    if row is None:
        raise HTTPException(status_code=404, detail="project not found")
    dest = Path(row.path) / "profiles.yml"
    if dest.exists():
        return {"created": False}
    profile_name = row.profile or row.name
    content = (
        f"{profile_name}:\n"
        f"  outputs:\n"
        f"    dev:\n"
        f"      type: {row.platform}\n"
        f"      threads: 1\n"
        f"  target: dev\n"
    )
    dest.write_text(content, encoding="utf-8")
    return {"created": True}
