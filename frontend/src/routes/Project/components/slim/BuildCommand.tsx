import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Copy, RotateCcw, Terminal } from 'lucide-react';

const COPIED_RESET_MS = 1500;

interface BuildCommandProps {
  /** the command shown (null = not known yet) */
  command: string | null;
  note?: string;
  /** makes the command editable; called with the new text */
  onEdit?: (text: string) => void;
  /** the user changed the generated command */
  edited?: boolean;
  /** back to the generated command */
  onReset?: () => void;
  /** Cmd/Ctrl+Enter in the command box */
  onSubmit?: () => void;
}

/** The build dialog's output: the exact dbt command Build will run, copyable and editable. */
export function BuildCommand({ command, note, onEdit, edited = false, onReset, onSubmit }: BuildCommandProps) {
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), COPIED_RESET_MS);
    return () => clearTimeout(t);
  }, [copied]);
  // grow with the text (the command wraps over a few lines)
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [command]);
  const copy = () => {
    if (!command) return;
    navigator.clipboard.writeText(command).then(() => setCopied(true), () => setCopied(false));
  };
  const editable = !!onEdit && command !== null;
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <div className={`flex items-start gap-2 px-3 py-2.5 rounded-md border bg-surface-app ${edited ? 'border-amber-700/70' : 'border-gray-700'} ${editable ? 'focus-within:border-brand-500' : ''}`}>
        <Terminal size={13} className="mt-0.5 text-gray-500 shrink-0" />
        {editable ? (
          <textarea ref={inputRef} value={command} rows={1} spellCheck={false} aria-label="dbt command"
            onChange={(e) => onEdit(e.target.value.replace(/\n/g, ' '))}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (e.metaKey || e.ctrlKey) onSubmit?.();
            }}
            className="flex-1 min-w-0 p-0 resize-none overflow-hidden bg-transparent border-0 outline-none font-mono text-xs leading-relaxed text-gray-100 break-all" />
        ) : (
          <code className="flex-1 min-w-0 text-xs leading-relaxed text-gray-100 whitespace-pre-wrap break-all select-text">
            {command ?? 'Waiting for the preview…'}
          </code>
        )}
        {edited && onReset && (
          <button onClick={onReset} title="Back to the generated command"
            className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-gray-400 hover:bg-gray-800 hover:text-gray-200 shrink-0">
            <RotateCcw size={12} /> Reset
          </button>
        )}
        <button onClick={copy} disabled={!command} title="Copy the command"
          className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-gray-400 hover:bg-gray-800 hover:text-gray-200 disabled:opacity-40 shrink-0">
          {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      {editable && (
        <span className="text-[11px] text-gray-500">
          {edited
            ? 'Edited: Run build runs this command as typed. The Nodes list still shows the generated selection, and changing an option replaces your edit.'
            : 'Click to edit, e.g. to add --full-refresh. Changing an option regenerates the command.'}
        </span>
      )}
      {note && <span className="text-[11px] text-gray-500">{note}</span>}
    </div>
  );
}
