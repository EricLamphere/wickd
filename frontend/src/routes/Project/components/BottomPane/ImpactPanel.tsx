import { useEffect, useMemo } from 'react';
import { ListTree } from 'lucide-react';
import type { GraphDto } from '../../../../lib/api';
import { buildExactSelector, buildImpactSelector, computeImpact } from '../../lib/impact';
import { changeErrorMessage, reasonsByNode, seedIdsFrom, type ImpactMode } from '../../lib/impactChanges';
import { picksFromColumnKeys } from '../../lib/columnImpact';
import { useImpactChanges } from '../../lib/useImpactChanges';
import { buildCoverageMap } from '../../lib/testCoverage';
import { useOpenInFiles } from '../../lib/openInFiles';
import { ImpactColumnBar } from './ImpactColumnBar';
import { ImpactNotices } from './ImpactNotices';
import { ImpactTable } from './ImpactTable';
import { useMonitorStatuses } from '../../Metrics/monitors/useMonitors';
import { useDashboardList } from '../../Metrics/dashboards/useDashboards';
import { dashboardsByMetric, dashboardUrl } from '../../lib/impactDashboards';
import { ImpactToolbar } from './ImpactToolbar';
import { useColumnLevelImpact } from './useColumnLevelImpact';
import { useNavigate } from 'react-router-dom';
import { compareUrl } from '../../Metrics/lib/compareView';
import { useContractCheck } from '../../lib/useContractCheck';
import { breakingBadges, checkMatchesBase } from '../../lib/contractChecks';
import { ContractsSection } from './ContractsSection';
import { DataDiffSection } from './DataDiffSection';
import { DataDiffDrawer } from './DataDiffDrawer';
import { useImpactDataDiff } from './useImpactDataDiff';
import { useSlimSettings } from '../slim/useSlimSettings';
import { useBuildNudge } from '../../lib/buildNudge';

interface ImpactPanelProps {
  projectId: number;
  graph: GraphDto | null;
  selectedNodeId: string | null;
  /** The DAG multi-selection; when set it takes precedence over selectedNodeId. */
  selectedNodeIds: readonly string[];
  /** DAG column selection (`<uid>::<column>`); in Selection mode it starts column-level impact. */
  selectedColumns: readonly string[];
  mode: ImpactMode;
  onModeChange: (mode: ImpactMode) => void;
  /** Branch mode base ref; null = server default (origin/HEAD, main, master). */
  base: string | null;
  onBaseChange: (base: string | null) => void;
  /** Column-level impact (Pro) in Selection mode. */
  columnLevel: boolean;
  onColumnLevelChange: (on: boolean) => void;
  /** Contract checks (Pro) in Uncommitted / Branch modes. */
  contracts: boolean;
  onContractsChange: (on: boolean) => void;
  /** Data diff (Pro) in Uncommitted / Branch modes. */
  dataDiff: boolean;
  onDataDiffChange: (on: boolean) => void;
  /** A model whose data diff another page asked to open in the drawer. */
  openDiff: string | null;
  onOpenDiffConsumed: () => void;
}

function EmptyState({ message, tone = 'muted' }: { message: string; tone?: 'muted' | 'error' }) {
  return (
    <div className={`flex-1 flex items-center justify-center px-4 text-xs text-center select-none ${tone === 'error' ? 'text-red-400' : 'text-gray-600'}`}>
      {message}
    </div>
  );
}

function selectionSeedIds(selectedNodeIds: readonly string[], selectedNodeId: string | null): readonly string[] {
  if (selectedNodeIds.length > 0) return selectedNodeIds;
  return selectedNodeId ? [selectedNodeId] : [];
}

