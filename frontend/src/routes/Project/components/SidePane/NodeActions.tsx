// The side pane's sticky toolbar for one node: "Open in" Files (or DAG), Docs and SQL Workspace
// on the left; on the right the actions that change files or the warehouse, collapsed to icons
// until hovered (Generate docs YAML, Inherit descriptions, Add to semantic layer, Clone from
// prod, Rename, Delete). Their feedback lines show in a strip under the buttons (PaneNote).
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { BookOpen, FileCode2, Network, Trash2, Wand2 } from 'lucide-react';
import type { GraphDto, ModelNode } from '../../../../lib/api';
import { CloneFromProdButton } from '../slim/CloneFromProdButton';
import { InheritDescriptionsButton } from '../propagation/InheritDescriptionsButton';
import { AddToSemanticLayerButton } from '../semantic/AddToSemanticLayerButton';
import { startRefactor } from '../../lib/refactorEvents';
import { DocumentModelButton, canDocument } from './DocumentModelButton';
import { OpenInWorkspaceButton } from './OpenInWorkspaceButton';
import { OpenInButton, OpenInSharedRow, PANE_ACTION_ICON, PaneAction, PaneNotesSlot } from './paneActions';
import { LABEL_RESERVE_PX, toolbarLayout, type ToolbarLayout } from './toolbarLayout';

interface NodeToolbarProps {
  projectId: number;
  model: ModelNode;
  graph: GraphDto | null;
  page: 'files' | 'dag';
  onNavigateToFiles?: () => void;
  onNavigateToDag?: () => void;
  onViewDocs?: () => void;
  onDelete?: () => void;
}

/**
 * The links share a row with the actions while they fit at their icons plus room for one opened
 * label; otherwise they get a row of their own (long form) above the actions. Decided from
 * measured widths (toolbarLayout.ts), never from hover. Feedback lines go in the strip below.
 */
export function NodeToolbar(props: NodeToolbarProps) {
  const [notesSlot, setNotesSlot] = useState<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const linksRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<ToolbarLayout>({ singleRow: true, labelRoom: LABEL_RESERVE_PX });

  useLayoutEffect(() => {
    const row = rowRef.current;
    const links = linksRef.current;
    const actions = actionsRef.current;
    if (!row || !links || !actions) return;
    const measure = () => {
      const next = toolbarLayout(
        row.clientWidth,
        links.querySelectorAll('button').length,
        actions.querySelectorAll('[data-pane-action]').length,
      );
      setLayout((prev) => (prev.singleRow === next.singleRow && prev.labelRoom === next.labelRoom ? prev : next));
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(row);
    // An action or link appearing (e.g. Inherit descriptions once its preview loads)
    const mutations = new MutationObserver(measure);
    mutations.observe(actions, { childList: true, subtree: true });
    mutations.observe(links, { childList: true });
    return () => { resize.disconnect(); mutations.disconnect(); };
  }, []);

  const shared = layout.singleRow;
  return (
    <div
      role="toolbar"
      aria-label="Node actions"
      style={{ '--pane-label-room': `${layout.labelRoom}px` } as CSSProperties}
      className="sticky top-0 z-10 -mx-4 -mt-4 px-4 py-2 flex flex-col gap-1 bg-surface-panel border-b border-gray-800"
    >
      <div ref={rowRef} className={`flex items-center gap-1 ${shared ? '' : 'flex-wrap'}`}>
        <div className={`flex items-center gap-1 min-w-0 ${shared ? 'flex-auto' : 'basis-full flex-wrap'}`}>
          {shared ? (
            // The caption gives way first when room runs out, and then wholly: the zero-width
            // spacer lets it wrap onto the clipped second line instead of showing cut off
            <span className="flex flex-wrap shrink-[10] min-w-0 h-7 overflow-hidden mr-0.5">
              <span className="w-0 h-7" />
              <span className={CAPTION}>Open in</span>
            </span>
          ) : (
            <span className={`shrink-0 mr-0.5 ${CAPTION}`}>Open in</span>
          )}
          <OpenInSharedRow.Provider value={shared}>
            {/* On their own row the links flow in the caption's row and wrap one by one */}
            <div ref={linksRef} role="group" aria-label="Open in" className={shared ? 'flex flex-auto items-center gap-1 min-w-0' : 'contents'}>
              <OpenInLinks {...props} />
            </div>
          </OpenInSharedRow.Provider>
        </div>
        <div
          ref={actionsRef}
          className={`flex items-center justify-end gap-1 empty:hidden ${shared ? 'shrink-0' : 'basis-full'}`}
        >
          <PaneNotesSlot.Provider value={notesSlot}>
            <EditActions {...props} />
          </PaneNotesSlot.Provider>
        </div>
      </div>
      <div ref={setNotesSlot} className="flex flex-col gap-0.5 empty:hidden" />
    </div>
  );
}

const CAPTION = 'h-7 leading-7 text-[10px] uppercase tracking-wider text-gray-600 font-medium whitespace-nowrap';

/** Files (from the DAG) or DAG (from Files), Docs and SQL Workspace. */
function OpenInLinks({ projectId, model, page, onNavigateToFiles, onNavigateToDag, onViewDocs }: NodeToolbarProps) {
  return (
    <>
      {page === 'dag' && model.original_file_path && onNavigateToFiles && (
        <OpenInButton icon={<FileCode2 className={PANE_ACTION_ICON} />} label="Files" onClick={onNavigateToFiles} />
      )}
      {page === 'files' && onNavigateToDag && (
        <OpenInButton icon={<Network className={PANE_ACTION_ICON} />} label="DAG" onClick={onNavigateToDag} />
      )}
      {onViewDocs && <OpenInButton icon={<BookOpen className={PANE_ACTION_ICON} />} label="Docs" onClick={onViewDocs} />}
      <OpenInWorkspaceButton projectId={projectId} model={model} />
    </>
  );
}

/** The actions that change the project, collapsed to the right. Each renders nothing when it doesn't apply. */
function EditActions({ projectId, model, graph, onDelete }: NodeToolbarProps) {
  const editableModel = model.resource_type === 'model' && !!model.original_file_path;
  return (
    <>
      {canDocument(model) && <DocumentModelButton key={model.unique_id} projectId={projectId} model={model} />}
      {canDocument(model) && <InheritDescriptionsButton projectId={projectId} uniqueId={model.unique_id} />}
      <AddToSemanticLayerButton model={model} graph={graph} />
      <CloneFromProdButton projectId={projectId} name={model.name} resourceType={model.resource_type} materialized={model.materialized} />
      {editableModel && (
        <PaneAction
          icon={<Wand2 className={PANE_ACTION_ICON} />}
          label="Rename"
          onClick={() => startRefactor({ op: 'rename_model', uniqueId: model.unique_id, model: model.name })}
          title="Rename the model's file, every ref() to it and its YAML entry (wickd Pro); you review every change first"
        />
      )}
      {editableModel && onDelete && (
        <PaneAction
          icon={<Trash2 className={PANE_ACTION_ICON} />}
          label="Delete"
          onClick={onDelete}
          title="Delete the model's file from disk"
          tone="danger"
        />
      )}
    </>
  );
}
