"""Selector fields on graph nodes (plan 35): app/dbt/node_config.py."""

from app.dbt.node_config import fqn_of, selectable_config, yaml_selectors


def test_selectable_config_drops_empty_values() -> None:
    config = {
        "materialized": "table", "enabled": True, "unique_key": None, "meta": {"owner": "fin", "empty": {}},
        "tags": [], "post-hook": [], "contract": {"enforced": False}, "lookback": 1, "weird": object(),
    }
    assert selectable_config(config) == {
        "materialized": "table", "enabled": True, "meta": {"owner": "fin"}, "contract": {"enforced": False}, "lookback": 1,
    }
    assert selectable_config(None) == {}


def test_fqn_and_selectors() -> None:
    assert fqn_of({"fqn": ["p", "staging", 3, "x"]}) == ("p", "staging", "x")
    assert fqn_of({}) == ()
    raw = {
        "nightly": {"name": "nightly", "definition": {"method": "tag", "value": "nightly"}, "description": "Nightly"},
        "broken": {"name": "broken"},
    }
    assert yaml_selectors(raw) == {"nightly": {"definition": {"method": "tag", "value": "nightly"}, "description": "Nightly"}}
    assert yaml_selectors(None) == {}
