import { describe, expect, it } from 'vitest';
import { firstFile, nextUntitledName } from './openFile';
import { findNodePath, type TreeNode } from './types';

const file = (path: string): TreeNode => ({ name: path.split('/').pop() ?? path, path, is_dir: false });
const dir = (path: string, children?: TreeNode[]): TreeNode => ({ name: path.split('/').pop() ?? path, path, is_dir: true, children });

describe('firstFile', () => {
  it('returns null for an empty tree', () => {
    expect(firstFile([])).toBeNull();
  });

  it('prefers a top-level file over one in a folder listed first', () => {
    const tree = [dir('ws/metrics', [file('ws/metrics/a.sql')]), file('ws/b.sql')];
    expect(firstFile(tree)).toBe('ws/b.sql');
  });

  it('falls back to a file inside a loaded folder', () => {
    const tree = [dir('ws/empty'), dir('ws/metrics', [file('ws/metrics/a.sql')])];
    expect(firstFile(tree)).toBe('ws/metrics/a.sql');
  });

  it('skips paths that failed to open', () => {
    const tree = [file('ws/bad.sql'), file('ws/good.sql')];
    expect(firstFile(tree, new Set(['ws/bad.sql']))).toBe('ws/good.sql');
  });
});

describe('nextUntitledName', () => {
  it('starts with untitled.sql', () => {
    expect(nextUntitledName(['query.sql'])).toBe('untitled.sql');
  });

  it('numbers from 2 once untitled.sql exists', () => {
    expect(nextUntitledName(['untitled.sql'])).toBe('untitled 2.sql');
  });

  it('fills the first free number', () => {
    expect(nextUntitledName(['untitled.sql', 'untitled 2.sql', 'untitled 4.sql'])).toBe('untitled 3.sql');
  });

  it('matches case-insensitively (macOS file systems)', () => {
    expect(nextUntitledName(['Untitled.sql'])).toBe('untitled 2.sql');
  });
});

describe('findNodePath', () => {
  const tree = [dir('ws/a', [file('ws/a/x.sql'), file('ws/a/y.sql')]), file('ws/b.sql')];

  it('finds a nested node with its index path', () => {
    expect(findNodePath(tree, 'ws/a/y.sql')).toEqual({ node: tree[0].children![1], pathParts: ['0', '1'] });
  });

  it('finds a top-level node', () => {
    expect(findNodePath(tree, 'ws/b.sql')?.pathParts).toEqual(['1']);
  });

  it('returns null for a missing path', () => {
    expect(findNodePath(tree, 'ws/nope.sql')).toBeNull();
  });
});
