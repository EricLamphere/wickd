import { describe, expect, it } from 'vitest';
import { splitSqlStatements, statementAtOffset, statementRangeAtOffset } from './sqlStatements';

const TWO = [
  '',
  '',
  'select *',
  "from {{ ref('mart_customer_360') }}",
  'limit 10;',
  '',
  '',
  'select max(avg_session_duration_sec)',
  "from {{ ref('mart_web_analytics') }}",
  '',
].join('\n');

const FIRST = "select *\nfrom {{ ref('mart_customer_360') }}\nlimit 10";
const SECOND = "select max(avg_session_duration_sec)\nfrom {{ ref('mart_web_analytics') }}";

describe('statementAtOffset', () => {
  it('picks the first query when the cursor is on its first line', () => {
    expect(statementAtOffset(TWO, TWO.indexOf('select *') + 'select *'.length)).toBe(FIRST);
  });

  it('picks the first query when the cursor is just after its semicolon', () => {
    expect(statementAtOffset(TWO, TWO.indexOf(';') + 1)).toBe(FIRST);
  });

  it('picks the second query when the cursor is inside it', () => {
    expect(statementAtOffset(TWO, TWO.indexOf('max(') + 4)).toBe(SECOND);
  });

  it('runs the only statement when there is no semicolon', () => {
    expect(statementAtOffset('select 1', 3)).toBe('select 1');
  });

  it('falls back to the previous statement on a blank stretch after the last semicolon', () => {
    const sql = 'select 1;\nselect 2;\n\n\n';
    expect(statementAtOffset(sql, sql.length)).toBe('select 2');
  });

  it('ignores comment-only stretches', () => {
    const sql = 'select 1;\n-- just a note\n';
    expect(statementAtOffset(sql, sql.length)).toBe('select 1');
  });

  it('returns empty for empty or whitespace-only text', () => {
    expect(statementAtOffset('', 0)).toBe('');
    expect(statementAtOffset('  \n ;\n', 2)).toBe('');
  });
});

describe('splitSqlStatements', () => {
  it('does not split on semicolons inside strings, comments or Jinja', () => {
    const sql = [
      "select 'a;b' as s, \"we;ird\" as q -- note; here",
      '/* block; comment */',
      "from {{ ref('x;y') }} {% if a; %}{% endif %} {# c; #}",
      ";select 'it''s; fine'",
    ].join('\n');
    const texts = splitSqlStatements(sql).map((s) => s.text);
    expect(texts).toHaveLength(2);
    expect(texts[1]).toBe("select 'it''s; fine'");
  });
});

describe('statementRangeAtOffset', () => {
  it('returns the offsets of the trimmed statement text', () => {
    const r = statementRangeAtOffset(TWO, TWO.indexOf('max('));
    expect(r).not.toBeNull();
    expect(TWO.slice(r!.start, r!.end)).toBe(SECOND);
    const first = statementRangeAtOffset(TWO, 2)!;
    expect(TWO.slice(first.start, first.end)).toBe(FIRST);
  });

  it('returns null when there is no statement', () => {
    expect(statementRangeAtOffset('  ;  ', 1)).toBeNull();
  });
});
