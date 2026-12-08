// A metric row's dashboards chip in the Impact tab: the wickd dashboards that show the metric.
// One dashboard opens it; several open a small menu (fixed-positioned, so the table's scroll
// container doesn't clip it).
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { LayoutDashboard } from 'lucide-react';
import { dashboardsLabel, type DashboardRef } from '../../lib/impactDashboards';

const CHIP_CLS = 'flex items-center gap-1 shrink min-w-0 px-1.5 py-0.5 text-[10px] rounded border border-gray-700 text-gray-400 hover:border-brand-600 hover:text-brand-300';
const MENU_WIDTH = 224;

export function DashboardsChip({ dashboards, onOpen }: {
  dashboards: readonly DashboardRef[];
  onOpen: (slug: string) => void;
}) {
  const [menuAt, setMenuAt] = useState<{ top: number; left: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const chipRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuAt) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return;
      if (e instanceof MouseEvent && (menuRef.current?.contains(e.target as Node) || chipRef.current?.contains(e.target as Node))) return;
      setMenuAt(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    window.addEventListener('resize', close);
    document.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
      window.removeEventListener('resize', close);
      document.removeEventListener('scroll', close, true);
    };
  }, [menuAt]);

  const names = dashboards.map((d) => d.title).join(', ');
  const onClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (dashboards.length === 1) return onOpen(dashboards[0].slug);
    const rect = e.currentTarget.getBoundingClientRect();
    const left = Math.min(rect.left, window.innerWidth - MENU_WIDTH - 8);
    // open upward when there isn't room below (the bottom pane is often short)
    const below = window.innerHeight - rect.bottom;
    const top = below < 40 + dashboards.length * 28 ? rect.top - 4 - Math.min(dashboards.length * 28 + 8, 240) : rect.bottom + 4;
    setMenuAt(menuAt ? null : { top, left });
  };

  return (
    <>
      <button ref={chipRef} onClick={onClick} title={`Shown on ${dashboards.length === 1 ? 'dashboard' : 'dashboards'}: ${names}`} className={CHIP_CLS}>
        <LayoutDashboard className="w-3 h-3 shrink-0" />
        <span className="truncate">{dashboardsLabel(dashboards)}</span>
      </button>
      {menuAt && (
        <div ref={menuRef} style={{ top: menuAt.top, left: menuAt.left, width: MENU_WIDTH }}
          className="fixed z-50 max-h-60 overflow-auto py-1 rounded border border-gray-700 bg-surface-panel shadow-lg">
          {dashboards.map((d) => (
            <button key={d.slug} onClick={() => { setMenuAt(null); onOpen(d.slug); }}
              className="flex items-center gap-2 w-full h-7 px-3 text-left text-xs text-gray-300 hover:bg-gray-700/50">
              <LayoutDashboard className="w-3 h-3 shrink-0 text-gray-500" />
              <span className="truncate">{d.title}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
