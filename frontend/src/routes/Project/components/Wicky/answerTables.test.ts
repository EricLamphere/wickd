import { describe, expect, it } from 'vitest';
import { answerSegments, repeatsResults, splitAnswer } from './answerTables';

const TABLE = '| status | n |\n|---|---:|\n| **placed** | 1,200 |\n| null | 3 |';
const RESULTS = [['placed', 1200], [null, 3]];

describe('splitAnswer', () => {
  it('separates tables from the text around them', () => {
    expect(splitAnswer(`Most are placed.\n\n${TABLE}\n\nThe rest are not.`)).toEqual([
      { kind: 'markdown', text: 'Most are placed.\n' },
      { kind: 'table', columns: ['status', 'n'], rows: [['placed', '1,200'], ['null', '3']] },
      { kind: 'markdown', text: '\nThe rest are not.' },
    ]);
  });

  it('leaves code blocks and prose with pipes alone', () => {
    const text = `\`\`\`\n${TABLE}\n\`\`\`\nUse a || b.`;
    expect(splitAnswer(text)).toEqual([{ kind: 'markdown', text }]);
  });

  it('reads escaped pipes and short rows', () => {
    expect(splitAnswer('a | b\n--- | ---\nx\\|y |')).toEqual([{ kind: 'table', columns: ['a', 'b'], rows: [['x|y', '']] }]);
  });

  it('holds back a table still being written', () => {
    expect(splitAnswer('Here:\n| status | n', true)).toEqual([{ kind: 'markdown', text: 'Here:' }]);
    expect(splitAnswer('Here:\n| status | n |\n|--', true)).toEqual([{ kind: 'markdown', text: 'Here:' }]);
    expect(splitAnswer('Here:\n| status | n')).toHaveLength(1);
  });
});

describe('repeatsResults', () => {
  it('matches formatted and rounded numbers', () => {
    expect(repeatsResults({ columns: ['s', 'v'], rows: [['Placed', '$1,200'], ['x', '3.33']] }, [['placed', 1200], ['x', '3.3333']])).toBe(true);
  });

  it('keeps a table with values the results do not have', () => {
    expect(repeatsResults({ columns: ['s', 'share'], rows: [['placed', '99.8%']] }, RESULTS)).toBe(false);
  });
});

describe('answerSegments', () => {
  it('drops a table that repeats the results and keeps the text', () => {
    expect(answerSegments(`Most are placed.\n${TABLE}`, [RESULTS])).toEqual([{ kind: 'markdown', text: 'Most are placed.' }]);
  });

  it('keeps tables when no query was run', () => {
    expect(answerSegments(TABLE, []).map((s) => s.kind)).toEqual(['table']);
  });
});
