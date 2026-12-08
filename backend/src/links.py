import re
import secrets
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from string import ascii_letters, digits
from typing import TypedDict

CODE_LENGTH = 6
CODE_ALPHABET = ascii_letters + digits
CODE_PATTERN = re.compile(rf"[A-Za-z0-9]{{{CODE_LENGTH}}}")
MAX_CODE_ATTEMPTS = 5


@dataclass(frozen=True, slots=True)
class Link:
    short_code: str
    original_url: str
    click_count: int
    created_at: str


class LinkResponse(TypedDict):
    shortCode: str
    originalUrl: str
    shortUrl: str
    clickCount: int
    createdAt: str


class LinkSummary(TypedDict):
    totalLinks: int
    totalClicks: int
    clicksToday: int


class LinkList(TypedDict):
    links: list[LinkResponse]
    summary: LinkSummary


class ShortCodeExhausted(Exception):
    pass


def generate_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))


async def create_link(
    destination: str,
    insert: Callable[[Link], Awaitable[Link | None]],
    *,
    code_factory: Callable[[], str] = generate_code,
) -> Link:
    created_at = (
        datetime.now(UTC).isoformat(timespec="microseconds").replace("+00:00", "Z")
    )
    for _ in range(MAX_CODE_ATTEMPTS):
        candidate = Link(code_factory(), destination, 0, created_at)
        persisted = await insert(candidate)
        if persisted is not None:
            return persisted
    raise ShortCodeExhausted


def link_response(link: Link, origin: str) -> LinkResponse:
    return {
        "shortCode": link.short_code,
        "originalUrl": link.original_url,
        "shortUrl": f"{origin}/{link.short_code}",
        "clickCount": link.click_count,
        "createdAt": link.created_at,
    }


def summarize(links: list[Link], origin: str, clicks_today: int) -> LinkList:
    return {
        "links": [link_response(link, origin) for link in links],
        "summary": {
            "totalLinks": len(links),
            "totalClicks": sum(link.click_count for link in links),
            "clicksToday": clicks_today,
        },
    }
