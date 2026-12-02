import type { ReactNode } from 'react';
import { ChevronDown, Layers } from 'lucide-react';
import {
  CountBadge, MENU_BUTTON_ACTIVE, MENU_BUTTON_BASE, MENU_BUTTON_IDLE, MENU_PANEL, useDropdownMenu,
} from './useDropdownMenu';

export interface DagOverlay {
  key: string;
  label: string;
  icon: ReactNode;
  title: string;
  active: boolean;
  onToggle: () => void;
}

/** The DAG's Overlays menu: each overlay is a checkbox, any number on at once. */
export function DagOverlaysMenu({ overlays, closeSignal = 0 }: { overlays: DagOverlay[]; closeSignal?: number }) {
  const { open, setOpen, ref } = useDropdownMenu(closeSignal);
  if (overlays.length === 0) return null;
  const active = overlays.filter((o) => o.active).length;

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        onClick={() => setOpen((o) => !o)}
        className={`${MENU_BUTTON_BASE} ${active > 0 ? MENU_BUTTON_ACTIVE : MENU_BUTTON_IDLE}`}
      >
        <Layers size={12} />
        Overlays
        <CountBadge count={active} />
        <ChevronDown size={12} />
      </button>

      {open && (
        <div className={`${MENU_PANEL} min-w-[180px]`}>
          {overlays.map((o) => (
            <label
              key={o.key}
              title={o.title}
              className="flex items-center gap-2 px-3 py-1.5 text-xs text-gray-300 hover:bg-gray-800 cursor-pointer"
            >
              <input type="checkbox" checked={o.active} onChange={o.onToggle} className="accent-brand-500" />
              {o.icon}
              {o.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
