import { useState } from 'react';
import { Copy } from 'lucide-react';
import { alertError, confirmDialog } from '../../../../lib/dialogs';
import { slimApi } from '../../../../lib/slimApi';
import { PANE_ACTION_ICON, PaneAction } from '../SidePane/paneActions';
import { canClone } from '../../../../lib/slimBuild';

interface CloneFromProdButtonProps {
  projectId: number;
  name: string;
  resourceType: string;
  materialized: string | null | undefined;
}

/** `dbt clone --select <model> --state <dir>`: copy the prod relation into dev (zero-copy where supported). */
export function CloneFromProdButton({ projectId, name, resourceType, materialized }: CloneFromProdButtonProps) {
  const [busy, setBusy] = useState(false);
  if (!canClone(resourceType, materialized)) return null;
  const clone = async () => {
    const ok = await confirmDialog(
      `Clone ${name} from the state manifest's relation (STATE_SOURCE) into your dev schema? `
        + 'Snowflake, BigQuery and Databricks make a zero-copy clone; other adapters create a view. '
        + 'An existing dev relation is kept unless you build with full refresh.',
      { confirmLabel: 'Clone' },
    );
    if (!ok) return;
    setBusy(true);
    try {
      await slimApi.clone(projectId, name);
    } catch (e) {
      alertError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <PaneAction
      icon={<Copy className={PANE_ACTION_ICON} />}
      label="Clone from prod"
      onClick={() => { void clone(); }}
      busy={busy}
      title="dbt clone: copy the production relation into dev before working on this model"
    />
  );
}
