import { type ReactNode } from 'react';

export { usePersistedOpen } from '../../../../lib/usePersistedOpen';

interface PaneSectionHeaderProps {
  title: string;
  open: boolean;
  onToggle: () => void;
  /** Shown as a badge after the title. */
  count?: number;
  /** Extra controls on the right; clicks don't toggle the section. */
  actions?: ReactNode;
}

/** VS Code-style collapsible section header for the Source Control panel. */
export function PaneSectionHeader({ title, open, onToggle, count, actions }: PaneSectionHeaderProps) {
  return (
    <div className="group flex items-center h-7 -mt-px pr-2 border-y border-zinc-800 shrink-0 select-none bg-surface-elevated/50 hover:bg-surface-elevated">
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="flex-1 min-w-0 flex items-center gap-1.5 h-full pl-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-200"
      >
        <svg className={`w-3 h-3 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
        </svg>
        <span className="truncate">{title}</span>
        {count !== undefined && count > 0 && (
          <span className="px-1.5 rounded-full bg-zinc-800 text-[10px] font-normal tracking-normal tabular-nums text-zinc-400">
            {count}
          </span>
        )}
      </button>
      {actions && <div className="flex items-center gap-1 shrink-0">{actions}</div>}
    </div>
  );
}
