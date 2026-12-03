"""Fuzzy matching for model / column search (plan 35).

The Python twin of frontend/src/lib/fuzzyMatch.ts: the home page search uses this, the DAG's search
bar and the project home page use the TypeScript one. tests/test_fuzzy.py and fuzzyMatch.test.ts
both run frontend/src/lib/fuzzyCases.json, so the two can't drift apart.
"""

from functools import cache

# Lower is better.
EXACT, PREFIX, SUBSTRING, FUZZY = 0, 1, 2, 3
# Added to a column match's tier, so a node's name always outranks its columns.
COLUMN_OFFSET = 4

_SEPARATORS = frozenset("_.-/ :")
_MIN_FUZZY_LENGTH = 3


def _is_digit(c: str) -> bool:
    return "0" <= c <= "9"


def _is_boundary(text: str, i: int) -> bool:
    """Where a word starts: the beginning, after a separator, a letter/digit change, or camelCase."""
    if i == 0:
        return True
    prev, cur = text[i - 1], text[i]
    if cur in _SEPARATORS:
        return False
    if prev in _SEPARATORS:
        return True
    if _is_digit(prev) != _is_digit(cur):
        return True
    return "a" <= prev <= "z" and "A" <= cur <= "Z"


def _word_starts_match(text: str, query: str) -> bool:
    """The query's letters in order, as pieces that each start a word (`stgord` → `stg_orders`)."""
    lower = text.lower()
    q = "".join(c for c in query.lower() if c not in _SEPARATORS)
    if len(q) < _MIN_FUZZY_LENGTH:
        return False
    starts = [i for i in range(len(text)) if _is_boundary(text, i)]

    @cache
    def match(qi: int, start: int) -> bool:
        if qi == len(q):
            return True
        for b in starts:
            if b < start:
                continue
            length = 0
            while qi + length < len(q) and b + length < len(lower) and lower[b + length] == q[qi + length]:
                length += 1
            for size in range(length, 0, -1):
                if match(qi + size, b + size):
                    return True
        return False

    return match(0, 0)


def match_tier(text: str, query: str) -> int | None:
    """How well `text` matches `query` (EXACT … FUZZY), or None. Case-insensitive."""
    q = query.strip().lower()
    if not q:
        return None
    t = text.lower()
    if t == q:
        return EXACT
    if t.startswith(q):
        return PREFIX
    if q in t:
        return SUBSTRING
    return FUZZY if _word_starts_match(text, q) else None
