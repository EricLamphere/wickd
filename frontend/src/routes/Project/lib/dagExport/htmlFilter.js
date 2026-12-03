// DAG filter for wickd's interactive HTML export (plan 35). The selector bar and search bar run
// the app's own code through the `wickdQuery` global (queryRuntime.ts, bundled with ?iife and
// inlined before this file); only the Filters menu facets live here. dagExport.test.ts checks
// it against the app's runFilter() so the two can't drift apart.
// Nodes are { id, name, type, materialized, tags, status, source_name, columns: [{name}], sel };
// `sel` holds the selector engine's fields. Edges are [source, target] pairs; a filter is
// { selector, search, resourceTypes, materializations, tags, statuses } with string arrays.
var wickdFilter = (function () {
  'use strict';

  var NEEDS_DBT = 'state:, result: and source_status: selectors need dbt, so they don’t work in an exported page';

  function isActive(f) {
    return f.selector.trim() !== '' || (f.search || '').trim() !== '' || f.resourceTypes.length > 0
      || f.materializations.length > 0 || f.tags.length > 0 || f.statuses.length > 0;
  }

  function matchesDropdowns(n, f) {
    if (f.resourceTypes.length && f.resourceTypes.indexOf(n.type) < 0) return false;
    if (f.materializations.length && (!n.materialized || f.materializations.indexOf(n.materialized) < 0)) return false;
    if (f.tags.length && !n.tags.some(function (t) { return f.tags.indexOf(t) >= 0; })) return false;
    if (f.statuses.length && f.statuses.indexOf(n.status) < 0) return false;
    return true;
  }

  var cache = { nodes: null, graph: null, searchable: null };
  function prepared(nodes, edges, project) {
    if (cache.nodes !== nodes) {
      cache.nodes = nodes;
      cache.graph = {
        nodes: nodes.map(function (n) { return n.sel; }),
        edges: edges,
        projectName: (project && project.projectName) || null,
        selectors: (project && project.selectors) || {},
      };
      cache.searchable = nodes.map(function (n) {
        return { unique_id: n.id, name: n.name, resource_type: n.type, source_name: n.source_name || null, columns: n.columns || [] };
      });
    }
    return cache;
  }

  /**
   * Selector → search → Filters menu. Returns { keep: {id: true}, error, notices, matches }; a
   * selector with an error (or one that needs dbt) filters nothing, as in the app.
   */
  function run(nodes, edges, f, project) {
    var ready = prepared(nodes, edges, project);
    var selected = null;
    var error = null;
    var notices = [];
    var selector = f.selector.trim();
    if (selector) {
      var result = wickdQuery.evaluateSelector(selector, ready.graph);
      notices = result.notices;
      if (result.error) error = result.error;
      else if (result.needsDbt) error = NEEDS_DBT;
      else selected = result.ids;
    }
    var searching = (f.search || '').trim() !== '';
    var matches = searching ? wickdQuery.searchGraph(ready.searchable, f.search) : null;
    var keep = {};
    nodes.forEach(function (n) {
      if (selected && !selected.has(n.id)) return;
      if (matches && !matches.has(n.id)) return;
      if (matchesDropdowns(n, f)) keep[n.id] = true;
    });
    return { keep: keep, error: error, notices: notices, matches: matches };
  }

  /** Ids of the nodes the filter keeps, as a { id: true } map. */
  function apply(nodes, edges, f, project) {
    if (!isActive(f)) {
      var all = {};
      nodes.forEach(function (n) { all[n.id] = true; });
      return all;
    }
    return run(nodes, edges, f, project).keep;
  }

  /** Sorted option lists for the dropdowns ("idle" isn't offered as a status, as in the app). */
  function available(nodes) {
    var sets = { resourceTypes: {}, materializations: {}, tags: {}, statuses: {} };
    nodes.forEach(function (n) {
      sets.resourceTypes[n.type] = true;
      if (n.materialized) sets.materializations[n.materialized] = true;
      n.tags.forEach(function (t) { sets.tags[t] = true; });
      if (n.status && n.status !== 'idle') sets.statuses[n.status] = true;
    });
    var out = {};
    Object.keys(sets).forEach(function (k) { out[k] = Object.keys(sets[k]).sort(); });
    return out;
  }

  return { apply: apply, run: run, available: available, isActive: isActive };
})();
