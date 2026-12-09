import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { BookOpen, FolderOpen, Info, Plus, RefreshCw, Settings2 } from 'lucide-react';
import type { NodeSearchHit, Project } from '../lib/api';
import { nodeSearchSubtitle, nodeSearchUrl } from '../lib/nodeSearch';
import { useNodeSearch } from '../lib/useNodeSearch';
import { typeIconFor } from '../routes/Project/lib/nodeTypeIcon';

// ---- Types ----

type CommandCategory = 'project' | 'node' | 'action';

interface Command {
  id: string;
  category: CommandCategory;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  onExecute: () => void;
  /** ⌘/Ctrl+Enter or ⌘-click; falls back to onExecute. */
  onExecuteAlt?: () => void;
}

const CATEGORY_LABELS: Record<CommandCategory, string> = {
  project: 'Projects',
  node: 'Models & columns',
  action: 'Actions',
};

// ---- Filter ----

function filterCommands(commands: Command[], query: string): Command[] {
  const q = query.trim().toLowerCase();
  if (!q) return commands;
  const order: Record<CommandCategory, number> = { project: 0, node: 1, action: 2 };
  const matched = commands.filter(
    (c) => c.title.toLowerCase().includes(q) || (c.subtitle?.toLowerCase().includes(q) ?? false)
  );
  matched.sort((a, b) => {
    const catDiff = order[a.category] - order[b.category];
    if (catDiff !== 0) return catDiff;
    const aPrefix = a.title.toLowerCase().startsWith(q) ? 0 : 1;
    const bPrefix = b.title.toLowerCase().startsWith(q) ? 0 : 1;
    return aPrefix - bPrefix;
  });
  return matched.slice(0, 50);
}

// ---- Sub-components ----

interface CommandRowProps {
  command: Command;
  isSelected: boolean;
  onMouseEnter: () => void;
  onClick: (e: React.MouseEvent) => void;
}

