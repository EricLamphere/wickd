# Event Bus and SSE Rules

## The Bus Singleton

```python
from app.events.bus import bus, Event
```

- `bus` in `backend/app/events/bus.py` is a **module-level singleton** — never instantiate `EventBus()`
- The bus is **NOT reset between requests or tests** — leaked subscribers persist for the process lifetime
- Queue capacity: 1024 events per subscriber. Overflow is dropped with a warning log.

## Publishing

```python
await bus.publish(Event(
    topic="project:42",     # "project:{id}", "init:{session_id}", or "terminal:{session_id}"
    type="my_event",        # must be a known event type (see list below)
    data={"key": "value"},  # must be JSON-serialisable
))
```

Never publish to a topic that no one subscribes to just to "log" something — use structlog for that.

## Subscribing

```python
queue = await bus.subscribe("project:42")
try:
    event = await asyncio.wait_for(queue.get(), timeout=15.0)
    # handle event
finally:
    await bus.unsubscribe("project:42", queue)  # ALWAYS unsubscribe
```

**The SSE helpers in `events/sse.py` handle subscribe/unsubscribe automatically — prefer them for endpoints.**

## SSE Helpers

```python
from app.events.sse import sse_response, sse_response_with_replay

# Standard project stream (15s keepalive ping built in)
return sse_response("project:42")

# PTY session stream (replays buffered output for late subscribers)
return sse_response_with_replay(
    topic=f"init:{session_id}",
    replay_chunks=session.replay_buffer,
    already_finished=session.finished,
    return_code=session.return_code,
)
```

Use `sse_response_with_replay` for PTY sessions (both `init:{session_id}` and `terminal:{session_id}`). All other SSE endpoints use `sse_response`.

## Complete Event Type List

