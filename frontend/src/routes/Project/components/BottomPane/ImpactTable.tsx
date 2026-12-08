import { Database, GitCompare } from 'lucide-react';
import type { MouseEvent } from 'react';
import type { ImpactLevel, ImpactNode } from '../../lib/impact';
import { getModelCoverageStats, type CoverageMap } from '../../lib/testCoverage';
import { typeIconFor } from '../../lib/nodeTypeIcon';
import { resourceColor } from '../../lib/resourceTypeStyle';
import { OPEN_IN_FILES_HOVER_CLS, OPEN_IN_FILES_TITLE } from '../../lib/openInFiles';
import type { AffectedColumnsLabel } from '../../lib/columnImpact';
import type { BreakingBadge } from '../../lib/contractChecks';
import { isDiffable, type DiffBadge } from '../../lib/dataDiff';
import { FlagBadge } from '../impact/impactUi';
import { DiffBadgePill } from '../dataDiff/diffUi';
import { monitorChip, type MetricMonitorState } from '../../Metrics/monitors/monitorView';
import type { DashboardRef } from '../../lib/impactDashboards';
import { DashboardsChip } from './ImpactDashboards';

interface ImpactTableProps {
  /** Depth 0 (the selected nodes) first, then each downstream depth. */
  groups: ImpactLevel[];
  coverage: CoverageMap;
  onNodeClick: (e: MouseEvent, uniqueId: string) => void;
  /** Title of the depth-0 group ("Selected" or "Changed"). */
  seedLabel: string;
  /** Why each depth-0 node counts as changed, shown after its name. */
  reasons?: ReadonlyMap<string, string>;
  /** Column-level mode: affected columns per node, shown in an extra column. */
  affectedColumns?: ReadonlyMap<string, AffectedColumnsLabel>;
  /** Monitored metrics' latest status by metric name (Pro; empty otherwise). */
  monitorStatuses?: ReadonlyMap<string, MetricMonitorState>;
  /** Uncommitted / Branch modes: a metric row's "Compare numbers" (metric compare, Pro) */
  onCompareMetric?: (metric: string) => void;
  /** wickd dashboards showing each metric, by metric name: a chip on metric rows */
  dashboardsByMetric?: ReadonlyMap<string, readonly DashboardRef[]>;
  onOpenDashboard?: (slug: string) => void;
  /** Contract check results per changed model (Pro), shown as a `breaking` flag. */
  breaking?: ReadonlyMap<string, BreakingBadge>;
  /** Data diff (Pro): the latest diff's badge per model; set → a Data column is shown. */
  dataDiff?: ReadonlyMap<string, DiffBadge>;
  /** open a model's diff (a badge) or diff it (a diffable row without one) */
  onDataDiff?: (uniqueId: string, existing: boolean) => void;
}

const BREAKING_CLS: Record<BreakingBadge['severity'], string> = {
  error: 'bg-red-950/40 border-red-900/60 text-red-300',
  warning: 'bg-amber-950/40 border-amber-900/60 text-amber-300',
  info: 'bg-gray-800/60 border-gray-700 text-gray-400',
};

