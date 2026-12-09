import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ExternalLink, Search } from 'lucide-react';
import { api, type NoticeComponentDto } from '../../lib/api';
import { openExternal } from '../../lib/openExternal';
import { filterComponents, groupByEcosystem, licenseCount, type EcosystemGroup } from './thirdParty';

function componentKey(c: NoticeComponentDto): string {
  return `${c.ecosystem}:${c.name}@${c.version}`;
}

function ComponentRow({ component, texts }: { component: NoticeComponentDto; texts: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const bodies = component.texts.map((id) => texts[id]).filter(Boolean);
  return (
    <div className="border-b border-gray-800/60 last:border-b-0">
      <div className="flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-surface-elevated/50">
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex flex-1 items-center gap-1.5 min-w-0 text-left text-gray-300"
          aria-expanded={open}
        >
          {open ? <ChevronDown size={12} className="shrink-0" /> : <ChevronRight size={12} className="shrink-0" />}
          <span className="truncate font-medium">{component.name}</span>
          <span className="text-gray-600 shrink-0">{component.version}</span>
        </button>
        <span className="px-1.5 py-0.5 rounded border border-gray-700 bg-surface-app font-mono text-[10px] text-gray-400 shrink-0">
          {component.license}
        </span>
        {component.url && (
          <button
            onClick={() => openExternal(component.url)}
            title={component.url}
            className="p-0.5 text-gray-600 hover:text-gray-300 shrink-0"
          >
            <ExternalLink size={12} />
          </button>
        )}
      </div>
      {open && (
        <div className="flex flex-col gap-2 px-8 pb-3">
          {component.note && <p className="text-[11px] text-gray-500">{component.note}</p>}
          {bodies.length === 0 && (
            <p className="text-[11px] text-gray-500">
              This package ships no license file; it is distributed under {component.license}.
            </p>
          )}
          {bodies.map((text, i) => (
            <pre
              key={i}
              className="max-h-64 overflow-auto p-2 rounded bg-surface-app border border-gray-800 text-[10px] leading-relaxed text-gray-400 whitespace-pre-wrap"
            >
              {text}
            </pre>
          ))}
        </div>
      )}
    </div>
  );
}

/** Collapsed by default (hundreds of rows); always open while filtering. */
function GroupCard({ group, texts, filtering }: { group: EcosystemGroup; texts: Record<string, string>; filtering: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const open = expanded || filtering;
  return (
    <div className="rounded-lg border border-gray-800 overflow-hidden">
      <button
        onClick={() => setExpanded((v) => !v)}
        disabled={filtering}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 px-3 py-1.5 bg-surface-elevated text-left text-[11px] uppercase tracking-wider text-gray-500 font-medium hover:text-gray-300 disabled:hover:text-gray-500"
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        {group.title} ({group.components.length})
      </button>
      {open && group.components.map((c) => <ComponentRow key={componentKey(c)} component={c} texts={texts} />)}
    </div>
  );
}

export function ThirdPartySection() {
  const [query, setQuery] = useState('');
  const { data, isLoading, error } = useQuery({
    queryKey: ['third-party-notices'],
    queryFn: () => api.app.thirdParty(),
    staleTime: Infinity,
  });
  const components = useMemo(() => data?.components ?? [], [data]);
  const groups = useMemo(() => groupByEcosystem(filterComponents(components, query)), [components, query]);

  if (isLoading) return <p className="text-xs text-gray-500">Loading…</p>;
  if (error) return <p className="text-xs text-red-400">Couldn't load the third-party notices.</p>;
  if (!data?.available) {
    return (
      <p className="text-xs text-gray-500">
        The list of bundled open-source software is generated when the desktop app is packaged. Running from source,
        run <code className="font-mono text-gray-400">task licenses:notices</code> to see it here.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <p className="flex-1 text-xs text-gray-500">
          wickd includes {components.length} open-source components under {licenseCount(components)} license
          expressions. Expand one to read its license.
        </p>
        <div className="relative">
          <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-600" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by name or license"
            className="w-56 pl-7 pr-2 py-1 rounded bg-surface-elevated border border-gray-700 text-xs text-gray-200 placeholder-gray-600 focus:outline-none focus:ring-1 focus:ring-brand-500"
          />
        </div>
      </div>
      {groups.length === 0 && <p className="text-xs text-gray-500">Nothing matches “{query}”.</p>}
      {groups.map((group) => (
        <GroupCard key={group.ecosystem} group={group} texts={data.texts} filtering={query.trim() !== ''} />
      ))}
    </div>
  );
}
