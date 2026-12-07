// Pure helpers for the SQL Workspace: which models "Import SQL from model" offers, what to name
// the new file, and how much of a name the rename box selects.
import type { ModelNode } from '../../../lib/api';

const IMPORTABLE_TYPES = new Set(['model', 'snapshot']);
const SQL_EXT = '.sql';
/** Marks a file copied from a model as the workspace's copy (ws_mart_customer_360.sql). */
const IMPORT_PREFIX = 'ws_';

/** This project's models and snapshots with a .sql file, matching `query`, sorted by name. */
export function importableModels(
  nodes: readonly ModelNode[],
  projectName: string | null | undefined,
  query: string,
): ModelNode[] {
  const q = query.trim().toLowerCase();
  return nodes
    .filter((n) => IMPORTABLE_TYPES.has(n.resource_type))
    .filter((n) => n.original_file_path?.toLowerCase().endsWith(SQL_EXT))
    .filter((n) => !projectName || !n.package_name || n.package_name === projectName)
    .filter((n) => !q || n.name.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The name (without .sql) of a file a model's SQL is copied into. */
export function importedFileBase(modelName: string): string {
  return `${IMPORT_PREFIX}${modelName}`;
}

/** "<base>.sql", then "<base> 2.sql", "<base> 3.sql", … the first name not taken. */
export function uniqueSqlName(base: string, existing: readonly string[]): string {
  const taken = new Set(existing.map((n) => n.toLowerCase()));
  const first = `${base}${SQL_EXT}`;
  if (!taken.has(first.toLowerCase())) return first;
  for (let n = 2; ; n++) {
    const name = `${base} ${n}${SQL_EXT}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

/** Where the rename box's selection ends: before a file's extension, else the whole name. */
export function renameSelectionEnd(name: string, isDir: boolean): number {
  const dot = name.lastIndexOf('.');
  return !isDir && dot > 0 ? dot : name.length;
}
