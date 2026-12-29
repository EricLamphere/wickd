import type { AiProposalDto } from './aiApi';

const BASE = '/api';

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, text: string, body: unknown) {
    super(`${status} ${text}`);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export function isProFeatureRequiredError(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.status !== 403) return false;
  const body = err.body as { error?: string } | null;
  return body?.error === 'pro_feature_required';
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    let body: unknown = null;
    try {
      const parsed = JSON.parse(text);
      body = parsed?.detail ?? parsed;
    } catch {
      // not JSON — leave body null
    }
    throw new ApiError(res.status, text, body);
  }
  if (res.status === 204 || res.headers.get('content-length') === '0') {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export function get<T>(path: string): Promise<T> {
  return request<T>(path);
}

export function post<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function put<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: 'PUT',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function del<T>(path: string): Promise<T> {
  return request<T>(path, { method: 'DELETE' });
}

/** multipart POST (uploads); the browser sets the multipart Content-Type */
export function postForm<T>(path: string, form: FormData): Promise<T> {
  return request<T>(path, { method: 'POST', body: form, headers: {} });
}

export function patch<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: 'PATCH',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

// ---- typed helpers ----

export interface RunOpts {
  full_refresh?: boolean;
  threads?: number | null;
  debug?: boolean;
  empty?: boolean;
  vars?: Record<string, string> | null;
  /** slim builds (plan 18): pass --state (for state: selectors) */
  state?: boolean;
  /** --defer to the state manifest; omitted = the project's sticky "Defer to prod" choice */
  defer?: boolean;
  favor_state?: boolean;
}

export interface RunResponseDto {
  accepted: boolean;
  command: string;
  select: string | null;
}

export interface ProjectSummary {
  project_id: number;
  counts: {
    models: number; sources: number; seeds: number; tests: number;
    semantic_models: number; metrics: number; saved_queries: number; macros: number;
  } | null;
  latest_run: { status: string; finished_at: string | null } | null;
}

export interface NodeSearchHit {
  project_id: number;
  project_name: string;
  unique_id: string;
  name: string;
  resource_type: string;
  original_file_path: string | null;
  description: string;
  matched_column: string | null;
  /** manifest = documented; catalog / lineage = undocumented (plan 35). Null when the name matched. */
  matched_column_source?: ColumnSource | null;
  /** unit tests: the model it tests, which the hit opens (unit tests aren't DAG nodes) */
  parent_unique_id?: string | null;
}

export interface NodeSearchResult {
  hits: NodeSearchHit[];
  truncated: boolean;
  unindexed_project_ids: number[];
}

export interface Project {
  id: number;
  name: string;
  path: string;
  platform: string;
  profile: string | null;
  vscode_cmd: string | null;
  init_script_path: string;
  ignored: boolean;
  pinned: boolean;
  pin_order: number | null;
  last_opened_at: string | null;
  last_init_status: string;
  last_init_started_at: string | null;
  last_init_finished_at: string | null;
  last_init_failed_step: string | null;
  /** '' = use the global default (Settings), 'auto' or 'off' */
  metricflow_mode: '' | 'auto' | 'off';
  readme: string | null;
  dbt_project_yml: string | null;
  profiles_yml: string | null;
}

export interface ColumnInfo {
  name: string;
  description: string;
  data_type: string;
  /** constraint types declared on the column (not_null, unique, primary_key, …) */
  constraints?: string[];
  /** manifest = in the schema YAML; catalog = only in the warehouse (catalog.json);
   *  lineage = only in compiled SQL (Pro column lineage). Missing = manifest. */
  source?: ColumnSource;
}

export type ColumnSource = 'manifest' | 'catalog' | 'lineage';

export interface ModelNode {
  unique_id: string;
  name: string;
  resource_type: string;
  schema_: string | null;
  database: string | null;
  materialized: string | null;
  tags: string[];
  description: string;
  original_file_path: string | null;
  source_name: string | null;
  status: 'idle' | 'pending' | 'running' | 'success' | 'error' | 'stale' | 'warn';
  message: string | null;
  columns: ColumnInfo[];
  // test-only: used to locate the test in its YAML schema file
  test_metadata_name: string | null;
  column_name: string | null;
  attached_node: string | null;
  patch_path: string | null;
  /** semantic_model / metric / saved_query only */
  label?: string | null;
  semantic?: SemanticInfo | null;
  /** models: `contract: {enforced: true}`, model-level constraint types, versions, access */
  contract_enforced?: boolean;
  constraints?: string[];
  version?: string | null;
  latest_version?: string | null;
  access?: string | null;
  /** read by the DAG's dbt selector engine (plan 35) */
  fqn?: string[];
  package_name?: string | null;
  config?: Record<string, unknown>;
}

export interface SemanticEntity { name: string; type: string | null; expr: string | null; description: string }
export interface SemanticDimension {
  name: string; type: string | null; expr: string | null; time_granularity: string | null; description: string;
}
export interface SemanticMeasure { name: string; agg: string | null; expr: string | null; description: string }

/** `semantic` on a semantic_model / metric / saved_query node; fields depend on the type. */
export interface SemanticInfo {
  // semantic_model
  model?: string | null;
  relation_name?: string | null;
  agg_time_dimension?: string | null;
  primary_entity?: string | null;
  entities?: SemanticEntity[];
  dimensions?: SemanticDimension[];
  measures?: SemanticMeasure[];
  // metric
  type?: string | null;
  filter?: string | null;
  measure?: string | null;
  agg?: string | null;
  expr?: string | null;
  semantic_model?: string | null;
  numerator?: string | null;
  denominator?: string | null;
  input_metrics?: string[];
  window?: string | null;
  grain_to_date?: string | null;
  time_granularity?: string | null;
  // saved_query
  metrics?: string[];
  group_by?: string[];
  where?: string | null;
  exports?: string[];
}

export interface ProfileColumn {
  name: string;
  data_type: string;
  null_count: number | null;
  null_pct: number | null;
  distinct_count: number | null;
  min_value: string | null;
  max_value: string | null;
  profiled: boolean;
}

export interface ProfileResponse {
  unique_id: string;
  row_count: number;
  column_count: number;
  materialization: string | null;
  is_view: boolean;
  columns: ProfileColumn[];
  duration_ms: number;
  target: string | null;
}

export interface DebugCheck {
  key: string;
  label: string;
  status: 'ok' | 'fail' | 'warn' | 'info';
  detail: string;
}

export interface DebugResult {
  overall_ok: boolean;
  dbt_version: string | null;
  python_version: string | null;
  adapter_name: string | null;
  adapter_version: string | null;
  profiles_dir: string | null;
  profile_name: string | null;
  target_name: string | null;
  checks: DebugCheck[];
  raw_log: string;
  started_at: string;
  finished_at: string;
  /** DBT_TARGET the check ran with (null = profile default) */
  requested_target?: string | null;
}

export interface ColumnDrift {
  name: string;
  in_manifest: boolean;
  in_warehouse: boolean;
  manifest_type: string;
  warehouse_type: string;
  type_mismatch: boolean;
}

export interface ModelDriftResult {
  unique_id: string;
  name: string;
  materialized: string | null;
  error: string | null;
  columns: ColumnDrift[];
  has_drift: boolean;
  /** The relation doesn't exist in the warehouse (error is set too) — not drift */
  not_built: boolean;
  /** Project-relative schema YAML documenting the node, for "Open YAML" */
  yaml_path: string | null;
}

export interface DocumentResultDto {
  path: string;
  created_file: boolean;
  added_entry: boolean;
  added_columns: string[];
}

export interface DriftSnapshot {
  id: number;
  project_id: number;
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'done' | 'error';
  target: string | null;
  total_models: number;
  checked_models: number;
  results: ModelDriftResult[];
  error_message: string | null;
  /** Models the scan skipped (views, ephemeral, …), by materialization */
  skipped: Record<string, number>;
}

export type HealthCheckStatus = 'not_run' | 'running' | 'ok' | 'warn' | 'fail';

export interface CheckSummary {
  status: HealthCheckStatus;
  headline: string;
  /** Count shown on the tab badge */
  issues: number;
  finished_at: string | null;
  target: string | null;
  /** Why the last result may be out of date (target changed, models rebuilt, …) */
  stale_reasons: string[];
  /** false when the check can't run as things stand (semantic layer: MetricFlow off or incompatible) */
  runnable?: boolean;
}

export interface HealthSummary {
  connection: CheckSummary;
  drift: CheckSummary;
  freshness: CheckSummary;
  /** null when the project has no semantic models or metrics */
  semantic: CheckSummary | null;
  /** Metric monitors (Pro); null without monitors or without Pro */
  monitors?: CheckSummary | null;
  /** Packages vs the installed dbt-core (plan 23); null when the project has no packages */
  packages?: CheckSummary | null;
  current_target: string | null;
}

export interface SourceFreshnessResult {
  unique_id: string;
  source_name: string;
  table_name: string;
  status: 'pass' | 'warn' | 'error' | 'runtime error';
  max_loaded_at: string | null;
  snapshotted_at: string | null;
  age_seconds: number | null;
  warn_after_count: number | null;
  warn_after_period: string | null;
  error_after_count: number | null;
  error_after_period: string | null;
  error: string | null;
}

export interface FreshnessSnapshot {
  id: number;
  project_id: number;
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'done' | 'error';
  target: string | null;
  results: SourceFreshnessResult[];
  error_message: string | null;
}

export interface RunInvocationDto {
  id: number;
  command: string;
  selector: string | null;
  cli_command: string | null;
  profile: string | null;
  target: string | null;
  status: string;
  started_at: string | null;
  finished_at: string | null;
  duration_seconds: number | null;
  model_count: number;
  success_count: number;
  error_count: number;
  /** slim build settings the run used (plan 18) */
  state: RunStateRecord | null;
  /** the project's latest run, failed: dbt retry can resume it */
  retryable: boolean;
  /** who started it (plan 27) */
  trigger: RunTrigger;
  /** the schedule it belongs to (scheduled, or Run now from a schedule); null after the schedule is deleted */
  schedule_id: number | null;
  schedule_name: string | null;
}

export type RunTrigger = 'manual' | 'schedule' | 'rerun';

export interface RunStateRecord {
  kind: 'git' | 'path';
  ref: string | null;
  folder: string | null;
  sha: string | null;
  target: string | null;
  state: boolean;
  defer: boolean;
  favor_state: boolean;
}

export interface ModelTimingDto {
  unique_id: string;
  name: string;
  kind: string;
  status: string;
  execution_time: number | null;
  message: string | null;
  started_at: string | null;
  completed_at: string | null;
  thread_id: string | null;
  rows_affected: number | null;
  bytes_processed: number | null;
}

export interface RunInvocationDetailDto extends RunInvocationDto {
  nodes: ModelTimingDto[];
  threads: number | null;
  elapsed_time: number | null;
  /** False for runs recorded before timing capture. */
  has_timing: boolean;
}

export interface NodeDurationDto {
  median_s: number;
  last_s: number;
  runs: number;
}

export interface NodeDurationsDto {
  nodes: Record<string, NodeDurationDto>;
}

export interface CriticalPathStepDto {
  unique_id: string;
  name: string;
  resource_type: string | null;
  materialized: string | null;
  duration_s: number;
  share: number;
  wait_before_s: number;
  wait_kind: 'starvation' | 'overhead' | null;
}

export interface RegressionDto {
  unique_id: string;
  name: string;
  current: number;
  baseline_median: number;
  ratio: number;
  runs_considered: number;
}

export type RecommendationKind = 'make_incremental' | 'materialize_view' | 'raise_threads' | 'split_bottleneck';

export interface RecommendationDto {
  kind: RecommendationKind;
  unique_id: string | null;
  name: string | null;
  title: string;
  evidence: string[];
  confidence: string;
  estimated_saving_s: number | null;
  invocation_id: number | null;
}

export interface RunAnalysisDto {
  invocation_id: number;
  has_timing: boolean;
  reason: string | null;
  wall_time: number | null;
  ideal_time: number | null;
  potential_saving_s: number | null;
  threads: number;
  utilisation: number | null;
  critical_path: CriticalPathStepDto[];
  critical_path_waiting_s: number;
  starvation_s: number;
  regressions: RegressionDto[];
  recommendations: RecommendationDto[];
}

export interface SlowNodeDto {
  unique_id: string;
  name: string;
  resource_type: string;
  median_s: number;
  last_s: number;
  runs: number;
  recent: number[];
}

export interface ProjectPerformanceDto {
  runs_considered: number;
  runs_with_timing: number;
  slowest: SlowNodeDto[];
  regressions: RegressionDto[];
  recommendations: RecommendationDto[];
}

export interface RunHistoryPageDto {
  items: RunInvocationDto[];
  total: number;
  offset: number;
  limit: number;
}

export interface NodeTrendPoint {
  invocation_id: number;
  started_at: string | null;
  execution_time: number | null;
  status: string;
}

export interface DagExportRequest {
  directory: string;
  filename: string;
  format: 'html' | 'svg' | 'png' | 'csv' | 'log';
  content: string;
  encoding: 'utf8' | 'base64';
  overwrite?: boolean;
}

export interface ExportResult {
  path: string;
  bytes: number;
}

/** 400/409 from the export endpoint: which form field the problem is with. */
export function exportFieldError(err: unknown): { field: string; message: string } | null {
  if (!(err instanceof ApiError)) return null;
  const body = err.body as { field?: unknown; message?: unknown } | null;
  if (typeof body?.field !== 'string' || typeof body?.message !== 'string') return null;
  return { field: body.field, message: body.message };
}

export type TransformKind = 'identity' | 'rename' | 'cast' | 'derived';

export interface ColumnLineageEntry {
  node: string;
  column: string;
  /** How the column is derived from this upstream column (lineage_version 3+, projection refs only). */
  kind?: TransformKind | null;
}

export interface ColumnLineageDto {
  id: number;
  project_id: number;
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'done' | 'error';
  total_models: number;
  checked_models: number;
  results: Record<string, Record<string, ColumnLineageEntry[]>>;
  /** uid → upstream columns the model filters / joins / groups on (empty when lineage_version is 1). */
  row_dependencies: Record<string, ColumnLineageEntry[]>;
  /** 1 = projection lineage only; 2 = also row dependencies; 3 = also transform kinds; 4 = also join keys and grain. */
  lineage_version: number;
  error_message: string | null;
  /** The cached (latest finished) snapshot no longer matches the project's content: offer a refresh. */
  stale: boolean;
  stale_reason: string | null;
  /** A newer scan behind this cached snapshot: running, or error (refresh_error says why). */
  refresh_status: 'running' | 'error' | null;
  refresh_error: string | null;
}

/** The column lineage cache's state without its results (GET …/column-lineage/status). */
export interface ColumnLineageStatusDto {
  snapshot_id: number | null;
  /** the cached snapshot's status; null = never scanned */
  status: 'running' | 'done' | 'error' | null;
  lineage_version: number | null;
  total_models: number;
  stale: boolean;
  stale_reason: string | null;
  refresh_status: 'running' | 'error' | null;
  refresh_error: string | null;
  error_message: string | null;
}

export interface LicenseStatusDto {
  has_key: boolean;
  license_key: string | null;
  entitled: boolean;
  reason: string;
  status: string;
  checked_at: string | null;
  checkout_url: string | null;
  /** Polar customer portal — lost license keys, device seats, billing, cancelling. */
  portal_url: string | null;
  limit_activations: number | null;
}

export interface Edge {
  source: string;
  target: string;
}

/** dbt 1.8+ unit test — returned alongside the graph, never rendered as a DAG node. */
export interface UnitTestDto {
  unique_id: string;
  name: string;
  model: string | null;
  original_file_path: string | null;
  model_unique_id?: string | null;
  description?: string;
  /** given[].input, e.g. "ref('stg_orders')" */
  inputs?: string[];
  /** rows in expect: (null: csv / sql fixture) */
  expect_rows?: number | null;
  has_overrides?: boolean;
  status?: string;
  message?: string | null;
  /** parsed actual-vs-expected table when the last run failed */
  diff?: UnitTestDiffDto | null;
}

export type UnitTestDiffRowStatus = 'same' | 'changed' | 'added' | 'removed';

/** dbt's diff of a failed unit test: `added` rows are only in actual, `removed` only in expected. */
export interface UnitTestDiffDto {
  columns: string[];
  rows: { status: UnitTestDiffRowStatus; expected: (string | null)[] | null; actual: (string | null)[] | null }[];
  schema_changed: boolean;
  /** dbt left unchanged rows out of the table */
  elided?: boolean;
}

export interface GraphDto {
  nodes: ModelNode[];
  edges: Edge[];
  /** Present on responses from the API; absent on locally derived subgraphs. */
  unit_tests?: UnitTestDto[];
  /** dbt selector engine (plan 35): `package:this` and YAML selectors from selectors.yml */
  project_name?: string | null;
  selectors?: Record<string, { definition: unknown; description?: string }>;
  /** When the catalog.json that undocumented columns came from was generated; null without one. */
  catalog_generated_at?: string | null;
}

export interface InitStepDto {
  id: number | null;
  name: string;
  order: number;
  is_base: boolean;
  enabled: boolean;
  script_path: string | null;
  captured_vars: string[];
  last_status: string;
  last_started_at: string | null;
  last_finished_at: string | null;
  last_log: string;
  /** Status in the init run in progress; 'pending' = not reached yet; null outside a run. */
  run_state: 'pending' | 'running' | 'success' | 'error' | null;
}

export interface ScriptTestResultDto {
  ok: boolean;
  return_code: number;
  timed_out: boolean;
  duration_ms: number;
  log: string;
  captured: Record<string, string>;
  missing: string[];
}

export interface SqlDto {
  unique_id: string;
  path: string;
  content: string;
}

export interface MovedPathDto {
  src: string;
  dst: string;
  is_dir: boolean;
}

/** A file dropped in from the OS; `relativePath` keeps folders when a folder was dropped. */
export interface UploadEntry {
  file: File;
  relativePath: string;
}

export interface FileNode {
  name: string;
  path: string;
  is_dir: boolean;
  children: FileNode[] | null;
}

export interface FileContentDto {
  path: string;
  content: string;
  language: string;
}

export interface EnvVarDto {
  key: string;
  value: string;
}

export interface GlobalProfileVarDto {
  key: string;
  value: string;
}

/** Default env vars for every project; the active profile, then project vars, override them. */
export interface GlobalEnvVarDto {
  key: string;
  value: string;
}

export interface GlobalProfileDto {
  id: number;
  name: string;
  vars: GlobalProfileVarDto[];
}

export interface DbtTargetsDto {
  targets: string[];
  default_target: string | null;
}

export interface DbtTargetDto {
  target: string | null;
}

export interface DocsColumnDto {
  name: string;
  description: string;
  data_type: string;
  meta: Record<string, unknown>;
  tags: string[];
  constraints: unknown[];
  tests: string[];
}

export interface DocsArgumentDto {
  name: string;
  type: string | null;
  description: string;
}

export interface DocsNodeDto {
  unique_id: string;
  name: string;
  resource_type: string;
  schema: string | null;
  database: string | null;
  package_name: string | null;
  path: string | null;
  language: string | null;
  materialized: string | null;
  access: string | null;
  group: string | null;
  contract: boolean;
  relation_name: string | null;
  owner: string | null;
  catalog_type: string | null;
  tags: string[];
  description: string;
  meta: Record<string, unknown>;
  columns: DocsColumnDto[];
  node_level_tests: string[];
  raw_code: string;
  compiled_code: string;
  depends_on_nodes: string[];
  depends_on_macros: string[];
  refs: string[];
  sources: unknown[];
  child_models: string[];
  child_tests: string[];
  parents: string[];
  // test-specific
  attached_node: string | null;
  column_name: string | null;
  test_metadata: { name: string; kwargs: Record<string, unknown> } | null;
  // semantic_model / metric / saved_query only
  label?: string | null;
  semantic?: SemanticInfo | null;
}

export interface DocsMacroDto {
  unique_id: string;
  name: string;
  resource_type: 'macro';
  package_name: string | null;
  path: string | null;
  description: string;
  meta: Record<string, unknown>;
  arguments: DocsArgumentDto[];
  macro_sql: string;
  depends_on_macros: string[];
  child_models: string[];
  child_tests: string[];
  parents: string[];
  tags: string[];
}

/** A macro's file inside the project (packages included), for ⌘-click on macro calls in Files. */
export interface MacroLocationDto {
  unique_id: string;
  name: string;
  package_name: string;
  path: string;
}

export interface MacroIndexDto {
  root_package: string | null;
  macros: MacroLocationDto[];
}

export interface DocsDataDto {
  nodes: DocsNodeDto[];
  macros: DocsMacroDto[];
  project_name: string;
  adapter_type: string;
  project_description: string;
}

// ---- git interfaces ----

export interface GitBranchInfo {
  name: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  oid: string | null;
}

export interface GitFileChange {
  path: string;
  index_status: string;
  worktree_status: string;
  staged: boolean;
  is_untracked: boolean;
  is_conflict: boolean;
  renamed_from: string | null;
}

export interface GitStatusDto {
  repo_root: string;
  project_subpath: string;
  branch: GitBranchInfo;
  changes: GitFileChange[];
}

export interface GitDiffDto {
  path: string;
  staged: boolean;
  diff: string;
}

export interface GitFileAtHeadDto {
  path: string;
  content: string;
}

export interface GitBranchDto {
  name: string;
  current: boolean;
  remote: boolean;
  upstream: string | null;
}

export interface GitBranchesDto {
  branches: GitBranchDto[];
}

export type ImpactChangeScope = 'working' | 'branch';
export type FileChangeKind = 'added' | 'modified' | 'deleted' | 'renamed';

export interface ImpactChangedFileDto {
  path: string;
  change: FileChangeKind;
}

export interface ImpactChangeReasonDto {
  kind: 'file' | 'yaml' | 'macro';
  path: string;
  change: FileChangeKind;
  macro: string | null;
}

export interface ImpactChangedNodeDto {
  unique_id: string;
  reasons: ImpactChangeReasonDto[];
}

export interface ImpactChangesDto {
  scope: ImpactChangeScope;
  branch: string | null;
  base: string | null;
  merge_base: string | null;
  manifest_available: boolean;
  changed_files: number;
  nodes: ImpactChangedNodeDto[];
  unmapped: ImpactChangedFileDto[];
  project_wide: ImpactChangedFileDto[];
}

export interface GitCommitLogEntry {
  hash: string;
  short_hash: string;
  author: string;
  date: string;
  message: string;
}

export interface GitCommitLogDto {
  entries: GitCommitLogEntry[];
}

export interface GitAcceptedDto {
  accepted: boolean;
}

export interface SettingsDto {
  dbt_projects_path: string | null;
  log_level: string | null;
  global_requirements_path: string | null;
  theme: string | null;
  python_path: string | null;
  python_path_editable: boolean;
  /** Local AI (Pro): bundled model id, or an OpenAI-compatible endpoint used instead. */
  ai_model: string;
  ai_endpoint_url: string | null;
  ai_endpoint_model: string | null;
  /** dbt-core global setup installs when no global requirements file is set; null = latest. */
  dbt_core_version: string | null;
  /** Semantic layer: MetricFlow default for projects without their own setting. */
  metricflow_mode: 'auto' | 'off';
  /** Comma-separated docs folders outside any project, shown in combined docs' Pages tab. */
  shared_docs_paths: string | null;
  /** Desktop updater (plan 32): automatic update checks (default on). */
  update_check_enabled: boolean;
  /** The version the user chose to skip; null = none. */
  update_skipped_version: string | null;
  configured: boolean;
  setup_completed: boolean;
}

export interface SetupDto {
  dbt_projects_path: string;
  create_projects_dir?: boolean;
  /** Empty → auto-detect. */
  python_path: string;
  /** Empty → global setup installs the latest dbt-core. */
  global_requirements_path: string;
  create_requirements_file?: boolean;
  /** dbt-core to install, e.g. "1.10.13"; "" = latest. */
  dbt_core_version?: string;
  theme: 'system' | 'dark' | 'light';
  /** Replaces the global env vars; omit to leave them unchanged. */
  global_env_vars?: GlobalEnvVarDto[];
}

export interface DbtCoreStatusDto {
  installed: boolean;
  version: string | null;
  /** What global setup would install: the requirements file's dbt-core line, or dbt-core==<chosen version>. */
  expected: string | null;
  expected_source: 'requirements' | 'setting' | null;
  /** false = the installed version doesn't meet `expected`; null = nothing to compare. */
  matches: boolean | null;
}

export interface DbtCoreVersionsDto {
  /** Stable releases, newest first. */
  versions: string[];
  latest: string;
}

export interface RequirementsFileDto {
  exists: boolean;
  /** The line requiring dbt-core, e.g. "dbt-core>=1.8"; null if the file doesn't list it. */
  dbt_core_line: string | null;
}

export interface SetupFieldError {
  field: 'dbt_projects_path' | 'python_path' | 'global_requirements_path' | 'dbt_core_version' | 'global_env_vars';
  code: 'required' | 'invalid' | 'not_found';
  message: string;
}

/** The field-level error POST /setup/complete returns as a 400 `detail`, if that's what `err` is. */
export function setupFieldError(err: unknown): SetupFieldError | null {
  if (!(err instanceof ApiError) || err.status !== 400) return null;
  const body = err.body as Partial<SetupFieldError> | null;
  return body && typeof body.field === 'string' && typeof body.message === 'string'
    ? (body as SetupFieldError)
    : null;
}

export interface PythonInterpreterDto {
  path: string;
  version: string;
}

export interface SettingsUpdateDto {
  dbt_projects_path?: string;
  log_level?: string;
  global_requirements_path?: string;
  theme?: string;
  python_path?: string;
  ai_model?: string;
  ai_endpoint_url?: string;
  ai_endpoint_model?: string;
  /** "" clears it (latest). */
  dbt_core_version?: string;
  metricflow_mode?: 'auto' | 'off';
  /** "" clears it. */
  shared_docs_paths?: string;
  update_check_enabled?: boolean;
  /** X.Y.Z, or "" to clear. */
  update_skipped_version?: string;
}

export interface AppInfoDto {
  version: string;
  /** The packaged desktop app's backend (not `task start`). */
  desktop: boolean;
}

export interface NoticeComponentDto {
  /** native / python / npm / cargo */
  ecosystem: string;
  name: string;
  version: string;
  license: string;
  url: string;
  note: string;
  /** Ids into ThirdPartyNoticesDto.texts. */
  texts: string[];
}

/** GET /app/third-party — written at packaging time; `available` is false running from source. */
export interface ThirdPartyNoticesDto {
  available: boolean;
  generated_at: string | null;
  /** wickd's own LICENSE text. */
  project_license: string | null;
  components: NoticeComponentDto[];
  texts: Record<string, string>;
}

export interface AppActivityDto {
  /** null for app-wide work (global setup). */
  project: string | null;
  label: string;
}

/** What an update-and-restart would interrupt (GET /app/busy). */
export interface AppBusyDto {
  busy: boolean;
  activities: AppActivityDto[];
}

export const api = {
  projects: {
    list: () => get<Project[]>('/projects'),
    get: (id: number) => get<Project>(`/projects/${id}`),
    summaries: () => get<ProjectSummary[]>('/projects/summaries'),
    searchNodes: (q: string) => get<NodeSearchResult>(`/projects/search?q=${encodeURIComponent(q)}`),
    /** The same search within one project (project home page). */
    searchProject: (projectId: number, q: string) =>
      get<NodeSearchResult>(`/projects/${projectId}/search?q=${encodeURIComponent(q)}`),
    rescan: () => post<Project[]>('/projects/rescan'),
    listApplications: () => get<string[]>('/projects/applications'),
    openInApp: (appName: string, path: string) =>
      post<{ ok: boolean }>('/projects/open-in-app', { app_name: appName, path }),
    updateSettings: (projectId: number, body: { init_script_path?: string; metricflow_mode?: '' | 'auto' | 'off' }) =>
      patch<Project>(`/projects/${projectId}/settings`, body),
    ensureProfilesYml: (projectId: number) =>
      post<{ created: boolean }>(`/projects/${projectId}/ensure-profiles-yml`),
    ignore: (id: number, ignored: boolean) =>
      patch<Project>(`/projects/${id}/ignore`, { ignored }),
    pin: (id: number, pinned: boolean) =>
      patch<Project>(`/projects/${id}/pin`, { pinned }),
    reorderPins: (projectIds: number[]) =>
      put<void>('/projects/pin-order', { project_ids: projectIds }),
    debug: (id: number) => post<DebugResult>(`/projects/${id}/debug`),
    debugLast: (id: number) => get<DebugResult | null>(`/projects/${id}/debug/last`),
  },
  exports: {
    defaultDir: () => get<{ path: string }>('/exports/default-dir'),
    dag: (projectId: number, body: DagExportRequest) =>
      post<ExportResult>(`/projects/${projectId}/exports/dag`, body),
    dashboard: (projectId: number, body: DagExportRequest) =>
      post<ExportResult>(`/projects/${projectId}/exports/dashboard`, body),
    /** a metric chart as PNG, or its rows (or any DataTable's) as CSV */
    chart: (projectId: number, body: DagExportRequest) =>
      post<ExportResult>(`/projects/${projectId}/exports/chart`, body),
    /** a Runs page invocation log as plain text */
    log: (projectId: number, body: DagExportRequest) =>
      post<ExportResult>(`/projects/${projectId}/exports/log`, body),
    reveal: (path: string) => post<void>('/exports/reveal', { path }),
  },
  filesystem: {
    browse: (path = '') =>
      get<FileNode[]>(`/filesystem/browse${path ? `?path=${encodeURIComponent(path)}` : ''}`),
  },
  models: {
    graph: (projectId: number) => get<GraphDto>(`/projects/${projectId}/models`),
    /** Where each macro is defined in the project (dbt's own and adapter macros left out). */
    macros: (projectId: number) => get<MacroIndexDto>(`/projects/${projectId}/macros`),
    /** `dbt ls` for DAG selectors only dbt can evaluate (state:, result:, source_status:); plan 35. */
    dbtSelect: (projectId: number, args: string[]) =>
      post<{ unique_ids: string[]; elapsed_ms: number }>(`/projects/${projectId}/dag/dbt-select`, { args }),
    columnLineage: (projectId: number) =>
      get<ColumnLineageDto | null>(`/projects/${projectId}/column-lineage`),
    columnLineageStatus: (projectId: number) =>
      get<ColumnLineageStatusDto>(`/projects/${projectId}/column-lineage/status`),
    startColumnLineage: (projectId: number) =>
      post<ColumnLineageDto>(`/projects/${projectId}/column-lineage/start`),
    sql: (projectId: number, uniqueId: string) =>
      get<SqlDto>(`/projects/${projectId}/models/${encodeURIComponent(uniqueId)}/sql`),
    saveSql: (projectId: number, uniqueId: string, content: string) =>
      put<SqlDto>(`/projects/${projectId}/models/${encodeURIComponent(uniqueId)}/sql`, { content }),
    create: (projectId: number, name: string, sql: string) =>
      post<{ name: string; path: string }>(`/projects/${projectId}/models`, { name, sql }),
    delete: (projectId: number, uniqueId: string) =>
      request<void>(`/projects/${projectId}/models/${encodeURIComponent(uniqueId)}`, { method: 'DELETE' }),
    compile: (projectId: number) =>
      post<{ status: string }>(`/projects/${projectId}/compile`),
    getCompiled: (projectId: number, uniqueId: string, force = false) =>
      get<{ compiled_sql: string }>(`/projects/${projectId}/models/${encodeURIComponent(uniqueId)}/compiled${force ? '?force=true' : ''}`),
    show: (projectId: number, uniqueId: string, limit = 1000) =>
      post<{ columns: string[]; rows: unknown[][] }>(`/projects/${projectId}/models/${encodeURIComponent(uniqueId)}/show`, { limit }),
    profile: (projectId: number, uniqueId: string) =>
      post<ProfileResponse>(`/projects/${projectId}/models/${encodeURIComponent(uniqueId)}/profile`),
    patchDescription: (projectId: number, uniqueId: string, description: string) =>
      patch<{ ok: boolean }>(`/projects/${projectId}/models/${encodeURIComponent(uniqueId)}/description`, { description }),
    /** Stub `- name:` docs entries as a proposal (kind `document_stub`) to review before anything is written;
     *  omit `columns` to use the node's warehouse columns. */
    proposeDocument: (projectId: number, uniqueId: string, columns?: string[]) =>
      post<AiProposalDto>(`/projects/${projectId}/models/${encodeURIComponent(uniqueId)}/document/propose`, { columns: columns ?? null }),
  },
  runs: {
    run: (projectId: number, model: string, mode: string, opts?: RunOpts, select?: string) =>
      post(`/projects/${projectId}/run`, { model: model || null, mode, select: select ?? null, ...opts }),
    build: (projectId: number, model: string, mode: string, opts?: RunOpts, select?: string) =>
      post(`/projects/${projectId}/build`, { model: model || null, mode, select: select ?? null, ...opts }),
    test: (projectId: number, model: string, mode: string, opts?: RunOpts, select?: string) =>
      post(`/projects/${projectId}/test`, { model: model || null, mode, select: select ?? null, ...opts }),
    seed: (projectId: number, model: string, mode: string, opts?: RunOpts, select?: string) =>
      post(`/projects/${projectId}/seed`, { model: model || null, mode, select: select ?? null, ...opts }),
    custom: (projectId: number, command: string) =>
      post<RunResponseDto>(`/projects/${projectId}/command`, { command }),
  },
  runHistory: {
    list: (projectId: number, params: { limit?: number; offset?: number; command?: string; status?: string; q?: string; trigger?: RunTrigger } = {}) => {
      const p = new URLSearchParams();
      if (params.limit !== undefined) p.set('limit', String(params.limit));
      if (params.offset !== undefined) p.set('offset', String(params.offset));
      if (params.command) p.set('command', params.command);
      if (params.status) p.set('status', params.status);
      if (params.q) p.set('q', params.q);
      if (params.trigger) p.set('trigger', params.trigger);
      return get<RunHistoryPageDto>(`/projects/${projectId}/run-history?${p}`);
    },
    detail: (projectId: number, invocationId: number) =>
      get<RunInvocationDetailDto>(`/projects/${projectId}/run-history/${invocationId}`),
    log: (projectId: number, invocationId: number) =>
      get<{ lines: string[] }>(`/projects/${projectId}/run-history/${invocationId}/log`),
    nodeTrend: (projectId: number, uniqueId: string) =>
      get<NodeTrendPoint[]>(`/projects/${projectId}/node-trend/${encodeURIComponent(uniqueId)}`),
    analysis: (projectId: number, invocationId: number) =>
      get<RunAnalysisDto>(`/projects/${projectId}/run-history/${invocationId}/analysis`),
    cancel: (projectId: number) =>
      post<{ cancelled: boolean }>(`/projects/${projectId}/runs/cancel`, {}),
    rerun: (projectId: number, invocationId: number) =>
      post(`/projects/${projectId}/run-history/${invocationId}/rerun`, {}),
  },
  performance: {
    project: (projectId: number, params: { command?: string; limit?: number } = {}) => {
      const p = new URLSearchParams();
      if (params.command) p.set('command', params.command);
      if (params.limit !== undefined) p.set('limit', String(params.limit));
      return get<ProjectPerformanceDto>(`/projects/${projectId}/performance?${p}`);
    },
    nodeDurations: (projectId: number, command?: string) =>
      get<NodeDurationsDto>(`/projects/${projectId}/node-durations${command ? `?command=${encodeURIComponent(command)}` : ''}`),
  },
  files: {
    list: (projectId: number, path = '') =>
      get<FileNode[]>(`/projects/${projectId}/files${path ? `?path=${encodeURIComponent(path)}` : ''}`),
    getContent: (projectId: number, path: string) =>
      get<FileContentDto>(`/projects/${projectId}/files/content?path=${encodeURIComponent(path)}`),
    putContent: (projectId: number, path: string, content: string) =>
      request<FileContentDto>(`/projects/${projectId}/files/content?path=${encodeURIComponent(path)}`, {
        method: 'PUT',
        body: JSON.stringify({ content }),
      }),
    rename: (projectId: number, path: string, newName: string) =>
      request<FileNode>(`/projects/${projectId}/files/rename?path=${encodeURIComponent(path)}`, {
        method: 'POST',
        body: JSON.stringify({ new_name: newName }),
      }),
    delete: (projectId: number, path: string) =>
      request<void>(`/projects/${projectId}/files?path=${encodeURIComponent(path)}`, { method: 'DELETE' }),
    move: (projectId: number, paths: string[], destDir: string) =>
      post<MovedPathDto[]>(`/projects/${projectId}/files/move`, { paths, dest_dir: destDir }),
    copy: (projectId: number, paths: string[], destDir: string) =>
      post<MovedPathDto[]>(`/projects/${projectId}/files/copy`, { paths, dest_dir: destDir }),
    upload: (projectId: number, entries: UploadEntry[], destDir: string, overwrite = false) => {
      const form = new FormData();
      form.append('dest_dir', destDir);
      form.append('overwrite', String(overwrite));
      for (const e of entries) form.append('files', e.file, e.relativePath);
      // No JSON Content-Type: the browser sets the multipart boundary
      return request<FileNode[]>(`/projects/${projectId}/files/upload`, { method: 'POST', body: form, headers: {} });
    },
    reveal: (projectId: number, path: string) =>
      post<void>(`/projects/${projectId}/files/reveal`, { path }),
    newFile: (projectId: number, name: string, dirPath: string, isDir = false) =>
      request<FileNode>(`/projects/${projectId}/files/new`, {
        method: 'POST',
        body: JSON.stringify({ name, dir_path: dirPath, is_dir: isDir }),
      }),
  },
  workspace: {
    run: (projectId: number, body: { sql: string; limit?: number }) =>
      post<{ columns: string[]; rows: unknown[][] }>(`/projects/${projectId}/workspace/run`, body),
    compile: (projectId: number, body: { sql: string }) =>
      post<{ compiled_sql: string }>(`/projects/${projectId}/workspace/compile`, body),
    getPath: (projectId: number) =>
      get<{ path: string; relative_path: string }>(`/projects/${projectId}/workspace/path`),
  },
  init: {
    steps: (projectId: number) => get<InitStepDto[]>(`/projects/${projectId}/init/steps`),
    open: (projectId: number) => post(`/projects/${projectId}/open`),
    createStep: (projectId: number, name: string, content: string) =>
      post(`/projects/${projectId}/init/steps`, { name, content }),
    /** Remove a custom step; its script is kept unless deleteScript (linked external scripts are never deleted). */
    deleteStep: (projectId: number, name: string, deleteScript = false) =>
      del<{ ok: boolean; script_deleted: boolean }>(
        `/projects/${projectId}/init/steps/${encodeURIComponent(name)}${deleteScript ? '?delete_script=true' : ''}`,
      ),
    toggleStep: (projectId: number, name: string, enabled: boolean) =>
      request<InitStepDto>(`/projects/${projectId}/init/steps/${encodeURIComponent(name)}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    getScriptContent: (projectId: number, name: string) =>
      get<{ content: string }>(`/projects/${projectId}/init/steps/${encodeURIComponent(name)}/content`)
        .then((r) => r.content),
    putScriptContent: (projectId: number, name: string, content: string) =>
      put<{ ok: string }>(`/projects/${projectId}/init/steps/${encodeURIComponent(name)}/content`, { content }),
    reorder: (projectId: number, ordered_names: string[]) =>
      post(`/projects/${projectId}/init/reorder`, { ordered_names }),
    linkStep: (projectId: number, path: string) =>
      post<InitStepDto>(`/projects/${projectId}/init/steps/link`, { path }),
    runStep: (projectId: number, stepName: string) =>
      post<void>(`/projects/${projectId}/init/run-step`, { step_name: stepName }),
    testScript: (projectId: number, body: { content: string; captured_vars: string[]; step_name: string | null }) =>
      post<ScriptTestResultDto>(`/projects/${projectId}/init/test-script`, body),
    setCapturedVars: (projectId: number, name: string, captured_vars: string[]) =>
      put<InitStepDto>(`/projects/${projectId}/init/steps/${encodeURIComponent(name)}/captured-vars`, { captured_vars }),
    getEnvVars: (projectId: number) =>
      get<EnvVarDto[]>(`/projects/${projectId}/init/env`),
    setEnvVar: (projectId: number, key: string, value: string) =>
      request<EnvVarDto>(`/projects/${projectId}/init/env/${encodeURIComponent(key)}`, {
        method: 'PUT',
        body: JSON.stringify({ key, value }),
      }),
    deleteEnvVar: (projectId: number, key: string) =>
      request<void>(`/projects/${projectId}/init/env/${encodeURIComponent(key)}`, { method: 'DELETE' }),
    startSession: (platform: string, cwd?: string, skipInstall?: boolean) =>
      post<{ session_id: string }>('/projects/init-session/start', { platform, cwd: cwd ?? null, skip_install: skipInstall ?? false }),
    sendInput: (sessionId: string, data: string) =>
      post(`/projects/init-session/${sessionId}/input`, { data }),
    stopSession: (sessionId: string) =>
      post(`/projects/init-session/${sessionId}/stop`),
    checkPackage: (pkg: string) =>
      get<{ package: string; installed_version: string | null }>(`/init/package-info?package=${encodeURIComponent(pkg)}`),
    dbtCoreStatus: () => get<DbtCoreStatusDto>('/init/dbt-core-status'),
    appendRequirement: (line: string) =>
      post<{ ok: boolean }>('/init/append-requirement', { line }),
    runGlobalSetup: () =>
      post<{ ok: boolean }>('/init/global-setup'),
    cancelGlobalSetup: () =>
      post<{ ok: boolean }>('/init/global-setup/cancel'),
    globalSetupStatus: () =>
      get<{ running: boolean; return_code: number | null }>('/init/global-setup/status'),
  },
  profiles: {
    dbtTargets: (projectId: number) =>
      get<DbtTargetsDto>(`/projects/${projectId}/dbt-targets`),
    getDbtTarget: (projectId: number) =>
      get<DbtTargetDto>(`/projects/${projectId}/dbt-target`),
    setDbtTarget: (projectId: number, target: string) =>
      put<DbtTargetDto>(`/projects/${projectId}/dbt-target`, { target }),
  },
  docs: {
    status: (projectId: number) =>
      get<{ generated_at: string | null }>(`/projects/${projectId}/docs/status`),
    generate: (projectId: number) =>
      post<{ status: string }>(`/projects/${projectId}/docs/generate`),
    data: (projectId: number) =>
      get<DocsDataDto>(`/projects/${projectId}/docs/data`),
  },
  terminal: {
    start: (cwd: string, cols: number, rows: number) =>
      post<{ session_id: string }>('/terminal/start', { cwd, cols, rows }),
    input: (sessionId: string, data: string) =>
      post<{ ok: boolean }>(`/terminal/${sessionId}/input`, { data }),
    resize: (sessionId: string, cols: number, rows: number) =>
      post<{ ok: boolean }>(`/terminal/${sessionId}/resize`, { cols, rows }),
    stop: (sessionId: string) =>
      post<{ ok: boolean }>(`/terminal/${sessionId}/stop`),
  },
  globalEnv: {
    list: () => get<GlobalEnvVarDto[]>('/global-env'),
    set: (key: string, value: string) =>
      put<GlobalEnvVarDto>(`/global-env/${encodeURIComponent(key)}`, { value }),
    delete: (key: string) => del<void>(`/global-env/${encodeURIComponent(key)}`),
  },
  globalProfiles: {
    list: () => get<GlobalProfileDto[]>('/global-profiles'),
    create: (name: string) => post<GlobalProfileDto>('/global-profiles', { name }),
    delete: (id: number) => request<void>(`/global-profiles/${id}`, { method: 'DELETE' }),
    setVar: (id: number, key: string, value: string) =>
      put<GlobalProfileVarDto>(`/global-profiles/${id}/vars/${encodeURIComponent(key)}`, { value }),
    deleteVar: (id: number, key: string) =>
      request<void>(`/global-profiles/${id}/vars/${encodeURIComponent(key)}`, { method: 'DELETE' }),
    getActiveForProject: (projectId: number) =>
      get<{ profile_id: number | null }>(`/projects/${projectId}/active-global-profile`),
    setActiveForProject: (projectId: number, profileId: number) =>
      put<{ profile_id: number }>(`/projects/${projectId}/active-global-profile`, { profile_id: profileId }),
    clearActiveForProject: (projectId: number) =>
      del<void>(`/projects/${projectId}/active-global-profile`),
  },
  git: {
    status: (projectId: number) =>
      get<GitStatusDto>(`/projects/${projectId}/git/status`),
    diff: (projectId: number, path: string, staged = false) =>
      get<GitDiffDto>(`/projects/${projectId}/git/diff?path=${encodeURIComponent(path)}&staged=${staged}`),
    fileAtHead: (projectId: number, path: string) =>
      get<GitFileAtHeadDto>(`/projects/${projectId}/git/file-at-head?path=${encodeURIComponent(path)}`),
    fileWorking: (projectId: number, path: string) =>
      get<GitFileAtHeadDto>(`/projects/${projectId}/git/file-working?path=${encodeURIComponent(path)}`),
    stage: (projectId: number, paths: string[]) =>
      post<GitAcceptedDto>(`/projects/${projectId}/git/stage`, { paths }),
    unstage: (projectId: number, paths: string[]) =>
      post<GitAcceptedDto>(`/projects/${projectId}/git/unstage`, { paths }),
    discard: (projectId: number, paths: string[]) =>
      post<GitAcceptedDto>(`/projects/${projectId}/git/discard`, { paths }),
    deleteNew: (projectId: number, paths: string[]) =>
      post<GitAcceptedDto>(`/projects/${projectId}/git/delete-new`, { paths }),
    commit: (projectId: number, message: string, amend = false) =>
      post<GitAcceptedDto>(`/projects/${projectId}/git/commit`, { message, amend }),
    branches: (projectId: number) =>
      get<GitBranchesDto>(`/projects/${projectId}/git/branches`),
    createBranch: (projectId: number, name: string, fromRef?: string) =>
      post<GitAcceptedDto>(`/projects/${projectId}/git/branches`, { name, from_ref: fromRef ?? null }),
    checkout: (projectId: number, name: string) =>
      post<GitAcceptedDto>(`/projects/${projectId}/git/checkout`, { name }),
    log: (projectId: number, path?: string, limit = 50) =>
      get<GitCommitLogDto>(
        `/projects/${projectId}/git/log?limit=${limit}${path ? `&path=${encodeURIComponent(path)}` : ''}`
      ),
  },
  impact: {
    /** Changed files (uncommitted, or branch vs `base`) mapped to manifest nodes. */
    changes: (projectId: number, scope: ImpactChangeScope, base?: string) => {
      const p = new URLSearchParams({ scope });
      if (base) p.set('base', base);
      return get<ImpactChangesDto>(`/projects/${projectId}/impact/changes?${p}`);
    },
  },
  settings: {
    get: () => get<SettingsDto>('/settings'),
    update: (body: SettingsUpdateDto) => put<SettingsDto>('/settings', body),
    pythonInterpreters: () => get<PythonInterpreterDto[]>('/settings/python-interpreters'),
  },
  app: {
    info: () => get<AppInfoDto>('/app/info'),
    busy: () => get<AppBusyDto>('/app/busy'),
    thirdParty: () => get<ThirdPartyNoticesDto>('/app/third-party'),
    /** Stops the scheduler and file watcher before the desktop shell relaunches. */
    shutdownPrep: () => post<void>('/app/shutdown-prep'),
  },
  setup: {
    complete: (body: SetupDto) => post<SettingsDto>('/setup/complete', body),
    dbtCoreVersions: () => get<DbtCoreVersionsDto>('/setup/dbt-core-versions'),
    requirementsFile: (path: string) =>
      get<RequirementsFileDto>(`/setup/requirements-file?path=${encodeURIComponent(path)}`),
  },
  drift: {
    start: (projectId: number, select?: string[]) =>
      post<DriftSnapshot>(`/projects/${projectId}/drift`, { select: select ?? null }),
    latest: (projectId: number) =>
      get<DriftSnapshot | null>(`/projects/${projectId}/drift`),
    get: (projectId: number, snapshotId: number) =>
      get<DriftSnapshot>(`/projects/${projectId}/drift/${snapshotId}`),
    /** Re-probe one model and update its row in the snapshot */
    recheck: (projectId: number, snapshotId: number, uniqueId: string) =>
      post<DriftSnapshot>(`/projects/${projectId}/drift/${snapshotId}/recheck`, { unique_id: uniqueId }),
  },
  health: {
    summary: (projectId: number) => get<HealthSummary>(`/projects/${projectId}/health/summary`),
  },
  freshness: {
    start: (projectId: number) =>
      post<FreshnessSnapshot>(`/projects/${projectId}/freshness`),
    latest: (projectId: number) =>
      get<FreshnessSnapshot | null>(`/projects/${projectId}/freshness`),
  },
  requirementsFile: {
    get: () => get<{ content: string }>('/settings/requirements-file'),
    put: (content: string) => put<{ content: string }>('/settings/requirements-file', { content }),
  },
  logs: {
    projectLogs: (projectId: number, tail = 500) =>
      get<{ lines: string[] }>(`/projects/${projectId}/logs/project?tail=${tail}`),
    clearProjectLogs: (projectId: number) =>
      del<{ ok: boolean }>(`/projects/${projectId}/logs/project`),
    apiLogs: (projectId: number, tail = 500) =>
      get<{ lines: string[] }>(`/projects/${projectId}/logs/api?tail=${tail}`),
    clearApiLogs: (projectId: number) =>
      del<{ ok: boolean }>(`/projects/${projectId}/logs/api`),
  },
  license: {
    get: () => get<LicenseStatusDto>('/license'),
    set: (licenseKey: string | null) =>
      put<LicenseStatusDto>('/license', { license_key: licenseKey }),
    recheck: () => post<LicenseStatusDto>('/license/recheck'),
  },
};