function CommandRow({ command, isSelected, onMouseEnter, onClick }: CommandRowProps) {
  return (
    <button
      data-selected={isSelected}
      className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
        isSelected ? 'bg-brand-900/40 text-brand-300' : 'text-gray-300 hover:bg-surface-elevated'
      }`}
      onMouseEnter={onMouseEnter}
      onClick={onClick}
    >
      <span className="w-4 h-4 shrink-0 text-gray-500">{command.icon}</span>
      <span className="flex-1 min-w-0">
        <span className="text-sm block truncate">{command.title}</span>
        {command.subtitle && (
          <span className="block text-xs text-gray-600 truncate">{command.subtitle}</span>
        )}
      </span>
    </button>
  );
}

function nodeCommand(hit: NodeSearchHit, onOpenUrl: (url: string) => void): Command {
  return {
    id: `node-${hit.project_id}-${hit.unique_id}`,
    category: 'node',
    title: hit.name,
    subtitle: nodeSearchSubtitle(hit),
    icon: <span className="text-xs leading-4">{typeIconFor(hit.resource_type)}</span>,
    onExecute: () => onOpenUrl(nodeSearchUrl(hit, 'dag')),
    onExecuteAlt: () => onOpenUrl(nodeSearchUrl(hit, 'files')),
  };
}

/** Local matches, with server-side node hits slotted between projects and actions. */
function mergeNodeCommands(local: Command[], nodes: Command[]): Command[] {
  return [
    ...local.filter((c) => c.category === 'project'),
    ...nodes,
    ...local.filter((c) => c.category === 'action'),
  ];
}

// ---- Main component ----

interface HomeCommandPaletteProps {
  projects: Project[];
  onNavigateToProject: (project: Project) => void;
  onOpenUrl: (url: string) => void;
  onNewProject: () => void;
  onRescan: () => void;
  onOpenGlobalSettings: () => void;
  query: string;
  onQueryChange: (q: string) => void;
  onClose: () => void;
}

export function HomeCommandPalette({
  projects,
  onNavigateToProject,
  onOpenUrl,
  onNewProject,
  onRescan,
  onOpenGlobalSettings,
  query,
  onQueryChange,
  onClose,
}: HomeCommandPaletteProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const allCommands = useMemo<Command[]>(() => {
    const projectCommands: Command[] = projects
      .filter((p) => !p.ignored)
      .map((p) => ({
        id: `project-${p.id}`,
        category: 'project',
        title: `Open ${p.name}`,
        subtitle: p.path,
        icon: <FolderOpen size={14} />,
        onExecute: () => onNavigateToProject(p),
      }));

    const actionCommands: Command[] = [
      {
        id: 'action-new-project',
        category: 'action',
        title: 'New project',
        icon: <Plus size={14} />,
        onExecute: onNewProject,
      },
      {
        id: 'action-combined-docs',
        category: 'action',
        title: 'Combined docs',
        icon: <BookOpen size={14} />,
        onExecute: () => onOpenUrl('/?tab=docs'),
      },
      {
        id: 'action-rescan',
        category: 'action',
        title: 'Rescan projects',
        icon: <RefreshCw size={14} />,
        onExecute: onRescan,
      },
      {
        id: 'action-global-settings',
        category: 'action',
        title: 'Global settings',
        icon: <Settings2 size={14} />,
        onExecute: onOpenGlobalSettings,
      },
      {
        id: 'action-about',
        category: 'action',
        title: 'About wickd',
        subtitle: 'Version, license & open-source software',
        icon: <Info size={14} />,
        onExecute: () => onOpenUrl('/about'),
      },
    ];

    return [...projectCommands, ...actionCommands];
  }, [projects, onNavigateToProject, onNewProject, onOpenUrl, onRescan, onOpenGlobalSettings]);

  const { data: nodeResults } = useNodeSearch(query);
  const filtered = useMemo(() => {
    const nodes = (nodeResults?.hits ?? []).map((hit) => nodeCommand(hit, onOpenUrl));
    return mergeNodeCommands(filterCommands(allCommands, query), nodes);
  }, [allCommands, query, nodeResults, onOpenUrl]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector('[data-selected="true"]') as HTMLElement | null;
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const execute = useCallback(
    (cmd: Command, alt = false) => {
      onClose();
      (alt && cmd.onExecuteAlt ? cmd.onExecuteAlt : cmd.onExecute)();
    },
    [onClose]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const cmd = filtered[selectedIndex];
      if (cmd) execute(cmd, e.metaKey || e.ctrlKey);
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  const groups = useMemo(() => {
    const map = new Map<CommandCategory, Command[]>();
    for (const cmd of filtered) {
      const list = map.get(cmd.category) ?? [];
      list.push(cmd);
      map.set(cmd.category, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const absoluteIndexOf = useCallback((cmd: Command) => filtered.indexOf(cmd), [filtered]);

  const palette = (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center pt-[18vh]"
      style={{ background: 'rgba(0,0,0,0.55)' }}
      onClick={onClose}
    >
      <div
        className="bg-surface-panel border border-gray-700 rounded-xl shadow-2xl w-[560px] max-h-[60vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-800 shrink-0">
          <FolderOpen size={14} className="text-gray-500 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Open a project, find a model or column, or run an action…"
            className="flex-1 bg-transparent text-sm text-gray-100 placeholder-gray-600 focus:outline-none"
          />
          <kbd className="text-[10px] text-gray-600 border border-gray-700 rounded px-1.5 py-0.5 shrink-0">
            esc
          </kbd>
        </div>

        <div ref={listRef} className="overflow-y-auto flex-1">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-gray-600">No matches</div>
          ) : (
            groups.map(([category, items]) => (
              <div key={category}>
                <div className="px-3 py-1.5 text-[10px] uppercase tracking-widest text-gray-600 font-semibold sticky top-0 bg-surface-panel border-b border-gray-800/50">
                  {CATEGORY_LABELS[category]}
                </div>
                {items.map((cmd) => {
                  const absIdx = absoluteIndexOf(cmd);
                  return (
                    <CommandRow
                      key={cmd.id}
                      command={cmd}
                      isSelected={absIdx === selectedIndex}
                      onMouseEnter={() => setSelectedIndex(absIdx)}
                      onClick={(e) => execute(cmd, e.metaKey || e.ctrlKey)}
                    />
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );

  return ReactDOM.createPortal(palette, document.body);
}
