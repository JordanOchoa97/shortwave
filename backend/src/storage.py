from datetime import date
from typing import Any, TypedDict, cast

from analytics import LinkAnalytics, link_analytics, recent_dates
from links import Link


class LinkRow(TypedDict):
    short_code: str
    original_url: str
    click_count: int
    created_at: str


class ListedLinkRow(LinkRow):
    clicks_today: int


class AnalyticsRow(TypedDict):
    lifetime: int
    day: str | None
    daily: int | None


class LinkStore:
    def __init__(self, db: Any) -> None:
        # The Python Workers SDK exposes the D1 binding through the JavaScript FFI.
        self.db = db

    async def insert(self, link: Link) -> Link | None:
        row = cast(
            LinkRow | None,
            await self.db.prepare(
                """
            INSERT INTO links (short_code, original_url, created_at) VALUES (?, ?, ?)
            ON CONFLICT (short_code) DO NOTHING
            RETURNING short_code, original_url, click_count, created_at
            """
            )
            .bind(link.short_code, link.original_url, link.created_at)
            .first(),
        )
        return Link(**row) if row is not None else None

    async def list(self, today: date) -> tuple[list[Link], int]:
        result = (
            await self.db.prepare(
                """
            SELECT links.short_code, original_url, links.click_count, created_at,
                   COALESCE(daily_clicks.click_count, 0) AS clicks_today
            FROM links
            LEFT JOIN daily_clicks ON daily_clicks.short_code = links.short_code AND daily_clicks.date = ?
            ORDER BY created_at DESC, links.short_code ASC
            """
            )
            .bind(today.isoformat())
            .all()
        )
        rows = cast(list[ListedLinkRow], result.results)
        links = [
            Link(
                row["short_code"],
                row["original_url"],
                row["click_count"],
                row["created_at"],
            )
            for row in rows
        ]
        return links, sum(row["clicks_today"] for row in rows)

    async def analytics(self, code: str, today: date) -> LinkAnalytics | None:
        dates = recent_dates(today)
        result = (
            await self.db.prepare(
                """
            SELECT links.click_count AS lifetime, daily_clicks.date AS day, daily_clicks.click_count AS daily
            FROM links
            LEFT JOIN daily_clicks ON daily_clicks.short_code = links.short_code AND daily_clicks.date BETWEEN ? AND ?
            WHERE links.short_code = ?
            """
            )
            .bind(dates[0], dates[-1], code)
            .all()
        )
        rows = cast(list[AnalyticsRow], result.results)
        if not rows:
            return None
        counts = {
            row["day"]: row["daily"]
            for row in rows
            if row["day"] is not None and row["daily"] is not None
        }
        return link_analytics(code, rows[0]["lifetime"], today, counts)

    async def destination(self, code: str) -> str | None:
        return cast(
            str | None,
            await self.db.prepare("SELECT original_url FROM links WHERE short_code = ?")
            .bind(code)
            .first("original_url"),
        )

    async def record_redirect(self, code: str, today: date) -> str | None:
        results = await self.db.batch(
            [
                self.db.prepare(
                    "UPDATE links SET click_count = click_count + 1 WHERE short_code = ? RETURNING original_url"
                ).bind(code),
                self.db.prepare(
                    """
                INSERT INTO daily_clicks (short_code, date, click_count)
                SELECT short_code, ?, 1 FROM links WHERE short_code = ?
                ON CONFLICT (short_code, date) DO UPDATE SET click_count = daily_clicks.click_count + 1
                """
                ).bind(today.isoformat(), code),
            ]
        )
        rows = results[0].results
        return cast(str, rows[0].original_url) if rows else None
