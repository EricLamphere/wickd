import { describe, expect, it } from 'vitest';
import { effectiveCommand } from './commandDraft';

const GEN = 'dbt build --select a+';

describe('effectiveCommand', () => {
  it('shows the generated command without a draft', () => {
    expect(effectiveCommand(null, GEN)).toEqual({ text: GEN, edited: false });
  });

  it('shows the edit made on the current command', () => {
    const text = `${GEN} --full-refresh`;
    expect(effectiveCommand({ base: GEN, text }, GEN)).toEqual({ text, edited: true });
  });

  it('drops the edit once the app generates a different command', () => {
    const draft = { base: GEN, text: `${GEN} --full-refresh` };
    expect(effectiveCommand(draft, 'dbt build --select a')).toEqual({ text: 'dbt build --select a', edited: false });
  });

  it('treats an edit back to the generated text (or whitespace only) as unedited', () => {
    expect(effectiveCommand({ base: GEN, text: `  ${GEN} ` }, GEN).edited).toBe(false);
  });

  it('is empty while the command is unknown', () => {
    expect(effectiveCommand({ base: GEN, text: 'x' }, null)).toEqual({ text: '', edited: false });
  });
});