export function ImpactPanel(props: ImpactPanelProps) {
  const { projectId, graph, selectedNodeId, selectedNodeIds, selectedColumns, mode, base } = props;
  const dagPicks = useMemo(
    () => (mode === 'selection' ? picksFromColumnKeys(selectedColumns) : new Map<string, string[]>()),
    [mode, selectedColumns],
  );
  const { handleClick: openInFilesClick } = useOpenInFiles(projectId);
  const navigate = useNavigate();
  const monitorStatuses = useMonitorStatuses(projectId);
  const dashboardList = useDashboardList(projectId);
  const metricDashboards = useMemo(() => dashboardsByMetric(dashboardList.data?.dashboards ?? []), [dashboardList.data]);

  const isChangeMode = mode !== 'selection';
  const changes = useImpactChanges(projectId, mode === 'branch' ? 'branch' : 'working', mode === 'branch' ? base : null, isChangeMode);

  const seedIds = useMemo(
    () => {
      if (isChangeMode) return seedIdsFrom(changes.data);
      // Columns selected on the DAG take precedence: their nodes are the starting points.
      if (dagPicks.size > 0) return [...dagPicks.keys()];
      return selectionSeedIds(selectedNodeIds, selectedNodeId);
    },
    [isChangeMode, changes.data, dagPicks, selectedNodeIds, selectedNodeId],
  );
  const nodeImpact = useMemo(
    () => (graph && seedIds.length > 0 ? computeImpact(graph, seedIds) : null),
    [graph, seedIds],
  );
  const seedNodes = useMemo(() => nodeImpact?.seeds.map((n) => n.node) ?? [], [nodeImpact]);

  const columnLevelForced = dagPicks.size > 0;
  const columnLevel = mode === 'selection' && (props.columnLevel || columnLevelForced);
  const columns = useColumnLevelImpact(projectId, graph, seedNodes, columnLevel, dagPicks);
  const columnResult = columnLevel ? columns.result : null;

  const impact = useMemo(() => {
    if (!graph || !columnResult) return nodeImpact;
    const reach = new Map([...columnResult.nodes].map(([uid, info]) => [uid, info.depth]));
    return computeImpact(graph, seedIds, { reach, affectedTests: columnResult.tests });
  }, [graph, seedIds, nodeImpact, columnResult]);
  const prunedCount = columnResult && nodeImpact && impact
    ? nodeImpact.summary.downstreamCount - impact.summary.downstreamCount
    : null;
  const coverage = useMemo(() => (graph ? buildCoverageMap(graph) : new Map()), [graph]);
  const reasons = useMemo(() => (isChangeMode ? reasonsByNode(changes.data) : undefined), [isChangeMode, changes.data]);

  const contractsOn = isChangeMode && props.contracts;
  const contracts = useContractCheck(projectId, mode === 'branch' ? 'branch' : 'working', contractsOn);
  const resolvedBase = changes.data?.base ?? null;
  const contractResults = contractsOn && contracts.check?.status === 'done' && checkMatchesBase(contracts.check, base, resolvedBase)
    ? contracts.check.results
    : null;
  const showContracts = contractsOn && !!changes.data && changes.data.changed_files > 0;
  const breaking = useMemo(() => (contractResults ? breakingBadges(contractResults) : undefined), [contractResults]);
  const showDataDiff = isChangeMode && props.dataDiff && !!changes.data && changes.data.changed_files > 0;
  const scope = mode === 'branch' ? 'branch' : 'working';
  const dataDiff = useImpactDataDiff(projectId, graph, impact, showDataDiff, scope, base);
  const { baseTarget } = useSlimSettings(projectId);
  const { openDiff, onOpenDiffConsumed } = props;
  const { openModel } = dataDiff;
  useEffect(() => {
    if (!openDiff) return;
    openModel(openDiff);
    onOpenDiffConsumed();
  }, [openDiff, openModel, onOpenDiffConsumed]);
  // a build from Build impacted… finished: show Data diff so its "Diff now" offer is seen
  const nudge = useBuildNudge(projectId);
  const { dataDiff: dataDiffOn, onDataDiffChange } = props;
  const diffLocked = dataDiff.state.locked;
  useEffect(() => {
    if (nudge === 'built' && isChangeMode && !dataDiffOn && !diffLocked) onDataDiffChange(true);
  }, [nudge, isChangeMode, dataDiffOn, diffLocked, onDataDiffChange]);
  // the Data column only for Pro: locked, it would be a column of dashes
  const dataColumn = showDataDiff && !dataDiff.state.locked;

  // Column-level builds exactly the affected nodes; node-level builds everything downstream.
  const selector = columnResult && impact
    ? buildExactSelector([...impact.seeds, ...impact.levels.flatMap((l) => l.nodes)].map((n) => n.node))
    : buildImpactSelector(seedNodes);

  const body = (() => {
    if (!graph) return <EmptyState message="Loading graph…" />;
    if (isChangeMode && changes.isLoading) return <EmptyState message="Checking for changes…" />;
    if (isChangeMode && changes.error) return <EmptyState message={changeErrorMessage(changes.error)} tone="error" />;
    if (!isChangeMode && seedIds.length === 0) {
      return <EmptyState message="Select a node in the DAG or open a model file to see its downstream impact." />;
    }
    if (isChangeMode && changes.data?.changed_files === 0) {
      return <EmptyState message={mode === 'branch' ? 'No changes to dbt files on this branch compared to the base.' : 'No uncommitted changes to dbt files in this project.'} />;
    }
    if (columnLevel && seedNodes.length > 0 && !columnResult) {
      const message = columns.lineage.locked
        ? 'Column-level impact is a wickd Pro feature. Turn off Columns for node-level impact.'
        : columns.lineage.ready
          ? 'Pick one or more columns above to see which downstream columns they reach.'
          : 'Column-level impact needs column lineage. Load it above.';
      return <EmptyState message={message} />;
    }
    if (!impact || impact.seeds.length === 0) {
      return (
        <EmptyState message={isChangeMode ? 'None of the changed files map to models, seeds, snapshots, sources or exposures.' : "Impact analysis isn't available for tests."} />
      );
    }
    return (
      <div className="flex-1 overflow-auto">
        <ImpactTable
          groups={[{ depth: 0, nodes: impact.seeds }, ...impact.levels]}
          coverage={coverage}
          onNodeClick={openInFilesClick}
          seedLabel={isChangeMode ? 'Changed' : 'Selected'}
          reasons={reasons}
          affectedColumns={columnResult ? columns.labels : undefined}
          monitorStatuses={monitorStatuses}
          dashboardsByMetric={metricDashboards}
          onOpenDashboard={(slug) => navigate(dashboardUrl(projectId, slug))}
          breaking={breaking}
          dataDiff={dataColumn ? dataDiff.badges : undefined}
          onDataDiff={dataColumn ? dataDiff.onDataDiff : undefined}
          onCompareMetric={isChangeMode
            ? (metric) => navigate(compareUrl(projectId, metric, { mode: mode === 'branch' ? 'branch' : 'working', base: mode === 'branch' ? base ?? '' : '' }))
            : undefined}
        />
        {impact.levels.length === 0 && (
          <div className="px-4 py-3 text-xs text-gray-600">Nothing downstream: only these nodes and their tests are affected.</div>
        )}
      </div>
    );
  })();

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <ImpactToolbar
        projectId={projectId}
        mode={mode}
        onModeChange={props.onModeChange}
        base={base}
        resolvedBase={changes.data?.base ?? null}
        onBaseChange={props.onBaseChange}
        impact={columnLevel && !columnResult ? null : impact}
        prunedCount={prunedCount}
        columnLevel={columnLevel}
        onColumnLevelChange={props.onColumnLevelChange}
        columnLevelForced={columnLevelForced}
        selector={selector}
                contracts={props.contracts}
        onContractsChange={props.onContractsChange}
        dataDiff={props.dataDiff}
        onDataDiffChange={props.onDataDiffChange}
      />
      {columnLevel && seedNodes.length > 0 && (
        <ImpactColumnBar
          lineage={columns.lineage}
          seeds={seedNodes}
          columnsFor={columns.columnsFor}
          picked={columns.picked}
          onPick={columns.pick}
          fromDag={columns.fromDag}
        />
      )}
      {isChangeMode && changes.data && changes.data.changed_files > 0 && <ImpactNotices data={changes.data} />}
      {showContracts || showDataDiff ? (
        // one scroll area: the Pro checks, then the downstream table
        <div className="flex-1 overflow-y-auto">
          {showContracts && (
            <ContractsSection projectId={projectId} state={contracts} base={base} resolvedBase={resolvedBase} onNodeClick={openInFilesClick} />
          )}
          {showDataDiff && (
            <DataDiffSection projectId={projectId} state={dataDiff.state} diffable={dataDiff.diffable} diffableImpacted={dataDiff.diffableImpacted} summary={dataDiff.summary}
              targets={dataDiff.targets} baseTarget={baseTarget} onDiff={(uids, build) => dataDiff.start(uids, build)}
              onOpen={dataDiff.openModel} />
          )}
          <div className="flex items-center gap-1.5 px-4 pt-2 pb-1.5 border-t border-gray-800 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            <ListTree size={13} />Downstream impact
          </div>
          <div className="flex flex-col min-h-[12rem]">{body}</div>
        </div>
      ) : body}
      {dataDiff.open && (
        <DataDiffDrawer
          projectId={projectId}
          diff={dataDiff.open}
          running={dataDiff.state.running}
          metrics={dataDiff.metricsFor(dataDiff.open.unique_id)}
          onCompareMetric={(metric, prod) => navigate(compareUrl(projectId, metric, { mode: 'targets', base: prod }))}
          onRerun={(o) => dataDiff.open && dataDiff.rerun(dataDiff.open.unique_id, o)}
          onClose={dataDiff.close}
        />
      )}
    </div>
  );
}
