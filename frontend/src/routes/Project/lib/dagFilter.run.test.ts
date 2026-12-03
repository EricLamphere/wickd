import { describe, expect, it } from 'vitest';
import type { GraphDto, ModelNode } from '../../../lib/api';
import { deserializeFilter, emptyFilter, runFilter, serializeFilter } from './dagFilter';

const m = (uid: string, o: Partial<ModelNode> = {}): ModelNode => ({
  unique_id: uid, name: uid.split('.').pop()!, resource_type: 'model', schema_: null, database: null, materialized: 'view',
  tags: [], description: '', original_file_path: null, source_name: null, status: 'idle', message: null, columns: [],
  test_metadata_name: null, column_name: null, attached_node: null, patch_path: null, fqn: ['p', uid.split('.').pop()!],
  package_name: 'p', ...o,
});

const graph: GraphDto = {
  nodes: [
    m('model.p.stg_orders', { columns: [{ name: 'customer_id', description: '', data_type: '', source: 'catalog' }] }),
    m('model.p.fct_orders', { materialized: 'table' }),
    m('model.p.dim_users'),
  ],
  edges: [{ source: 'model.p.stg_orders', target: 'model.p.fct_orders' }, { source: 'model.p.dim_users', target: 'model.p.fct_orders' }],
  project_name: 'p',
};
const ids = (g: GraphDto) => g.nodes.map((n) => n.unique_id).sort();

describe('runFilter', () => {
  it('narrows the selector with the search, then the Filters menu, counting what the menu hides', () => {
    const run = runFilter(graph, { ...emptyFilter(), selector: '+fct_orders', search: 'orders', materializations: new Set(['view']) });
    expect(ids(run.graph)).toEqual(['model.p.stg_orders']);
    expect(run.queryCount).toBe(2);
  });

  it('finds nodes by undocumented columns and reports the column', () => {
    const run = runFilter(graph, { ...emptyFilter(), search: 'customer_id' });
    expect(ids(run.graph)).toEqual(['model.p.stg_orders']);
    expect(run.searchMatches.get('model.p.stg_orders')?.columns).toEqual(['customer_id']);
  });

  it('filters nothing for a selector with an error', () => {
    const run = runFilter(graph, { ...emptyFilter(), selector: 'bad:x' });
    expect(run.selection.error).toContain('bad');
    expect(run.graph.nodes).toHaveLength(3);
  });

  it("uses dbt ls's answer for a selector only dbt can evaluate", () => {
    const filter = { ...emptyFilter(), selector: 'state:modified' };
    expect(runFilter(graph, filter).graph.nodes).toHaveLength(3);
    expect(ids(runFilter(graph, filter, new Set(['model.p.dim_users'])).graph)).toEqual(['model.p.dim_users']);
  });
});

describe('filter persistence', () => {
  it('keeps the search text, and reads filters saved before it existed', () => {
    const f = { ...emptyFilter(), selector: 'a', search: 'cust' };
    expect(deserializeFilter(serializeFilter(f)).search).toBe('cust');
    expect(deserializeFilter('{"selector":"x"}').search).toBe('');
  });
});
