// DataTable's text mode: the table as aligned text, and selections over its characters (line,
// column; endCol is exclusive). Pure; tested in textTable.test.ts.

export interface CharSelection {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

const GAP = ' | '.length;

export function buildTextFormat(columns: string[], rows: unknown[][], widths: number[]): string {
  const line = (values: string[]) => values.map((v, ci) => v.padEnd(widths[ci])).join(' | ') + ' |';
  const separator = widths.map((w) => '-'.repeat(w)).join('-+-') + '-+';
  return [line(columns), separator, ...rows.map((row) => line(columns.map((_, ci) => String(row[ci] ?? ''))))].join('\n');
}

/** The value under a character, without its padding; null on the separator line, an empty cell or outside the table. */
export function cellValueAt(lines: string[], widths: number[], row: number, col: number): CharSelection | null {
  if (row === 1 || row >= lines.length) return null;
  let start = 0;
  for (const width of widths) {
    // a click on the space or bar after a value still counts as that cell
    if (col < start + width + GAP - 1) {
      const length = lines[row].slice(start, start + width).trimEnd().length;
      return length > 0 ? { startRow: row, startCol: start, endRow: row, endCol: start + length } : null;
    }
    start += width + GAP;
  }
  return null;
}

/** `anchor` (a point, or a clicked cell) stretched to a character; the anchor always stays selected. */
export function extendTo(anchor: CharSelection, row: number, col: number): CharSelection {
  return {
    startRow: Math.min(anchor.startRow, row),
    startCol: Math.min(anchor.startCol, col),
    endRow: Math.max(anchor.endRow, row),
    endCol: Math.max(anchor.endCol, col),
  };
}
