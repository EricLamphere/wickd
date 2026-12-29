// ⌘-click on a macro call in a SQL file (`{{ cents_to_dollars('x') }}`, `{{ dbt_utils.star(...) }}`)
// opens the file that defines it. Calls are only looked for inside Jinja (`{{ }}`, `{% %}`), and
// resolve like dbt: `pkg.name(` to that package's macro, a bare `name(` to the root project's.
import type { MacroIndexDto } from '../../../../lib/api';
import type { LineRange } from './yamlTarget';

export type MacroIndex = MacroIndexDto;

export interface MacroCall {
  name: string;
  path: string;
  startOffset: number;
  endOffset: number;
}

const JINJA_BLOCK = /\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g;
/** `name(` or `ns.name(`, not preceded by another `.` (an attribute call like `x.cents(`). */
const CALL = /(?<![\w.])(?:([A-Za-z_]\w*)\.)?([A-Za-z_]\w*)\s*\(/g;

function lookup(index: MacroIndex): (ns: string | undefined, name: string) => string | null {
  const byKey = new Map(index.macros.map((m) => [`${m.package_name}.${m.name}`, m.path]));
  return (ns, name) => byKey.get(`${ns ?? index.root_package}.${name}`) ?? null;
}

/** Every call of a known macro in `text`, with the file it opens; offsets cover `ns.name`. */
export function findMacroCalls(text: string, index: MacroIndex | null | undefined): MacroCall[] {
  if (!index?.root_package || index.macros.length === 0) return [];
  const resolve = lookup(index);
  const calls: MacroCall[] = [];
  for (const block of text.matchAll(JINJA_BLOCK)) {
    const blockStart = block.index ?? 0;
    for (const call of block[0].matchAll(CALL)) {
      const [, ns, name] = call;
      const path = resolve(ns, name);
      if (!path) continue;
      const start = blockStart + (call.index ?? 0);
      calls.push({ name, path, startOffset: start, endOffset: start + (ns ? ns.length + 1 : 0) + name.length });
    }
  }
  return calls;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The lines of `{% macro name(...) %}` … `{% endmacro %}` in `content` (1-based), or null. */
export function findMacroDefinition(content: string, name: string): LineRange | null {
  const lines = content.split('\n');
  const open = new RegExp(`\\{%-?\\s*macro\\s+${escapeRegExp(name)}\\s*\\(`);
  const start = lines.findIndex((l) => open.test(l));
  if (start === -1) return null;
  const close = /\{%-?\s*endmacro\b/;
  const endOffset = lines.slice(start).findIndex((l) => close.test(l));
  const end = endOffset === -1 ? lines.length - 1 : start + endOffset;
  return { start: start + 1, end: end + 1 };
}
