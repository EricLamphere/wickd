"""GET /api/projects/{id}/macros: each macro's file in the project, for ⌘-click in Files."""
import asyncio
import json
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.engine import get_session
from app.db.models import Project
from app.dbt.macro_index import read_macro_index
from app.logging_setup import get_logger

log = get_logger(__name__)
router = APIRouter(prefix="/api/projects", tags=["macros"])


class MacroLocationDto(BaseModel):
    unique_id: str
    name: str
    package_name: str
    path: str


class MacroIndexDto(BaseModel):
    root_package: str | None
    macros: list[MacroLocationDto]


@router.get("/{project_id}/macros", response_model=MacroIndexDto)
async def list_macros(project_id: int, session: AsyncSession = Depends(get_session)) -> MacroIndexDto:
    project = await session.get(Project, project_id)
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    try:
        root_package, macros = await asyncio.to_thread(read_macro_index, Path(project.path))
    except (OSError, json.JSONDecodeError) as exc:
        log.warning("macro_index_unreadable", project_id=project_id, error=str(exc))
        raise HTTPException(status_code=500, detail=f"could not read manifest.json: {exc}") from exc
    return MacroIndexDto(
        root_package=root_package,
        macros=[MacroLocationDto(**m.__dict__) for m in macros],
    )
