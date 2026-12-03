// Shared types for the DAG's dbt selector engine (plan 35). Kept free of app imports: the engine
// is also bundled into the interactive HTML export (lib/dagExport/queryRuntime.ts).

/** The node fields dbt's selector methods read (a subset of the graph's ModelNode). */
export interface SelectableNode {
  unique_id: string;
  name: string;
  resource_type: string;
  fqn: string[];
  package_name: string | null;
  original_file_path: string | null;
  patch_path: string | null;
  tags: string[];
  config: Record<string, unknown>;
  source_name: string | null;
  test_metadata_name: string | null;
  version: string | null;
  latest_version: string | null;
  access?: string | null;
}

export interface YamlSelector {
  definition: unknown;
  description?: string;
}

export interface SelectionGraph {
  nodes: SelectableNode[];
  /** [parent, child] pairs */
  edges: Array<[string, string]>;
  /** The root project's name, for `package:this`. */
  projectName: string | null;
  /** YAML selectors from selectors.yml, as manifest.json stores them. */
  selectors: Record<string, YamlSelector>;
}

export type IndirectMode = 'eager' | 'cautious' | 'buildable' | 'empty';

/** One selector term, e.g. `2+tag:nightly+`: dbt's SelectionCriteria. */
export interface Criteria {
  kind: 'criteria';
  method: string;
  args: string[];
  value: string;
  parents: boolean;
  parentsDepth: number | null;
  children: boolean;
  childrenDepth: number | null;
  childrensParents: boolean;
  indirect: IndirectMode;
}

export interface SpecGroup {
  kind: 'union' | 'intersection' | 'difference';
  components: Spec[];
  indirect: IndirectMode;
}

export type Spec = Criteria | SpecGroup;

/** A selector the engine can't evaluate (bad syntax, unknown method, …); `message` is dbt's wording. */
export class SelectorError extends Error {}

/** Methods that read files dbt compares against (`--state`); only `dbt ls` can evaluate them. */
export const DBT_ONLY_METHODS = new Set(['state', 'result', 'source_status']);
