import { describe, expect, it } from 'vitest';
import type { ModelNode } from '../../../lib/api';
import { canOpenInWorkspace, importableModels, importedFileBase, renameSelectionEnd, sqlFromFile, uniqueSqlName } from './importModel';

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

describe('importableModels with tests', () => {
  const nodes = [
    node({ name: 'orders' }),
    node({ name: 'assert_positive', resource_type: 'test', original_file_path: 'tests/assert_positive.sql' }),
    node({ name: 'not_null_orders_id', resource_type: 'test', original_file_path: 'models/schema.yml' }),
    node({ name: 'unit_orders', resource_type: 'unit_test', original_file_path: 'models/schema.yml' }),
  ];

  it('leaves tests out unless asked', () => {
    expect(importableModels(nodes, 'p', '').map((n) => n.name)).toEqual(['orders']);
  });

  it('offers singular and generic data tests (not unit tests) when asked', () => {
    expect(importableModels(nodes, 'p', '', { tests: true }).map((n) => n.name))
      .toEqual(['assert_positive', 'not_null_orders_id', 'orders']);
  });
});

describe('sqlFromFile', () => {
  it('reads models and singular tests from their .sql file, generic tests from compiled SQL', () => {
    expect(sqlFromFile(node({ name: 'orders' }))).toBe(true);
    expect(sqlFromFile(node({ name: 't', resource_type: 'test', original_file_path: 'tests/t.sql' }))).toBe(true);
    expect(sqlFromFile(node({ name: 'g', resource_type: 'test', original_file_path: 'models/schema.yml' }))).toBe(false);
  });
});

describe('canOpenInWorkspace', () => {
  it('is offered for models, snapshots and data tests', () => {
    expect(canOpenInWorkspace(node({ name: 'orders' }))).toBe(true);
    expect(canOpenInWorkspace(node({ name: 's', resource_type: 'snapshot', original_file_path: 'snapshots/s.sql' }))).toBe(true);
    expect(canOpenInWorkspace(node({ name: 'g', resource_type: 'test', original_file_path: 'models/schema.yml' }))).toBe(true);
  });

  it('is not offered for seeds, sources, unit tests or nodes without a file', () => {
    expect(canOpenInWorkspace(node({ name: 'x', resource_type: 'seed', original_file_path: 'seeds/x.csv' }))).toBe(false);
    expect(canOpenInWorkspace(node({ name: 'x', resource_type: 'source' }))).toBe(false);
    expect(canOpenInWorkspace(node({ name: 'x', resource_type: 'unit_test', original_file_path: 'models/a.yml' }))).toBe(false);
    expect(canOpenInWorkspace(node({ name: 'x', original_file_path: null }))).toBe(false);
  });
});
