import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Bug, ChevronDown, ChevronRight, Code, ExternalLink, Globe, ScrollText } from 'lucide-react';
import { api } from '../../lib/api';
import { openExternal } from '../../lib/openExternal';
import { WickdIcon } from '../../components/WickdIcon';
import { ThirdPartySection } from './ThirdPartySection';

const REPO_URL = 'https://github.com/EricLamphere/wickd';
const LINKS = [
  { label: 'Website', url: 'https://lampherelabs.com/tools/wickd', icon: Globe },
  { label: 'Source code', url: REPO_URL, icon: Code },
  { label: 'Release notes', url: `${REPO_URL}/releases`, icon: ScrollText },
  { label: 'Report an issue', url: `${REPO_URL}/issues`, icon: Bug },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[11px] uppercase tracking-wider text-gray-500 font-medium">{title}</h2>
      {children}
    </section>
  );
}

function ProjectLicense({ text }: { text: string | null | undefined }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2 text-xs text-gray-400">
      <p>
        wickd is open source under the MIT License. wickd Pro features are proprietary and not covered by it.
      </p>
      {text && (
        <>
          <button
            onClick={() => setOpen((v) => !v)}
            className="flex items-center gap-1 self-start text-gray-500 hover:text-gray-300"
            aria-expanded={open}
          >
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            {open ? 'Hide' : 'Show'} the MIT License
          </button>
          {open && (
            <pre className="p-3 rounded bg-surface-app border border-gray-800 text-[11px] leading-relaxed whitespace-pre-wrap">
              {text}
            </pre>
          )}
        </>
      )}
    </div>
  );
}

export function AboutPage() {
  const navigate = useNavigate();
  const { data: info } = useQuery({ queryKey: ['app-info'], queryFn: () => api.app.info(), staleTime: Infinity });
  const { data: license } = useQuery({ queryKey: ['license'], queryFn: () => api.license.get() });
  const { data: notices } = useQuery({
    queryKey: ['third-party-notices'],
    queryFn: () => api.app.thirdParty(),
    staleTime: Infinity,
  });

  return (
    <div className="flex flex-col h-full overflow-auto p-6 gap-8 max-w-3xl mx-auto w-full">
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-300 transition-colors self-start"
      >
        <ArrowLeft size={12} />
        Back
      </button>

      <div className="flex flex-col items-center text-center gap-2">
        <WickdIcon className="h-14 w-auto" />
        <h1 className="text-xl font-semibold text-gray-100">wickd</h1>
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <span>Version {info?.version ?? '…'}</span>
          <span className="text-gray-700">·</span>
          <span className={license?.entitled ? 'text-brand-300' : undefined}>
            {license?.entitled ? 'Pro' : 'Base'}
          </span>
          <span className="text-gray-700">·</span>
          <span>{info?.desktop ? 'Desktop app' : 'Running from source'}</span>
        </div>
        <p className="text-xs text-gray-500">A local web UI for managing dbt projects, by Lamphere Labs.</p>
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        {LINKS.map(({ label, url, icon: Icon }) => (
          <button
            key={label}
            onClick={() => openExternal(url)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-gray-700 text-gray-400 hover:text-gray-200 hover:border-gray-600 transition-colors"
          >
            <Icon size={12} />
            {label}
            <ExternalLink size={10} className="text-gray-600" />
          </button>
        ))}
      </div>

      <Section title="License">
        <ProjectLicense text={notices?.project_license} />
      </Section>

      <Section title="Open-source software">
        <ThirdPartySection />
      </Section>

      <p className="pb-4 text-center text-[11px] text-gray-600">
        dbt and dbt Core are trademarks of dbt Labs, Inc. wickd is not affiliated with or endorsed by dbt Labs.
      </p>
    </div>
  );
}
