"""run_log events carry the invocation id (Runs page Log tab, live), and the project log drops
dbt's ANSI color codes."""

import asyncio
import os
from pathlib import Path

import pytest

from app.dbt.runner import RunRequest, runner
from app.events.bus import bus
from app.logs.project_logger import append_project_log, read_project_log_tail


async def test_run_log_carries_the_invocation_id(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setattr(runner, "build_args", lambda req: ["/bin/sh", "-c", "echo hello"])
    req = RunRequest(project_id=911, project_path=tmp_path, command="build", env=dict(os.environ), invocation_id=42)
    queue = await bus.subscribe("project:911")
    try:
        async for _ in runner.stream(req):
            pass
        events = []
        while not queue.empty():
            events.append(queue.get_nowait())
    finally:
        await bus.unsubscribe("project:911", queue)
    logs = [e for e in events if e.type == "run_log"]
    assert logs and logs[0].data == {"line": "hello", "invocation_id": 42}


async def test_project_log_strips_color_codes(tmp_path: Path) -> None:
    append_project_log(str(tmp_path), "\x1b[0m16:50:59 [\x1b[32mPASS\x1b[0m in 0.01s]")
    await asyncio.sleep(0)
    (line,) = read_project_log_tail(str(tmp_path))
    assert line.endswith("  16:50:59 [PASS in 0.01s]")
    assert "\x1b" not in line


def test_invocation_log_names_never_reuse_a_file(tmp_path: Path) -> None:
    # dev server and desktop app share the project folder but not their run ids
    from app.api.runs import _invocation_log_path
    first, second = _invocation_log_path(tmp_path, 7), _invocation_log_path(tmp_path, 7)
    assert first != second
    assert first.name.startswith("7-") and first.suffix == ".log"
