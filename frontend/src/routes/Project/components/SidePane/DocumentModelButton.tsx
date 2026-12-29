import { Eye, FilePlus2 } from 'lucide-react';
import type { ModelNode } from '../../../../lib/api';
import { describeDocumentResult, documentErrorMessage } from '../../lib/documentModel';
import { documentSummary, useDocumentProposal } from '../../lib/useDocumentProposal';
import { PANE_ACTION_ICON, PaneAction, PaneNote } from './paneActions';
import { ProposalReviewModal } from '../Wicky/ProposalReviewModal';

const DOCUMENTABLE_TYPES = new Set(['model', 'seed', 'snapshot']);

export function canDocument(model: ModelNode): boolean {
  return DOCUMENTABLE_TYPES.has(model.resource_type) && !!model.original_file_path;
}

interface DocumentModelButtonProps {
  projectId: number;
  model: ModelNode;
}

/**
 * Adds the node and all of its warehouse columns to the schema YAML in its
 * folder, after you review the change in the proposal review window (nothing is
 * written until you accept it). Mount with `key={model.unique_id}` so feedback
 * resets per node.
 */
export function DocumentModelButton({ projectId, model }: DocumentModelButtonProps) {
  const doc = useDocumentProposal(projectId, model.unique_id);
  const proposal = doc.proposal;

  return (
    <>
      <PaneAction
        icon={<FilePlus2 className={PANE_ACTION_ICON} />}
        label={doc.pending ? 'Reading columns…' : 'Generate docs YAML'}
        onClick={() => doc.start()}
        busy={doc.pending}
        title="Add this node and its warehouse columns to the schema YAML in its folder; you review the change before it's written"
      />
      {proposal?.status === 'applied' && (
        <PaneNote className="text-emerald-400">{describeDocumentResult(documentSummary(proposal))}</PaneNote>
      )}
      {proposal?.status === 'empty' && <PaneNote>{describeDocumentResult(documentSummary(proposal))}</PaneNote>}
      {proposal?.status === 'rejected' && <PaneNote className="text-gray-500">Docs YAML not written.</PaneNote>}
      {proposal?.status === 'ready' && !doc.reviewing && (
        <PaneNote>
          <span className="inline-flex items-center gap-1">
            Docs YAML not written yet.
            <button onClick={doc.openReview} className="inline-flex items-center gap-0.5 text-brand-300 hover:text-brand-200">
              <Eye className="w-3 h-3" /> Review
            </button>
          </span>
        </PaneNote>
      )}
      {doc.error && <PaneNote className="text-red-400">{documentErrorMessage(doc.error)}</PaneNote>}
      {doc.reviewing && proposal && (
        <ProposalReviewModal projectId={projectId} proposal={proposal} onClose={doc.closeReview} />
      )}
    </>
  );
}
