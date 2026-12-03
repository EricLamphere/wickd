import { useMemo } from 'react';
import { PageTitle } from './PageHeader';
import { X, FlaskConical, Lock, Download, Timer } from 'lucide-react';
import type { GraphDto } from '../../../lib/api';
import { type FilterState, emptyFilter, isFilterActive, getAvailableFilters } from '../lib/dagFilter';
import type { FilterRun } from '../lib/dagFilter';
import type { DbtSelectState } from '../lib/useDagSelection';
import { DagQueryBars } from './DagQueryBars';
import { ProFeatureButton } from '../../../components/ProFeatureButton';
import { DagFiltersMenu } from './DagFiltersMenu';
import { DagOverlaysMenu, type DagOverlay } from './DagOverlaysMenu';
import type { LineageAction } from '../lib/columnLineageState';

interface DagFilterBarProps {
  graph: GraphDto | null;
  filter: FilterState;
  onChange: (f: FilterState) => void;
  nodeCount: number;
  /** The selector + search result (null when nothing filters). */
  run: FilterRun | null;
  dbt: DbtSelectState;
  onSubmitSelector: () => void;
  compiling: boolean;
  onRefresh: () => void;
  onNewModel: () => void;
  closeDropdownsSignal?: number;
  coverageOverlay?: boolean;
  onToggleCoverage?: () => void;
  durationOverlay?: boolean;
  onToggleDurations?: () => void;
  /** load / refresh (only once the cache is out of date) / none (cache current) / loading / locked */
  columnLineageAction: LineageAction;
  /** Tooltip: why the cache is out of date, or the last scan's error */
  columnLineageHint?: string | null;
  columnLineageCompiling?: boolean;
  columnLineageProgress?: { checked: number; total: number } | null;
  onLoadColumnLineage: () => void;
  /** When true, column lineage is a locked Pro feature — clicking opens the upgrade modal instead. */
  columnLineageLocked?: boolean;
  onColumnLineageLockedClick?: () => void;
  onExport: () => void;
}

export default function DagFilterBar({
  graph,
  filter,
  onChange,
  nodeCount,
  run,
  dbt,
  onSubmitSelector,
  compiling,
  onRefresh,
  onNewModel,
  closeDropdownsSignal = 0,
  coverageOverlay,
  onToggleCoverage,
  durationOverlay,
  onToggleDurations,
  columnLineageAction,
  columnLineageHint,
  columnLineageCompiling = false,
  columnLineageProgress,
  onLoadColumnLineage,
  columnLineageLocked = false,
  onColumnLineageLockedClick,
  onExport,
}: DagFilterBarProps) {
  const available = useMemo(
    () => (graph ? getAvailableFilters(graph) : { resourceTypes: [], materializations: [], tags: [], statuses: [] }),
    [graph],
  );

  const anyActive = isFilterActive(filter);
  const querying = filter.selector.trim() !== '' || filter.search.trim() !== '';
  const hidden = querying && run ? run.queryCount - nodeCount : 0;

  const set = <K extends keyof FilterState>(key: K, value: FilterState[K]) =>
    onChange({ ...filter, [key]: value });

  const overlays: DagOverlay[] = [
    ...(onToggleCoverage ? [{
      key: 'coverage', label: 'Coverage', icon: <FlaskConical size={12} className="text-emerald-400" />,
      title: 'Column-level test coverage', active: !!coverageOverlay, onToggle: onToggleCoverage,
    }] : []),
    ...(onToggleDurations ? [{
      key: 'durations', label: 'Durations', icon: <Timer size={12} className="text-orange-400" />,
      title: 'Median run time (from run history)', active: !!durationOverlay, onToggle: onToggleDurations,
    }] : []),
  ];

  return (
    <div className="flex items-center gap-2 px-4 py-2 bg-surface-panel border-b border-gray-800 flex-wrap">
      <PageTitle page="dag" />
      <span className="w-px h-4 mx-1 bg-gray-700" aria-hidden="true" />
      <DagQueryBars
        selector={filter.selector}
        search={filter.search}
        onSelectorChange={(v) => set('selector', v)}
        onSearchChange={(v) => set('search', v)}
        selection={run?.selection ?? null}
        dbt={dbt}
        onSubmitSelector={onSubmitSelector}
        searchMatchCount={filter.search.trim() && run ? run.searchMatches.size : null}
      />

      <DagFiltersMenu
        filter={filter}
        available={available}
        onChange={onChange}
        closeSignal={closeDropdownsSignal}
      />
      <DagOverlaysMenu overlays={overlays} closeSignal={closeDropdownsSignal} />

      {/* Clear */}
      {anyActive && (
        <button
          onClick={() => onChange(emptyFilter())}
          className="flex items-center gap-1 px-2 py-1.5 text-xs rounded text-gray-400 hover:text-gray-200 hover:bg-gray-800 transition-colors"
        >
          <X size={12} />
          Clear
        </button>
      )}

      {/* Node count; what the Filters menu hides from the selector / search result */}
      <span className="text-xs text-gray-500 shrink-0" title={hidden > 0 ? 'Change the Filters menu to show them' : undefined}>
        {nodeCount} nodes{hidden > 0 && <span className="text-gray-600"> · {hidden} hidden by filters</span>}
      </span>

      {/* Compiling spinner */}
      {compiling && (
        <span className="flex items-center gap-1.5 text-xs text-brand-400 shrink-0">
          <svg className="w-3 h-3 animate-spin" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 00-8 8h4z" />
          </svg>
          Compiling…
        </span>
      )}

      {/* Action buttons */}
      {columnLineageAction !== 'none' && (
        <ProFeatureButton
          onClick={columnLineageLocked ? onColumnLineageLockedClick! : onLoadColumnLineage}
          disabled={columnLineageAction === 'loading'}
          title={columnLineageLocked ? 'Column-level lineage is a wickd Pro feature' : columnLineageHint ?? undefined}
        >
          {columnLineageLocked && <Lock size={12} />}
          {columnLineageLocked
            ? 'Column lineage (Pro)'
            : columnLineageCompiling
              ? 'Compiling…'
              : columnLineageAction === 'loading'
                ? (columnLineageProgress
                    ? `Column lineage: ${columnLineageProgress.checked}/${columnLineageProgress.total}…`
                    : 'Loading column lineage…')
                : columnLineageAction === 'refresh' ? 'Refresh column lineage' : 'Load column lineage'}
        </ProFeatureButton>
      )}
      <button
        onClick={onExport}
        title="Export the DAG as shown, as HTML, SVG or PNG"
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded bg-surface-elevated hover:bg-gray-700 text-gray-300 transition-colors shrink-0"
      >
        <Download size={12} />
        Export
      </button>
      <button
        onClick={onRefresh}
        disabled={compiling}
        className="px-3 py-1.5 text-xs rounded bg-surface-elevated hover:bg-gray-700 text-gray-300 disabled:opacity-50 transition-colors shrink-0"
      >
        ↻ Refresh DAG
      </button>
      <button
        onClick={onNewModel}
        className="px-3 py-1.5 text-xs rounded bg-brand-600 hover:bg-brand-500 text-white font-medium transition-colors shrink-0"
      >
        + New model
      </button>
    </div>
  );
}
