import { describe, expect, it } from 'vitest';
import type { ModelNode } from '../../../lib/api';
import { importableModels, importedFileBase, renameSelectionEnd, uniqueSqlName } from './importModel';

const node = (over: Partial<ModelNode>): ModelNode => ({
  unique_id: `model.p.${over.name}`,
  resource_type: 'model',
  original_file_path: `models/${over.name}.sql`,
  package_name: 'p',
  ...over,
} as ModelNode);

describe('importableModels', () => {
  const nodes = [
    node({ name: 'stg_orders' }),
    node({ name: 'customers' }),
    node({ name: 'raw', resource_type: 'source' }),
    node({ name: 'snap', resource_type: 'snapshot', original_file_path: 'snapshots/snap.sql' }),
    node({ name: 'pkg_model', package_name: 'dbt_utils' }),
    node({ name: 'seed_x', resource_type: 'seed', original_file_path: 'seeds/seed_x.csv' }),
    node({ name: 'no_path', original_file_path: null }),
  ];

  it('keeps this project\'s models and snapshots that have a SQL file, sorted by name', () => {
    expect(importableModels(nodes, 'p', '').map((n) => n.name)).toEqual(['customers', 'snap', 'stg_orders']);
  });

  it('filters by a case-insensitive substring', () => {
    expect(importableModels(nodes, 'p', 'ORD').map((n) => n.name)).toEqual(['stg_orders']);
  });

  it('keeps every package when the project name is unknown', () => {
    expect(importableModels(nodes, null, 'pkg').map((n) => n.name)).toEqual(['pkg_model']);
  });
});

describe('importedFileBase', () => {
  it('prefixes the model name with ws_', () => {
    expect(importedFileBase('mart_customer_360')).toBe('ws_mart_customer_360');
  });
});

describe('uniqueSqlName', () => {
  it('uses the base name when free', () => {
    expect(uniqueSqlName('customers', ['a.sql'])).toBe('customers.sql');
  });

  it('numbers from 2 when taken, case-insensitively', () => {
    expect(uniqueSqlName('customers', ['Customers.sql', 'customers 2.sql'])).toBe('customers 3.sql');
  });
});

describe('renameSelectionEnd', () => {
  it('stops before the extension of a file', () => {
    expect(renameSelectionEnd('test.sql', false)).toBe(4);
  });

  it('stops before the last extension only', () => {
    expect(renameSelectionEnd('a.b.sql', false)).toBe(3);
  });

  it('selects everything for a dotfile, a name without extension, or a folder', () => {
    expect(renameSelectionEnd('.env', false)).toBe(4);
    expect(renameSelectionEnd('README', false)).toBe(6);
    expect(renameSelectionEnd('v1.2', true)).toBe(4);
  });
});
