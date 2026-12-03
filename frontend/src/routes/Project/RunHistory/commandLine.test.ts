import { describe, expect, it } from 'vitest';
import { commandTokens, invocationCommandLine } from './commandLine';

describe('invocationCommandLine', () => {
  it('uses the recorded command', () => {
    expect(invocationCommandLine(' dbt build --select +a ', 'build', '+a')).toBe('dbt build --select +a');
  });

  it('rebuilds it for rows without one', () => {
    expect(invocationCommandLine(null, 'run', 'a+')).toBe('dbt run --select a+');
    expect(invocationCommandLine('', 'seed', null)).toBe('dbt seed');
  });
});

describe('commandTokens', () => {
  it('labels program, subcommand, flags and values', () => {
    expect(commandTokens('dbt build --select +a --full-refresh').map((t) => t.kind))
      .toEqual(['program', 'subcommand', 'flag', 'value', 'flag']);
  });

  it('keeps quoted values whole', () => {
    expect(commandTokens(`dbt run --vars '{"a": 1}'`).map((t) => t.text))
      .toEqual(['dbt', 'run', '--vars', `'{"a": 1}'`]);
  });

  it('handles source freshness style subcommands and empty input', () => {
    expect(commandTokens('dbt source freshness').map((t) => t.kind)).toEqual(['program', 'subcommand', 'value']);
    expect(commandTokens('')).toEqual([]);
  });
});