function BreakingFlag({ badge }: { badge: BreakingBadge }) {
  return (
    <span title={badge.title} className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-mono ${BREAKING_CLS[badge.severity]}`}>
      {badge.text}
    </span>
  );
}

const GRID_BASE = 'grid items-center gap-4 px-4';
// The node column flexes; every other column shares one width (min 9rem), growing together.
const GRID_COLS = 'grid-cols-[minmax(14rem,2fr)_repeat(6,minmax(9rem,1fr))]';
const GRID_COLS_WITH_AFFECTED = 'grid-cols-[minmax(14rem,2fr)_repeat(7,minmax(9rem,1fr))]';

const COLUMNS = ['Node', 'Type', 'Materialization', 'Status', 'Tests', 'Column coverage', 'Flags'];
const COLUMNS_WITH_AFFECTED = ['Node', 'Affected columns', ...COLUMNS.slice(1)];
const COLUMNS_WITH_DATA = ['Node', 'Data', ...COLUMNS.slice(1)];

/** Data column (Pro) tint: a dim, dark teal band so it stands out from the rest of the row. */
const DATA_COLUMN_CLS = 'self-stretch -mx-2 px-2 flex items-center min-w-0 bg-brand-950/40 border-x border-brand-900/30';

function DataCell({ uid, badge, diffable, onDataDiff }: {
  uid: string; badge?: DiffBadge; diffable: boolean; onDataDiff?: ImpactTableProps['onDataDiff'];
}) {
  if (badge) return <DiffBadgePill badge={badge} onClick={() => onDataDiff?.(uid, true)} className="justify-self-start" />;
  if (!diffable || !onDataDiff) return <Muted />;
  return (
    <button onClick={() => onDataDiff(uid, false)} title="Compare this model in dev with prod"
      className="justify-self-start flex items-center gap-1 px-1.5 py-0.5 rounded border border-gray-800 text-[10px] text-gray-500 hover:border-brand-600 hover:text-brand-300">
      <Database className="w-3 h-3" />Diff
    </button>
  );
}

const AFFECTED_TONE: Record<AffectedColumnsLabel['tone'], string> = {
  columns: 'font-mono text-brand-300',
  rows: 'text-amber-300',
  muted: 'text-gray-500',
};

const STATUS_STYLE: Record<string, { dot: string; text: string }> = {
  success: { dot: 'bg-emerald-400', text: 'text-emerald-400' },
  error: { dot: 'bg-red-400', text: 'text-red-400' },
  warn: { dot: 'bg-yellow-400', text: 'text-yellow-400' },
  running: { dot: 'bg-brand-400 animate-pulse', text: 'text-brand-400' },
  stale: { dot: 'bg-amber-400', text: 'text-amber-400' },
};
const IDLE_STATUS = { dot: 'bg-gray-600', text: 'text-gray-500' };

const COVERAGE_TYPES = new Set(['model', 'snapshot']);
/** Exposures aren't run, so their status is meaningless; their type already says "exposure". */
const isExposure = (item: ImpactNode) => item.node.resource_type === 'exposure';

function groupTitle(depth: number, seedLabel: string): { label: string; hint: string } {
  if (depth === 0) return { label: seedLabel, hint: '' };
  if (depth === 1) return { label: 'Depth 1', hint: 'direct children' };
  return { label: `Depth ${depth}`, hint: `${depth} hops downstream` };
}

function coverageColor(percent: number): { bar: string; text: string } {
  if (percent === 0) return { bar: 'bg-red-500', text: 'text-red-400' };
  if (percent < 67) return { bar: 'bg-amber-400', text: 'text-amber-300' };
  return { bar: 'bg-emerald-400', text: 'text-emerald-300' };
}

const Muted = ({ children = '—' }: { children?: string }) => <span className="text-gray-700">{children}</span>;

function StatusCell({ status }: { status: string }) {
  const style = STATUS_STYLE[status] ?? IDLE_STATUS;
  return (
    <span className="flex items-center gap-1.5">
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />
      <span className={style.text}>{status}</span>
    </span>
  );
}

function TestsCell({ item }: { item: ImpactNode }) {
  if (!COVERAGE_TYPES.has(item.node.resource_type) && item.dataTests === 0) return <Muted />;
  if (item.dataTests === 0 && item.unitTests === 0) return <span className="text-red-400/80">none</span>;
  return (
    <span className="tabular-nums text-gray-300" title={item.affectedTests !== undefined ? `${item.affectedTests} of ${item.dataTests} data tests check an affected column` : undefined}>
      {item.affectedTests !== undefined && <span className={item.affectedTests > 0 ? 'text-brand-300' : 'text-gray-500'}>{item.affectedTests} of </span>}
      {item.dataTests}
      {item.unitTests > 0 && <span className="text-gray-500"> + {item.unitTests} unit</span>}
    </span>
  );
}

function CoverageCell({ item, coverage }: { item: ImpactNode; coverage: CoverageMap }) {
  if (!COVERAGE_TYPES.has(item.node.resource_type)) return <Muted />;
  const stats = getModelCoverageStats(coverage, item.node);
  if (stats.totalColumns === 0) return <Muted>no columns</Muted>;
  const color = coverageColor(stats.percent);
  return (
    <span className="flex items-center gap-2" title={`${stats.testedColumns} of ${stats.totalColumns} documented columns have a test`}>
      <span className="w-12 h-1 rounded-full bg-gray-800 overflow-hidden">
        <span className={`block h-full ${color.bar}`} style={{ width: `${stats.percent}%` }} />
      </span>
      <span className={`tabular-nums ${color.text}`}>{stats.percent}%</span>
    </span>
  );
}

function ImpactRow({ item, coverage, onNodeClick, reason, grid, affected, monitor, onCompare, dashboards, onOpenDashboard, breaking, data }: {
  item: ImpactNode;
  coverage: CoverageMap;
  onNodeClick: ImpactTableProps['onNodeClick'];
  reason?: string;
  grid: string;
  /** Present in column-level mode (undefined label = not computed for this row). */
  affected?: AffectedColumnsLabel | null;
  /** a monitored metric's latest status (Pro) */
  monitor?: MetricMonitorState;
  /** metric rows in Uncommitted / Branch modes: open metric compare */
  onCompare?: () => void;
  /** metric rows: the dashboards showing it */
  dashboards?: readonly DashboardRef[];
  onOpenDashboard?: (slug: string) => void;
  breaking?: BreakingBadge;
  /** Data column (Pro, change modes) */
  data?: { badge?: DiffBadge; onDataDiff?: ImpactTableProps['onDataDiff'] };
}) {
  const { node } = item;
  const rowFlags = item.flags.filter((f) => f !== 'exposure');
  return (
    <div className={`${grid} group h-8 text-xs border-b border-gray-800/40 transition-colors hover:bg-gray-700/30`}>
      {/* indented so rows sit under their group header's label */}
      <span className="flex items-center gap-2 min-w-0 pl-3">
        <span className="w-3 text-center text-gray-600 shrink-0">{typeIconFor(node.resource_type)}</span>
        <button
          onClick={(e) => onNodeClick(e, node.unique_id)}
          title={OPEN_IN_FILES_TITLE}
          className={`font-mono text-gray-200 truncate text-left cursor-default mod:cursor-pointer ${OPEN_IN_FILES_HOVER_CLS}`}
        >
          {node.source_name ? `${node.source_name}.${node.name}` : node.name}
        </button>
        {reason && <span className="text-[11px] text-amber-300/70 truncate shrink-[2]" title={reason}>{reason}</span>}
        {onCompare && (
          <button onClick={onCompare} title="See what this change does to the metric's numbers (Pro)"
            className="flex items-center gap-1 shrink-0 px-1.5 py-0.5 text-[10px] rounded border border-gray-700 text-gray-400 hover:border-brand-600 hover:text-brand-300">
            <GitCompare className="w-3 h-3" />Compare numbers
          </button>
        )}
        {dashboards && dashboards.length > 0 && onOpenDashboard && (
          <DashboardsChip dashboards={dashboards} onOpen={onOpenDashboard} />
        )}
      </span>
      {data && (
        <span className={`${DATA_COLUMN_CLS} transition-colors group-hover:bg-brand-900/40`}>
          <DataCell uid={node.unique_id} badge={data.badge} diffable={isDiffable(node)} onDataDiff={data.onDataDiff} />
        </span>
      )}
      {affected !== undefined && (
        affected
          ? <span className={`truncate ${AFFECTED_TONE[affected.tone]}`} title={affected.title}>{affected.text}</span>
          : <Muted />
      )}
      <span className={`truncate ${resourceColor(node.resource_type)}`}>{node.resource_type}</span>
      <span className="text-gray-400 truncate">{node.materialized ?? <Muted />}</span>
      {isExposure(item) ? <Muted /> : <StatusCell status={node.status} />}
      <TestsCell item={item} />
      <CoverageCell item={item} coverage={coverage} />
      <span className="flex items-center gap-1 overflow-hidden">
        {breaking && <BreakingFlag badge={breaking} />}
        {rowFlags.length > 0 || monitor || breaking ? rowFlags.map((f) => <FlagBadge key={f} flag={f} />) : <Muted />}
        {monitor && <MonitorBadge monitor={monitor} />}
      </span>
    </div>
  );
}

function MonitorBadge({ monitor }: { monitor: MetricMonitorState }) {
  const chip = monitorChip(monitor);
  return (
    <span title={chip.title} className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-mono ${chip.pill}`}>
      {chip.text}
    </span>
  );
}

