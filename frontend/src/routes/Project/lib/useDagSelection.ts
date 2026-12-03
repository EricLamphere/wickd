// The DAG's filter (plan 35): selector bar → search bar → Filters menu, plus the two things the
// pure runFilter() can't do: running `dbt ls` for state: selectors (on Enter), and expanding the
// column lists of nodes the search matched by a column.
import { useCallback, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError, type GraphDto } from '../../../lib/api';
import { evaluateFilterSelector, isFilterActive, runFilter, type FilterRun, type FilterState } from './dagFilter';

export interface DbtSelectState {
  /** The selector uses state: / result: / source_status:, so only dbt ls can answer it. */
  needed: boolean;
  /** dbt ls ran (or is running) for the current text. */
  submitted: boolean;
  pending: boolean;
  error: string | null;
  elapsedMs: number | null;
}

export interface DagSelection {
  /** The graph to lay out (the input graph when nothing filters). */
  graph: GraphDto | null;
  run: FilterRun | null;
  dbt: DbtSelectState;
  /** Run dbt ls for the current selector (Enter in the selector bar). */
  submitSelector: () => void;
  /** Matched columns of shown nodes the search found by a column (their lists open, highlighted). */
  searchColumns: Map<string, string[]>;
  /** The expanded set with search-matched nodes opened, minus ones the user closed during this search. */
  expandedWith: (expanded: Set<string>) => Set<string>;
  /** Toggles a search-opened node; returns false when the node isn't one (use the normal toggle). */
  toggleSearchExpanded: (uid: string) => boolean;
}

function errorMessage(err: unknown): string | null {
  if (!err) return null;
  if (err instanceof ApiError && err.body && typeof err.body === 'object' && 'message' in err.body) {
    return String((err.body as { message: unknown }).message);
  }
  return err instanceof Error ? err.message : String(err);
}

export function useDagSelection(projectId: number, graph: GraphDto | null, filter: FilterState): DagSelection {
  const [submittedText, setSubmittedText] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<{ search: string; ids: Set<string> }>({ search: '', ids: new Set() });

  const selectorText = filter.selector.trim();
  const selection = useMemo(() => (graph ? evaluateFilterSelector(graph, filter.selector) : null), [graph, filter.selector]);
  const needsDbt = selection?.needsDbt ?? null;
  const submitted = needsDbt !== null && submittedText === selectorText;

  const dbtQuery = useQuery({
    queryKey: ['dag-dbt-select', projectId, needsDbt],
    queryFn: () => api.models.dbtSelect(projectId, needsDbt ?? []),
    enabled: submitted,
    staleTime: Infinity,
    retry: false,
  });
  const dbtIds = useMemo(
    () => (submitted && dbtQuery.data ? new Set(dbtQuery.data.unique_ids) : null),
    [submitted, dbtQuery.data],
  );

  const run = useMemo(
    () => (graph && selection && isFilterActive(filter) ? runFilter(graph, filter, dbtIds, selection) : null),
    [graph, filter, dbtIds, selection],
  );

  const searchColumns = useMemo(() => {
    const out = new Map<string, string[]>();
    if (!run) return out;
    const shown = new Set(run.graph.nodes.map((n) => n.unique_id));
    for (const [uid, match] of run.searchMatches) {
      if (match.columns.length > 0 && shown.has(uid)) out.set(uid, match.columns);
    }
    return out;
  }, [run]);

  const search = filter.search.trim();
  const closedNow = useMemo(() => (collapsed.search === search ? collapsed.ids : new Set<string>()), [collapsed, search]);

  const expandedWith = useCallback((expanded: Set<string>) => {
    if (searchColumns.size === 0) return expanded;
    const out = new Set(expanded);
    for (const uid of searchColumns.keys()) if (!closedNow.has(uid)) out.add(uid);
    return out;
  }, [searchColumns, closedNow]);

  const toggleSearchExpanded = useCallback((uid: string) => {
    if (!searchColumns.has(uid)) return false;
    setCollapsed(() => {
      const ids = new Set(closedNow);
      if (ids.has(uid)) ids.delete(uid); else ids.add(uid);
      return { search, ids };
    });
    return true;
  }, [searchColumns, closedNow, search]);

  const submitSelector = useCallback(() => {
    if (!needsDbt) return;
    if (submittedText === selectorText) void dbtQuery.refetch();
    else setSubmittedText(selectorText);
  }, [needsDbt, submittedText, selectorText, dbtQuery]);

  return {
    graph: run ? run.graph : graph,
    run,
    dbt: {
      needed: needsDbt !== null,
      submitted,
      pending: submitted && dbtQuery.isFetching,
      error: submitted ? errorMessage(dbtQuery.error) : null,
      elapsedMs: submitted ? dbtQuery.data?.elapsed_ms ?? null : null,
    },
    submitSelector,
    searchColumns,
    expandedWith,
    toggleSearchExpanded,
  };
}
