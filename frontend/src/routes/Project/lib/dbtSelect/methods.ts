// dbt's selector methods (graph/selector_methods.py), over the graph's nodes (plan 35).
// Each returns the unique_ids a method:value term matches before graph operators (+, @).
import { fnmatch, globMatches, pathParts } from './fnmatch';
import { type Criteria, type SelectableNode, SelectorError } from './types';

const PARSED_TYPES = new Set(['model', 'seed', 'snapshot', 'test', 'analysis']);
const NODE_TYPES = new Set([
  'model', 'analysis', 'test', 'snapshot', 'operation', 'seed', 'rpc', 'sql_operation', 'doc', 'source',
  'macro', 'exposure', 'metric', 'group', 'saved_query', 'semantic_model', 'unit_test', 'fixture', 'function',
]);

export interface MethodContext {
  nodes: SelectableNode[];
  projectName: string | null;
}

const isParsed = (n: SelectableNode) => PARSED_TYPES.has(n.resource_type);
const isSource = (n: SelectableNode) => n.resource_type === 'source';

/** dbt's is_selected_node(): a name, a dotted fqn prefix, or a glob over the rest of the fqn. */
export function isSelectedNode(fqn: string[], selector: string, isVersioned: boolean): boolean {
  if (isVersioned) {
    const flat = selector.split('.');
    if (fqn.length >= 2 && fqn[fqn.length - 2] === selector) return true;
    if (fqn.slice(-2).join('_') === flat.slice(-2).join('_')) return true;
  } else if (fqn.length > 0 && fqn[fqn.length - 1] === selector) {
    return true;
  }
  const flatFqn = fqn.flatMap((segment) => segment.split('.'));
  const parts = selector.split('.');
  if (flatFqn.length < parts.length) return false;
  for (let i = 0; i < parts.length; i += 1) {
    if (/[*?[\]]/.test(parts[i])) {
      return fnmatch(flatFqn.slice(i).join('.'), parts.slice(i).join('.'));
    }
    if (flatFqn[i] !== parts[i]) return false;
  }
  return true;
}

function fqnMatches(n: SelectableNode, selector: string): boolean {
  const versioned = n.version !== null && n.version !== undefined;
  return isSelectedNode(n.fqn, selector, versioned) || isSelectedNode(n.fqn.slice(1), selector, versioned);
}

/** `package.name` / `name` patterns for exposures, metrics, semantic models, saved queries. */
function namedMatcher(selector: string, kind: string): (n: SelectableNode) => boolean {
  const parts = selector.split('.');
  if (parts.length > 2) {
    throw new SelectorError(`Invalid ${kind} selector value "${selector}". ${kind}s must be of the form `
      + `\${${kind}_name} or \${${kind}_package.${kind}_name}`);
  }
  const [pkg, name] = parts.length === 1 ? ['*', parts[0]] : parts;
  return (n) => n.resource_type === kind && fnmatch(n.package_name ?? '', pkg) && fnmatch(n.name, name);
}

function sourceMatcher(selector: string): (n: SelectableNode) => boolean {
  const parts = selector.split('.');
  let pkg = '*';
  let source: string;
  let table = '*';
  if (parts.length === 1) [source] = parts;
  else if (parts.length === 2) [source, table] = parts;
  else if (parts.length === 3) [pkg, source, table] = parts;
  else {
    throw new SelectorError(`Invalid source selector value "${selector}". Sources must be of the form `
      + '`${source_name}` or `${source_name}.${target_name}`, or `${package_name}.${source_name}.${target_name}');
  }
  return (n) => isSource(n) && fnmatch(n.package_name ?? '', pkg) && fnmatch(n.source_name ?? '', source)
    && fnmatch(n.name, table);
}

/** Files and folders that exist in the root project, as far as the graph knows. */
function rootPaths(ctx: MethodContext): { files: Set<string>; dirs: Set<string> } {
  const files = new Set<string>();
  const dirs = new Set<string>();
  for (const n of ctx.nodes) {
    if (n.package_name !== ctx.projectName) continue;
    for (const path of [n.original_file_path, n.patch_path?.split('://')[1]]) {
      if (!path) continue;
      const parts = pathParts(path);
      files.add(parts.join('/'));
      for (let i = 1; i < parts.length; i += 1) dirs.add(parts.slice(0, i).join('/'));
    }
  }
  return { files, dirs };
}

/**
 * `path:` globs the root project's folder (`Path(root).glob(selector)`) and keeps nodes whose file,
 * schema YAML, or a parent folder is among the results. A package node's paths are relative to
 * the package, so they only count where the same path exists in the root project.
 */
function pathMatcher(selector: string, ctx: MethodContext): (n: SelectableNode) => boolean {
  const root = rootPaths(ctx);
  return (n) => {
    const ofp = n.original_file_path;
    if (!ofp) return false;
    const inRoot = n.package_name === ctx.projectName;
    const file = (path: string) => (inRoot || root.files.has(path)) && globMatches(selector, path, false);
    const parts = pathParts(ofp);
    if (file(parts.join('/'))) return true;
    const patch = n.patch_path?.split('://')[1];
    if (patch && file(pathParts(patch).join('/'))) return true;
    for (let i = parts.length - 1; i >= 1; i -= 1) {
      const dir = parts.slice(0, i).join('/');
      if ((inRoot || root.dirs.has(dir)) && globMatches(selector, dir, true)) return true;
    }
    return false;
  };
}

