import asyncio
import re
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta

import pytest

from links import Link, ShortCodeExhausted, create_link, generate_code, summarize


def create(
    insert: Callable[[Link], Awaitable[Link | None]],
    codes: list[str],
) -> Link:
    return asyncio.run(
        create_link("https://example.com", insert, code_factory=iter(codes).__next__)
    )


def test_generated_codes_match_route_format() -> None:
    assert all(re.fullmatch(r"[A-Za-z0-9]{6}", generate_code()) for _ in range(32))


def test_creation_retries_a_collision_and_returns_persisted_record() -> None:
    attempts: list[Link] = []
    persisted = Link("def456", "https://example.com", 0, "2026-12-07T23:00:00.000000Z")

    async def insert(link: Link) -> Link | None:
        attempts.append(link)
        return None if len(attempts) == 1 else persisted

    assert create(insert, ["abc123", "def456"]) == persisted
    assert [link.short_code for link in attempts] == ["abc123", "def456"]
    assert all(
        link.original_url == persisted.original_url and link.click_count == 0
        for link in attempts
    )
    assert all(
        datetime.fromisoformat(link.created_at).utcoffset() == timedelta(0)
        for link in attempts
    )


def test_retry_exhaustion_is_bounded() -> None:
    codes: list[str] = []

    async def insert(link: Link) -> Link | None:
        codes.append(link.short_code)
        return None

    with pytest.raises(ShortCodeExhausted):
        create(insert, ["abc123"] * 6)
    assert len(codes) == 5


def test_unrelated_database_failure_escapes_without_retrying() -> None:
    calls = 0

    async def insert(link: Link) -> Link | None:
        nonlocal calls
        calls += 1
        raise RuntimeError("database unavailable")

    with pytest.raises(RuntimeError, match="database unavailable"):
        create(insert, ["abc123", "def456"])
    assert calls == 1


def test_summary_uses_persisted_links() -> None:
    links = [
        Link("abc123", "https://example.com", 3, "2026-12-07T23:00:00.000000Z"),
        Link("def456", "https://example.com", 4, "2026-12-07T23:00:00.000000Z"),
    ]
    result = summarize(links, "https://short.example", 2)
    assert result["summary"] == {"totalLinks": 2, "totalClicks": 7, "clicksToday": 2}
    assert [link["shortUrl"] for link in result["links"]] == [
        "https://short.example/abc123",
        "https://short.example/def456",
    ]
