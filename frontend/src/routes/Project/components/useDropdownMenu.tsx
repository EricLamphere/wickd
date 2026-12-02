import { useEffect, useRef, useState } from 'react';

/** Open state for a popover menu: closes on an outside click or when `closeSignal` bumps. */
export function useDropdownMenu(closeSignal = 0) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [open]);

  useEffect(() => {
    if (closeSignal > 0) setOpen(false);
  }, [closeSignal]);

  return { open, setOpen, ref };
}

export const MENU_BUTTON_BASE = 'flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border transition-colors shrink-0';
export const MENU_BUTTON_ACTIVE = 'bg-brand-600/20 border-brand-500 text-brand-300';
export const MENU_BUTTON_IDLE = 'bg-surface-elevated border-gray-700 text-gray-400 hover:border-gray-600 hover:text-gray-300';
export const MENU_PANEL = 'absolute top-full left-0 mt-1 z-50 bg-gray-900 border border-gray-700 rounded shadow-xl py-1';

export function CountBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="ml-0.5 bg-brand-500 text-white rounded-full px-1 text-[10px] leading-none py-0.5">{count}</span>
  );
}
