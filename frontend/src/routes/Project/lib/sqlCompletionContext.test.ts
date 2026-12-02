import { describe, expect, it } from 'vitest';
import { sqlCompletionContext } from './sqlCompletionContext';

describe('sqlCompletionContext', () => {
  it.each([
    'select ',
    'select id, ',
    'select max(',
    'select max(am',
    'select count( ',
    'select distinct ',
    'select distinct cust',
    'select coalesce(a, ',
    'select o.',
    'select a from t where x = ',
    'select a from t where x in (',
    'select case when ',
    'select case when a then ',
    'select sum(a) from t group by 1 having ',
    'select row_number() over (partition by ',
    'select a + ',
    'select\n  ',
    'select distinct\n    cu',
  ])('offers columns after %j', (text) => {
    expect(sqlCompletionContext(text)).toBe('column');
  });

  it.each(['select a from ', 'select a from ord', 'select * from t join ', 'select *\nfrom\n  ord'])(
    'offers tables after %j',
    (text) => {
      expect(sqlCompletionContext(text)).toBe('table');
    },
  );

  it.each(['', 'sel', 'select * from (', 'select * from t join (', 'select a from t limit 10'])(
    'offers nothing after %j',
    (text) => {
      expect(sqlCompletionContext(text)).toBeNull();
    },
  );

  it('does not treat keywords inside identifiers as triggers', () => {
    expect(sqlCompletionContext('select a from brand_')).toBe('table');
    expect(sqlCompletionContext('select a from t limit 10 offset')).toBeNull();
  });
});
