// Which wickd dashboards show each metric, for the Impact tab's metric rows.
import type { DashboardSummaryDto } from '../../../lib/dashboardsApi';

export interface DashboardRef {
  slug: string;
  title: string;
}

/** metric name → the dashboards whose widgets show it (unreadable files skipped), sorted by title. */
export function dashboardsByMetric(
  dashboards: readonly Pick<DashboardSummaryDto, 'slug' | 'title' | 'metrics' | 'error'>[],
): ReadonlyMap<string, readonly DashboardRef[]> {
  const out = new Map<string, DashboardRef[]>();
  for (const d of dashboards) {
    if (d.error) continue;
    const ref = { slug: d.slug, title: d.title || d.slug };
    for (const metric of new Set(d.metrics ?? [])) {
      out.set(metric, [...(out.get(metric) ?? []), ref]);
    }
  }
  return new Map(
    [...out].map(([metric, refs]) => [metric, [...refs].sort((a, b) => a.title.localeCompare(b.title))]),
  );
}

export function dashboardUrl(projectId: number, slug: string): string {
  return `/projects/${projectId}/metrics?tab=dashboards&dashboard=${encodeURIComponent(slug)}`;
}

/** "Revenue overview" for one, "3 dashboards" for several. */
export function dashboardsLabel(refs: readonly DashboardRef[]): string {
  return refs.length === 1 ? refs[0].title : `${refs.length} dashboards`;
}
