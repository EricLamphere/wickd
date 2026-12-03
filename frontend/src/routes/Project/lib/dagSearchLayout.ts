// Widths of the DAG's two filter bars, the dbt selector and the search (plan 35). The width
// tells the user which bar is filtering the DAG. Shared with the HTML export (queryRuntime.ts).

export type BarId = 'selector' | 'search';
/** `full`: takes the room; `half`: shares it equally; `mini`: collapsed but still clickable. */
export type BarSize = 'full' | 'half' | 'mini';

export interface BarLayoutState {
  focused: BarId | null;
  selector: string;
  search: string;
}

/**
 * - The focused bar is full width and the other collapses.
 * - Unfocused: both filled (or both empty) → equal widths; one filled → that one stays full.
 */
export function barSizes({ focused, selector, search }: BarLayoutState): Record<BarId, BarSize> {
  if (focused === 'selector') return { selector: 'full', search: 'mini' };
  if (focused === 'search') return { selector: 'mini', search: 'full' };
  const hasSelector = selector.trim() !== '';
  const hasSearch = search.trim() !== '';
  if (hasSelector && !hasSearch) return { selector: 'full', search: 'mini' };
  if (hasSearch && !hasSelector) return { selector: 'mini', search: 'full' };
  return { selector: 'half', search: 'half' };
}
