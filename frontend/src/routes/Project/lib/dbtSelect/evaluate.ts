// Evaluating a spec tree the way dbt-core's NodeSelector does (graph/selector.py), including
// indirect selection of tests (eager / cautious / buildable / empty) (plan 35).
import { search, type MethodContext } from './methods';
import type { Criteria, IndirectMode, SelectableNode, Spec } from './types';

export class SelectionGraphIndex {
  readonly parents = new Map<string, string[]>();
  readonly children = new Map<string, string[]>();
  readonly byId = new Map<string, SelectableNode>();
  readonly sources = new Set<string>();

  constructor(readonly nodes: SelectableNode[], edges: Array<[string, string]>) {
    for (const n of nodes) {
      this.byId.set(n.unique_id, n);
      if (n.resource_type === 'source') this.sources.add(n.unique_id);
    }
    for (const [parent, child] of edges) {
      if (!this.byId.has(parent) || !this.byId.has(child)) continue;
      push(this.children, parent, child);
      push(this.parents, child, parent);
    }
  }

  /** Nodes within `maxDepth` steps along `adjacency`, not counting the start nodes themselves. */
  private walk(start: Iterable<string>, adjacency: Map<string, string[]>, maxDepth: number | null): Set<string> {
    const out = new Set<string>();
    for (const origin of start) {
      const seen = new Set([origin]);
      let frontier = [origin];
      for (let level = 0; frontier.length > 0 && (maxDepth === null || level < maxDepth); level += 1) {
        const next: string[] = [];
        for (const id of frontier) {
          for (const nb of adjacency.get(id) ?? []) {
            if (seen.has(nb)) continue;
            seen.add(nb);
            out.add(nb);
            next.push(nb);
          }
        }
        frontier = next;
      }
    }
    return out;
  }

  selectParents(ids: Iterable<string>, depth: number | null = null): Set<string> {
    return this.walk(ids, this.parents, depth);
  }

  selectChildren(ids: Iterable<string>, depth: number | null = null): Set<string> {
    return this.walk(ids, this.children, depth);
  }

  /** `@`: the selection, its descendants, and every ancestor of those. */
  selectChildrensParents(ids: Set<string>): Set<string> {
    const base = union(this.selectChildren(ids), ids);
    return union(this.selectParents(base), base);
  }

  successors(ids: Iterable<string>): Set<string> {
    const out = new Set<string>();
    for (const id of ids) for (const c of this.children.get(id) ?? []) out.add(c);
    return out;
  }

  dependsOn(id: string): string[] {
    return this.parents.get(id) ?? [];
  }
}

function push(map: Map<string, string[]>, key: string, value: string): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function union(a: Iterable<string>, b: Iterable<string>): Set<string> {
  const out = new Set(a);
  for (const x of b) out.add(x);
  return out;
}

function intersection(sets: Set<string>[]): Set<string> {
  if (sets.length === 0) return new Set();
  const [first, ...rest] = sets;
  return new Set([...first].filter((x) => rest.every((s) => s.has(x))));
}

function difference(sets: Set<string>[]): Set<string> {
  if (sets.length === 0) return new Set();
  const [first, ...rest] = sets;
  return new Set([...first].filter((x) => !rest.some((s) => s.has(x))));
}

function combine(kind: 'union' | 'intersection' | 'difference', sets: Set<string>[]): Set<string> {
  if (kind === 'union') return sets.reduce((acc, s) => union(acc, s), new Set<string>());
  return kind === 'intersection' ? intersection(sets) : difference(sets);
}

const isTest = (n: SelectableNode | undefined) => n?.resource_type === 'test' || n?.resource_type === 'unit_test';
const subset = (ids: string[], of: Set<string>) => ids.every((id) => of.has(id));

interface Bundle {
  direct: Set<string>;
  indirect: Set<string>;
}

export class Evaluator {
  private readonly ctx: MethodContext;

  constructor(private readonly graph: SelectionGraphIndex, projectName: string | null) {
    this.ctx = { nodes: graph.nodes, projectName };
  }

  /** Tests next to the selection (dbt's expand_selection). */
  private expand(selected: Set<string>, mode: IndirectMode): Bundle {
    const direct = new Set(selected);
    const indirect = new Set<string>();
    const selectedAndParents = mode === 'buildable'
      ? union(union(selected, this.graph.selectParents(selected)), this.graph.sources)
      : new Set<string>();
    for (const id of this.graph.successors(selected)) {
      if (!isTest(this.graph.byId.get(id))) continue;
      const deps = this.graph.dependsOn(id);
      if (mode === 'eager' || subset(deps, selected)) direct.add(id);
      else if (mode === 'buildable' && subset(deps, selectedAndParents)) direct.add(id);
      else indirect.add(id);
    }
    return { direct, indirect };
  }

  private criteria(c: Criteria): Bundle {
    const collected = search(c, this.ctx);
    const neighbors = new Set<string>();
    if (c.childrensParents) for (const id of this.graph.selectChildrensParents(collected)) neighbors.add(id);
    if (c.parents) for (const id of this.graph.selectParents(collected, c.parentsDepth)) neighbors.add(id);
    if (c.children) for (const id of this.graph.selectChildren(collected, c.childrenDepth)) neighbors.add(id);
    const selected = union(collected, neighbors);
    if (c.indirect === 'empty') return { direct: selected, indirect: new Set() };
    return this.expand(selected, c.indirect);
  }

  /** Tests held back by cautious / buildable whose parents are now all selected. */
  private incorporate(direct: Set<string>, indirect: Set<string>, mode: IndirectMode): Set<string> {
    const selected = new Set(direct);
    if (mode !== 'cautious' && mode !== 'buildable') return selected;
    const pool = mode === 'buildable' ? union(direct, this.graph.selectParents(direct)) : selected;
    for (const id of indirect) {
      if (this.graph.byId.has(id) && subset(this.graph.dependsOn(id), pool)) selected.add(id);
    }
    return selected;
  }

  evaluate(spec: Spec): Bundle {
    if (spec.kind === 'criteria') return this.criteria(spec);
    const bundles = spec.components.map((c) => this.evaluate(c));
    const initialDirect = combine(spec.kind, bundles.map((b) => b.direct));
    const indirect = combine(spec.kind, bundles.map((b) => union(b.direct, b.indirect)));
    return { direct: this.incorporate(initialDirect, indirect, spec.indirect), indirect };
  }

  /** The nodes dbt would select: the direct selection only. */
  select(spec: Spec): Set<string> {
    return this.evaluate(spec).direct;
  }
}
