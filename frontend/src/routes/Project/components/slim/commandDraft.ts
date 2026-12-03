// The build dialog's editable command (pure, unit-tested in commandDraft.test.ts).

/** The user's edit, remembered with the generated command it was made on. */
export interface CommandDraft {
  /** the generated command when the user started editing */
  base: string;
  text: string;
}

export interface EffectiveCommand {
  /** what the command box shows and Run build runs */
  text: string;
  /** the user changed the generated command */
  edited: boolean;
}

/**
 * A draft only applies to the command it was edited from: once the app generates a
 * different command (an option changed, a refreshed preview), the generated one wins.
 */
export function effectiveCommand(draft: CommandDraft | null, generated: string | null): EffectiveCommand {
  if (generated === null) return { text: '', edited: false };
  if (!draft || draft.base !== generated) return { text: generated, edited: false };
  return { text: draft.text, edited: draft.text.trim() !== generated.trim() };
}
