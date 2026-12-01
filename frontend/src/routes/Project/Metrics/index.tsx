// Metrics page (/projects/:id/metrics): Explore tab — with nothing asked for, the metric index
// (explore/MetricIndex); `?metric=<name>`, a metric's page (explore/MetricPage, plan 13);
// `?view=query&w=<widget>`, the query view (explore/ExploreView) in a modal over that page
// (explore/ExploreModal; closing it returns to the page): one widget of any dashboard type,
// configured in the dashboards' settings pane. Older links' query params become that widget on
// arrival (lib/exploreWidget.ts). Back/forward steps index → page → query.
// Dashboards tab (?tab=dashboards): metric queries pinned as tiles, YAML files in the project (dashboards/).
// Monitors tab (?tab=monitors, Pro): metrics watched for anomalies (monitors/).
// Notes tab (?tab=notes): metric notes, Markdown files in the project (notes/, plan 30).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import type { DashboardWidget } from '../../../lib/dashboardsApi';
import { semanticErrorBody, type CatalogSavedQuery, type SemanticCatalogDto } from '../../../lib/semanticApi';
import { useSemanticStatus } from '../components/semantic/useSemantic';
import NavRail from '../components/NavRail';
import { useOpenInFiles } from '../lib/openInFiles';
import { useUrlTab } from '../../../lib/useUrlTab';
import type { MonitorDraft } from './monitors/CreateMonitorDialog';
import { MonitorsTab } from './monitors/MonitorsTab';
import { NotesTab } from './notes/NotesTab';
import { widgetFromQuery, widgetTitle } from './dashboards/dashboardModel';
import { DashboardsTab } from './dashboards/DashboardsTab';
import { ProLabel } from '../../../components/ProLabel';
import { PageHeader } from '../components/PageHeader';
import { DraftFromModel } from './DraftFromModel';
import { MetricQueryActivity } from './MetricQueryActivity';
import { MetricsSidebar } from './MetricsSidebar';
import { MetricsUnavailable } from './MetricsUnavailable';
import {
  clearExplore, exploreBase, isExploreView, readExploreWidget, widgetFromLegacy, writeExploreWidget,
} from './lib/exploreWidget';
import { readCompare, writeCompare, type CompareState } from './lib/compareView';
import { ExploreModal } from './explore/ExploreModal';
import { ExploreView } from './explore/ExploreView';
import { MetricIndex } from './explore/MetricIndex';
import { MetricPage } from './explore/MetricPage';
import { useMetricPeriod } from './explore/useMetricPages';
import { useActiveTarget, useRefreshSemanticCatalog, useSemanticCatalog } from './useMetricExplorer';

function errorText(err: unknown): string | null {
  if (!err) return null;
  return semanticErrorBody(err)?.message ?? (err instanceof Error ? err.message : String(err));
}

function labelsFor(catalog: SemanticCatalogDto | undefined): Map<string, string> {
  const labels = new Map<string, string>();
  for (const m of catalog?.metrics ?? []) if (m.label) labels.set(m.name, m.label);
  for (const q of catalog?.saved_queries ?? []) labels.set(`saved:${q.name}`, q.label || q.name);
  return labels;
}

export default function MetricsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const id = Number(projectId);
  return (
    <div className="flex h-full overflow-hidden">
      <NavRail projectId={id} current="metrics" />
      <div className="flex-1 min-w-0 overflow-hidden"><MetricsContent id={id} /></div>
    </div>
  );
}

function MetricsContent({ id }: { id: number }) {
  const { data: status, isLoading, error } = useSemanticStatus(id);
  const ready = !!status?.available && status.can_query;
  const catalogQuery = useSemanticCatalog(id, ready);

  if (isLoading) return <p className="p-6 text-xs text-gray-500">Loading…</p>;
  if (error || !status) return <p className="p-6 text-xs text-red-400">Couldn't load the semantic layer status: {errorText(error)}</p>;
  if (status.counts.metrics === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 h-full p-8 text-center">
        <h2 className="text-sm font-medium text-gray-200">No metrics set up in this project yet</h2>
        <p className="max-w-md text-xs text-gray-500">Define semantic models and metrics in YAML and they show up here after dbt parses.</p>
        <DraftFromModel projectId={id} />
      </div>
    );
  }
  if (!ready) return <MetricsUnavailable projectId={id} status={status} />;
  if (catalogQuery.isLoading) return <p className="p-6 text-xs text-gray-500">Loading metrics…</p>;
  if (!catalogQuery.data) return <p className="p-6 text-xs text-red-400">Couldn't load the metrics: {errorText(catalogQuery.error)}</p>;
  return <MetricsTabs projectId={id} catalog={catalogQuery.data} />;
}

