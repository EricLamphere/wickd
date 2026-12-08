import { describe, expect, it } from 'vitest';
import { dashboardsByMetric, dashboardsLabel, dashboardUrl } from './impactDashboards';

const dash = (slug: string, title: string, metrics: string[], error: string | null = null) => ({ slug, title, metrics, error });

describe('dashboardsByMetric', () => {
  it('maps each metric to the dashboards showing it, sorted by title', () => {
    const map = dashboardsByMetric([
      dash('sales', 'Sales', ['revenue', 'orders']),
      dash('exec', 'Exec overview', ['revenue']),
    ]);
    expect(map.get('revenue')).toEqual([{ slug: 'exec', title: 'Exec overview' }, { slug: 'sales', title: 'Sales' }]);
    expect(map.get('orders')).toEqual([{ slug: 'sales', title: 'Sales' }]);
    expect(map.has('churn')).toBe(false);
  });

  it('skips unreadable files and lists a dashboard once per metric', () => {
    const map = dashboardsByMetric([
      dash('broken', 'Broken', ['revenue'], 'bad yaml'),
      dash('sales', 'Sales', ['revenue', 'revenue']),
    ]);
    expect(map.get('revenue')).toEqual([{ slug: 'sales', title: 'Sales' }]);
  });

  it('falls back to the slug when a dashboard has no title', () => {
    expect(dashboardsByMetric([dash('kpis', '', ['revenue'])]).get('revenue')).toEqual([{ slug: 'kpis', title: 'kpis' }]);
  });
});

describe('dashboardsLabel / dashboardUrl', () => {
  it('names one dashboard and counts several', () => {
    expect(dashboardsLabel([{ slug: 'a', title: 'Sales' }])).toBe('Sales');
    expect(dashboardsLabel([{ slug: 'a', title: 'A' }, { slug: 'b', title: 'B' }])).toBe('2 dashboards');
  });

  it('links to the dashboard on the Metrics page', () => {
    expect(dashboardUrl(4, 'my dash')).toBe('/projects/4/metrics?tab=dashboards&dashboard=my%20dash');
  });
});
