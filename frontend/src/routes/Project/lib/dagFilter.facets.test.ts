import { describe, expect, it } from 'vitest';
import { activeFacetCount, countSelected, defaultFilter, emptyFilter } from './dagFilter';

describe('countSelected', () => {
  it('ignores selected values the options do not offer', () => {
    expect(countSelected(new Set(['model', 'seed', 'exposure']), ['model', 'seed', 'source'])).toBe(2);
  });
  it('is zero with nothing selected', () => {
    expect(countSelected(new Set(), ['model'])).toBe(0);
  });
});

describe('activeFacetCount', () => {
  const available = { resourceTypes: ['model', 'seed'], materializations: ['table'], tags: ['a'], statuses: [] };
  it('counts the default Type filter only for types the project has', () => {
    expect(activeFacetCount(defaultFilter(), available)).toBe(2);
  });
  it('sums across facets', () => {
    const f = { ...emptyFilter(), materializations: new Set(['table']), tags: new Set(['a', 'gone']) };
    expect(activeFacetCount(f, available)).toBe(2);
  });
});
