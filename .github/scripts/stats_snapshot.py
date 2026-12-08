"""Daily snapshot of wickd's GitHub downloads and stars.

Run by .github/workflows/stats-snapshot.yml, which keeps the result as
stats.json on the repo's `stats` branch. The lamphere-labs product page reads
that file (raw.githubusercontent.com) for its download and star charts.

GitHub keeps only running totals (per release asset, plus current stargazers),
so this records them once a day. The first run backfills earlier history:
stars by the date each was given, downloads by their release's publish date
(an estimate, since a release keeps counting while it is the latest).

Usage: python stats_snapshot.py <stats.json>   (reads it if present, rewrites it)
Env:   GITHUB_REPOSITORY (owner/name), GITHUB_TOKEN (optional, raises rate limits)
Stdlib only, so the workflow needs no pip install.
"""

from __future__ import annotations

import json
import logging
import os
import re
import sys
import urllib.request
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

SCHEMA_VERSION = 1
API = "https://api.github.com"
DMG = re.compile(r"\.dmg$")
UPDATER_ARCHIVE = re.compile(r"\.app\.tar\.gz$")
STAR_ACCEPT = "application/vnd.github.star+json"  # adds starred_at to each stargazer
REQUEST_TIMEOUT_S = 30

log = logging.getLogger("stats_snapshot")


# ---- pure helpers -----------------------------------------------------------


def _published_releases(releases: list[dict]) -> list[dict]:
    return [r for r in releases if not r.get("draft") and r.get("published_at")]


def _asset_total(release: dict, pattern: re.Pattern[str]) -> int:
    return sum(
        int(a.get("download_count") or 0)
        for a in release.get("assets") or []
        if pattern.search(a.get("name") or "")
    )


def count_downloads(releases: list[dict]) -> dict[str, int]:
    """DMG downloads (new installs) and updater archive downloads, all releases."""
    published = _published_releases(releases)
    return {
        "downloads": sum(_asset_total(r, DMG) for r in published),
        "updates": sum(_asset_total(r, UPDATER_ARCHIVE) for r in published),
    }


def backfill(releases: list[dict], stargazers: list[dict]) -> list[dict]:
    """Cumulative rows for the history before snapshots began, one per event day."""
    events: dict[str, dict[str, int]] = {}

    def add(day: str, key: str, n: int) -> None:
        bucket = events.setdefault(day, {"downloads": 0, "updates": 0, "stars": 0})
        events[day] = {**bucket, key: bucket[key] + n}

    for r in _published_releases(releases):
        day = r["published_at"][:10]
        add(day, "downloads", _asset_total(r, DMG))
        add(day, "updates", _asset_total(r, UPDATER_ARCHIVE))
    for g in stargazers:
        if g.get("starred_at"):
            add(g["starred_at"][:10], "stars", 1)

    rows: list[dict] = []
    running = {"downloads": 0, "updates": 0, "stars": 0}
    for day in sorted(events):
        running = {k: running[k] + events[day][k] for k in running}
        rows.append({"date": day, **running})
    return rows


def upsert(series: list[dict], row: dict) -> list[dict]:
    """New series with `row` in date order, replacing any row for the same day."""
    kept = [r for r in series if r["date"] != row["date"]]
    return sorted([*kept, row], key=lambda r: r["date"])


def _validate(existing: dict) -> None:
    if existing.get("version") != SCHEMA_VERSION:
        raise ValueError(f"stats.json has version {existing.get('version')!r}, expected {SCHEMA_VERSION}")
    series = existing.get("series")
    if not isinstance(series, list) or not all(isinstance(r, dict) and "date" in r for r in series):
        raise ValueError("stats.json has no valid series list")


def build_stats(
    existing: dict | None,
    releases: list[dict],
    stargazers: list[dict],
    now: datetime,
    repo: str,
) -> dict[str, Any]:
    """The new stats.json content. Refuses to overwrite a file it can't read."""
    today = now.astimezone(UTC).strftime("%Y-%m-%d")
    totals = {**count_downloads(releases), "stars": len(stargazers)}
    if existing is None:
        series = backfill(releases, stargazers)
        backfilled_through = today
    else:
        _validate(existing)
        series = existing["series"]
        backfilled_through = existing.get("backfilled_through")
    return {
        "version": SCHEMA_VERSION,
        "repo": repo,
        "updated_at": now.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "backfilled_through": backfilled_through,
        "totals": totals,
        "series": upsert(series, {"date": today, **totals}),
    }


def next_link(header: str | None) -> str | None:
    """The rel="next" URL from a GitHub Link header, if any."""
    for part in (header or "").split(","):
        match = re.search(r'<([^>]+)>;\s*rel="next"', part)
        if match:
            return match.group(1)
    return None


# ---- GitHub API -------------------------------------------------------------


def _get_all(url: str, token: str | None, accept: str = "application/vnd.github+json") -> list[dict]:
    items: list[dict] = []
    next_url: str | None = url
    while next_url:
        headers = {"Accept": accept, "User-Agent": "wickd-stats-snapshot"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        req = urllib.request.Request(next_url, headers=headers)
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_S) as res:
            page = json.load(res)
            if not isinstance(page, list):
                raise TypeError(f"expected a list from {next_url}, got {type(page).__name__}")
            items.extend(page)
            next_url = next_link(res.headers.get("Link"))
    return items


def main(argv: list[str]) -> int:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    if len(argv) != 2:
        log.error("usage: stats_snapshot.py <stats.json>")
        return 2
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    if not re.fullmatch(r"[\w.-]+/[\w.-]+", repo):
        log.error("GITHUB_REPOSITORY must be owner/name, got %r", repo)
        return 2
    token = os.environ.get("GITHUB_TOKEN") or None
    path = Path(argv[1])

    existing = json.loads(path.read_text()) if path.exists() else None
    releases = _get_all(f"{API}/repos/{repo}/releases?per_page=100", token)
    stargazers = _get_all(f"{API}/repos/{repo}/stargazers?per_page=100", token, STAR_ACCEPT)
    stats = build_stats(existing, releases, stargazers, datetime.now(UTC), repo)

    path.write_text(json.dumps(stats, indent=2) + "\n")
    log.info("%s: %s (%d rows)", path, stats["totals"], len(stats["series"]))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
