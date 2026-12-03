// The engine must select exactly what `dbt ls` selects. parity.fixture.json is recorded from real
// dbt on test-fixtures/dbt-select/project by test-fixtures/dbt-select/generate.py.
import { describe, expect, it } from 'vitest';
import fixture from './parity.fixture.json';
import { evaluateSelector, type SelectionGraph } from './index';

const graph: SelectionGraph = {
  nodes: fixture.nodes.map((n) => ({ ...n, config: n.config as Record<string, unknown> })),
  edges: fixture.edges as Array<[string, string]>,
  projectName: fixture.project_name,
  selectors: fixture.selectors,
};

describe(`dbt selector parity (${fixture.generated_with})`, () => {
  for (const c of fixture.cases) {
    it(c.text, () => {
      const result = evaluateSelector(c.text, graph);
      if ('error' in c && c.error) {
        expect(result.error).not.toBeNull();
        return;
      }
      expect(result.error).toBeNull();
      expect([...(result.ids ?? [])].sort()).toEqual(c.expected);
    });
  }
});
