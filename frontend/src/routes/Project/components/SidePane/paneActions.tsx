// The side pane's sticky toolbar: "Open in" links (Files / DAG, Docs, Workspace) on the left,
// and on the right the actions that change files, collapsed to their icons until hovered or
// focused, when the label slides open (like the Docs page's Project / Database / Group tabs);
// the links stretch to the first action and shrink while a label is open.
import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';

const ICON = 'w-3.5 h-3.5 shrink-0';
export const PANE_ACTION_ICON = ICON;
/** An "Open in" link's share of spare room grows with its label (in characters) plus this for its icon. */
const LINK_ICON_WEIGHT = 3;

export type ActionTone = 'default' | 'danger' | 'pro' | 'link';

const TONES: Record<ActionTone, string> = {
  default: 'border-gray-700 text-gray-400 hover:text-gray-200 hover:bg-gray-700',
  danger: 'border-red-900/50 text-red-500 hover:text-red-400 hover:bg-red-950/30',
  pro: 'border-brand-800 text-brand-300 hover:text-brand-200 hover:bg-brand-900/40',
  link: 'border-gray-700 text-gray-300 hover:text-gray-100 hover:bg-gray-700',
};

// Opens up to 10rem, or less when the toolbar has less room (--pane-label-room, set by NodeToolbar)
const SLIDE = 'overflow-hidden text-ellipsis whitespace-nowrap transition-all duration-150 ease-out max-w-0 opacity-0 '
  + 'group-hover:ml-1 group-hover:max-w-[min(10rem,var(--pane-label-room,10rem))] group-hover:opacity-100 '
  + 'group-focus-visible:ml-1 group-focus-visible:max-w-[min(10rem,var(--pane-label-room,10rem))] group-focus-visible:opacity-100';

const BUTTON = 'group flex items-center shrink-0 h-7 px-1.5 rounded border bg-surface-elevated text-xs transition-colors disabled:opacity-50';

interface ExpandingButtonProps {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  title?: string;
  disabled?: boolean;
  busy?: boolean;
  tone?: ActionTone;
  /** Accessible name, when it says more than the label ("Open in Files"). */
  ariaLabel?: string;
}

/** An icon button whose label slides open on hover or keyboard focus, and closes on leave. */
function ExpandingButton({
  icon, label, onClick, title, disabled = false, busy = false, tone = 'default', ariaLabel,
}: ExpandingButtonProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || busy}
      aria-label={ariaLabel ?? label}
      title={title}
      className={`${BUTTON} ${TONES[tone]}`}
    >
      {busy ? <Loader2 className={`${ICON} animate-spin`} /> : icon}
      <span className={SLIDE}>{label}</span>
    </button>
  );
}

/** A file-changing action in the toolbar: collapsed to its icon, label on hover. */
export function PaneAction(props: Omit<ExpandingButtonProps, 'ariaLabel'>) {
  return <span data-pane-action className="contents"><ExpandingButton {...props} /></span>;
}
/** Whether the "Open in" links share a row with the actions (else they have one of their own). */
export const OpenInSharedRow = createContext(true);

interface OpenInButtonProps {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
  title?: string;
}

/**
 * A link in the toolbar's "Open in" group, the pane's main buttons. Sharing a row with the
 * actions, each starts at its icon's width and takes a share of the room up to the first action
 * that grows with its label (shown whole or dropped), giving it back while an action's label is
 * open, but never below its icon. On their own row they're always labeled, wrapping if need be.
 */
export function OpenInButton({ icon, label, onClick, disabled = false, busy = false, title }: OpenInButtonProps) {
  const shared = useContext(OpenInSharedRow);
  const name = `Open in ${label}`;
  return (
    <button
      onClick={onClick}
      disabled={disabled || busy}
      title={title ?? name}
      aria-label={name}
      style={shared ? { flexGrow: label.length + LINK_ICON_WEIGHT } : undefined}
      // Icon and label wrap as a pair: with too little room the label drops onto the clipped
      // second line (shown whole or not at all) and the icon stays centered alone
      className={`flex ${shared ? 'basis-7' : 'flex-auto'} shrink-0 flex-wrap justify-center content-start gap-x-1 min-w-7 h-7 px-1.5 overflow-hidden rounded border bg-surface-elevated text-xs transition-colors disabled:opacity-50 ${TONES.link}`}
    >
      <span className="flex items-center h-[26px]">{busy ? <Loader2 className={`${ICON} animate-spin`} /> : icon}</span>
      <span className="h-[26px] leading-[26px] whitespace-nowrap">{label}</span>
    </button>
  );
}

/** Where toolbar feedback lines go: a strip under the button row (set by the toolbar). */
export const PaneNotesSlot = createContext<HTMLElement | null>(null);

/**
 * A toolbar action's feedback ("Docs YAML not written yet. Review"), shown in the strip under
 * the button row so the row itself never wraps.
 */
export function PaneNote({ children, className = 'text-gray-400' }: { children: ReactNode; className?: string }) {
  const slot = useContext(PaneNotesSlot);
  const note = <div className={`text-[10px] break-all ${className}`}>{children}</div>;
  return slot ? createPortal(note, slot) : note;
}
