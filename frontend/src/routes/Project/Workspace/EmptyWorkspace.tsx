import { useState } from 'react';
import { FilePlus, FileDown, FolderPlus, Table2 } from 'lucide-react';
import type { ModelNode } from '../../../lib/api';
import { ModelPicker } from './ModelPicker';
import type { FromModelMode } from './createFromModel';

interface EmptyWorkspaceProps {
  /** True when the workspace has no files at all (not just none open). */
  noFiles: boolean;
  nodes: readonly ModelNode[];
  projectName: string | null | undefined;
  onNewFile: () => void;
  onNewFolder: () => void;
  onFromModel: (model: ModelNode, mode: FromModelMode) => void;
}

const PICKER_PLACEHOLDER: Record<FromModelMode, string> = {
  copy: 'Import SQL from which model or test?',
  query: 'Query which model?',
};

/** The editor area with no file open: ways to start. */
export function EmptyWorkspace({ noFiles, nodes, projectName, onNewFile, onNewFolder, onFromModel }: EmptyWorkspaceProps) {
  const [picking, setPicking] = useState<FromModelMode | null>(null);

  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 px-6">
      <p className="text-sm text-gray-500">
        {noFiles ? 'This workspace is empty. Start a SQL file:' : 'Select a file, or start a new one:'}
      </p>
      {picking ? (
        <ModelPicker
          nodes={nodes}
          projectName={projectName}
          placeholder={PICKER_PLACEHOLDER[picking]}
          tests={picking === 'copy'}
          onPick={(m) => { setPicking(null); onFromModel(m, picking); }}
          onCancel={() => setPicking(null)}
        />
      ) : (
        <div className="grid grid-cols-2 gap-2 w-[28rem] max-w-full">
          <StartButton icon={<FilePlus className="w-4 h-4" />} label="New file" hint="An empty untitled.sql" onClick={onNewFile} />
          <StartButton icon={<FileDown className="w-4 h-4" />} label="Import SQL from model or test" hint="Copy its SQL into ws_<name>.sql" onClick={() => setPicking('copy')} />
          <StartButton icon={<Table2 className="w-4 h-4" />} label="Query a model" hint="select * from {{ ref(…) }} limit 100" onClick={() => setPicking('query')} />
          <StartButton icon={<FolderPlus className="w-4 h-4" />} label="New folder" hint="Group related queries" onClick={onNewFolder} />
        </div>
      )}
    </div>
  );
}

function StartButton({ icon, label, hint, onClick }: { icon: React.ReactNode; label: string; hint: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex items-start gap-2.5 p-3 rounded border border-gray-800 bg-surface-panel text-left hover:border-brand-700 hover:bg-surface-elevated transition-colors"
    >
      <span className="mt-0.5 text-brand-400">{icon}</span>
      <span className="min-w-0">
        <span className="block text-xs font-medium text-gray-200">{label}</span>
        <span className="block text-[11px] text-gray-500 truncate">{hint}</span>
      </span>
    </button>
  );
}
