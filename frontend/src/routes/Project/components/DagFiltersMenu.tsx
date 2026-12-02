import { useState } from 'react';
import { ChevronDown, ChevronRight, SlidersHorizontal } from 'lucide-react';
import {
  type AvailableFilters, type FilterState, FILTER_FACETS, activeFacetCount, countSelected,
} from '../lib/dagFilter';
import {
  CountBadge, MENU_BUTTON_ACTIVE, MENU_BUTTON_BASE, MENU_BUTTON_IDLE, MENU_PANEL, useDropdownMenu,
} from './useDropdownMenu';

type FacetKey = (typeof FILTER_FACETS)[number]['key'];

interface DagFiltersMenuProps {
  filter: FilterState;
  available: AvailableFilters;
  onChange: (f: FilterState) => void;
  closeSignal?: number;
}

/** The DAG's Filters menu: one bar per facet (Type, Materialization, Tag, Status) that expands to its options. */
export function DagFiltersMenu({ filter, available, onChange, closeSignal = 0 }: DagFiltersMenuProps) {
  const { open, setOpen, ref } = useDropdownMenu(closeSignal);
  const [expanded, setExpanded] = useState<ReadonlySet<FacetKey>>(new Set());
  const facets = FILTER_FACETS.filter(({ key }) => available[key].length > 0);
  const total = activeFacetCount(filter, available);

  const toggleExpanded = (key: FacetKey) => {
    const next = new Set(expanded);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setExpanded(next);
  };

  const toggleValue = (key: FacetKey, value: string) => {
    const next = new Set(filter[key]);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    onChange({ ...filter, [key]: next });
  };

  const clearFacet = (key: FacetKey) => onChange({ ...filter, [key]: new Set<string>() });

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        onClick={() => setOpen((o) => !o)}
        className={`${MENU_BUTTON_BASE} ${total > 0 ? MENU_BUTTON_ACTIVE : MENU_BUTTON_IDLE}`}
      >
        <SlidersHorizontal size={12} />
        Filters
        <CountBadge count={total} />
        <ChevronDown size={12} />
      </button>

      {open && (
        <div className={`${MENU_PANEL} w-60 max-h-[70vh] overflow-y-auto`}>
          {facets.length === 0 && <div className="px-3 py-1.5 text-xs text-gray-500">No filters available</div>}
          {facets.map(({ key, label }) => {
            const options = available[key];
            const count = countSelected(filter[key], options);
            const isOpen = expanded.has(key);
            return (
              <div key={key} className="border-b border-gray-800 last:border-b-0">
                <div className="flex items-center hover:bg-gray-800">
                  <button
                    onClick={() => toggleExpanded(key)}
                    aria-expanded={isOpen}
                    className="flex flex-1 items-center gap-1.5 px-3 py-2 text-xs text-gray-200"
                  >
                    {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    {label}
                    <CountBadge count={count} />
                  </button>
                  {count > 0 && (
                    <button
                      onClick={() => clearFacet(key)}
                      className="px-3 py-2 text-[11px] text-gray-500 hover:text-gray-300"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {isOpen && (
                  <div className="pb-1">
                    {options.map((opt) => (
                      <label
                        key={opt}
                        className="flex items-center gap-2 py-1.5 pl-8 pr-3 text-xs text-gray-300 hover:bg-gray-800 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={filter[key].has(opt)}
                          onChange={() => toggleValue(key, opt)}
                          className="accent-brand-500"
                        />
                        {opt}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
