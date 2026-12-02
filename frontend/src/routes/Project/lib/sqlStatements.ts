/**
 * Splits SQL into `;`-separated statements and picks the one under the cursor,
 * so the SQL Workspace runs only that query. Semicolons inside quotes,
 * comments and Jinja (`{{ }}`, `{% %}`, `{# #}`) don't split.
 */
export interface SqlStatement {
  /** Offset of the statement's first character (after the previous `;`). */
  start: number;
  /** Offset just past the terminating `;` (or the end of the text). */
  end: number;
  /** Statement text without the trailing `;`, trimmed. */
  text: string;
}

const BLOCK_CLOSERS: Record<string, string> = {
  '/*': '*/',
  '{{': '}}',
  '{%': '%}',
  '{#': '#}',
};

/** Offset of the first `;` outside quotes/comments/Jinja at or after `from`, or -1. */
function nextSeparator(sql: string, from: number): number {
  let i = from;
  while (i < sql.length) {
    const ch = sql[i];
    const two = sql.slice(i, i + 2);
    if (ch === ';') return i;
    if (two === '--') {
      const nl = sql.indexOf('\n', i);
      i = nl === -1 ? sql.length : nl + 1;
    } else if (BLOCK_CLOSERS[two]) {
      const close = sql.indexOf(BLOCK_CLOSERS[two], i + 2);
      i = close === -1 ? sql.length : close + 2;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      i = skipQuoted(sql, i, ch);
    } else {
      i += 1;
    }
  }
  return -1;
}

/** Index just past the closing quote (a doubled quote is an escaped quote). */
function skipQuoted(sql: string, openAt: number, quote: string): number {
  let i = openAt + 1;
  while (i < sql.length) {
    if (sql[i] === quote) {
      if (sql[i + 1] === quote) { i += 2; continue; }
      return i + 1;
    }
    i += 1;
  }
  return sql.length;
}

/** True when the text holds something other than whitespace and comments. */
function hasCode(text: string): boolean {
  return text.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim() !== '';
}

export function splitSqlStatements(sql: string): SqlStatement[] {
  const statements: SqlStatement[] = [];
  let start = 0;
  while (start <= sql.length) {
    const sep = nextSeparator(sql, start);
    const stop = sep === -1 ? sql.length : sep;
    const end = sep === -1 ? sql.length : sep + 1;
    statements.push({ start, end, text: sql.slice(start, stop).trim() });
    if (sep === -1) break;
    start = end;
  }
  return statements;
}

/** Where a statement's text (trimmed, without the `;`) sits in the SQL. */
export interface StatementRange {
  start: number;
  end: number;
  text: string;
}

function trimmedRange(sql: string, s: SqlStatement): StatementRange {
  const stop = sql[s.end - 1] === ';' ? s.end - 1 : s.end;
  const raw = sql.slice(s.start, stop);
  const lead = raw.length - raw.trimStart().length;
  return { start: s.start + lead, end: s.start + lead + s.text.length, text: s.text };
}

/**
 * The statement the cursor is in. A cursor right after a `;` belongs to the
 * statement that `;` ends. On a blank stretch with no statement (e.g. after the
 * last `;`), the nearest statement before it, else after it. null when there's none.
 */
export function statementRangeAtOffset(sql: string, offset: number): StatementRange | null {
  const withCode = splitSqlStatements(sql).filter((s) => hasCode(s.text));
  if (withCode.length === 0) return null;
  const hit = withCode.find((s) => offset >= s.start && offset <= s.end)
    ?? [...withCode].reverse().find((s) => s.end <= offset)
    ?? withCode[0];
  return trimmedRange(sql, hit);
}

/** The text of the statement the cursor is in ('' when there's none). */
export function statementAtOffset(sql: string, offset: number): string {
  return statementRangeAtOffset(sql, offset)?.text ?? '';
}
