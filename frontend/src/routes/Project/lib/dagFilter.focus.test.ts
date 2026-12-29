import { describe, expect, it } from 'vitest';
import { defaultFilter, emptyFilter, filterShowingType } from './dagFilter';

describe('filterShowingType', () => {
  it('adds a hidden type to the Type filter', () => {
    const next = filterShowingType(defaultFilter(), 'test');
    expect(next && [...next.resourceTypes].sort()).toEqual(['exposure', 'model', 'seed', 'test']);
  });

  it('adds a source the default filter hides', () => {
    expect(filterShowingType(defaultFilter(), 'source')?.resourceTypes.has('source')).toBe(true);
  });

  it('shows the whole semantic layer for a semantic node', () => {
    const next = filterShowingType(defaultFilter(), 'saved_query');
    expect(next && [...next.resourceTypes].sort()).toEqual(
      ['exposure', 'metric', 'model', 'saved_query', 'seed', 'semantic_model'],
    );
  });

  it('returns null when the type is already shown', () => {
    expect(filterShowingType(defaultFilter(), 'model')).toBeNull();
  });

  it('returns null when the Type filter is empty (every type shows)', () => {
    expect(filterShowingType(emptyFilter(), 'test')).toBeNull();
  });

  it('keeps the other facets and never mutates the input', () => {
    const filter = { ...defaultFilter(), tags: new Set(['pii']) };
    const next = filterShowingType(filter, 'test');
    expect(next?.tags).toEqual(new Set(['pii']));
    expect(filter.resourceTypes.has('test')).toBe(false);
  });
});
