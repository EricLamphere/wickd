// Data for the Metrics page: the semantic catalog and the active dbt target.
import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { semanticApi } from '../../../lib/semanticApi';
import { useProjectEvents } from '../../../lib/sse';

/** Query keys that hold what dbt parsed for the semantic layer. */
const semanticKeys = (projectId: number) => [['semantic-catalog', projectId], ['semantic-status', projectId]];

/**
 * Mounted once in ProjectLayout: a parse (graph_changed) marks the catalog and status stale
 * even while the Metrics page is closed, so metrics added from another page (Wicky's
 * semantic draft, a YAML edit in Files) show up when it opens instead of the cached list.
 */
export function useSemanticCacheSync(projectId: number) {
  const qc = useQueryClient();
  useProjectEvents(projectId, useCallback((event) => {
    if (event.type !== 'graph_changed') return;
    for (const queryKey of semanticKeys(projectId)) qc.invalidateQueries({ queryKey });
  }, [projectId, qc]));
}

/** Re-read the semantic catalog and status now (the Metrics sidebar's refresh button). */
export function useRefreshSemanticCatalog(projectId: number) {
  const qc = useQueryClient();
  return useCallback(
    () => Promise.all(semanticKeys(projectId).map((queryKey) => qc.invalidateQueries({ queryKey }))),
    [projectId, qc],
  );
}

/** ['semantic-catalog', id]: metrics, their group-bys and saved queries; refetched after a parse (useSemanticCacheSync). */
export function useSemanticCatalog(projectId: number, enabled: boolean) {
  return useQuery({
    queryKey: ['semantic-catalog', projectId],
    queryFn: () => semanticApi.catalog(projectId),
    enabled: enabled && !!projectId,
    retry: false,
    staleTime: 60_000,
  });
}

/** ['dbt-target', id]: the active target, shown on the Run button (shared with the Header). */
export function useActiveTarget(projectId: number) {
  return useQuery({
    queryKey: ['dbt-target', projectId],
    queryFn: () => api.profiles.getDbtTarget(projectId),
    enabled: !!projectId,
    refetchInterval: false,
  });
}
