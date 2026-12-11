import { describe, expect, it } from 'vitest';
import { buildTextFormat, cellValueAt, extendTo } from './textTable';

const WIDTHS = [7, 4];
const TEXT = buildTextFormat(['status', 'n'], [['placed', 1200], ['in hand', null]], WIDTHS);
const LINES = TEXT.split('\n');
const valueAt = (row: number, col: number) => {
  const s = cellValueAt(LINES, WIDTHS, row, col);
  return s && LINES[s.startRow].slice(s.startCol, s.endCol);
};

describe('buildTextFormat', () => {
  it('aligns columns', () => {
    expect(LINES).toEqual(['status  | n    |', '--------+------+', 'placed  | 1200 |', 'in hand |      |']);
  });
});

describe('cellValueAt', () => {
  it('finds the whole value, without padding', () => {
    expect(valueAt(2, 3)).toBe('placed');
    expect(valueAt(2, 6)).toBe('placed');
    expect(valueAt(3, 2)).toBe('in hand');
    expect(valueAt(2, 10)).toBe('1200');
    expect(valueAt(0, 1)).toBe('status');
  });

  it('finds nothing on the separator, an empty cell or outside the table', () => {
    expect(valueAt(1, 2)).toBeNull();
    expect(valueAt(3, 11)).toBeNull();
    expect(valueAt(2, 40)).toBeNull();
    expect(valueAt(9, 0)).toBeNull();
  });
});

describe('extendTo', () => {
  const cell = { startRow: 2, startCol: 10, endRow: 2, endCol: 14 };
  it('keeps the anchor selected in every direction', () => {
    expect(extendTo(cell, 3, 16)).toEqual({ startRow: 2, startCol: 10, endRow: 3, endCol: 16 });
    expect(extendTo(cell, 0, 0)).toEqual({ startRow: 0, startCol: 0, endRow: 2, endCol: 14 });
  });
});
