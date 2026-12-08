import asyncio
from datetime import date, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

from analytics import link_analytics, recent_dates, utc_date
from storage import LinkStore


@pytest.mark.parametrize(
    ("timestamp", "expected"),
    [
        ("2026-12-07T23:59:59.999999Z", "2026-12-07"),
        ("2026-12-08T00:00:00Z", "2026-12-08"),
        ("2026-12-07T18:00:00-06:00", "2026-12-08"),
        ("2026-12-08T00:00:00+09:00", "2026-12-07"),
    ],
)
def test_utc_date(timestamp: str, expected: str) -> None:
    assert utc_date(datetime.fromisoformat(timestamp)).isoformat() == expected


def test_utc_date_rejects_naive_datetimes() -> None:
    with pytest.raises(ValueError, match="timezone-aware"):
        utc_date(datetime(2026, 12, 8))


@pytest.mark.parametrize(
    ("today", "start", "included"),
    [
        ("2026-04-03", "2026-03-28", "2026-03-31"),
        ("2026-01-03", "2025-12-28", "2025-12-31"),
        ("2028-03-03", "2028-02-26", "2028-02-29"),
    ],
)
def test_recent_dates_cross_calendar_boundaries(
    today: str, start: str, included: str
) -> None:
    days = recent_dates(date.fromisoformat(today))
    assert len(days) == len(set(days)) == 7
    assert days == sorted(days)
    assert (days[0], days[-1]) == (start, today)
    assert included in days


def test_zero_fills_and_does_not_infer_historical_clicks() -> None:
    result = link_analytics("abc123", 32, date(2026, 12, 7), {})
    assert result["shortCode"] == "abc123"
    assert result["timezone"] == "UTC"
    assert result["totalClicks"] == 32
    assert result["clicksToday"] == result["dailyAverage"] == 0
    assert result["dailyClicks"] == [
        {"date": f"2026-12-0{day}", "clickCount": 0} for day in range(1, 8)
    ]


def test_recent_activity_excludes_older_days_and_uses_all_seven_buckets() -> None:
    result = link_analytics(
        "abc123",
        57,
        date(2026, 12, 7),
        {"2026-11-30": 40, "2026-12-01": 3, "2026-12-04": 2, "2026-12-07": 4},
    )
    assert result["totalClicks"] == 57
    assert result["clicksToday"] == 4
    assert result["dailyAverage"] == 9 / 7
    assert [day["clickCount"] for day in result["dailyClicks"]] == [3, 0, 0, 2, 0, 0, 4]


def test_utc_rollover_reclassifies_today_without_changing_persisted_counts() -> None:
    before = utc_date(datetime.fromisoformat("2026-12-31T23:59:59.999999Z"))
    after = utc_date(datetime.fromisoformat("2027-01-01T00:00:00Z"))
    persisted = {"2026-12-31": 1, "2026-12-25": 6}
    earlier = link_analytics("abc123", 20, before, persisted)
    later = link_analytics("abc123", 20, after, persisted)
    assert earlier["totalClicks"] == later["totalClicks"] == 20
    assert earlier["clicksToday"] == 1 and later["clicksToday"] == 0
    assert earlier["dailyAverage"] == 1 and later["dailyAverage"] == 1 / 7
    assert later["dailyClicks"][-2:] == [
        {"date": "2026-12-31", "clickCount": 1},
        {"date": "2027-01-01", "clickCount": 0},
    ]


@pytest.mark.parametrize("known", [True, False])
def test_store_distinguishes_known_inactive_and_unknown_without_writing(
    known: bool,
) -> None:
    db = Mock()
    rows = [{"lifetime": 12, "day": None, "daily": None}] if known else []
    statement = db.prepare.return_value.bind.return_value
    statement.all = AsyncMock(return_value=SimpleNamespace(results=rows))
    result = asyncio.run(LinkStore(db).analytics("abc123", date(2026, 12, 8)))
    if known:
        assert result is not None and result["totalClicks"] == 12
        assert result["clicksToday"] == 0
    else:
        assert result is None
    statement.all.assert_awaited_once()
    db.batch.assert_not_called()


def test_redirect_batch_error_propagates_without_retry() -> None:
    db = Mock()
    db.batch = AsyncMock(side_effect=RuntimeError("response lost"))
    with pytest.raises(RuntimeError, match="response lost"):
        asyncio.run(LinkStore(db).record_redirect("abc123", date(2026, 12, 8)))
    db.batch.assert_awaited_once()
