// Which SQL Workspace file to open, and what to call a new one.
// The last open file is remembered per project in localStorage, so the page reopens it
// after leaving and after an app restart.
import type { TreeNode } from './types';
import { OPEN_KEY } from './sessionKeys';

const UNTITLED_BASE = 'untitled';
const SQL_EXT = '.sql';

/** The first file in tree order: top-level files first, then into loaded folders. */
export function firstFile(nodes: TreeNode[], skip: ReadonlySet<string> = new Set()): string | null {
  const file = nodes.find((n) => !n.is_dir && !skip.has(n.path));
  if (file) return file.path;
  for (const dir of nodes) {
    if (!dir.is_dir || !dir.children) continue;
    const nested = firstFile(dir.children, skip);
    if (nested) return nested;
  }
  return null;
}

/** "untitled.sql", then "untitled 2.sql", "untitled 3.sql", … the first name not taken. */
export function nextUntitledName(existing: readonly string[]): string {
  const taken = new Set(existing.map((n) => n.toLowerCase()));
  const first = `${UNTITLED_BASE}${SQL_EXT}`;
  if (!taken.has(first)) return first;
  for (let n = 2; ; n++) {
    const name = `${UNTITLED_BASE} ${n}${SQL_EXT}`;
    if (!taken.has(name)) return name;
  }
}

export function readOpenFile(projectId: number): string | null {
  try {
    return localStorage.getItem(OPEN_KEY(projectId));
  } catch {
    return null;
  }
}

/** Remember the open file (null = none open). */
export function rememberOpenFile(projectId: number, path: string | null): void {
  try {
    if (path) localStorage.setItem(OPEN_KEY(projectId), path);
    else localStorage.removeItem(OPEN_KEY(projectId));
  } catch {
    /* storage unavailable */
  }
}
