import { relativeTime } from './relativeTime';

/** After this long, the catalog is shown as possibly out of date. */
export const CATALOG_STALE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export type CatalogNoticeTone = 'muted' | 'warn';

export interface CatalogNotice {
  tone: CatalogNoticeTone;
  /** Short text for the DAG pill. */
  text: string;
  /** Hover text: where undocumented columns come from and how to refresh them. */
  title: string;
}

const REFRESH_HINT =
  'Run Generate docs (or the init pipeline’s dbt docs generate step) to refresh them; columns added since then won’t show until you do.';

/**
 * What the DAG says about the catalog.json undocumented columns come from (plan 35).
 * `generatedAt` is GraphDto.catalog_generated_at: null when there's no catalog, undefined
 * before the graph loads. Pro users also get undocumented columns from column lineage for
 * nodes the catalog doesn't have.
 */
export function catalogNotice(
  generatedAt: string | null | undefined,
  opts: { pro: boolean; now?: number },
): CatalogNotice | null {
  if (generatedAt === undefined) return null;
  const now = opts.now ?? Date.now();
  const lineageNote = opts.pro
    ? ' With Pro, models the catalog doesn’t cover get their columns from column lineage instead.'
    : '';

  if (generatedAt === null) {
    return {
      tone: 'warn',
      text: 'No catalog.json: undocumented columns aren’t shown',
      title:
        'Undocumented columns (in the warehouse but not your schema YAML) come from catalog.json, written by dbt docs generate. '
        + 'Run Generate docs (or the init pipeline’s dbt docs generate step) to show them.'
        + lineageNote,
    };
  }

  const at = new Date(generatedAt).getTime();
  if (Number.isNaN(at)) {
    return {
      tone: 'muted',
      text: 'Undocumented columns from catalog.json',
      title: `Undocumented columns come from catalog.json. ${REFRESH_HINT}${lineageNote}`,
    };
  }
  const stale = now - at > CATALOG_STALE_DAYS * DAY_MS;
  return {
    tone: stale ? 'warn' : 'muted',
    text: `Undocumented columns from catalog.json · ${relativeTime(generatedAt, now)}`,
    title:
      `Undocumented columns come from catalog.json, generated ${new Date(generatedAt).toLocaleString()}. `
      + REFRESH_HINT
      + lineageNote,
  };
}

/**
 * Projects whose DAG catalog notice was closed with its ×. Kept in memory only, so the notice
 * comes back in the next session or after the app reloads.
 */
const dismissedProjects = new Set<number>();

export function dismissCatalogNotice(projectId: number): void {
  dismissedProjects.add(projectId);
}

export function isCatalogNoticeDismissed(projectId: number): boolean {
  return dismissedProjects.has(projectId);
}
