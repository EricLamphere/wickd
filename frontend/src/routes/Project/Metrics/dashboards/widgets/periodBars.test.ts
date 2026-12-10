import { describe, expect, it } from 'vitest';
import { barDomain, trendBars } from './periodBars';

const DAY = 86_400_000;

describe('barDomain', () => {
  it('adds half of the smallest gap on both sides', () => {
    expect(barDomain([0, DAY, 2 * DAY], 'day')).toEqual([-DAY / 2, 2.5 * DAY]);
    expect(barDomain([0, 31 * DAY, 59 * DAY], 'month')).toEqual([-14 * DAY, 73 * DAY]); // Jan, Feb, Mar
    expect(barDomain([0, 3 * DAY, 4 * DAY], 'day')).toEqual([-DAY / 2, 4.5 * DAY]); // missing days
  });

  it('gives a single period one grain, and nothing an empty domain', () => {
    expect(barDomain([10 * DAY], 'week')).toEqual([6.5 * DAY, 13.5 * DAY]);
    expect(barDomain([], 'day')).toEqual([0, 0]);
  });
});

describe('trendBars', () => {
  it('fills each slot with one bar from zero', () => {
    const { slot, current, previous } = trendBars([5, 10], [null, null], 100, 40);
    expect(slot).toBe(50);
    expect(current).toEqual([{ x: 5, y: 20, width: 40, height: 20 }, { x: 55, y: 0, width: 40, height: 40 }]);
    expect(previous).toEqual([null, null]);
  });

  it('puts the previous period beside it on the same scale, skipping missing values', () => {
    const { current, previous } = trendBars([5, 10], [20, null], 100, 40);
    expect(current[0]).toEqual({ x: 5, y: 30, width: 20, height: 10 });
    expect(previous).toEqual([{ x: 25, y: 0, width: 20, height: 40 }, null]);
  });

  it('hangs negative values below the zero line, and survives all zeros', () => {
    const { current } = trendBars([10, -10], [], 100, 40);
    expect(current.map((b) => [b.y, b.height])).toEqual([[0, 20], [20, 20]]);
    expect(trendBars([0, 0], [], 100, 40).current.every((b) => b.height === 0)).toBe(true);
  });
});
