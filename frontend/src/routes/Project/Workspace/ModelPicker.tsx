import { useEffect, useMemo, useRef, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import type { ModelNode } from '../../../lib/api';
import { FileIcon } from '../FileExplorer/FileIcon';
import { importableModels } from './importModel';

const MAX_SHOWN = 200;

interface ModelPickerProps {
  nodes: readonly ModelNode[];
  projectName: string | null | undefined;
  onPick: (model: ModelNode) => void;
  onCancel: () => void;
  placeholder?: string;
  /** Also offer the project's data tests (Import SQL; never for Query a model). */
  tests?: boolean;
}

/** Searchable list of the project's models (and, with `tests`, data tests): type to filter, ↑/↓ to move, Enter to pick, Escape to close. */
export function ModelPicker({ nodes, projectName, onPick, onCancel, placeholder, tests = false }: ModelPickerProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const matches = useMemo(
    () => importableModels(nodes, projectName, query, { tests }).slice(0, MAX_SHOWN),
    [nodes, projectName, query, tests],
  );

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(matches.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const picked = matches[active];
      if (picked) onPick(picked);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
    }
  };

  return (
    <div className="flex flex-col w-80 max-h-80 bg-surface-elevated border border-gray-700 rounded shadow-lg overflow-hidden">
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder ?? 'Search models…'}
        className="px-3 py-2 bg-transparent border-b border-gray-700 text-xs text-gray-200 placeholder-gray-600 focus:outline-none"
      />
      <div ref={listRef} className="flex-1 overflow-y-auto py-1">
        {matches.length === 0 ? (
          <p className="px-3 py-2 text-xs text-gray-600 italic">{tests ? 'No models or tests match.' : 'No models match.'}</p>
        ) : matches.map((m, i) => (
          <button
            key={m.unique_id}
            data-index={i}
            onClick={() => onPick(m)}
            onMouseEnter={() => setActive(i)}
            className={`w-full flex items-center gap-2 px-3 py-1 text-left text-xs transition-colors
              ${i === active ? 'bg-brand-900/50 text-brand-200' : 'text-gray-300'}`}
          >
            {m.resource_type === 'test'
              ? <FlaskConical className="w-3.5 h-3.5 shrink-0 text-gray-500" aria-label="test" />
              : <FileIcon name={`${m.name}.sql`} isDir={false} />}
            <span className="truncate">{m.name}</span>
            <span className="ml-auto shrink-0 text-[10px] text-gray-600 truncate max-w-[45%]">{m.original_file_path}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
