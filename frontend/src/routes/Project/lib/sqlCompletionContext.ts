/**
 * Decides what the SQL Workspace autocomplete should offer at the cursor,
 * from the statement text before it (may span lines).
 */
export type SqlCompletionContext = 'table' | 'column' | null;

/** Keywords after which a column (or expression) is expected. */
const COLUMN_KEYWORDS = [
  'select', 'distinct', 'where', 'on', 'and', 'or', 'not', 'by', 'having',
  'case', 'when', 'then', 'else', 'in', 'like', 'ilike', 'between', 'is',
  'as', 'over', 'partition', 'qualify', 'using', 'set', 'returning',
];

const TABLE_RE = /\b(?:from|join)\s+\w*$/i;
// `from (` / `join (` opens a subquery, not a column list.
const SUBQUERY_RE = /\b(?:from|join)\s*\(\s*\w*$/i;
const COLUMN_KEYWORD_RE = new RegExp(`\\b(?:${COLUMN_KEYWORDS.join('|')})\\s+\\w*$`, 'i');
// Punctuation / operators after which a column can follow: `max(`, `a, `, `t.`, `a = `, `x + `.
const COLUMN_PUNCT_RE = /(?:[(,=<>+\-*/%|]\s*|\.)\w*$/;

export function sqlCompletionContext(textBeforeCursor: string): SqlCompletionContext {
  if (TABLE_RE.test(textBeforeCursor)) return 'table';
  if (SUBQUERY_RE.test(textBeforeCursor)) return null;
  if (COLUMN_KEYWORD_RE.test(textBeforeCursor) || COLUMN_PUNCT_RE.test(textBeforeCursor)) return 'column';
  return null;
}
