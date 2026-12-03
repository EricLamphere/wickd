import { describe, expect, it } from 'vitest';
import fixture from './parity.fixture.json';
import { parseSelectArgs, toDbtArgs, tokenize } from './cli';
import { evaluateSelector, type SelectionGraph } from './index';

const graph: SelectionGraph = {
  nodes: fixture.nodes.map((n) => ({ ...n, config: n.config as Record<string, unknown> })),
  edges: fixture.edges as Array<[string, string]>,
  projectName: fixture.project_name,
  selectors: fixture.selectors,
};

describe('tokenize', () => {
  it('splits on whitespace and groups quotes', () => {
    expect(tokenize(`-s "tag:a tag:b"  'x y' z`)).toEqual(['-s', 'tag:a tag:b', 'x y', 'z']);
    expect(tokenize('a ""')).toEqual(['a', '']);
  });
});

describe('parseSelectArgs', () => {
  it('reads plain words as --select values', () => {
    expect(parseSelectArgs('+orders tag:x').select).toEqual(['+orders', 'tag:x']);
  });

  it('keeps only the selection flags of a pasted command', () => {
    const args = parseSelectArgs('dbt build -s +fct --exclude tag:pii --target prod --full-refresh --threads 8');
    expect(args).toMatchObject({
      command: 'build', select: ['+fct'], exclude: ['tag:pii'], ignored: ['--target', '--full-refresh', '--threads'],
    });
  });

  it('reads --flag=value forms, --selector and --indirect-selection', () => {
    expect(parseSelectArgs('--select=a --exclude=b --indirect-selection=cautious')).toMatchObject({
      select: ['a'], exclude: ['b'], indirect: 'cautious',
    });
    expect(parseSelectArgs('--selector nightly').selector).toBe('nightly');
  });

  it('round-trips to dbt ls args', () => {
    expect(toDbtArgs(parseSelectArgs('state:modified+ --exclude tag:x --resource-type model')))
      .toEqual(['--select', 'state:modified+', '--exclude', 'tag:x', '--resource-type', 'model']);
  });
});

describe('evaluateSelector', () => {
  const ids = (text: string) => [...(evaluateSelector(text, graph).ids ?? [])].sort();

  it('selects nothing in particular for an empty bar', () => {
    expect(evaluateSelector('   ', graph)).toMatchObject({ ids: null, error: null, needsDbt: null });
  });

  it('applies a pasted command\'s resource types and says so', () => {
    const result = evaluateSelector('dbt run -s +fct_revenue', graph);
    expect([...(result.ids ?? [])].sort()).toEqual(ids('--select +fct_revenue --resource-type model'));
    expect(result.notices[0]).toContain('dbt run');
  });

  it('hands state:, result: and source_status: to dbt ls', () => {
    const result = evaluateSelector('state:modified+ fct_revenue', graph);
    expect(result.ids).toBeNull();
    expect(result.needsDbt).toEqual(['--select', 'state:modified+', 'fct_revenue']);
    expect(evaluateSelector('result:error', graph).needsDbt).not.toBeNull();
  });

  it('points selector: at --selector', () => {
    expect(evaluateSelector('selector:nightly_finance', graph).error).toContain('--selector');
  });

  it('notes flags it ignored and that --selector overrides --select', () => {
    expect(evaluateSelector('--selector kids -s x', graph).notices[0]).toContain('ignores --select');
    expect(evaluateSelector('fct_revenue --full-refresh', graph).notices).toContain('Ignored: --full-refresh');
  });

  it('reports a bad --resource-type', () => {
    expect(evaluateSelector('--resource-type bogus', graph).error).toContain("'bogus'");
  });
});
