// What the user typed in the DAG's selector bar → dbt's selection arguments (plan 35).
// Plain words are `--select` values; `--exclude`, `--selector`, `--indirect-selection` and
// `--resource-type` work inline, and a pasted command (`dbt build -s x --target prod`) keeps
// only its selection flags.

export interface SelectArgs {
  select: string[];
  exclude: string[];
  selector: string | null;
  indirect: string | null;
  resourceTypes: string[];
  excludeResourceTypes: string[];
  /** The dbt command of a pasted `dbt <command> …`, when given. */
  command: string | null;
  /** Flags that don't affect selection and were skipped. */
  ignored: string[];
}

type Mode = 'select' | 'exclude' | 'resource' | 'exclude-resource' | null;

const SELECT_FLAGS = new Set(['-s', '--select', '-m', '--models', '--model']);
const RESOURCE_FLAGS = new Set(['--resource-type', '--resource-types']);
const EXCLUDE_RESOURCE_FLAGS = new Set(['--exclude-resource-type', '--exclude-resource-types']);
// Flags that take one value, which isn't a selector (`--target prod`)
const VALUE_FLAGS = new Set([
  '-t', '--target', '--profile', '--profiles-dir', '--project-dir', '--vars', '--threads', '--state',
  '--defer-state', '--target-path', '--log-path', '--log-level', '--log-level-file', '--log-format',
  '--log-format-file', '--output', '-o', '--output-keys', '--event-time-start', '--event-time-end',
  '--sample', '--printer-width', '--event-buffer-size', '--limit', '--inline', '--args', '--macro',
  '--empty-catalog', '--host', '--port', '--quiet-level',
]);

/** Shell-style words: whitespace separates, quotes group (`-s "tag:a tag:b"`). */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  let current = '';
  let quote: string | null = null;
  let started = false;
  for (const ch of text) {
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
    } else if (/\s/.test(ch)) {
      if (started || current) out.push(current);
      current = '';
      started = false;
    } else {
      current += ch;
      started = true;
    }
  }
  if (started || current) out.push(current);
  return out;
}

export function parseSelectArgs(text: string): SelectArgs {
  const args: SelectArgs = {
    select: [], exclude: [], selector: null, indirect: null, resourceTypes: [], excludeResourceTypes: [],
    command: null, ignored: [],
  };
  let tokens = tokenize(text.trim());
  if (tokens[0] === 'dbt') {
    tokens = tokens.slice(1);
    if (tokens.length > 0 && !tokens[0].startsWith('-')) {
      args.command = tokens[0];
      tokens = tokens.slice(1);
    }
  }
  let mode: Mode = 'select';
  for (let i = 0; i < tokens.length; i += 1) {
    const raw = tokens[i];
    const [flag, inline] = raw.startsWith('--') && raw.includes('=') ? raw.split(/=(.*)/s, 2) : [raw, undefined];
    const value = (): string | null => {
      if (inline !== undefined) return inline;
      i += 1;
      return i < tokens.length ? tokens[i] : null;
    };
    if (SELECT_FLAGS.has(flag)) mode = 'select';
    else if (flag === '--exclude') mode = 'exclude';
    else if (RESOURCE_FLAGS.has(flag)) mode = 'resource';
    else if (EXCLUDE_RESOURCE_FLAGS.has(flag)) mode = 'exclude-resource';
    else if (flag === '--selector') {
      args.selector = value();
      mode = null;
    } else if (flag === '--indirect-selection') {
      args.indirect = value();
      mode = null;
    } else if (VALUE_FLAGS.has(flag)) {
      args.ignored.push(raw);
      if (inline === undefined) value();
      mode = null;
    } else if (raw.startsWith('-') && raw.length > 1) {
      args.ignored.push(raw);
      mode = null;
    } else if (mode === 'select') args.select.push(raw);
    else if (mode === 'exclude') args.exclude.push(raw);
    else if (mode === 'resource') args.resourceTypes.push(raw);
    else if (mode === 'exclude-resource') args.excludeResourceTypes.push(raw);
    else args.ignored.push(raw);
    if (inline !== undefined && (mode === 'select' || mode === 'exclude' || mode === 'resource' || mode === 'exclude-resource')) {
      // --select=x
      if (mode === 'select') args.select.push(inline);
      else if (mode === 'exclude') args.exclude.push(inline);
      else if (mode === 'resource') args.resourceTypes.push(inline);
      else args.excludeResourceTypes.push(inline);
    }
  }
  return args;
}

/** True when the bar selects nothing in particular (the DAG shows everything). */
export function isEmptySelection(args: SelectArgs): boolean {
  return args.select.length === 0 && args.exclude.length === 0 && args.selector === null
    && args.resourceTypes.length === 0 && args.excludeResourceTypes.length === 0;
}

/** dbt CLI args for `dbt ls` that select the same nodes (for selectors only dbt can evaluate). */
export function toDbtArgs(args: SelectArgs): string[] {
  const out: string[] = [];
  if (args.selector !== null) out.push('--selector', args.selector);
  if (args.select.length > 0) out.push('--select', ...args.select);
  if (args.exclude.length > 0) out.push('--exclude', ...args.exclude);
  if (args.indirect !== null) out.push('--indirect-selection', args.indirect);
  for (const t of args.resourceTypes) out.push('--resource-type', t);
  for (const t of args.excludeResourceTypes) out.push('--exclude-resource-type', t);
  return out;
}
