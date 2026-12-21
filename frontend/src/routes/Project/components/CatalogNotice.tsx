import { useCallback, useState } from 'react';
import { FileText, Loader2, X } from 'lucide-react';
import { api } from '../../../lib/api';
import { alertError } from '../../../lib/dialogs';
import { useProjectEvents } from '../../../lib/sse';
import { catalogNotice, dismissCatalogNotice, isCatalogNoticeDismissed } from '../lib/catalogNotice';

/**
 * DAG pill saying where undocumented columns come from (catalog.json) and how old it is, with a
 * Generate docs button. The DAG refetches its graph on docs_generated (Models.tsx), so new
 * columns appear once docs finish. Its × hides it for this project until the app reloads.
 */
export default function CatalogNotice({ projectId, generatedAt, pro }: {
  projectId: number;
  generatedAt: string | null | undefined;
  pro: boolean;
}) {
  const [generating, setGenerating] = useState(false);
  const [failed, setFailed] = useState(false);
  const [, rerender] = useState(0);

  useProjectEvents(projectId, useCallback((event) => {
    if (event.type === 'docs_generating') {
      setGenerating(true);
      setFailed(false);
    }
    if (event.type === 'docs_generated') {
      setGenerating(false);
      setFailed((event.data as { ok?: boolean } | undefined)?.ok === false);
    }
  }, []));

  const generate = useCallback(async () => {
    setGenerating(true);
    setFailed(false);
    try {
      await api.docs.generate(projectId);
    } catch (err) {
      setGenerating(false);
      void alertError(err);
    }
  }, [projectId]);

  const notice = catalogNotice(generatedAt, { pro });
  if (!notice || isCatalogNoticeDismissed(projectId)) return null;
  const dismiss = () => {
    dismissCatalogNotice(projectId);
    rerender((n) => n + 1);
  };

  const tone = notice.tone === 'warn' ? 'text-amber-300 border-amber-900/60' : 'text-zinc-400 border-zinc-700';
  return (
    <div
      className={`flex items-center gap-2 px-3 py-1.5 rounded-full bg-zinc-800/90 border shadow-lg text-[10px] ${tone}`}
      title={notice.title}
    >
      <FileText size={11} className="shrink-0" />
      <span>{failed ? 'Generate docs failed: see Project Logs' : notice.text}</span>
      <button
        onClick={() => { void generate(); }}
        disabled={generating}
        className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-700/80 text-zinc-200 transition-colors hover:bg-zinc-600 disabled:opacity-60 disabled:cursor-default"
        title="Run dbt docs generate to refresh catalog.json"
      >
        {generating && <Loader2 size={10} className="animate-spin" />}
        {generating ? 'Generating docs…' : 'Generate docs'}
      </button>
      <button
        onClick={dismiss}
        className="-mr-1 p-0.5 rounded-full text-zinc-500 transition-colors hover:bg-zinc-700/80 hover:text-zinc-200"
        title="Hide until the app reloads"
        aria-label="Hide catalog notice"
      >
        <X size={11} />
      </button>
    </div>
  );
}
