import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, SquareTerminal } from 'lucide-react';
import type { ModelNode } from '../../../../lib/api';
import { alertError } from '../../../../lib/dialogs';
import { copyNodeToWorkspace } from '../../Workspace/createFromModel';
import { canOpenInWorkspace } from '../../Workspace/importModel';

/**
 * Side pane action: copy a model's, snapshot's or data test's SQL into a new SQL Workspace file
 * (ws_<name>.sql; a generic test's compiled SQL) and open it there. Never touches the original.
 */
export function OpenInWorkspaceButton({ projectId, model }: { projectId: number; model: ModelNode }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  if (!canOpenInWorkspace(model)) return null;

  const open = async () => {
    setBusy(true);
    try {
      await copyNodeToWorkspace(projectId, model);
      navigate(`/projects/${projectId}/workspace`);
    } catch (err) {
      void alertError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      onClick={() => { void open(); }}
      disabled={busy}
      title={`Copy this ${model.resource_type}'s SQL into a new SQL Workspace file and open it; the original is left as it is`}
      className="flex items-center justify-center gap-2 w-full py-2 text-sm rounded bg-surface-elevated hover:bg-gray-700 text-gray-300 border border-gray-700 transition-colors disabled:opacity-50"
    >
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <SquareTerminal className="w-4 h-4" />}
      Open in SQL Workspace
    </button>
  );
}
