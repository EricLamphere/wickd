import type { ModelNode, GraphDto } from '../../../lib/api';
import { evaluateSelector, type SelectResult, type SelectionGraph } from './dbtSelect';
import { searchGraph, type SearchMatch } from './dagSearch';
import { isSemanticType } from './semantic';

export interface FilterState {
  /** dbt selector syntax, exactly as `dbt ls` reads it (plan 35). */
  selector: string;
  /** Fuzzy search over node and column names; narrows the selector's result. */
  search: string;
  resourceTypes: Set<string>;
  materializations: Set<string>;
  tags: Set<string>;
  statuses: Set<string>;
}

export function emptyFilter(): FilterState {
  return {
    selector: '',
    search: '',
    resourceTypes: new Set(),
    materializations: new Set(),
    tags: new Set(),
    statuses: new Set(),
  };
}

export function defaultFilter(): FilterState {
  return {
    selector: '',
    search: '',
    resourceTypes: new Set(['model', 'seed', 'exposure']),
    materializations: new Set(),
    tags: new Set(),
    statuses: new Set(),
  };
}

export function isFilterActive(f: FilterState): boolean {
  return (
    f.selector.trim() !== '' ||
    f.search.trim() !== '' ||
    f.resourceTypes.size > 0 ||
    f.materializations.size > 0 ||
    f.tags.size > 0 ||
    f.statuses.size > 0
  );
}


export function serializeFilter(f: FilterState): string {
  return JSON.stringify({
    selector: f.selector,
    search: f.search,
    resourceTypes: [...f.resourceTypes],
    materializations: [...f.materializations],
    tags: [...f.tags],
    statuses: [...f.statuses],
  });
}

export function deserializeFilter(raw: string): FilterState {
  try {
    const obj = JSON.parse(raw);
    return {
      selector: obj.selector ?? '',
      search: typeof obj.search === 'string' ? obj.search : '',
      resourceTypes: new Set(obj.resourceTypes ?? []),
      materializations: new Set(obj.materializations ?? []),
      tags: new Set(obj.tags ?? []),
      statuses: new Set(obj.statuses ?? []),
    };
  } catch {
    return defaultFilter();
  }
}

export interface AvailableFilters {
  resourceTypes: string[];
  materializations: string[];
  tags: string[];
  statuses: string[];
}

export function getAvailableFilters(graph: GraphDto): AvailableFilters {
  const resourceTypes = new Set<string>();
  const materializations = new Set<string>();
  const tags = new Set<string>();
  const statuses = new Set<string>();

  for (const node of graph.nodes) {
    resourceTypes.add(node.resource_type);
    if (node.materialized) materializations.add(node.materialized);
    for (const tag of node.tags) tags.add(tag);
    if (node.status && node.status !== 'idle') statuses.add(node.status);
  }

  return {
    resourceTypes: [...resourceTypes].sort(),
    materializations: [...materializations].sort(),
    tags: [...tags].sort(),
    statuses: [...statuses].sort(),
  };
}

/**
 * The filter with `resourceType` added to a Type filter that hides it, so a node opened from
 * elsewhere (search, Docs, a link) is on screen; a semantic node shows the whole semantic
 * layer. Null when that type already shows (it's selected, or no type is).
 */
export function filterShowingType(filter: FilterState, resourceType: string): FilterState | null {
  if (filter.resourceTypes.size === 0 || filter.resourceTypes.has(resourceType)) return null;
  const added = isSemanticType(resourceType) ? ['semantic_model', 'metric', resourceType] : [resourceType];
  return { ...filter, resourceTypes: new Set([...filter.resourceTypes, ...added]) };
}

/** How many of `selected` are among `options` (a default can select a type the project doesn't have). */
export function countSelected(selected: ReadonlySet<string>, options: readonly string[]): number {
  return options.reduce((n, o) => (selected.has(o) ? n + 1 : n), 0);
}

/** Facet filters shown in the DAG's Filters menu, in display order. */
export const FILTER_FACETS = [
  { key: 'resourceTypes', label: 'Type' },
  { key: 'materializations', label: 'Materialization' },
  { key: 'tags', label: 'Tag' },
  { key: 'statuses', label: 'Status' },
] as const satisfies readonly { key: keyof AvailableFilters & keyof FilterState; label: string }[];

