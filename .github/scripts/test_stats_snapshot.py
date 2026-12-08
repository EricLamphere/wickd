"""Tests for stats_snapshot.py (run: backend/.venv/bin/pytest .github/scripts -q)."""

import json
from datetime import UTC, datetime
from typing import Self

import pytest
import stats_snapshot as s


def _release(published: str, **assets: int) -> dict:
    return {
        "published_at": f"{published}T12:00:00Z",
        "draft": False,
        "assets": [{"name": name, "download_count": n} for name, n in assets.items()],
    }


RELEASES = [
    _release("2026-11-17", **{"wickd_aarch64.dmg": 7, "w_1.4.3.dmg": 1, "w.app.tar.gz": 2, "latest.json": 9}),
    _release("2026-11-11", **{"wickd_aarch64.dmg": 3}),
]
STARGAZERS = [
    {"starred_at": "2026-11-12T08:00:00Z"},
    {"starred_at": "2026-07-29T08:00:00Z"},
    {"starred_at": "2026-11-12T20:00:00Z"},
]
NOW = datetime(2026, 12, 8, 6, 17, tzinfo=UTC)


def test_count_downloads_counts_dmgs_and_updater_archives_separately():
    assert s.count_downloads(RELEASES) == {"downloads": 11, "updates": 2}


def test_count_downloads_ignores_drafts():
    draft = {**_release("2026-12-01", **{"x.dmg": 5}), "draft": True}
    assert s.count_downloads([draft]) == {"downloads": 0, "updates": 0}


def test_backfill_is_cumulative_by_release_and_star_date():
    rows = s.backfill(RELEASES, STARGAZERS)
    assert rows == [
        {"date": "2026-07-29", "downloads": 0, "updates": 0, "stars": 1},
        {"date": "2026-11-11", "downloads": 3, "updates": 0, "stars": 1},
        {"date": "2026-11-12", "downloads": 3, "updates": 0, "stars": 3},
        {"date": "2026-11-17", "downloads": 11, "updates": 2, "stars": 3},
    ]


def test_upsert_replaces_same_day_and_keeps_order_without_mutating():
    series = [{"date": "2026-12-01", "downloads": 1}, {"date": "2026-12-03", "downloads": 2}]
    out = s.upsert(series, {"date": "2026-12-03", "downloads": 5})
    out = s.upsert(out, {"date": "2026-12-02", "downloads": 4})
    assert [r["date"] for r in out] == ["2026-12-01", "2026-12-02", "2026-12-03"]
    assert out[-1]["downloads"] == 5
    assert series[-1]["downloads"] == 2


def test_build_stats_first_run_backfills_then_adds_today():
    stats = s.build_stats(None, RELEASES, STARGAZERS, NOW, repo="o/r")
    assert stats["totals"] == {"downloads": 11, "updates": 2, "stars": 3}
    assert stats["backfilled_through"] == "2026-12-08"
    assert stats["updated_at"] == "2026-12-08T06:17:00Z"
    assert stats["series"][0]["date"] == "2026-07-29"
    assert stats["series"][-1] == {"date": "2026-12-08", "downloads": 11, "updates": 2, "stars": 3}


def test_build_stats_later_run_keeps_history_and_appends():
    first = s.build_stats(None, RELEASES, STARGAZERS, NOW, repo="o/r")
    more = [_release("2026-12-08", **{"wickd_aarch64.dmg": 4}), *RELEASES]
    later = s.build_stats(first, more, STARGAZERS, datetime(2026, 12, 9, tzinfo=UTC), repo="o/r")
    assert later["backfilled_through"] == "2026-12-08"
    assert later["series"][:-1] == first["series"]
    assert later["series"][-1] == {"date": "2026-12-09", "downloads": 15, "updates": 2, "stars": 3}


def test_build_stats_refuses_a_malformed_existing_file():
    with pytest.raises(ValueError, match="series"):
        s.build_stats({"version": 1}, RELEASES, STARGAZERS, NOW, repo="o/r")
    with pytest.raises(ValueError, match="version"):
        s.build_stats({"version": 99, "series": []}, RELEASES, STARGAZERS, NOW, repo="o/r")


def test_next_link_parses_github_pagination_header():
    header = '<https://api.github.com/x?page=2>; rel="next", <https://api.github.com/x?page=5>; rel="last"'
    assert s.next_link(header) == "https://api.github.com/x?page=2"
    assert s.next_link('<https://api.github.com/x?page=1>; rel="prev"') is None
    assert s.next_link(None) is None


class _FakeResponse:
    def __init__(self, body: object, link: str | None = None) -> None:
        self._body = json.dumps(body).encode()
        self.headers = {"Link": link} if link else {}

    def read(self, *_: object) -> bytes:
        return self._body

    def __enter__(self) -> Self:
        return self

    def __exit__(self, *_: object) -> None:
        return None


def _fake_urlopen(pages: dict[str, _FakeResponse], seen: list) -> object:
    def urlopen(req, timeout):
        seen.append((req.full_url, req.headers.get("Accept"), req.headers.get("Authorization")))
        return pages[req.full_url]

    return urlopen


def test_main_follows_pagination_and_writes_stats(tmp_path, monkeypatch):
    api = "https://api.github.com/repos/o/r"
    pages = {
        f"{api}/releases?per_page=100": _FakeResponse(RELEASES[:1], f'<{api}/releases?page=2>; rel="next"'),
        f"{api}/releases?page=2": _FakeResponse(RELEASES[1:]),
        f"{api}/stargazers?per_page=100": _FakeResponse(STARGAZERS),
    }
    seen: list = []
    monkeypatch.setattr(s.urllib.request, "urlopen", _fake_urlopen(pages, seen))
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")
    monkeypatch.setenv("GITHUB_TOKEN", "t0k")
    out = tmp_path / "stats.json"

    assert s.main(["stats_snapshot.py", str(out)]) == 0
    stats = json.loads(out.read_text())
    assert stats["totals"] == {"downloads": 11, "updates": 2, "stars": 3}
    assert len(seen) == 3
    assert seen[-1][1] == s.STAR_ACCEPT
    assert all(auth == "Bearer t0k" for _, _, auth in seen)


def test_main_rejects_bad_arguments(monkeypatch):
    monkeypatch.setenv("GITHUB_REPOSITORY", "not a repo")
    assert s.main(["stats_snapshot.py", "x.json"]) == 2
    assert s.main(["stats_snapshot.py"]) == 2


def test_get_all_refuses_a_non_list_page(monkeypatch):
    url = "https://api.github.com/repos/o/r/releases"
    monkeypatch.setattr(s.urllib.request, "urlopen", _fake_urlopen({url: _FakeResponse({"message": "x"})}, []))
    with pytest.raises(TypeError, match="expected a list"):
        s._get_all(url, None)
