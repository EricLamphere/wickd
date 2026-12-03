import { useRef, useState } from 'react';
import { AlertCircle, CornerDownLeft, Info, Search, Terminal } from 'lucide-react';
import type { SelectResult } from '../lib/dbtSelect';
import type { DbtSelectState } from '../lib/useDagSelection';
import { barSizes, type BarId, type BarSize } from '../lib/dagSearchLayout';
import { NO_AUTOCORRECT } from '../Metrics/lib/searchInput';

interface DagQueryBarsProps {
  selector: string;
  search: string;
  onSelectorChange: (value: string) => void;
  onSearchChange: (value: string) => void;
  selection: SelectResult | null;
  dbt: DbtSelectState;
  onSubmitSelector: () => void;
  /** Nodes the search matched (before the Filters menu); null while the search bar is empty. */
  searchMatchCount: number | null;
}

const BAR_STYLE: Record<BarSize, React.CSSProperties> = {
  full: { flex: '1 1 0%' },
  half: { flex: '1 1 0%' },
  mini: { flex: '0 0 7.5rem' },
};

function selectorStatus(selection: SelectResult | null, dbt: DbtSelectState, onSubmit: () => void) {
  if (selection?.error) {
    return <span title={selection.error}><AlertCircle size={13} className="text-red-400" /></span>;
  }
  if (dbt.needed) {
    if (dbt.pending) return <span className="text-[10px] text-brand-400 whitespace-nowrap">dbt ls…</span>;
    if (dbt.error) return <span title={dbt.error}><AlertCircle size={13} className="text-red-400" /></span>;
    if (dbt.submitted && dbt.elapsedMs !== null) {
      return (
        <span className="text-[10px] text-gray-500 whitespace-nowrap" title="Evaluated by dbt ls against your state source">
          dbt ls · {(dbt.elapsedMs / 1000).toFixed(1)}s
        </span>
      );
    }
    return (
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onSubmit}
        title="state:, result: and source_status: need dbt: press Enter to run dbt ls against your state source"
        className="flex items-center gap-1 px-1.5 rounded text-[10px] text-amber-300 bg-amber-950/40 border border-amber-900/60 whitespace-nowrap"
      >
        <CornerDownLeft size={10} /> dbt ls
      </button>
    );
  }
  if (selection && selection.notices.length > 0) {
    return <span title={selection.notices.join('\n')}><Info size={13} className="text-gray-500" /></span>;
  }
  return null;
}

/**
 * The DAG's two filter bars (plan 35): a dbt selector (exact `dbt ls` semantics) and a fuzzy search
 * over node and column names that narrows it. The focused bar expands and the other collapses;
 * unfocused, a lone filled bar stays wide so it's clear which one filters the DAG.
 */
export function DagQueryBars({
  selector, search, onSelectorChange, onSearchChange, selection, dbt, onSubmitSelector, searchMatchCount,
}: DagQueryBarsProps) {
  const [focused, setFocused] = useState<BarId | null>(null);
  const refs = { selector: useRef<HTMLInputElement>(null), search: useRef<HTMLInputElement>(null) };
  const sizes = barSizes({ focused, selector, search });
  const hasError = !!selection?.error || !!dbt.error;

  const onKeyDown = (bar: BarId) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && bar === 'selector') onSubmitSelector();
    if (e.key === 'Escape') {
      const value = bar === 'selector' ? selector : search;
      if (value) (bar === 'selector' ? onSelectorChange : onSearchChange)('');
      else refs[bar].current?.blur();
    }
  };

  const shell = (bar: BarId, invalid: boolean) => ({
    style: { ...BAR_STYLE[sizes[bar]], transition: 'flex 200ms ease' },
    onMouseDown: (e: React.MouseEvent) => {
      if (e.target !== refs[bar].current) {
        e.preventDefault();
        refs[bar].current?.focus();
      }
    },
    className: `flex items-center gap-1.5 min-w-0 px-2.5 bg-surface-elevated border rounded cursor-text ${
      invalid ? 'border-red-700' : 'border-gray-700'} focus-within:ring-1 focus-within:ring-brand-500`,
  });

  return (
    <div className="flex flex-1 min-w-[260px] gap-1.5">
      <div {...shell('selector', hasError)} title={sizes.selector === 'mini' && selector ? selector : undefined}>
        <Terminal size={12} className="text-gray-500 shrink-0" />
        <input
          ref={refs.selector}
          type="text"
          value={selector}
          onChange={(e) => onSelectorChange(e.target.value)}
          onFocus={() => setFocused('selector')}
          onBlur={() => setFocused((f) => (f === 'selector' ? null : f))}
          onKeyDown={onKeyDown('selector')}
          placeholder={sizes.selector === 'mini' ? 'Selector' : 'dbt selector: +model tag:nightly --exclude …'}
          aria-label="dbt selector"
          {...NO_AUTOCORRECT}
          className="flex-1 min-w-0 py-1.5 bg-transparent font-mono text-xs text-gray-100 placeholder-gray-500 placeholder:font-sans focus:outline-none"
        />
        {sizes.selector !== 'mini' && selectorStatus(selection, dbt, onSubmitSelector)}
      </div>
      <div {...shell('search', false)} title={sizes.search === 'mini' && search ? search : undefined}>
        <Search size={12} className="text-gray-500 shrink-0" />
        <input
          ref={refs.search}
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          onFocus={() => setFocused('search')}
          onBlur={() => setFocused((f) => (f === 'search' ? null : f))}
          onKeyDown={onKeyDown('search')}
          placeholder={sizes.search === 'mini' ? 'Search' : 'Search models & columns…'}
          aria-label="Search models and columns"
          {...NO_AUTOCORRECT}
          className="flex-1 min-w-0 py-1.5 bg-transparent text-sm text-gray-100 placeholder-gray-500 focus:outline-none"
        />
        {sizes.search !== 'mini' && searchMatchCount !== null && (
          <span className="text-[10px] text-gray-500 shrink-0 whitespace-nowrap">
            {searchMatchCount} {searchMatchCount === 1 ? 'match' : 'matches'}
          </span>
        )}
      </div>
    </div>
  );
}
