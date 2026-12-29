import { describe, expect, it } from 'vitest';
import { findMacroCalls, findMacroDefinition, type MacroIndex } from './macroLinks';

const INDEX: MacroIndex = {
  root_package: 'shop',
  macros: [
    { unique_id: 'macro.shop.cents', name: 'cents', package_name: 'shop', path: 'macros/cents.sql' },
    { unique_id: 'macro.dbt_utils.star', name: 'star', package_name: 'dbt_utils', path: 'dbt_packages/dbt_utils/macros/star.sql' },
    { unique_id: 'macro.dbt_utils.cents', name: 'cents', package_name: 'dbt_utils', path: 'dbt_packages/dbt_utils/macros/cents.sql' },
  ],
};

const calls = (text: string) => findMacroCalls(text, INDEX).map((c) => [text.slice(c.startOffset, c.endOffset), c.path]);

describe('findMacroCalls', () => {
  it('links a project macro called in an expression', () => {
    expect(calls('select {{ cents("amount") }} as x')).toEqual([['cents', 'macros/cents.sql']]);
  });

  it('links a package macro by its namespace', () => {
    expect(calls('select {{ dbt_utils.star(ref("a")) }}')).toEqual([['dbt_utils.star', 'dbt_packages/dbt_utils/macros/star.sql']]);
  });

  it('resolves an unqualified name to the root project, not a package', () => {
    expect(calls('{{ dbt_utils.cents(1) }} {{ cents(2) }}')).toEqual([
      ['dbt_utils.cents', 'dbt_packages/dbt_utils/macros/cents.sql'],
      ['cents', 'macros/cents.sql'],
    ]);
  });

  it('finds calls inside statements, several per block', () => {
    expect(calls('{% set a = cents(1) + cents(2) %}')).toEqual([
      ['cents', 'macros/cents.sql'],
      ['cents', 'macros/cents.sql'],
    ]);
  });

  it('ignores calls outside Jinja, in comments, unknown names and attribute calls', () => {
    expect(calls('select cents(1) {# cents(2) #} {{ star() }} {{ x.cents(3) }} {{ adapter.dispatch("y")() }}')).toEqual([]);
  });

  it('needs an opening parenthesis (a bare name is not a call)', () => {
    expect(calls('{{ cents }}')).toEqual([]);
  });
});

describe('findMacroDefinition', () => {
  const file = ['-- helpers', '{% macro other() %}', '{% endmacro %}', '', '{%- macro cents(col, scale=2) -%}', '  ({{ col }} / 100)', '{%- endmacro %}'].join('\n');

  it('covers the macro block, from macro to endmacro', () => {
    expect(findMacroDefinition(file, 'cents')).toEqual({ start: 5, end: 7 });
  });

  it('is null when the file does not define it', () => {
    expect(findMacroDefinition(file, 'missing')).toBeNull();
  });

  it('runs to the end of the file without an endmacro', () => {
    expect(findMacroDefinition('{% macro cents() %}\nselect 1', 'cents')).toEqual({ start: 1, end: 2 });
  });
});
