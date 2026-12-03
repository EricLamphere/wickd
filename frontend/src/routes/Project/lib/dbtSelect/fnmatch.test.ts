import { describe, expect, it } from 'vitest';
import { fnmatch, globMatches } from './fnmatch';

describe('fnmatch (Python semantics)', () => {
  it.each([
    ['stg_orders', 'stg_*', true],
    ['a.b.c', '*c', true],
    ['abc', 'a?c', true],
    ['abc', 'A?C', false],
    ['b', '[abc]', true],
    ['d', '[!abc]', true],
    ['a', '[!abc]', false],
    ['[x', '[x', true],
    ['a.b', 'a.b', true],
    ['axb', 'a.b', false],
    ['a+b', 'a+b', true],
  ])('%s ~ %s → %s', (name, pattern, expected) => {
    expect(fnmatch(name, pattern)).toBe(expected);
  });
});

describe('globMatches (pathlib semantics)', () => {
  it('matches part by part', () => {
    expect(globMatches('models/*', 'models/staging', true)).toBe(true);
    expect(globMatches('models/*', 'models/staging/x.sql', false)).toBe(false);
  });
  it('lets ** match zero or more folders, but only folders', () => {
    expect(globMatches('models/**/*.sql', 'models/x.sql', false)).toBe(true);
    expect(globMatches('models/**/*.sql', 'models/a/b/x.sql', false)).toBe(true);
    expect(globMatches('models/**', 'models/a/x.sql', false)).toBe(false);
    expect(globMatches('models/**', 'models/a', true)).toBe(true);
  });
  it('ignores ./ and treats a trailing / as folders only', () => {
    expect(globMatches('./models/staging/', 'models/staging', true)).toBe(true);
    expect(globMatches('models/x.sql/', 'models/x.sql', false)).toBe(false);
    expect(globMatches('/models', 'models', true)).toBe(false);
  });
});
