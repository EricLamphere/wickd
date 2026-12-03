// Parsing dbt selectors into a spec tree, ported from dbt-core's graph/selector_spec.py and
// config/selectors.py (plan 35). Error messages follow dbt's wording.
import { type Criteria, type IndirectMode, type Spec, type SpecGroup, SelectorError } from './types';

export const METHOD_NAMES = new Set([
  'fqn', 'tag', 'group', 'access', 'source', 'path', 'file', 'package', 'config', 'test_name',
  'test_type', 'resource_type', 'state', 'exposure', 'metric', 'result', 'source_status', 'version',
  'semantic_model', 'saved_query', 'unit_test',
]);

const INDIRECT_MODES = new Set<IndirectMode>(['eager', 'cautious', 'buildable', 'empty']);

// dbt's RAW_SELECTOR_PATTERN: [@][N+][method:]value[+N]
const RAW_SELECTOR = /^(@)?((\d*)\+)?(?:([\p{L}\p{N}_.]+):)?(.*?)(\+(\d*))?$/su;

export function parseIndirect(raw: unknown): IndirectMode {
  const mode = String(raw) as IndirectMode;
  if (!INDIRECT_MODES.has(mode)) {
    throw new SelectorError(`'${String(raw)}' is not a valid IndirectSelection`);
  }
  return mode;
}

function depth(raw: string | undefined): number | null {
  return raw ? Number.parseInt(raw, 10) : null;
}

/** dbt's default_method(): a path-like value is `path:`, a .sql/.py/.csv file is `file:`, else `fqn:`. */
function defaultMethod(value: string): string {
  if (value.includes('/')) return 'path';
  if (/\.(sql|py|csv)$/i.test(value)) return 'file';
  return 'fqn';
}

function splitMethod(raw: string): { method: string; args: string[] } {
  const [method, ...args] = raw.split('.');
  if (!METHOD_NAMES.has(method)) {
    const hint = method === 'selector' ? ' (to use a YAML selector, type --selector <name>)' : '';
    throw new SelectorError(`'${method}' is not a valid method name${hint}`);
  }
  return { method, args };
}

/** One term such as `+tag:nightly` (SelectionCriteria.from_single_spec). */
export function parseSingleSpec(raw: string, indirect: IndirectMode): Criteria {
  const m = RAW_SELECTOR.exec(raw);
  if (!m) throw new SelectorError(`Invalid selector spec '${raw}'`);
  const [, at, parents, parentsDepth, methodRaw, value, children, childrenDepth] = m;
  const { method, args } = methodRaw ? splitMethod(methodRaw) : { method: defaultMethod(value), args: [] };
  return {
    kind: 'criteria',
    method,
    args,
    value,
    parents: parents !== undefined,
    parentsDepth: depth(parentsDepth),
    children: children !== undefined,
    childrenDepth: depth(childrenDepth),
    childrensParents: at !== undefined,
    indirect,
  };
}

/** `a b,c` → union(intersection(a), intersection(b, c)) (dbt's parse_union). */
export function parseUnion(values: string[], indirect: IndirectMode): SpecGroup {
  const terms = values.flatMap((v) => v.split(' ')).filter((t) => t !== '');
  return {
    kind: 'union',
    indirect,
    components: terms.map((term): SpecGroup => ({
      kind: 'intersection',
      indirect,
      components: term.split(',').map((part) => parseSingleSpec(part, indirect)),
    })),
  };
}

// ── YAML selectors (manifest.json `selectors`, already normalized by dbt) ──────────────────────

function asList(definition: Record<string, unknown>, key: string): unknown[] {
  const value = definition[key];
  if (!Array.isArray(value)) {
    throw new SelectorError(`Invalid value for key "${key}". Expected a list.`);
  }
  return value;
}

function parseExclusions(definition: Record<string, unknown>, indirect: IndirectMode): Spec {
  const parsed = asList(definition, 'exclude').map((d) => parseDefinition(d, indirect));
  return parsed.length === 1 ? parsed[0] : { kind: 'union', indirect: 'eager', components: parsed };
}

function parseGroup(definition: Record<string, unknown>, key: 'union' | 'intersection', indirect: IndirectMode): Spec {
  const include: Spec[] = [];
  let exclude: Spec | null = null;
  for (const part of asList(definition, key)) {
    if (part !== null && typeof part === 'object' && 'exclude' in part) {
      if (exclude !== null) {
        throw new SelectorError('You cannot provide multiple exclude arguments to the same selector set operator');
      }
      exclude = parseExclusions(part as Record<string, unknown>, indirect);
    } else {
      include.push(parseDefinition(part, indirect));
    }
  }
  const group: Spec = { kind: key, indirect: 'eager', components: include };
  return exclude ? { kind: 'difference', indirect: 'eager', components: [group, exclude] } : group;
}

function criteriaFromDict(dct: Record<string, unknown>, indirect: IndirectMode): Criteria {
  if (!('value' in dct)) throw new SelectorError('Expected a "value" key in the selector definition');
  const { method, args } = splitMethod(String(dct.method));
  const intOrNull = (v: unknown): number | null => {
    if (v === undefined || v === null || v === '') return null;
    const n = Number.parseInt(String(v), 10);
    if (Number.isNaN(n)) throw new SelectorError(`Invalid depth: ${String(v)}`);
    return n;
  };
  return {
    kind: 'criteria',
    method,
    args,
    value: String(dct.value),
    parents: Boolean(dct.parents),
    parentsDepth: intOrNull(dct.parents_depth),
    children: Boolean(dct.children),
    childrenDepth: intOrNull(dct.children_depth),
    childrensParents: Boolean(dct.childrens_parents),
    indirect: dct.indirect_selection ? parseIndirect(dct.indirect_selection) : indirect,
  };
}

function parseDictDefinition(definition: Record<string, unknown>, indirect: IndirectMode): Spec {
  const keys = Object.keys(definition);
  let dct: Record<string, unknown>;
  let diff: Spec | null = null;
  if (keys.length === 1) {
    dct = { method: keys[0], value: definition[keys[0]] };
  } else if ('method' in definition && 'value' in definition) {
    dct = definition;
    if ('exclude' in definition) {
      diff = parseExclusions(definition, indirect);
      dct = Object.fromEntries(Object.entries(definition).filter(([k]) => k !== 'exclude'));
    }
  } else {
    throw new SelectorError(`Expected either 1 key or else "method" and "value" keys, but got ${JSON.stringify(keys)}`);
  }
  const base = criteriaFromDict(dct, indirect);
  return diff ? { kind: 'difference', indirect: 'eager', components: [base, diff] } : base;
}

/** A selectors.yml definition (dbt's parse_from_definition). */
export function parseDefinition(definition: unknown, indirect: IndirectMode): Spec {
  if (typeof definition === 'string') return parseSingleSpec(definition, indirect);
  if (definition === null || typeof definition !== 'object' || Array.isArray(definition)) {
    throw new SelectorError(`Expected to find a dictionary or string, got ${JSON.stringify(definition)}`);
  }
  const dct = definition as Record<string, unknown>;
  if ('union' in dct) return parseGroup(dct, 'union', indirect);
  if ('intersection' in dct) return parseGroup(dct, 'intersection', indirect);
  return parseDictDefinition(dct, indirect);
}

/** Every method a spec tree uses (to spot the ones only `dbt ls` can evaluate). */
export function methodsIn(spec: Spec, out: Set<string> = new Set()): Set<string> {
  if (spec.kind === 'criteria') out.add(spec.method);
  else spec.components.forEach((c) => methodsIn(c, out));
  return out;
}
