import type { NodeSearchHit, Project } from '../lib/api';
import { isUndocumentedMatch, nodeSearchSubtitle, nodeSearchUrl, unindexedNotice } from '../lib/nodeSearch';
import { useNodeSearch } from '../lib/useNodeSearch';
import { typeIconFor } from '../routes/Project/lib/nodeTypeIcon';

interface NodeSearchResultsProps {
  query: string;
  /** Every project (for the "not compiled yet" notice); just the one in project mode. */
  projects: Project[];
  onOpen: (url: string) => void;
  /** Search only this project and leave the project out of each row. */
  projectId?: number;
  /** Keyboard-highlighted row. */
  activeIndex?: number;
}

/** Muted pill for a column that isn't in the schema YAML. */
export function UndocumentedPill({ source }: { source?: string | null }) {
  const fromSql = source === 'lineage';
  return (
    <span
      title={fromSql
        ? 'Undocumented: found in the compiled SQL by column lineage, but not in your schema YAML'
        : 'Undocumented: in the warehouse (catalog.json, from the last docs generate) but not in your schema YAML'}
      className="px-1 rounded border border-gray-700 text-[9px] leading-[14px] text-gray-500 shrink-0"
    >
      {fromSql ? 'undocumented · SQL' : 'undocumented'}
    </span>
  );
}

export function HitRow({ hit, onOpen, showProject = true, active = false }: {
  hit: NodeSearchHit;
  onOpen: (url: string) => void;
  showProject?: boolean;
  active?: boolean;
}) {
  return (
    <button
      onClick={(e) => onOpen(nodeSearchUrl(hit, e.metaKey || e.ctrlKey ? 'files' : 'dag'))}
      title="Open in the DAG (⌘-click to open the file)"
      className={`w-full flex items-start gap-3 px-3 py-2 text-left rounded-lg hover:bg-surface-elevated focus:bg-surface-elevated focus:outline-none transition-colors ${active ? 'bg-surface-elevated' : ''}`}
    >
      <span className="w-4 shrink-0 text-center text-sm leading-5 text-gray-500">{typeIconFor(hit.resource_type)}</span>
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2">
          <span className="text-sm text-gray-200 truncate">{hit.name}</span>
          <span className="text-[10px] text-gray-600 shrink-0">{hit.resource_type}</span>
          {isUndocumentedMatch(hit) && <UndocumentedPill source={hit.matched_column_source} />}
        </span>
        <span className="block text-xs font-mono text-gray-600 truncate">{nodeSearchSubtitle(hit, showProject)}</span>
        {hit.description && (
          <span className="block text-xs text-gray-500 truncate">{hit.description}</span>
        )}
      </span>
    </button>
  );
}

/**
 * Models, sources, seeds, snapshots, exposures and columns (documented or not) matching the
 * search box: across all projects on the home page, or one project on its home page.
 */
export function NodeSearchResults({ query, projects, onOpen, projectId, activeIndex = -1 }: NodeSearchResultsProps) {
  const { data, pending, error } = useNodeSearch(query, projectId);
  const notice = data ? unindexedNotice(data.unindexed_project_ids, projects) : null;
  const scoped = projectId !== undefined;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 px-1">
        <span className="text-xs text-gray-600 font-medium">Models &amp; columns</span>
        {pending && <span className="text-[11px] text-gray-700">searching…</span>}
      </div>
      {error && <p className="px-1 text-xs text-red-400">Search failed: {String(error)}</p>}
      {data && data.hits.length === 0 && (
        <p className="px-1 text-xs text-gray-600">No models, sources or columns match “{query.trim()}”.</p>
      )}
      {data && data.hits.length > 0 && (
        <div className="flex flex-col border border-gray-800 rounded-lg p-1 bg-surface-panel">
          {data.hits.map((hit, i) => (
            <HitRow
              key={`${hit.project_id}:${hit.unique_id}`}
              hit={hit}
              onOpen={onOpen}
              showProject={!scoped}
              active={i === activeIndex}
            />
          ))}
        </div>
      )}
      {data?.truncated && (
        <p className="px-1 text-[11px] text-gray-600">Showing the top {data.hits.length} matches. Keep typing to narrow it down.</p>
      )}
      {notice && <p className="px-1 text-[11px] text-gray-600">{notice}</p>}
    </div>
  );
}
