// The DAG's fuzzy search bar (plan 35): node names and column names, documented or not.
// No app imports beyond fuzzyMatch: also bundled into the HTML export (dagExport/queryRuntime.ts).
import { COLUMN_OFFSET, matchTier } from '../../../lib/fuzzyMatch';

export interface SearchableNode {
  unique_id: string;
  name: string;
  resource_type: string;
  source_name: string | null;
  columns: Array<{ name: string }>;
}

export interface SearchMatch {
  /** Lower is better: the worst of the terms' best scores. */
  score: number;
  /** Columns that matched a term the node's name didn't (shown highlighted, list expanded). */
  columns: string[];
}

function nameTier(node: SearchableNode, term: string): number | null {
  const tiers = [matchTier(node.name, term)];
  if (node.resource_type === 'source' && node.source_name) tiers.push(matchTier(`${node.source_name}.${node.name}`, term));
  const found = tiers.filter((t): t is number => t !== null);
  return found.length > 0 ? Math.min(...found) : null;
}

/** Search terms: whitespace separates, and every term must match the node's name or a column. */
export function searchTerms(query: string): string[] {
  return query.trim().split(/\s+/).filter((t) => t !== '');
}

/** The nodes matching every term, with their score and matched columns. Empty query → empty map. */
export function searchGraph(nodes: SearchableNode[], query: string): Map<string, SearchMatch> {
  const terms = searchTerms(query);
  const out = new Map<string, SearchMatch>();
  if (terms.length === 0) return out;
  for (const node of nodes) {
    let worst = 0;
    const columns = new Set<string>();
    let matched = true;
    for (const term of terms) {
      const byName = nameTier(node, term);
      let best = byName;
      if (byName === null) {
        for (const col of node.columns) {
          const tier = matchTier(col.name, term);
          if (tier === null) continue;
          columns.add(col.name);
          if (best === null || tier + COLUMN_OFFSET < best) best = tier + COLUMN_OFFSET;
        }
      }
      if (best === null) {
        matched = false;
        break;
      }
      worst = Math.max(worst, best);
    }
    if (matched) out.set(node.unique_id, { score: worst, columns: [...columns] });
  }
  return out;
}
