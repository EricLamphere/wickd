"""Make read-only `dbt show` queries report an error on the first failure.

dbt-athena re-runs *every* failed query, including ones that can never succeed (a type mismatch, a
misspelled column), up to `num_retries` (5) times with exponential backoff: a typo took minutes to
be reported. There's no flag or env var for it, only the profile, so `dbt show` gets a private
copy of profiles.yml with those retries off. Throttled AWS API calls are still retried by boto3
(`num_boto3_retries`), and builds keep the user's own settings.

Neither key is part of dbt's profile hash, so this doesn't cost a full re-parse.
"""

import tempfile
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import yaml

from app.logging_setup import get_logger

log = get_logger(__name__)

PROFILES_FILE = "profiles.yml"
RETRYING_ADAPTER = "athena"
DEFAULT_RETRIES = 5  # dbt-athena's num_retries default


def _is_retrying(output: Any) -> bool:
    return isinstance(output, dict) and output.get("type") == RETRYING_ADAPTER


def _without_query_retries(output: Any) -> Any:
    if not _is_retrying(output):
        return output
    api_retries = output.get("num_boto3_retries") or output.get("num_retries", DEFAULT_RETRIES)
    return {**output, "num_retries": 0, "num_boto3_retries": api_retries}


def _fail_fast(profiles: Any) -> dict | None:
    """`profiles` with query retries off, or None when no target retries queries."""
    if not isinstance(profiles, dict):
        return None
    changed = {
        name: {**profile, "outputs": {t: _without_query_retries(o) for t, o in profile["outputs"].items()}}
        for name, profile in profiles.items()
        if isinstance(profile, dict) and isinstance(profile.get("outputs"), dict)
        and any(_is_retrying(o) for o in profile["outputs"].values())
    }
    return {**profiles, **changed} if changed else None


def _read_fail_fast(directories: Sequence[Path]) -> dict | None:
    path = next((d / PROFILES_FILE for d in directories if (d / PROFILES_FILE).is_file()), None)
    if path is None:
        return None
    try:
        return _fail_fast(yaml.safe_load(path.read_text(encoding="utf-8")))
    except (OSError, UnicodeDecodeError, yaml.YAMLError) as exc:
        # dbt reads the original and reports what's wrong with it
        log.warning("fail_fast_profile_unreadable", path=str(path), error=type(exc).__name__)
        return None


@contextmanager
def fail_fast_profiles(directories: Sequence[Path]) -> Iterator[Path | None]:
    """A temporary --profiles-dir for one dbt command, from the first of `directories` with a
    profiles.yml; None when dbt should use the original. Owner-only (it may hold credentials)
    and deleted on exit."""
    profiles = _read_fail_fast(directories)
    if profiles is None:
        yield None
        return
    with tempfile.TemporaryDirectory(prefix="wickd-profiles-") as tmp:
        target = Path(tmp) / PROFILES_FILE
        target.touch(mode=0o600)
        target.write_text(yaml.safe_dump(profiles, sort_keys=False, allow_unicode=True), encoding="utf-8")
        yield Path(tmp)