function GroupHeader({ depth, count, seedLabel }: { depth: number; count: number; seedLabel: string }) {
  const { label, hint } = groupTitle(depth, seedLabel);
  return (
    <div className="sticky top-7 z-[5] flex items-center gap-2 h-7 px-4 bg-surface-panel border-b border-gray-800 select-none">
      <span className={`w-0.5 h-3 rounded-full ${depth === 0 ? 'bg-brand-400' : 'bg-gray-600'}`} />
      <span className="text-[11px] font-medium text-gray-300">{label}</span>
      {hint && <span className="text-[11px] text-gray-600">{hint}</span>}
      <span className="px-1.5 rounded-full bg-gray-800 text-[10px] tabular-nums text-gray-400">{count}</span>
    </div>
  );
}

export function ImpactTable({ groups, coverage, onNodeClick, seedLabel, reasons, affectedColumns, monitorStatuses, onCompareMetric, dashboardsByMetric, onOpenDashboard, breaking, dataDiff, onDataDiff }: ImpactTableProps) {
  const wide = !!affectedColumns || !!dataDiff;
  const grid = `${GRID_BASE} ${wide ? GRID_COLS_WITH_AFFECTED : GRID_COLS}`;
  const columns = affectedColumns ? COLUMNS_WITH_AFFECTED : dataDiff ? COLUMNS_WITH_DATA : COLUMNS;
  return (
    <div className={wide ? 'min-w-[86rem]' : 'min-w-[76rem]'}>
      <div className={`${grid} sticky top-0 z-10 h-7 bg-surface-panel border-b border-gray-800 text-[10px] uppercase tracking-wider font-medium text-gray-500 select-none`}>
        {columns.map((c) => (
          c === 'Data' && dataDiff
            ? <span key={c} className={`${DATA_COLUMN_CLS} text-brand-300/80`}><span className="truncate">{c}</span></span>
            : <span key={c} className="truncate">{c}</span>
        ))}
      </div>
      {groups.map(({ depth, nodes }) => (
        <div key={depth}>
          <GroupHeader depth={depth} count={nodes.length} seedLabel={seedLabel} />
          {nodes.map((item) => (
            <ImpactRow
              key={item.node.unique_id}
              item={item}
              coverage={coverage}
              onNodeClick={onNodeClick}
              reason={depth === 0 ? reasons?.get(item.node.unique_id) : undefined}
              grid={grid}
              affected={affectedColumns ? affectedColumns.get(item.node.unique_id) ?? null : undefined}
              monitor={item.node.resource_type === 'metric' ? monitorStatuses?.get(item.node.name) : undefined}
              onCompare={item.node.resource_type === 'metric' && onCompareMetric ? () => onCompareMetric(item.node.name) : undefined}
              dashboards={item.node.resource_type === 'metric' ? dashboardsByMetric?.get(item.node.name) : undefined}
              onOpenDashboard={onOpenDashboard}
              breaking={depth === 0 ? breaking?.get(item.node.unique_id) : undefined}
              data={dataDiff ? { badge: dataDiff.get(item.node.unique_id), onDataDiff } : undefined}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
