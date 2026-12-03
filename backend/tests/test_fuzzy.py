"""app/projects/fuzzy.py must rank like frontend/src/lib/fuzzyMatch.ts: both run fuzzyCases.json."""

import json
from pathlib import Path

import pytest

from app.projects.fuzzy import match_tier

CASES = json.loads(
    (Path(__file__).resolve().parents[2] / "frontend/src/lib/fuzzyCases.json").read_text(encoding="utf-8")
)["cases"]


@pytest.mark.parametrize(("text", "query", "tier"), CASES)
def test_match_tier(text: str, query: str, tier: int | None) -> None:
    assert match_tier(text, query) == tier
