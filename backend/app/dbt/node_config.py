"""Node fields the DAG's dbt selector engine needs from manifest.json (plan 35).

The frontend evaluates `--select` / `--exclude` itself (routes/Project/lib/dbtSelect/), so the
graph carries what dbt's selector methods read: `fqn` (bare names, folders, `fqn:`),
`package_name` (`package:`), the node's `config` (`config.<key>:`, `group:`) and the
project's YAML selectors (`selector:`).
"""

from typing import Any

# A config value nested deeper than this is dropped: no selector reads it, and the graph stays small.
_MAX_DEPTH = 4


def fqn_of(raw: dict[str, Any]) -> tuple[str, ...]:
    fqn = raw.get("fqn")
    if not isinstance(fqn, list):
        return ()
    return tuple(part for part in fqn if isinstance(part, str))


def _prune(value: Any, depth: int) -> Any:
    """JSON values with None and empty containers removed (they can never equal a selector value)."""
    if isinstance(value, dict):
        if depth >= _MAX_DEPTH:
            return None
        out = {}
        for key, item in value.items():
            pruned = _prune(item, depth + 1)
            if isinstance(key, str) and pruned is not None:
                out[key] = pruned
        return out or None
    if isinstance(value, list):
        items = [p for p in (_prune(item, depth + 1) for item in value) if p is not None]
        return items or None
    if isinstance(value, (str, bool, int, float)):
        return value
    return None


def selectable_config(config: Any) -> dict[str, Any]:
    """The node's config without empty values, for `config.<key>:` and `group:` selectors."""
    if not isinstance(config, dict):
        return {}
    pruned = _prune(config, 0)
    return pruned if isinstance(pruned, dict) else {}


def yaml_selectors(raw: Any) -> dict[str, Any]:
    """manifest.json `selectors` as `{name: {"definition": …, "description": str}}`.

    dbt stores each selector from selectors.yml with its raw `definition` (a string, or a dict
    using `method`/`value`, `union`, `intersection`, `exclude`, …), which the frontend parses
    the way dbt's selector_config does.
    """
    if not isinstance(raw, dict):
        return {}
    out: dict[str, Any] = {}
    for name, entry in raw.items():
        if not isinstance(name, str) or not isinstance(entry, dict) or "definition" not in entry:
            continue
        description = entry.get("description")
        out[name] = {
            "definition": entry["definition"],
            "description": description if isinstance(description, str) else "",
        }
    return out
