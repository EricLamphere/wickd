"""DAG selector bar: the selectors only dbt can evaluate (plan 35).

The frontend evaluates dbt selectors itself (routes/Project/lib/dbtSelect/), except `state:`,
`result:` and `source_status:`, which compare against another manifest / run results. For those
it sends the selection flags here and we run `dbt ls` with `--state` pointing at the project's
state source (STATE_SOURCE, the same one slim builds use, plan 18), into its own --target-path
so the project's target/ is never touched.
"""

import time
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.init import load_project_env
from app.api.runs import _load_active_target
from app.api.slim import _bad_state, _project
from app.db.engine import get_session
from app.dbt.runner import RunRequest, runner
from app.dbt.slim_preview import dbt_error, parse_ls_output
from app.dbt.state import StateError, state_dir, state_root
from app.logging_setup import get_logger

log = get_logger(__name__)

router = APIRouter(prefix="/api/projects", tags=["dag"])

# Selection flags we pass through; a value follows each. Nothing else reaches dbt.
_FLAG_ARITY = {
    "--select": None,  # one or more values
    "--exclude": None,
    "--selector": 1,
    "--indirect-selection": 1,
    "--resource-type": 1,
    "--exclude-resource-type": 1,
}
_MAX_ARGS = 200
_LS_TIMEOUT_S = 600


class DbtSelectRequest(BaseModel):
    args: list[str] = Field(min_length=1, max_length=_MAX_ARGS)


class DbtSelectResponse(BaseModel):
    unique_ids: list[str]
    elapsed_ms: int


def validate_select_args(args: list[str]) -> tuple[str, ...]:
    """The args when they're only selection flags and their values; ValueError otherwise."""
    flag: str | None = None
    taken = 0
    for arg in args:
        if arg.startswith("-"):
            if flag is not None and taken == 0:
                raise ValueError(f"{flag} needs a value")
            if arg not in _FLAG_ARITY:
                raise ValueError(f"{arg} isn't a selection flag")
            flag, taken = arg, 0
            continue
        if flag is None:
            raise ValueError("values must follow a selection flag")
        arity = _FLAG_ARITY[flag]
        if arity is not None and taken >= arity:
            raise ValueError(f"{flag} takes one value")
        taken += 1
    if flag is not None and taken == 0:
        raise ValueError(f"{flag} needs a value")
    return tuple(args)


@router.post("/{project_id}/dag/dbt-select", response_model=DbtSelectResponse)
async def dbt_select(
    project_id: int, dto: DbtSelectRequest, session: AsyncSession = Depends(get_session),
) -> DbtSelectResponse:
    try:
        select_args = validate_select_args(dto.args)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"error": "invalid_args", "message": str(exc)}) from exc
    project = await _project(session, project_id)
    env = await load_project_env(project_id)
    try:
        state = await state_dir(project, env)
    except StateError as exc:
        raise _bad_state(exc) from exc
    target = await _load_active_target(project_id)
    out = state_root(project.id) / "dag-ls-target"
    out.mkdir(parents=True, exist_ok=True)
    req = RunRequest(
        project_id=project.id, project_path=Path(project.path), command="ls",
        extra=(*select_args, "--state", str(state.path), "--output", "json", "--output-keys", "unique_id",
               "--target-path", str(out), *(("--target", target) if target else ())),
        env=env,
    )
    started = time.monotonic()
    try:
        code, stdout, stderr = await runner.run(req, timeout=_LS_TIMEOUT_S)
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail={"error": "timeout", "message": "dbt ls took too long"}) from exc
    elapsed_ms = int((time.monotonic() - started) * 1000)
    if code != 0:
        message = dbt_error((stdout + stderr).decode(errors="replace"))
        log.info("dag_dbt_select_failed", project_id=project_id, code=code)
        raise HTTPException(status_code=400, detail={"error": "ls_failed", "message": message})
    return DbtSelectResponse(unique_ids=parse_ls_output(stdout.decode(errors="replace")), elapsed_ms=elapsed_ms)
