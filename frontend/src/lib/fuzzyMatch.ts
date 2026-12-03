// Fuzzy matching for model / column search (plan 35): the DAG's search bar, the project home
// page and (via its Python twin, backend/app/projects/fuzzy.py) the home page's search.
// Both are checked against fuzzyCases.json so they rank the same way. No app imports: also
// bundled into the HTML export.

/** Lower is better. */
export const TIER = { exact: 0, prefix: 1, substring: 2, fuzzy: 3 } as const;
/** Added to a column match's tier, so a node's name always outranks its columns. */
export const COLUMN_OFFSET = 4;

const SEPARATORS = new Set(['_', '.', '-', '/', ' ', ':']);
/** Shorter queries only match exactly, as a prefix or as a substring. */
const MIN_FUZZY_LENGTH = 3;

const isDigit = (c: string) => c >= '0' && c <= '9';
const isLower = (c: string) => c >= 'a' && c <= 'z';
const isUpper = (c: string) => c >= 'A' && c <= 'Z';

/** Where a word starts: the beginning, after a separator, a letter↔digit change, or camelCase. */
function isBoundary(text: string, i: number): boolean {
  if (i === 0) return true;
  const prev = text[i - 1];
  const cur = text[i];
  if (SEPARATORS.has(cur)) return false;
  if (SEPARATORS.has(prev)) return true;
  if (isDigit(prev) !== isDigit(cur)) return true;
  return isLower(prev) && isUpper(cur);
}

/**
 * Whether the query's letters appear in order as pieces that each start a word:
 * `stgord` → `stg_orders`, `fctrev` → `fct_revenue`, `custid` → `customer_id`.
 */
function wordStartsMatch(text: string, query: string): boolean {
  const lower = text.toLowerCase();
  const q = [...query.toLowerCase()].filter((c) => !SEPARATORS.has(c)).join('');
  if (q.length < MIN_FUZZY_LENGTH) return false;
  const starts: number[] = [];
  for (let i = 0; i < text.length; i += 1) if (isBoundary(text, i)) starts.push(i);
  const failed = new Set<string>();
  const match = (qi: number, from: number): boolean => {
    if (qi === q.length) return true;
    const key = `${qi}:${from}`;
    if (failed.has(key)) return false;
    for (const b of starts) {
      if (b < from) continue;
      let len = 0;
      while (qi + len < q.length && b + len < lower.length && lower[b + len] === q[qi + len]) len += 1;
      for (let l = len; l >= 1; l -= 1) {
        if (match(qi + l, b + l)) return true;
      }
    }
    failed.add(key);
    return false;
  };
  return match(0, 0);
}

/** How well `text` matches `query` (a TIER value), or null. Case-insensitive. */
export function matchTier(text: string, query: string): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const t = text.toLowerCase();
  if (t === q) return TIER.exact;
  if (t.startsWith(q)) return TIER.prefix;
  if (t.includes(q)) return TIER.substring;
  return wordStartsMatch(text, q) ? TIER.fuzzy : null;
}
