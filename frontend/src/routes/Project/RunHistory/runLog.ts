// The Runs page Log tab's text for Copy / Download: the command line, then dbt's output without
// its ANSI color codes. Pure; tested in runLog.test.ts.
import { stripAnsi } from '../../../lib/ansi';

export function runLogText(cliCommand: string | null, lines: readonly string[]): string {
  const body = lines.map(stripAnsi);
  const all = cliCommand ? [`$ ${cliCommand}`, '', ...body] : body;
  return all.length === 0 ? '' : `${all.join('\n')}\n`;
}

/** File name (without extension) for a downloaded run log, e.g. `dbt-build-run-42`. */
export function runLogFilename(command: string, invocationId: number): string {
  const slug = command.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `dbt-${slug || 'run'}-run-${invocationId}`;
}

/**
 * The Log tab of a running invocation: `fetched` is the log file as read (mid-run), `live` every
 * `run_log` line received since the tab opened. The file was read after the tab started listening,
 * so it ends with some prefix of `live`; append only the rest. Refetching never duplicates lines.
 */
export function mergeLiveLines(fetched: readonly string[], live: readonly string[]): readonly string[] {
  if (live.length === 0) return fetched;
  for (let k = Math.min(fetched.length, live.length); k > 0; k--) {
    if (endsWith(fetched, live, k)) return [...fetched, ...live.slice(k)];
  }
  return [...fetched, ...live];
}

function endsWith(fetched: readonly string[], live: readonly string[], k: number): boolean {
  const offset = fetched.length - k;
  for (let i = 0; i < k; i++) {
    if (fetched[offset + i] !== live[i]) return false;
  }
  return true;
}
