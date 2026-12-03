// The DAG selector bar: dbt's `--select` / `--exclude` / `--selector`, evaluated in the browser
// (plan 35). Exact dbt semantics; parity-tested against real `dbt ls` (parity.test.ts).
// No app imports: this module is also bundled into the HTML export (dagExport/queryRuntime.ts).
import { isEmptySelection, parseSelectArgs, toDbtArgs, type SelectArgs } from './cli';
import { Evaluator, SelectionGraphIndex } from './evaluate';
import { methodsIn, parseDefinition, parseIndirect, parseUnion } from './spec';
import { DBT_ONLY_METHODS, type SelectionGraph, SelectorError, type Spec } from './types';

export type { SelectableNode, SelectionGraph, YamlSelector } from './types';
export { parseSelectArgs, toDbtArgs, type SelectArgs } from './cli';

// What dbt selects with no --select (dbt's DEFAULT_INCLUDES)
const DEFAULT_INCLUDES = ['fqn:*', 'source:*', 'exposure:*', 'metric:*', 'semantic_model:*', 'saved_query:*', 'unit_test:*'];

const ALL_RESOURCE_TYPES = [
  'model', 'seed', 'snapshot', 'test', 'source', 'exposure', 'metric', 'semantic_model', 'saved_query',
  'analysis', 'unit_test',
];
// Resource types a pasted `dbt <command>` runs (dbt's ResourceTypeSelector per task)
const COMMAND_TYPES: Record<string, string[]> = {
  run: ['model'],
  test: ['test', 'unit_test'],
  seed: ['seed'],
  snapshot: ['snapshot'],
  build: ['model', 'seed', 'snapshot', 'test', 'unit_test', 'saved_query'],
};

export interface SelectResult {
  /** The selected node ids; null when the bar is empty (nothing filtered). */
  ids: Set<string> | null;
  /** Why the selector can't be evaluated (dbt's error wording). */
  error: string | null;
  /** Set when the selector uses `state:` / `result:` / `source_status:`: `dbt ls` args to run instead. */
  needsDbt: string[] | null;
  /** Things worth telling the user (ignored flags, a command's resource types). */
  notices: string[];
}

function expandTypes(values: string[]): string[] {
  const out = new Set<string>();
  for (const v of values) {
    if (v === 'all' || v === 'default') ALL_RESOURCE_TYPES.forEach((t) => out.add(t));
    else if (ALL_RESOURCE_TYPES.includes(v)) out.add(v);
    else throw new SelectorError(`Invalid value for '--resource-type': '${v}' is not one of ${ALL_RESOURCE_TYPES.join(', ')}`);
  }
  return [...out];
}

function buildSpec(args: SelectArgs, graph: SelectionGraph): Spec {
  const indirect = args.indirect !== null ? parseIndirect(args.indirect) : 'eager';
  if (args.selector !== null) {
    const entry = graph.selectors[args.selector];
    if (!entry) throw new SelectorError(`Could not find selector named ${args.selector}, expected one of ${JSON.stringify(Object.keys(graph.selectors))}`);
    return parseDefinition(entry.definition, indirect);
  }
  const included = parseUnion(args.select.length > 0 ? args.select : DEFAULT_INCLUDES, indirect);
  const excluded = parseUnion(args.exclude, 'eager');
  return { kind: 'difference', indirect: 'eager', components: [included, excluded] };
}

function notices(args: SelectArgs): string[] {
  const out: string[] = [];
  if (args.selector !== null && (args.select.length > 0 || args.exclude.length > 0)) {
    out.push('--selector is set, so dbt ignores --select and --exclude');
  }
  if (args.command && COMMAND_TYPES[args.command]) {
    out.push(`Showing what dbt ${args.command} selects (${COMMAND_TYPES[args.command].join(', ')})`);
  } else if (args.command && args.command !== 'ls' && args.command !== 'list') {
    out.push(`Showing what dbt ls selects (dbt ${args.command} isn't a run command)`);
  }
  if (args.ignored.length > 0) out.push(`Ignored: ${args.ignored.join(' ')}`);
  return out;
}

/** Evaluates the selector bar's text against the graph. Never throws. */
export function evaluateSelector(text: string, graph: SelectionGraph): SelectResult {
  const args = parseSelectArgs(text);
  if (isEmptySelection(args)) return { ids: null, error: null, needsDbt: null, notices: notices(args) };
  try {
    const spec = buildSpec(args, graph);
    const dbtOnly = [...methodsIn(spec)].filter((m) => DBT_ONLY_METHODS.has(m));
    if (dbtOnly.length > 0) {
      return { ids: null, error: null, needsDbt: toDbtArgs(args), notices: notices(args) };
    }
    const index = new SelectionGraphIndex(graph.nodes, graph.edges);
    let ids = new Evaluator(index, graph.projectName).select(spec);
    const commandTypes = args.command ? COMMAND_TYPES[args.command] : undefined;
    const types = args.resourceTypes.length > 0 ? expandTypes(args.resourceTypes) : commandTypes;
    const excludedTypes = expandTypes(args.excludeResourceTypes);
    if (types || excludedTypes.length > 0) {
      ids = new Set([...ids].filter((id) => {
        const type = index.byId.get(id)?.resource_type ?? '';
        return (!types || types.includes(type)) && !excludedTypes.includes(type);
      }));
    }
    return { ids, error: null, needsDbt: null, notices: notices(args) };
  } catch (exc) {
    const message = exc instanceof SelectorError ? exc.message : `Couldn't read this selector: ${String(exc)}`;
    return { ids: null, error: message, needsDbt: null, notices: [] };
  }
}
