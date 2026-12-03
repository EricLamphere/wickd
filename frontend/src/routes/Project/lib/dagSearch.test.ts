import { describe, expect, it } from 'vitest';
import { searchGraph, type SearchableNode } from './dagSearch';

const node = (unique_id: string, name: string, columns: string[] = [], extra: Partial<SearchableNode> = {}): SearchableNode => ({
  unique_id, name, resource_type: 'model', source_name: null, columns: columns.map((c) => ({ name: c })), ...extra,
});

const nodes = [
  node('model.p.stg_orders', 'stg_orders', ['order_id', 'customer_id']),
  node('model.p.fct_revenue', 'fct_revenue', ['customer_id', 'amount']),
  node('source.p.shop.orders', 'orders', ['id'], { resource_type: 'source', source_name: 'shop' }),
];

describe('searchGraph', () => {
  it('matches names, fuzzily', () => {
    expect([...searchGraph(nodes, 'fctrev').keys()]).toEqual(['model.p.fct_revenue']);
  });

  it('matches columns, reporting them only when the name did not match', () => {
    const hits = searchGraph(nodes, 'customer_id');
    expect(hits.get('model.p.stg_orders')?.columns).toEqual(['customer_id']);
    expect(searchGraph(nodes, 'orders').get('model.p.stg_orders')?.columns).toEqual([]);
  });

  it('ranks name matches above column matches', () => {
    const hits = searchGraph(nodes, 'order');
    expect(hits.get('model.p.stg_orders')!.score).toBeLessThan(4);
    expect(searchGraph(nodes, 'amount').get('model.p.fct_revenue')!.score).toBeGreaterThanOrEqual(4);
  });

  it('needs every term to match', () => {
    expect([...searchGraph(nodes, 'orders customer').keys()]).toEqual(['model.p.stg_orders']);
  });

  it('matches a source by source.table', () => {
    expect(searchGraph(nodes, 'shop.orders').has('source.p.shop.orders')).toBe(true);
  });

  it('returns nothing for an empty query', () => {
    expect(searchGraph(nodes, '  ').size).toBe(0);
  });
});
