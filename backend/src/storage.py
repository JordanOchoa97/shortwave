from typing import Any, TypedDict, cast

from links import Link


class LinkRow(TypedDict):
    short_code: str
    original_url: str
    click_count: int
    created_at: str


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

    async def list(self) -> list[Link]:
        result = await self.db.prepare(
            """
            SELECT short_code, original_url, click_count, created_at
            FROM links ORDER BY created_at DESC, short_code ASC
            """
        ).all()
        return [Link(**row) for row in cast(list[LinkRow], result.results)]

    async def destination(self, code: str, *, increment: bool) -> str | None:
        statement = (
            "UPDATE links SET click_count = click_count + 1 WHERE short_code = ? RETURNING original_url"
            if increment
            else "SELECT original_url FROM links WHERE short_code = ?"
        )
        return cast(
            str | None,
            await self.db.prepare(statement).bind(code).first("original_url"),
        )
