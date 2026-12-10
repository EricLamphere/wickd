// Geometry for charts over time drawn as vertical bars: the time series widget's "Bars" style
// (Recharts) and the metric summary's trend (a small stretched SVG). Pure; tested in
// periodBars.test.ts.

const DAY_MS = 86_400_000;
const GRAIN_DAYS: Record<string, number> = { day: 1, week: 7, month: 28, quarter: 90, year: 365 };
/** The empty part of a period's slot on each side of its bars. */
const MARGIN = 0.1;

/**
 * The time axis' domain for bars: half a slot beyond the first and last periods, so their bars
 * aren't cut in half. A slot is the smallest distance between periods (one grain for a single one).
 */
export function barDomain(xs: readonly number[], grain: string): [number, number] {
  if (!xs.length) return [0, 0];
  const gaps = xs.slice(1).map((x, i) => x - xs[i]).filter((g) => g > 0);
  const slot = gaps.length ? Math.min(...gaps) : (GRAIN_DAYS[grain] ?? 1) * DAY_MS;
  return [xs[0] - slot / 2, xs[xs.length - 1] + slot / 2];
}

export interface Rect { x: number; y: number; width: number; height: number }

export interface TrendBars {
  /** width of one period's slot */
  slot: number;
  current: Rect[];
  /** beside each current bar; null where the previous period has no value */
  previous: (Rect | null)[];
}

/** Bars for `values` in a `width` × `height` box from a shared zero line, each with its previous period's beside it. */
export function trendBars(values: readonly number[], previous: readonly (number | null)[], width: number, height: number): TrendBars {
  const compared = previous.filter((v): v is number => v !== null);
  const top = Math.max(0, ...values, ...compared);
  const bottom = Math.min(0, ...values, ...compared);
  const span = top - bottom || 1;
  const y = (v: number) => ((top - v) / span) * height;
  const slot = width / Math.max(1, values.length);
  const barWidth = (slot * (1 - 2 * MARGIN)) / (compared.length ? 2 : 1);
  const bar = (v: number, i: number, offset: number): Rect => ({
    x: slot * i + slot * MARGIN + offset, y: y(Math.max(v, 0)), width: barWidth, height: Math.abs(y(v) - y(0)),
  });
  return {
    slot,
    current: values.map((v, i) => bar(v, i, 0)),
    previous: values.map((_, i) => {
      const v = previous[i] ?? null;
      return v === null ? null : bar(v, i, barWidth);
    }),
  };
}