/** Selected facet values that exist in the graph, summed over every facet. */
export function activeFacetCount(f: FilterState, available: AvailableFilters): number {
  return FILTER_FACETS.reduce((n, { key }) => n + countSelected(f[key], available[key]), 0);
}

export type DropdownFilters = Pick<FilterState, 'resourceTypes' | 'materializations' | 'statuses'> &
  Partial<Pick<FilterState, 'tags'>>;

/** Dropdown filters: AND between categories, OR within each; an empty category matches everything. */
export function matchesDropdownFilters(node: ModelNode, filter: DropdownFilters): boolean {
  if (filter.resourceTypes.size > 0 && !filter.resourceTypes.has(node.resource_type)) return false;
  if (filter.materializations.size > 0 && (!node.materialized || !filter.materializations.has(node.materialized))) return false;
  if (filter.tags && filter.tags.size > 0 && !node.tags.some((t) => filter.tags!.has(t))) return false;
  if (filter.statuses.size > 0 && !filter.statuses.has(node.status)) return false;
  return true;
}

const selectionGraphs = new WeakMap<GraphDto, SelectionGraph>();

/** The graph as the selector engine reads it (cached per graph object). */
export function toSelectionGraph(graph: GraphDto): SelectionGraph {
  let cached = selectionGraphs.get(graph);
  if (!cached) {
    cached = {
      nodes: graph.nodes.map((n) => ({
        unique_id: n.unique_id,
        name: n.name,
        resource_type: n.resource_type,
        fqn: n.fqn ?? [],
        package_name: n.package_name ?? null,
        original_file_path: n.original_file_path,
        patch_path: n.patch_path,
        tags: n.tags,
        config: n.config ?? {},
        source_name: n.source_name,
        test_metadata_name: n.test_metadata_name,
        version: n.version ?? null,
        latest_version: n.latest_version ?? null,
        access: n.access ?? null,
      })),
      edges: graph.edges.map((e): [string, string] => [e.source, e.target]),
      projectName: graph.project_name ?? null,
      selectors: graph.selectors ?? {},
    };
    selectionGraphs.set(graph, cached);
  }
  return cached;
}

/** The selector bar's text against the graph; an empty bar selects nothing in particular. */
export function evaluateFilterSelector(graph: GraphDto, selector: string): SelectResult {
  const text = selector.trim();
  return text
    ? evaluateSelector(text, toSelectionGraph(graph))
    : { ids: null, error: null, needsDbt: null, notices: [] };
}

export interface FilterRun {
  graph: GraphDto;
  /** The selector bar's result (error, notices, or `needsDbt` for state: selectors). */
  selection: SelectResult;
  /** Search bar matches by node id; empty while the search bar is empty. */
  searchMatches: Map<string, SearchMatch>;
  /** Nodes the selector and search kept before the Filters menu applied. */
  queryCount: number;
}

/**
 * Selector bar → search bar → Filters menu, each narrowing the last. `dbtIds` is `dbt ls`'s
 * answer for a selector only dbt can evaluate (`state:`); until it arrives such a selector
 * filters nothing.
 */
export function runFilter(
  graph: GraphDto,
  filter: FilterState,
  dbtIds: Set<string> | null = null,
  evaluated?: SelectResult,
): FilterRun {
  const selection = evaluated ?? evaluateFilterSelector(graph, filter.selector);
  const selected = selection.needsDbt ? dbtIds : selection.ids;
  const searchMatches = searchGraph(graph.nodes, filter.search);
  const searching = filter.search.trim() !== '';

  const kept = graph.nodes.filter((n) => (!selected || selected.has(n.unique_id))
    && (!searching || searchMatches.has(n.unique_id)));
  const shown = new Set(kept.filter((n) => matchesDropdownFilters(n, filter)).map((n) => n.unique_id));
  return {
    graph: {
      ...graph,
      nodes: graph.nodes.filter((n) => shown.has(n.unique_id)),
      edges: graph.edges.filter((e) => shown.has(e.source) && shown.has(e.target)),
    },
    selection,
    searchMatches,
    queryCount: kept.length,
  };
}

export function applyFilter(graph: GraphDto, filter: FilterState): GraphDto {
  if (!isFilterActive(filter)) return graph;
  return runFilter(graph, filter).graph;
}