| Type | Topic | Emitted by |
|------|-------|------------|
| `run_started` | project | `runner.stream()` automatically — includes `command`, `label` (`command_label()`: e.g. `source freshness`), `select`, `started_at`, `trigger` (manual/schedule/rerun), `schedule_id`, `invocation_id` (Runs page row, null when not recorded), `command_line` (the command as typed, no `--profiles-dir`) |
| `run_log` | project | `runner.stream()` automatically — includes `line`, `invocation_id` (null when not recorded; the Runs page Log tab appends its run's lines live) |
| `run_finished` | project | `runner.stream()` automatically |
| `run_error` | project | `runner.stream()` (dbt not found) |
| `statuses_changed` | project | `_persist_results_after_run()` in `api/runs.py` |
| `graph_changed` | project | `watcher/service.py` on manifest.json change |
| `files_changed` | project | `watcher/service.py` on .sql/.yml change |
| `compile_started` | project | `api/models.py` compile endpoint |
| `compile_finished` | project | `api/models.py` compile endpoint |
| `docs_generating` | project | `api/docs.py` |
| `docs_generated` | project | `api/docs.py` (includes `ok`, `generated_at`) |
| `init_pipeline_started` | project | `api/init.py` |
| `init_step` | project | `api/init.py` (includes `name`, `status`) |
| `init_pipeline_finished` | project | `api/init.py` |
| `init_output` | init | `dbt/interactive.py` PTY reader |
| `init_finished` | init | `dbt/interactive.py` PTY reader |
| `terminal_output` | terminal | `dbt/interactive.py` PTY reader (bash terminal) |
| `terminal_finished` | terminal | `dbt/interactive.py` PTY reader (bash terminal) |
| `health_check_started` | project | `api/debug.py` — dbt debug run started |
| `health_check_finished` | project | `api/debug.py` — includes full DebugResultDto payload |
| `drift_started` | project | `api/drift.py` — scan started |
| `drift_progress` | project | `api/drift.py` — includes `checked`, `total`, `current`, and `batch_start`/`batch_end` (1-based range of the batch being probed; sent at each batch start and per model) |
| `drift_finished` | project | `api/drift.py` — snapshot id + final status; also sent by the single-model recheck (with `recheck: <unique_id>`) |
| `freshness_started` | project | `api/freshness.py` — includes `snapshot_id` |
| `freshness_finished` | project | `api/freshness.py` — includes `snapshot_id`, `ok`, `pass_count`, `warn_count`, `error_count` |
| `column_lineage_started` | project | `api/column_lineage.py` — includes `snapshot_id`, `total`, `reused` (models whose inputs are unchanged, carried over from the cache) |
| `column_lineage_progress` | project | `api/column_lineage.py` — includes `snapshot_id`, `checked`, `total`, `current` (model name) |
| `column_lineage_finished` | project | `api/column_lineage.py` — includes `snapshot_id`, `ok` |
| `ai_proposal_updated` | project | `api/ai_proposals.py` — includes `proposal_id`, `status`, `unique_id` |
| `ai_query_updated` | project | `api/ai_query.py` — includes `message_id`, `status` |
| `ai_proposal_progress` | project | `api/ai_proposals.py` — throttled while generating; includes `proposal_id`, `unique_id`, `phase`, `text`. Semantic drafts (kind `semantic`) use phases `facts`, `writing`, `validating`. Unit tests (kind `unit_test`) use `columns`, `sampling`, `expecting`, `writing`. Also `api/test_gaps.py` per model of a batch (`unique_id` null, `phase` checking, plus `done`, `total`, `current`) |
| `semantic_check_started` | project | `semantic/check.py` — includes `snapshot_id`, `warehouse` |
| `semantic_check_finished` | project | `semantic/check.py` — includes `snapshot_id`, `ok`, `errors`, `warnings` |
| `metric_monitor_started` | project | `semantic/monitors.py` — a monitor check started; includes `run_id`, `count`, `trigger` (build/manual/interval) |
| `metric_monitor_progress` | project | `semantic/monitors.py` — includes `run_id`, `step` (slices/querying/detecting), `total` |
| `metric_queries_progress` | project | `semantic/query_control.py` — every run_many() with a `kind` (metric index / pages `metrics`, query view `explore`, `dashboard`, `debug`, `monitors`, `compare`): includes `run_id`, `kind`, `label`, `done`, `total`, `started_at`, `finished`, `cancelled`; throttled to ~1.5 s, and always a last one with `finished: true`. Cancel: POST …/semantic/queries/cancel |
| `metric_queries_finished` | project | `semantic/query_runs.py` — a background run of metric queries finished (POST …/semantic/query/batch with `run`, POST …/semantic/widget/preview); includes `run_id`, `count`, `errors`, `elapsed_ms`. Results are stored in the query cache; failures are kept in memory for 10 minutes |
| `metric_monitor_finished` | project | `semantic/monitors.py` — includes `run_id`, `ok`, `counts` by monitor status |
| `contract_check_started` | project | `api/contracts.py` — a contract check (Pro, plan 05) started; includes `snapshot_id`, `scope`, `types` |
| `contract_check_progress` | project | `api/contracts.py` — includes `snapshot_id`, `phase` (compiling_head/compiling_base/types/checking) |
| `contract_check_finished` | project | `api/contracts.py` — includes `snapshot_id`, `scope`, `ok`, `errors`, `warnings` |
| `data_diff_started` | project | `data_diff/job.py` — a data diff (Pro, plan 06) started; includes `snapshot_ids`, `count` |
| `data_diff_progress` | project | `data_diff/job.py` — includes `snapshot_ids`, `phase` (building/resolving/probing/comparing), and while comparing `round`, `pending` |
| `data_diff_finished` | project | `data_diff/job.py` — includes `snapshot_ids`, `ok`, `counts` (done/error/different) or `cancelled: true` |
| `dashboards_changed` | project | `api/dashboards.py` (create/save/delete/exposure) and `watcher/service.py` (a `.yml` in the project's DASHBOARDS_PATH changed on disk) — includes `slug` |
| `docs_pages_changed` | project + global | `watcher/service.py` — a Markdown page (`.md`/`.markdown`) or image in the project's docs folder (DOCS_PATH, or `docs/` in the project or repo root) changed on disk; includes `paths` (relative to the folder). Also published on the global stream with `project_id` added, for the home page's combined docs Pages tab (`routes/Home/CombinedPages.tsx`). A shared docs folder (WICKD_SHARED_DOCS_PATHS) changing publishes only on the global stream, with `shared_folder` (its id) instead of `project_id` |
| `metric_notes_changed` | project | `api/metric_notes.py` (create/save/delete) and `watcher/service.py` (a `.md` file in the project's NOTES_PATH changed on disk) — includes `slug` |
| `metric_monitor_expectations_changed` | project | `api/monitor_expectations.py` `publish_changed()` — from POST …/points/suppress (mark/undo) and PATCH …/expectations/{id} (link a note); includes `expectation_id` (null on undo) |
| `charts_changed` | project | `watcher/service.py` — a board file under `charts/` (YAML / Markdown) or `dbt_charts.yml` changed on disk |
| `charts_build_started` | project | `api/charts.py` — a static dbt Charts board build started; includes `board` |
| `charts_build_finished` | project | `api/charts.py` — includes `board`, `ok`, `error` |
| `run_schedules_changed` | project | `runs/scheduler.py` `publish_changed()` — on schedule create/edit/delete/reorder/pause (`api/run_schedules.py`) and whenever a schedule's last outcome changes; includes `schedule_id` (null for order/pause), and on an outcome change `outcome` (pending/running/success/error/cancelled/missed/skipped_busy/invalid), `name`, `invocation_id`, `event_id`; `deleted: true` on delete |
| `workspace_log` | global | `logs/workspace_logger.py` `append_workspace_log()` — one line of the home page's Project Logs (combined docs generation: each project's init steps + docs generate, prefixed `[project]`); includes `line` (frontend: `routes/Home/WorkspaceLogPanel.tsx`) |
| `api_log` | project + global | `logs/api_logger.py` — one API request log line; includes `line`. Always on the global stream (home page API Logs), and on the project's when the path has a project id |
| `charts_env` | global | `charts/env.py` — dbt Charts sidecar setup; includes `state` (installing/ready/error), `phase`, `message` (frontend: `useChartsEnv` in `routes/Project/Charts/useCharts.ts`) |
| `metricflow_env` | global | `semantic/runtime.py` — MetricFlow sidecar setup; includes `state` (installing/ready/error), `phase`, `message` (frontend: `useGlobalEvents` in `components/semantic/useSemantic.ts`) |
| `ai_model_download` | global | `ai/download.py` — includes `model_id`, `state`, `bytes_done`, `bytes_total`, `error` (frontend: `useGlobalEvents`) |

## Adding a New Event Type

1. Choose the right topic (`project:{id}` for almost everything; `init:{session_id}` for dbt init PTY; `terminal:{session_id}` for bash terminal)
2. Add `await bus.publish(Event(...))` at the right call site in the backend
3. In the frontend (`frontend/src/lib/sse.ts`), add handling in `useProjectEvents` callback if needed
4. If the event signals stale cached data, add `qc.invalidateQueries(...)` in the relevant route component

## Frontend Cache Invalidation Pattern

```tsx
useProjectEvents(projectId, useCallback((event) => {
  if (event.type === 'statuses_changed' || event.type === 'graph_changed') {
    qc.invalidateQueries({ queryKey: ['graph', projectId] });
  }
  if (event.type === 'docs_generated') {
    qc.invalidateQueries({ queryKey: ['docs-status', projectId] });
  }
}, [projectId, qc]));
```

**Never poll for freshness when an SSE event signals the change.** Polling bypasses the event system and creates race conditions. If data can become stale, there must be a corresponding SSE event to invalidate the cache.
