import { describe, expect, it } from 'vitest';
import { editsTouch, graySpans, indicatorTarget } from './statementIndicator';

const SQL = 'select 1;\n\nselect 2\nfrom t;\n';

describe('indicatorTarget', () => {
  it('targets the statement under the cursor', () => {
    const at = SQL.indexOf('2');
    expect(indicatorTarget(SQL, at, at, at)?.text).toBe('select 2\nfrom t');
  });

  it('targets the selection when there is one', () => {
    const s = SQL.indexOf('select 2');
    expect(indicatorTarget(SQL, s, s + 8, s + 8)?.text).toBe('select 2');
  });

  it('is null for a whitespace-only selection or empty text', () => {
    expect(indicatorTarget(SQL, 9, 11, 11)).toBeNull();
    expect(indicatorTarget('', 0, 0, 0)).toBeNull();
  });
});

describe('graySpans', () => {
  it('shows the whole cursor span without a status bar or when apart', () => {
    expect(graySpans([3, 5], null)).toEqual([[3, 5]]);
    expect(graySpans([3, 5], [8, 9])).toEqual([[3, 5]]);
  });

  it('hides gray where the status bar covers the same query', () => {
    expect(graySpans([3, 5], [3, 5])).toEqual([]);
    expect(graySpans([4, 4], [3, 5])).toEqual([]);
  });

  it('keeps gray only on lines outside the status bar', () => {
    expect(graySpans([2, 7], [4, 5])).toEqual([[2, 3], [6, 7]]);
    expect(graySpans([2, 4], [4, 6])).toEqual([[2, 3]]);
  });
});

describe('editsTouch', () => {
  it('detects an edit inside the span', () => {
    expect(editsTouch([{ startLine: 4, insertedBreaks: 0 }], [3, 5])).toBe(true);
  });

  it('detects a pasted block that runs into the span', () => {
    expect(editsTouch([{ startLine: 1, insertedBreaks: 3 }], [3, 5])).toBe(true);
  });

  it('ignores edits above or below the span', () => {
    expect(editsTouch([{ startLine: 1, insertedBreaks: 0 }], [3, 5])).toBe(false);
    expect(editsTouch([{ startLine: 6, insertedBreaks: 2 }], [3, 5])).toBe(false);
  });
});
