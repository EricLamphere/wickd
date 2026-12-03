# Frontend Patterns for wickd

## API Calls — Always Use api.ts

**Never call `fetch()` directly in a component.** All API calls go through the typed helpers in `frontend/src/lib/api.ts`.

When you need a new endpoint:
1. Add the typed helper to `api.ts` first
2. Then use it in the component

```typescript
// WRONG
const res = await fetch(`/api/projects/${id}/something`);

// CORRECT — add to api.ts, then call
export const api = {
  something: {
    get: (projectId: number) => get<SomethingDto>(`/projects/${projectId}/something`),
  }
};
```

## TypeScript Interfaces Mirror Backend DTOs

Every Pydantic response model in the backend has a corresponding TypeScript interface in `api.ts`. Keep them in sync — field names, optionality, and types must match. Python `str | None` maps to `string | null`.

## TanStack Query Key Conventions

Use consistent array keys so invalidation is predictable:

| Data | Key |
|------|-----|
| Project graph | `['graph', projectId]` |
| Profiles list | `['profiles', projectId]` |
| Env vars | `['env-vars', projectId]` |
| Init steps | `['init-steps', projectId]` |
| Docs status | `['docs-status', projectId]` |
| Global profiles | `['global-profiles']` |
| Settings | `['settings']` |

When adding a new resource, follow the pattern: `[resource-name, scopeId?]`.

## SSE Hooks — Never Poll

**Never use `setInterval` or repeated `useQuery` refetches to detect server-side changes.** Always use the appropriate SSE hook:

- `useProjectEvents(projectId, handler)` — all project events (runs, graph changes, file changes, init pipeline, docs)
- `useTerminalEvents(sessionId, handler)` — bash terminal PTY output
- `useInitSessionEvents(sessionId, handler)` — interactive dbt init PTY output

The hooks live in `frontend/src/lib/sse.ts`. They auto-reconnect on disconnect and clean up on unmount.

`useProjectEvents` multiplexes: every subscriber for a project shares **one** `EventSource` (ref-counted in `sse.ts`). Never open a per-component `new EventSource('/api/projects/...')` — browsers cap HTTP/1.1 at 6 connections per host, and once long-lived streams fill those slots every subsequent fetch hangs until reload.

## SSE Event → Cache Invalidation Map

When handling SSE events, invalidate the relevant query:

| Event type | Invalidate |
|------------|-----------|
| `statuses_changed` | `['graph', projectId]` |
| `graph_changed` | `['graph', projectId]` |
| `files_changed` | `['graph', projectId]` |
| `compile_finished` | `['graph', projectId]` |
| `docs_generated` | `['docs-status', projectId]` |
| `init_pipeline_finished` | `['project', projectId]`, `['init-steps', projectId]` (init status/logs are now persisted to the DB, so the cached project + step rows need to catch up once the run settles; the UI itself still updates live from `init_step` events during the run) |
| `freshness_finished` | `['freshness-latest', projectId]` |
| `health_check_*`, `drift_started`/`drift_finished`, `freshness_started`/`freshness_finished`, `statuses_changed` | `['health-summary', projectId]` (via `components/health/useHealth.ts`; also invalidated when the target or profile changes in the Header) |
| `git_status_changed`, `files_changed`, `graph_changed` | `['impact-changes', projectId]` (via `lib/useImpactChanges.ts`) |
| `ai_proposal_updated` | `['ai-proposals', projectId]` (via `components/Wicky/useAi.ts`) |
| `ai_query_updated` | `['ai-conversation', projectId]` (via `components/Wicky/useAi.ts`) |
| `ai_model_download` (global stream) | `['ai-status']` once the download settles |
| `files_changed` | `['file-content', projectId]` (bottom pane Node SQL tab) |
| `column_lineage_finished`, `graph_changed`, `files_changed`, `ai_proposal_updated` | `['propagate-preview', projectId]`, `['tag-flow', projectId]` (lineage propagation, `components/propagation/`) |
| `column_lineage_started`, `column_lineage_finished`, `graph_changed` (cheap: re-checks staleness, never rescans) | `['column-lineage', projectId]`, `['column-lineage-status', projectId]` (`routes/Project/lib/useColumnLineageData.ts`, DAG `Models.tsx`) |
| `column_lineage_finished`, `graph_changed`, `files_changed`, `ai_proposal_updated` | `['test-gaps', projectId]` (Health Test Gaps, `components/health/useTestGaps.ts`) |
| `docs_generated`, `column_lineage_finished` (undocumented columns come from catalog.json and, Pro, the lineage snapshot) | `['models', projectId]` (DAG graph, `Models.tsx`) |
| `graph_changed` (never on a timer: each run is a `dbt ls`) | `['dag-dbt-select', projectId]` (DAG selector bar's `state:` answer, `lib/useDagSelection.ts`) |
| none (keyed by query; debounced) | `['node-search', projectId \| 'all', q]` (home search, project home search bar; `lib/useNodeSearch.ts`) |
| `statuses_changed` | `['run-analysis', projectId]`, `['performance', projectId]` (Run History, `RunHistory/index.tsx`), `['node-durations', projectId]` (DAG Durations overlay, `lib/useDurationOverlay.ts`) |

| `semantic_check_started`, `semantic_check_finished` | `['semantic-check-latest', projectId]`, `['health-summary', projectId]` (`components/semantic/useSemantic.ts`, `components/health/useHealth.ts`) |
| `graph_changed`, `semantic_check_finished` | `['semantic-status', projectId]` |
| `graph_changed` | `['semantic-catalog', projectId]`, `['semantic-status', projectId]` (`useSemanticCacheSync()` in `routes/Project/Metrics/useMetricExplorer.ts`, mounted in ProjectLayout so a parse while the Metrics page is closed still marks them stale; the sidebar's refresh button re-reads both; also flags a shown result "definitions changed") |
| `metricflow_env` (global stream) | `['semantic-status']` once the sidecar is ready or failed |
| `dashboards_changed` | `['dashboards', projectId]`, `['dashboard', projectId, slug]`, `['dashboard-results', projectId, slug]` (Metrics → Dashboards, `Metrics/dashboards/useDashboards.ts`) |
| `graph_changed` | `['dashboard-results', projectId]` (widget SQL changes with definitions) |
| `graph_changed` | `['metric-chart', projectId]`, `['metric-index', projectId]` (metric pages + index, `Metrics/explore/useMetricPages.ts`) |
| none (never `graph_changed`: a refetch would rerun failed checks; Rerun = `refresh: true`, a changed query is a new key) | `['metric-debug', projectId, query]` (Metrics → query view → Debug, `Metrics/explore/debug/useMetricDebug.ts`) |
| `dashboards_changed` (never `graph_changed`: every `dbt show` rewrites manifest.json, and a preview refetch runs queries) | `['dashboard-preview', projectId, slug]` (Drill into… drafts, `Metrics/dashboards/widgets/useWidgetPreview.ts`) |
| `contract_check_started`, `contract_check_finished` | `['contract-check', projectId]` (Impact tab Contracts, Git page Impact section; `routes/Project/lib/useContractCheck.ts`) |
| `data_diff_started`, `data_diff_finished`, `statuses_changed` (flags results whose dev relation was rebuilt since; never `files_changed`: a diff is a deliberate check) | `['data-diff', projectId]` (Impact tab Data column + drawer, `routes/Project/lib/useDataDiff.ts`) |
| `metric_queries_progress` (kept in the cache with setQueryData, not refetched) | `['metric-query-activity', projectId]` (progress + Cancel in the Metrics header and the query view, `Metrics/useMetricQueryActivity.ts`); a `metrics`/`explore` run's progress also invalidates `['metric-chart', projectId]`, `['metric-index', projectId]` at most every 3 s with `cancelRefetch: false` (`lib/queryActivity.ts` progressRefresh(), so results show as they're stored) |
| `metric_queries_finished` (a refetch never reruns a failure: the backend keeps it until Run / Refresh) | `['metric-chart', projectId]`, `['metric-index', projectId]` (`Metrics/explore/useMetricPages.ts`), `['explore-widget', projectId]` (`dashboards/widgets/useWidgetPreview.ts`) |
| `metric_monitor_started`, `metric_monitor_finished`, `metric_monitor_expectations_changed` (marking a period as expected re-scores the stored status) | `['metric-monitors', projectId]` (Metrics → Monitors, DAG badges, Impact; `Metrics/monitors/useMonitors.ts`), `['health-summary', projectId]` |
| `docs_pages_changed`; also `graph_changed`, `docs_generated` for `['docs-page', projectId]` only (docs block usage comes from the manifest) | `['docs-pages', projectId]`, `['docs-page', projectId]` (Docs → Pages and README rendering, `DocsBrowser/pages/useDocsPages.ts`) |
| `metric_notes_changed` | `['metric-notes', projectId]` (Metrics → Notes, note bands/pins everywhere; `Metrics/notes/useNotes.ts`), `['metric-monitor-expectations', projectId]` (note_missing) |
| `metric_monitor_expectations_changed` | `['metric-monitor-expectations', projectId]` (Marked as expected log, flagged rows' notes; `Metrics/monitors/useExpectations.ts`) |
| `charts_changed`, `charts_build_started`, `charts_build_finished` | `['charts', projectId]` (Charts page + nav item, `routes/Project/Charts/useCharts.ts`); `charts_changed` also `['charts-validate', projectId]` |
| `docs_pages_changed` (global stream, `project_id`) | `['docs-pages', id]`, `['docs-page', id]` (Home → Docs Pages tab, `routes/Home/CombinedPages.tsx`) |
| `docs_pages_changed` (global stream, `shared_folder`); saving `shared_docs_paths` in Global Settings | `['docs-pages-shared']`, `['docs-page', sharedSourceId(folder)]` (shared docs folders in the same tab; a folder's pages use a negative id, `lib/docsPagesApi.ts`) |
| `charts_env` (global stream) | `['charts']` once the dbt Charts sidecar is ready or failed |
| `run_schedules_changed` (a failed outcome also shows a toast), `run_history_changed` | `['run-schedules', projectId]` (Runs → Schedule tab, Runs nav dot; `routes/Project/RunHistory/schedule/useSchedules.ts`); `run_schedules_changed` also `['run-schedule-history', projectId]` |
| `ai_proposal_updated`, `run_finished` with command `deps` | `['packages', projectId]` (Environment → Packages, `routes/Project/Packages/usePackages.ts`); a finished `deps` also `['packages-compat']` (home card badges, `components/PackagesCompatWarning.tsx`) and `['health-summary', projectId]` |
| none (staleTime 30 s; the options come from the manifest's compiled SQL, read when the Add unit test panel opens) | `['unit-test-focus', projectId, uniqueId]` (Wicky → Add unit test…, `Wicky/UnitTestOptions.tsx`) |

When adding a new event type that signals stale data, add an entry here.

## Adding a New SSE Event Type (Frontend Side)

When the backend adds a new event type that the frontend needs to handle:

1. Add the type string to the `PROJECT_EVENT_TYPES` array in `frontend/src/lib/sse.ts`
2. Handle it in the `useProjectEvents` callback of the relevant route component
3. Call `qc.invalidateQueries(...)` if it signals stale cached data

If the type is omitted from `sse.ts`, the `EventSource` will silently drop it.

## useCallback on SSE Handlers

SSE handler functions passed to the hooks must be stable references. If the handler is defined inline in a component, wrap it in `useCallback` with the correct dependency array — otherwise the hook's `useEffect` re-runs every render, causing reconnects.

```typescript
// WRONG — new function reference on every render
useProjectEvents(projectId, (event) => {
  if (event.type === 'graph_changed') qc.invalidateQueries(...);
});

// CORRECT — stable reference
useProjectEvents(projectId, useCallback((event) => {
  if (event.type === 'graph_changed') qc.invalidateQueries({ queryKey: ['graph', projectId] });
}, [projectId, qc]));
```

The hooks themselves use `handlerRef` internally (so the ref is always up to date), but the `useEffect` dep array only includes `projectId` — this is intentional.

## In-Page Tabs — Keep Them in the URL, and Sticky

Every project page shows its title with `PageHeader` (`routes/Project/components/PageHeader.tsx`): one 40px bar with the page icon + name, the page's top-level tabs on the same row (`tabs` prop, rendered by `PageTabs`), and page actions on the right. A page that already has a toolbar or panel header puts `PageTitle` at its left instead of adding a bar. Page names and icons come from `pageMeta.tsx` (shared with the nav rail). Never hand-roll a page title or page-level tab row. Docs and the project home page keep their own layouts.

Top-level tabs inside a page (Health, project home files, Docs browse/detail tabs) use `useUrlTab()` from `lib/useUrlTab.ts`, not `useState`, so switching tabs pushes a history entry the header back/forward arrows (`NavArrows`, `lib/navHistoryContext.tsx`) can step through. Tabs inside side/bottom panes stay local `useState` — they are deliberately excluded from navigation history. The same applies to in-page selections: the open file on Files (`?path=`), the selected DAG node (`?model=`) and the selected Docs node (`?node=`) live in the URL and push history entries.

### MANDATORY: every tab is sticky

Click a tab, leave the page, come back: you must still be on that tab. This applies to every tab on every page — top-level page tabs, sub-tabs inside them (Health → Test Gaps' Gaps/Ignored), and inner tabs kept in local state (Metrics Chart/Table/SQL, Run History detail tabs, Docs code/dependency tabs, Files code/compiled). Remembered per project for the browser session (sessionStorage).

- **URL tabs** — `useUrlTab(param, allowed, fallback)` is sticky by default (key `url-tab:<page path>:<param>`; the path includes the project). Restores are written back to the URL with `replace`, and several restores in one render are merged into one write, so a page tab and its sub-tab can both use it. Pass `null` as `rememberKey` only when the page restores its own view (Docs: `lib/docsLastView.ts`).
- **Local tabs** — never `useState` for a tab; use `useStickyTab(key, allowed, fallback)` from `lib/useUrlTab.ts` with a key that includes the project id (`metrics-results-tab:${projectId}`). A remembered tab the page doesn't offer right now (e.g. Failed Rows on a run without failures) falls back.
- **Tabs that belong to one item** (a file's Code/Compiled) remember the item with the tab, so a different item starts on its default (`files-view-tab` in `FileExplorer/panes/ViewPane.tsx`).
- Side/bottom pane tabs are already sticky (the panes live in `ProjectLayout`, which stays mounted across project pages).

Pure helpers (`pickTab`, `urlTabKey`, `createRestoreQueue`) are in `lib/stickyTab.ts`, unit-tested.

When updating search params on a page that has URL tabs, **merge** into the existing params (`setSearchParams((prev) => { const p = new URLSearchParams(prev); p.set(...); return p; })`) — passing a fresh object like `setSearchParams({ node })` wipes the tab params.

## DataTable — Always Use the Shared Component

**Never render a `<table>` directly.** All tabular data goes through `DataTable` from `frontend/src/components/DataTable.tsx`. This ensures consistent font, spacing, selection, copy, and keyboard navigation across the entire app.

```tsx
import { DataTable } from '../../../../components/DataTable';

// columns: ColumnDef[] — each entry is { key: string; align?: 'left' | 'right' }
// rows: unknown[][] — each inner array maps positionally to columns

<DataTable
  columns={data.columns.map((c) => ({ key: c }))}
  rows={data.rows}
/>
```

**Default props are correct for almost all cases — do not override them without a good reason:**

| Prop | Default | When to override |
|------|---------|-----------------|
| `fontSize` | `'xs'` | Never — all tables should be `xs` |
| `maxHeight` | none (scrolls with container) | Never — let the parent container control height |
| `className` | — | Only for one-off layout adjustments |

Rules:
- Never pass `fontSize="sm"`, `fontSize="2xs"`, or a custom `maxHeight` — the container provides scroll bounds
- The component already handles: sticky header, row numbers, cell selection, drag-select, copy (Ctrl/Cmd+C), keyboard navigation, select-all (Ctrl/Cmd+A)
- When adding a new panel or tab that shows tabular data, use `DataTable` — don't inline a `<table>` or reach for a third-party grid

**Exception — designed insight tables:** Pro insight views where each row is a thing to act on (Run History → Performance, Health → Test Gaps) use `RichTable` (`components/RichTable.tsx`) instead: component cells (node names with ⌘-click → Files, pills, charts from `components/charts/`), sortable columns, row selection by key, expandable rows and hover actions. Raw query results, data previews and other grids stay on `DataTable`.

## Component File Size

- Target: 200–400 lines per file
- Hard limit: 800 lines
- When a file exceeds ~400 lines, extract sub-components into the same directory (e.g., `components/ProfileCard.tsx` alongside `Environment.tsx`)
- Organize by feature, not by type — keep related components co-located

## Colors and the Light Theme

Style for dark first. Gray, brand and every accent hue (red, amber, purple, …) are CSS-variable backed (`tailwind.config.ts`, `styles.css`), and the light theme mirrors the shades used for tints: a dark-theme pill like `bg-purple-950/40 text-purple-300 border-purple-900/60` automatically becomes a light fill behind dark text. Shades 500–700 stay the same in both themes (solid fills under white text). So use the usual tinted-pill classes rather than `dark:`/light-specific variants, and only reach for a fixed `rgb(...)` when a color must look the same in both themes (e.g. the Pro button's gradient border).

## Tailwind Class Ordering

Order classes: layout → spacing → sizing → color → typography → state/interaction

```tsx
// layout first, then spacing, then color, then text
<div className="flex items-center gap-2 px-3 py-2 bg-zinc-800 text-sm text-zinc-300 hover:bg-zinc-700">
```

## Dialogs — Never window.alert / confirm / prompt

Use `alertDialog` / `alertError` / `confirmDialog` / `promptDialog` from `lib/dialogs.ts` (rendered by `components/DialogHost.tsx`). The desktop app's WKWebView doesn't implement the native ones: `confirm()` returns false without showing anything, so a confirm-gated action silently does nothing there.

```typescript
if (!await confirmDialog(`Delete '${key}'?`, { confirmLabel: 'Delete', danger: true })) return;
```

## Monaco Shortcuts — Never editor.addCommand

Bind editor shortcuts with `bindEditorKey(editor, monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, 'Save', run)` from `lib/editorKeys.ts`. Monaco's `addCommand()` registers on the shared keybinding service with no editor scope and is never removed: after that editor unmounts, its (stale) handler still fires in every other editor and swallows the key — this is what broke Cmd+S in Files after visiting Workspace. Check page-level Cmd+S with `isSaveShortcut(e)`.

## 204 No Content Responses

The `request<T>()` helper in `api.ts` guards against parsing empty bodies:

```typescript
if (res.status === 204 || res.headers.get('content-length') === '0') {
  return undefined as T;
}
```

DELETE endpoints return 204. Type them as `Promise<void>` and don't try to use the return value.
