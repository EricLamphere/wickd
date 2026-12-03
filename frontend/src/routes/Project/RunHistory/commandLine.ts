// The Runs detail panel's command row: the dbt command a run used, split into tokens for coloring.
// Pure; tested in commandLine.test.ts.

export type CommandTokenKind = 'program' | 'subcommand' | 'flag' | 'value';

export interface CommandToken {
  text: string;
  kind: CommandTokenKind;
}

/** The command as run; older rows without `cli_command` are rebuilt from command + selector. */
export function invocationCommandLine(cliCommand: string | null, command: string, selector: string | null): string {
  if (cliCommand && cliCommand.trim()) return cliCommand.trim();
  return selector ? `dbt ${command} --select ${selector}` : `dbt ${command}`;
}

// a quoted string stays one token
const TOKEN_RE = /"[^"]*"|'[^']*'|\S+/g;

export function commandTokens(line: string): CommandToken[] {
  const words = line.match(TOKEN_RE) ?? [];
  const programAt = words[0] === 'dbt' ? 0 : -1;
  return words.map((text, i) => ({ text, kind: tokenKind(text, i, programAt) }));
}

function tokenKind(text: string, i: number, programAt: number): CommandTokenKind {
  if (i === programAt) return 'program';
  if (i === programAt + 1 && !text.startsWith('-')) return 'subcommand';
  return text.startsWith('-') ? 'flag' : 'value';
}