const TABS = ['explore', 'dashboards', 'monitors', 'notes'] as const;
const TAB_LABELS = { explore: 'Metrics', dashboards: 'Dashboards', notes: 'Notes' } as const;

function MetricsTabs({ projectId, catalog }: { projectId: number; catalog: SemanticCatalogDto }) {
  const [tab, setTab] = useUrlTab('tab', TABS, 'explore');
  const [, setParams] = useSearchParams();
  const [draft, setDraft] = useState<MonitorDraft | null>(null);
  const labels = useMemo(() => labelsFor(catalog), [catalog]);
  const { data: target } = useActiveTarget(projectId);
  const monitor = (next: MonitorDraft) => { setDraft(next); setTab('monitors'); };
  // A dashboard widget in the explorer (Open in explorer), as it showed there
  const openExplorer = useCallback((widget: DashboardWidget) => {
    setParams((prev) => {
      const base = new URLSearchParams(prev);
      base.delete('metric');
      const next = writeExploreWidget(base, widget);
      next.set('tab', 'explore');
      return next;
    });
  }, [setParams]);
  const openMetricPage = useCallback((metric: string) => {
    setParams((prev) => {
      const next = clearExplore(prev);
      next.set('tab', 'explore');
      next.set('metric', metric);
      next.delete('dashboard');
      return next;
    });
  }, [setParams]);
  const openDashboard = useCallback((slug: string) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', 'dashboards');
      next.set('dashboard', slug);
      return next;
    });
  }, [setParams]);
  return (
    <div className="flex flex-col h-full min-h-0">
      <PageHeader
        page="metrics"
        tabs={{
          active: tab,
          onChange: setTab,
          items: TABS.map((t) => ({ id: t, label: t === 'monitors' ? <ProLabel>Monitors</ProLabel> : TAB_LABELS[t] })),
        }}
      >
        <MetricQueryActivity projectId={projectId} />
      </PageHeader>
      <div className="flex-1 min-h-0 overflow-auto">
        {tab === 'explore' && (
          <Explorer projectId={projectId} catalog={catalog} onMonitor={monitor} onOpenDashboard={openDashboard} onOpenMonitors={() => setTab('monitors')} />
        )}
        {tab === 'dashboards' && (
          <DashboardsTab projectId={projectId} catalog={catalog} labels={labels} target={target?.target ?? null} onOpenExplorer={openExplorer}
            onOpenMetric={openMetricPage} />
        )}
        {tab === 'monitors' && <MonitorsTab projectId={projectId} catalog={catalog} draft={draft} onDraftHandled={() => setDraft(null)} />}
        {tab === 'notes' && <NotesTab projectId={projectId} catalog={catalog} />}
      </div>
    </div>
  );
}

