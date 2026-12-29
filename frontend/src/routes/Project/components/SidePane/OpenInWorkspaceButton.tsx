import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SquareTerminal } from 'lucide-react';
import type { ModelNode } from '../../../../lib/api';
import { alertError } from '../../../../lib/dialogs';
import { copyNodeToWorkspace } from '../../Workspace/createFromModel';
import { canOpenInWorkspace } from '../../Workspace/importModel';
import { OpenInButton, PANE_ACTION_ICON } from './paneActions';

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
    <OpenInButton
      icon={<SquareTerminal className={PANE_ACTION_ICON} />}
      label="Workspace"
      onClick={() => { void open(); }}
      busy={busy}
      title={`Open in SQL Workspace: copy this ${model.resource_type}'s SQL into a new SQL Workspace file and open it; the original is left as it is`}
    />
  );
}
