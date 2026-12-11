import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('toCsv', () => {
  it('quotes commas, quotes and line breaks, and leaves nulls empty', () => {
    expect(toCsv(['a', 'b'], [['x,y', null]])).toBe('a,b\n"x,y",');
    expect(toCsv(['a'], [['say "hi"'], ['two\nlines']])).toBe('a\n"say ""hi"""\n"two\nlines"');
  });

  it('keeps zero and false, and writes nested values as JSON', () => {
    expect(toCsv(['n', 'b', 'j'], [[0, false, { k: 1 }]])).toBe('n,b,j\n0,false,"{""k"":1}"');
  });
});