function Explorer({ projectId, catalog, onMonitor, onOpenDashboard, onOpenMonitors }: {
  projectId: number; catalog: SemanticCatalogDto; onMonitor: (draft: MonitorDraft) => void; onOpenDashboard: (slug: string) => void;
  onOpenMonitors: () => void;
}) {
  const [params, setParams] = useSearchParams();
  const [period, setPeriod] = useMetricPeriod(projectId);
  const labels = useMemo(() => labelsFor(catalog), [catalog]);
  const refreshCatalog = useRefreshSemanticCatalog(projectId);
  const catalogFetching = useIsFetching({ queryKey: ['semantic-catalog', projectId] }) > 0;
  const { data: graph } = useQuery({ queryKey: ['graph', projectId], queryFn: () => api.models.graph(projectId) });
  const { open } = useOpenInFiles(projectId);
  const metricNames = useMemo(() => catalog.metrics.map((m) => m.name), [catalog]);
  // the index (nothing asked for) or a metric's page (?metric=); the query view (?view=query&w=,
  // or an older link's query) opens as a modal over the page it came from (or its only metric's)
  const exploring = isExploreView(params);
  const widget = useMemo(() => readExploreWidget(params), [params]);
  const pageMetric = exploring ? exploreBase(params, widget, metricNames) : params.get('metric');

  // An older explorer link (Docs' Explore, ⌘K, Wicky, saved queries): becomes the widget, in place
  useEffect(() => {
    if (exploring && !widget) setParams((prev) => writeExploreWidget(prev, widgetFromLegacy(prev, catalog)), { replace: true });
  }, [exploring, widget, catalog, setParams]);

  const openMetric = useCallback((name: string) => {
    setParams((prev) => {
      const next = clearExplore(prev);
      next.set('metric', name);
      return next;
    });
  }, [setParams]);
  const showIndex = useCallback(() => {
    setParams((prev) => {
      const next = clearExplore(prev);
      next.delete('metric');
      return next;
    });
  }, [setParams]);
  // closing the query view: back to the page under it
  const closeExplore = useCallback(() => {
    if (pageMetric) openMetric(pageMetric); else showIndex();
  }, [pageMetric, openMetric, showIndex]);
  // a new query (from a metric page, a saved query, Impact): compare mode only when asked for
  const explore = useCallback((next: DashboardWidget, cmp: CompareState | null = null) => {
    setParams((prev) => writeCompare(writeExploreWidget(prev, next), cmp));
  }, [setParams]);
  const compare = useMemo(() => readCompare(params), [params]);
  // compare options edits replace the history entry, like widget settings
  const setCompare = useCallback((next: CompareState) => setParams((prev) => writeCompare(prev, next), { replace: true }), [setParams]);
  // settings edits replace the history entry (one per change would bury Back under keystrokes)
  const editWidget = useCallback((next: DashboardWidget) => setParams((prev) => writeExploreWidget(prev, next), { replace: true }), [setParams]);
  const exploreSaved = (q: CatalogSavedQuery) => explore({ ...widgetFromQuery({ saved_query: q.name }, catalog, []), id: 'explore' });

  const metricUid = useMemo(() => {
    const uids = new Map<string, string>();
    for (const n of graph?.nodes ?? []) if (n.resource_type === 'metric' && n.original_file_path) uids.set(n.name, n.unique_id);
    return uids;
  }, [graph]);

  return (
    <div className="flex h-full min-h-0">
      <MetricsSidebar
        catalog={catalog}
        selected={pageMetric}
        savedQuery={null}
        onShowIndex={showIndex}
        indexActive={!pageMetric}
        onSelectMetric={openMetric}
        onRunSaved={exploreSaved}
        onEditSaved={exploreSaved}
        onOpenYaml={(m) => { const uid = metricUid.get(m); if (uid) open(uid); }}
        onRefresh={() => { void refreshCatalog(); }}
        refreshing={catalogFetching}
      />
      {!pageMetric && (
        <main className="flex-1 min-w-0 min-h-0 overflow-auto">
          <MetricIndex projectId={projectId} catalog={catalog} period={period} onPeriod={setPeriod} onOpen={openMetric}
            onExplore={explore} labels={labels} />
        </main>
      )}
      {pageMetric && (
        <main className="flex-1 min-w-0 min-h-0 overflow-auto">
          {catalog.metrics.find((m) => m.name === pageMetric) ? (
            <MetricPage key={pageMetric} projectId={projectId} catalog={catalog} metric={catalog.metrics.find((m) => m.name === pageMetric)!}
              period={period} onPeriod={setPeriod} onIndex={showIndex} onOpenMetric={openMetric} onExplore={explore}
              onRunSaved={(name) => { const q = catalog.saved_queries.find((x) => x.name === name); if (q) exploreSaved(q); }}
              onOpenDashboard={onOpenDashboard} onMonitor={onMonitor} onOpenMonitors={onOpenMonitors} />
          ) : (
            <div className="flex flex-col items-start gap-2 p-5 text-xs text-gray-400">
              <span>There's no metric called <code className="font-mono">{pageMetric}</code> (renamed or removed?).</span>
              <button onClick={showIndex} className="text-brand-300 hover:text-brand-200">All metrics</button>
            </div>
          )}
        </main>
      )}
      {exploring && widget && (
        <ExploreModal title={widgetTitle(widget, labels)} resetKey={JSON.stringify(widget)} onClose={closeExplore}>
          <ExploreView projectId={projectId} catalog={catalog} labels={labels} widget={widget} onChange={editWidget}
            onOpenDashboard={onOpenDashboard} compare={compare} onCompare={setCompare} />
        </ExploreModal>
      )}
    </div>
  );
}
