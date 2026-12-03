import { describe, expect, it } from 'vitest';
import { mergeLiveLines, runLogFilename, runLogText } from './runLog';

describe('runLogText', () => {
  it('puts the command first and strips color codes', () => {
    expect(runLogText('dbt test -s x', ['\x1b[0m18:30:48  [\x1b[32mPASS\x1b[0m in 0.02s]']))
      .toBe('$ dbt test -s x\n\n18:30:48  [PASS in 0.02s]\n');
  });

  it('is just the lines without a command, and empty without either', () => {
    expect(runLogText(null, ['a', 'b'])).toBe('a\nb\n');
    expect(runLogText(null, [])).toBe('');
  });
});

describe('runLogFilename', () => {
  it('slugs the command', () => {
    expect(runLogFilename('build', 42)).toBe('dbt-build-run-42');
    expect(runLogFilename('run-operation', 7)).toBe('dbt-run-operation-run-7');
    expect(runLogFilename('source freshness', 3)).toBe('dbt-source-freshness-run-3');
    expect(runLogFilename('', 1)).toBe('dbt-run-run-1');
  });
});

describe('mergeLiveLines', () => {
  it('appends live lines the file does not have yet', () => {
    expect(mergeLiveLines(['a', 'b', 'c'], ['c', 'd'])).toEqual(['a', 'b', 'c', 'd']);
  });

  it('adds nothing once the file holds every live line', () => {
    expect(mergeLiveLines(['a', 'b', 'c'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('appends all live lines when the file was read before any arrived', () => {
    expect(mergeLiveLines(['a'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(mergeLiveLines([], ['b'])).toEqual(['b']);
  });

  it('matches the longest overlap, so repeated lines are kept', () => {
    expect(mergeLiveLines(['x', '', ''], ['', '', 'y'])).toEqual(['x', '', '', 'y']);
  });

  it('returns the file as is without live lines', () => {
    const fetched = ['a'];
    expect(mergeLiveLines(fetched, [])).toBe(fetched);
  });
});
