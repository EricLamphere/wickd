// The full dbt command a run used, under the Runs detail panel's header: colored tokens + Copy.
import { CopyCommandButton } from '../components/ActivityBubble/CopyCommandButton';
import { commandTokens, type CommandTokenKind } from './commandLine';

const TOKEN_CLASS: Record<CommandTokenKind, string> = {
  program: 'text-gray-500',
  subcommand: 'text-purple-300',
  flag: 'text-sky-300',
  value: 'text-gray-200',
};

export function RunCommandLine({ command }: { command: string }) {
  return (
    <div className="shrink-0 flex items-start gap-2 px-4 py-2 border-b border-gray-800 bg-surface-app">
      <span className="font-mono text-xs text-gray-600 select-none leading-5">$</span>
      <code className="flex-1 min-w-0 font-mono text-xs leading-5 break-all">
        {commandTokens(command).map((t, i) => (
          <span key={i} className={TOKEN_CLASS[t.kind]}>{i > 0 ? ' ' : ''}{t.text}</span>
        ))}
      </code>
      <CopyCommandButton command={command} />
    </div>
  );
}
