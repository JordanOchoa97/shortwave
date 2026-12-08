from collections.abc import Mapping
from datetime import UTC, date, datetime, timedelta
from typing import Literal, TypedDict

DAYS = 7


class DailyCount(TypedDict):
    date: str
    clickCount: int


class LinkAnalytics(TypedDict):
    shortCode: str
    totalClicks: int
    clicksToday: int
    dailyAverage: float
    timezone: Literal["UTC"]
    dailyClicks: list[DailyCount]


def utc_date(moment: datetime) -> date:
    if moment.utcoffset() is None:
        raise ValueError("A timezone-aware timestamp is required")
    return moment.astimezone(UTC).date()


def recent_dates(today: date) -> list[str]:
    return [
        (today - timedelta(days=offset)).isoformat()
        for offset in range(DAYS - 1, -1, -1)
    ]


def link_analytics(
    code: str, lifetime: int, today: date, counts: Mapping[str, int]
) -> LinkAnalytics:
    days: list[DailyCount] = [
        {"date": day, "clickCount": counts.get(day, 0)} for day in recent_dates(today)
    ]
    return {
        "shortCode": code,
        "totalClicks": lifetime,
        "clicksToday": days[-1]["clickCount"],
        "dailyAverage": sum(day["clickCount"] for day in days) / DAYS,
        "timezone": "UTC",
        "dailyClicks": days,
    }