function fileMatcher(selector: string): (n: SelectableNode) => boolean {
  return (n) => {
    const base = n.original_file_path?.split('/').pop() ?? '';
    const dot = base.lastIndexOf('.');
    const stem = dot > 0 ? base.slice(0, dot) : base;
    return fnmatch(base, selector) || fnmatch(stem, selector);
  };
}

/** `config.<a>.<b>:value`: dbt compares strings exactly, booleans as "true"/"false", severity in any case. */
function configMatcher(args: string[], selector: string): (n: SelectableNode) => boolean {
  const caseless = args.length === 1 && args[0] === 'severity';
  const lower = selector.toLowerCase();
  const equals = (v: unknown): boolean => {
    if (typeof v === 'string') return caseless ? v.toLowerCase() === lower : v === selector;
    if (v === true) return lower === 'true';
    if (v === false) return lower === 'false';
    return false;
  };
  return (n) => {
    if (!isParsed(n) && !isSource(n)) return false;
    let value: unknown = n.config;
    for (const key of args) {
      if (value === null || typeof value !== 'object' || Array.isArray(value) || !(key in value)) return false;
      value = (value as Record<string, unknown>)[key];
    }
    return Array.isArray(value) ? value.some(equals) : equals(value);
  };
}

function testTypeMatcher(selector: string): (n: SelectableNode) => boolean {
  const generic = (n: SelectableNode) => n.resource_type === 'test' && !!n.test_metadata_name;
  const singular = (n: SelectableNode) => n.resource_type === 'test' && !n.test_metadata_name;
  // dbt checks `selector in ("data")`, a substring test on the string "data"; kept as is
  if (selector === 'generic' || selector === 'schema') return generic;
  if ('data'.includes(selector)) return (n) => generic(n) || singular(n);
  if ('singular'.includes(selector)) return singular;
  if ('unit'.includes(selector)) return () => false; // unit tests aren't DAG nodes
  throw new SelectorError(`Invalid test type selector ${selector}: expected "generic", "singular", "unit", or "data"`);
}

function versionLess(a: string, b: string): boolean {
  const fa = Number(a);
  const fb = Number(b);
  return a.trim() !== '' && b.trim() !== '' && !Number.isNaN(fa) && !Number.isNaN(fb) ? fa < fb : a < b;
}

function versionMatcher(selector: string): (n: SelectableNode) => boolean {
  const model = (n: SelectableNode) => n.resource_type === 'model';
  switch (selector) {
    case 'latest':
      return (n) => model(n) && n.version != null && n.version === n.latest_version;
    case 'prerelease':
      return (n) => model(n) && !!n.version && !!n.latest_version && versionLess(n.latest_version, n.version);
    case 'old':
      return (n) => model(n) && !!n.version && !!n.latest_version && versionLess(n.version, n.latest_version);
    case 'none':
      return (n) => model(n) && n.version == null;
    default:
      throw new SelectorError(`Invalid version type selector ${selector}: expected one of: `
        + '"latest", "prerelease", "old", or "none"');
  }
}

function matcherFor(c: Criteria, ctx: MethodContext): (n: SelectableNode) => boolean {
  const v = c.value;
  switch (c.method) {
    case 'fqn': return (n) => !isSource(n) && fqnMatches(n, v);
    case 'tag': return (n) => n.tags.some((t) => fnmatch(t, v));
    case 'group': return (n) => {
      const group = n.config.group;
      return (isParsed(n) || n.resource_type === 'metric') && typeof group === 'string' && !!group && fnmatch(group, v);
    };
    case 'access': return (n) => n.resource_type === 'model' && n.access === v;
    case 'source': return sourceMatcher(v);
    case 'path': return pathMatcher(v, ctx);
    case 'file': return fileMatcher(v);
    case 'package': {
      const pkg = v === 'this' ? ctx.projectName ?? '' : v;
      return (n) => fnmatch(n.package_name ?? '', pkg);
    }
    case 'config': return configMatcher(c.args, v);
    case 'test_name': return (n) => n.resource_type === 'test' && !!n.test_metadata_name && fnmatch(n.test_metadata_name, v);
    case 'test_type': return testTypeMatcher(v);
    case 'resource_type':
      if (!NODE_TYPES.has(v)) throw new SelectorError(`Invalid resource_type selector "${v}"`);
      return (n) => n.resource_type === v;
    case 'exposure':
    case 'metric':
    case 'semantic_model':
    case 'saved_query':
      return namedMatcher(v, c.method);
    case 'unit_test': return () => false; // unit tests aren't DAG nodes
    case 'version': return versionMatcher(v);
    default:
      throw new SelectorError(`'${c.method}' needs dbt to evaluate`);
  }
}

/** The nodes a term matches by its method and value. */
export function search(c: Criteria, ctx: MethodContext): Set<string> {
  const matches = matcherFor(c, ctx);
  const out = new Set<string>();
  for (const n of ctx.nodes) if (matches(n)) out.add(n.unique_id);
  return out;
}
