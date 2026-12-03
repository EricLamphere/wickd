import { describe, expect, it } from 'vitest';
import cases from './fuzzyCases.json';
import { matchTier } from './fuzzyMatch';

describe('matchTier (shared cases with backend/app/projects/fuzzy.py)', () => {
  for (const [text, query, tier] of cases.cases as Array<[string, string, number | null]>) {
    it(`${JSON.stringify(text)} ~ ${JSON.stringify(query)} → ${tier}`, () => {
      expect(matchTier(text, query)).toBe(tier);
    });
  }
});
