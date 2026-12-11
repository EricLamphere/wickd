// Tables in Wicky's answers. Data is shown with the table widget, never as a Markdown table: one
// that only repeats a query's results (already on screen above) is dropped, any other becomes a
// DataTable. The prompts ask for no tables; small local models write them anyway.
// Pure; tested in answerTables.test.ts.

export interface AnswerTable { columns: string[]; rows: string[][] }
export type AnswerSegment = { kind: 'markdown'; text: string } | ({ kind: 'table' } & AnswerTable);

const FENCE = /^\s*(```|~~~)/;
const SEPARATOR_CELL = /^:?-+:?$/;
/** results_table() in wickd_pro cuts the cells it shows the model to this length */
const MAX_CELL_CHARS = 80;

function cells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return inner.split(/(?<!\\)\|/).map((c) => plain(c.replace(/\\\|/g, '|')));
}

/** Cell text without emphasis or code marks. */
function plain(text: string): string {
  return text.trim().replace(/^(\*\*|__|`)(.*)\1$/, '$2').trim();
}

function isSeparator(line: string | undefined, width: number): boolean {
  if (!line?.includes('-') || !line.includes('|')) return false;
  const parts = cells(line);
  return parts.length === width && parts.every((c) => SEPARATOR_CELL.test(c));
}

/** The answer as Markdown and tables, in order. `streaming` holds back a table's first line until it's known to be one. */
export function splitAnswer(text: string, streaming = false): AnswerSegment[] {
  const lines = text.split('\n');
  const segments: AnswerSegment[] = [];
  let prose: string[] = [];
  let fenced = false;
  const flush = () => {
    const joined = prose.join('\n');
    if (joined.trim()) segments.push({ kind: 'markdown', text: joined });
    prose = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (FENCE.test(line)) fenced = !fenced;
    const columns = !fenced && line.includes('|') ? cells(line) : [];
    if (columns.length && isSeparator(lines[i + 1], columns.length)) {
      flush();
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes('|')) {
        const row = cells(lines[i]);
        rows.push(columns.map((_, c) => row[c] ?? ''));
        i += 1;
      }
      i -= 1;
      segments.push({ kind: 'table', columns, rows });
    } else if (!(streaming && columns.length && line.trimStart().startsWith('|') && i >= lines.length - 2)) {
      prose.push(line);
    }
  }
  flush();
  return segments;
}

function toNumber(text: string): number | null {
  const bare = text.replace(/[$€£,%\s]/g, '');
  return bare !== '' && Number.isFinite(Number(bare)) ? Number(bare) : null;
}

/** Whether every cell is one of the results' values (numbers may be rounded or formatted). */
export function repeatsResults(table: AnswerTable, results: unknown[][]): boolean {
  const values = results.flat().map((v) => (v == null ? 'null' : String(v)));
  const texts = new Set(values.map((v) => plain(v.slice(0, MAX_CELL_CHARS)).toLowerCase()));
  const numbers = values.map(toNumber).filter((n): n is number => n !== null);
  return table.rows.every((row) => row.every((cell) => {
    if (cell === '' || texts.has(cell.toLowerCase())) return true;
    const n = toNumber(cell);
    if (n === null) return false;
    const decimals = Math.min(cell.replace(/[^\d.]/g, '').split('.')[1]?.length ?? 0, 20);
    return numbers.some((v) => Math.abs(v - n) <= 0.5 * 10 ** -decimals + 1e-9);
  }));
}

/** What to show for an answer, given the rows of the queries run in the chat. */
export function answerSegments(text: string, results: unknown[][][], streaming = false): AnswerSegment[] {
  return splitAnswer(text, streaming)
    .filter((s) => s.kind !== 'table' || (s.rows.length > 0 && !results.some((rows) => repeatsResults(s, rows))));
}
