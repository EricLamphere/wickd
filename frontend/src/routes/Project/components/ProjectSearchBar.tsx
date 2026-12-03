import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { NodeSearchHit } from '../../../lib/api';
import { isNodeQuery, nodeSearchUrl } from '../../../lib/nodeSearch';
import { NO_AUTOCORRECT } from '../Metrics/lib/searchInput';
import { useNodeSearch } from '../../../lib/useNodeSearch';
import { HitRow } from '../../../components/NodeSearchResults';

interface ProjectSearchBarProps {
  projectId: number;
  onOpen: (url: string) => void;
}

/** True when a key press is aimed at some other text field (so `/` types instead of focusing). */
function typingElsewhere(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
}

function nextIndex(current: number, delta: number, count: number): number {
  if (count === 0) return -1;
  return (current + delta + count) % count;
}

/**
 * The project home page's search (plan 35): this project's models, sources, seeds, snapshots,
 * exposures and columns, documented or not. Enter / click → DAG, ⌘ → Files; `/` focuses it.
 */
export function ProjectSearchBar({ projectId, onOpen }: ProjectSearchBarProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const { data, pending, error } = useNodeSearch(query, projectId);
  const hits: NodeSearchHit[] = data?.hits ?? [];
  const open = isNodeQuery(query);

  useEffect(() => setActive(-1), [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || typingElsewhere(e.target)) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => nextIndex(i, e.key === 'ArrowDown' ? 1 : -1, hits.length));
    } else if (e.key === 'Enter') {
      const hit = hits[active >= 0 ? active : 0];
      if (hit) onOpen(nodeSearchUrl(hit, e.metaKey || e.ctrlKey ? 'files' : 'dag'));
    } else if (e.key === 'Escape') {
      if (query) setQuery('');
      else inputRef.current?.blur();
    }
  };

  return (
    <div className="mb-6">
      <div className="flex items-center gap-2 px-3 bg-surface-panel border border-gray-800 rounded-xl focus-within:border-brand-500 transition-colors">
        <Search size={15} className="text-gray-500 shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search this project's models & columns…"
          aria-label="Search this project's models and columns"
          {...NO_AUTOCORRECT}
          className="flex-1 min-w-0 py-2.5 bg-transparent text-sm text-gray-100 placeholder-gray-500 focus:outline-none"
        />
        {pending && <span className="text-[11px] text-gray-600 shrink-0">searching…</span>}
        {query ? (
          <button onClick={() => setQuery('')} title="Clear (Esc)" className="p-1 rounded text-gray-500 hover:text-gray-300">
            <X size={13} />
          </button>
        ) : (
          <kbd className="px-1.5 text-[10px] text-gray-600 border border-gray-700 rounded shrink-0">/</kbd>
        )}
      </div>
      {open && (
        <div className="mt-2">
          {error && <p className="px-1 text-xs text-red-400">Search failed: {String(error)}</p>}
          {data && data.unindexed_project_ids.length > 0 && (
            <p className="px-1 text-xs text-gray-600">Compile the project to search it.</p>
          )}
          {data && data.unindexed_project_ids.length === 0 && hits.length === 0 && (
            <p className="px-1 text-xs text-gray-600">No models, sources or columns match “{query.trim()}”.</p>
          )}
          {hits.length > 0 && (
            <div className="flex flex-col border border-gray-800 rounded-lg p-1 bg-surface-panel max-h-[420px] overflow-y-auto">
              {hits.map((hit, i) => (
                <HitRow key={hit.unique_id} hit={hit} onOpen={onOpen} showProject={false} active={i === active} />
              ))}
            </div>
          )}
          {data?.truncated && (
            <p className="px-1 mt-1 text-[11px] text-gray-600">Showing the top {hits.length} matches. Keep typing to narrow it down.</p>
          )}
        </div>
      )}
    </div>
  );
}
