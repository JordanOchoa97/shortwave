import re
import sys
from urllib.parse import SplitResult, parse_qs, urlsplit

from pyodide.ffi import JsException
from workers import Request, Response, WorkerEntrypoint

FIXTURE_CODE = "probe1"
CODE_PATH = re.compile(r"/[A-Za-z0-9]{6}")
INCREMENT = """
    UPDATE probe_links SET click_count = click_count + 1
    WHERE short_code = ? RETURNING destination_path, click_count
"""
READ_LINK = "SELECT destination_path FROM probe_links WHERE short_code = ?"
RELATED_UPSERT = """
    INSERT INTO probe_related_counts (short_code, click_count)
    SELECT short_code, ? FROM probe_links WHERE short_code = ?
    ON CONFLICT (short_code) DO UPDATE SET click_count = click_count + excluded.click_count
"""


def public_origin(configured: str | None, request_url: SplitResult) -> str:
    origin = urlsplit(configured) if configured else request_url
    if configured and (
        origin.scheme not in {"http", "https"}
        or not origin.hostname
        or origin.username is not None
        or origin.path not in {"", "/"}
        or origin.query
        or origin.fragment
        or origin.port == 0
    ):
        raise ValueError("PUBLIC_ORIGIN must be an HTTP or HTTPS origin")
    return f"{origin.scheme}://{origin.netloc}"


class Default(WorkerEntrypoint):
    async def fetch(self, request: Request) -> Response:
        url = urlsplit(request.url)
        path = url.path
        if path == "/" or path.startswith("/assets/"):
            return await self.env.ASSETS.fetch(request)

        if path == "/probe-destination" and request.method == "GET":
            return Response("Shortwave fixture destination", headers={"Content-Type": "text/plain"})

        try:
            origin = public_origin(getattr(self.env, "PUBLIC_ORIGIN", None), url)
        except ValueError:
            return Response.from_json({"error": "invalid_public_origin"}, status=500)

        if path.startswith("/api/"):
            code = parse_qs(url.query).get("code", [FIXTURE_CODE])[0]
            try:
                if path == "/api/probe" and request.method == "GET":
                    return await self.probe_snapshot(code, origin)
                if path in {"/api/probe/batch", "/api/probe/rollback"} and request.method == "POST":
                    return await self.probe_batch(code, fail=path.endswith("/rollback"))
            except JsException:
                return Response.from_json({"error": "probe_database_failure"}, status=503)
            return Response.from_json({"error": "probe_route_not_found"}, status=404)

        if CODE_PATH.fullmatch(path) and request.method in {"GET", "HEAD"}:
            try:
                statement = INCREMENT if request.method == "GET" else READ_LINK
                row = await self.env.DB.prepare(statement).bind(path[1:]).first()
            except JsException:
                return Response("Probe database unavailable", status=503)
            if row:
                return Response(
                    status=302,
                    headers={
                        "Location": f"{origin}{row.destination_path}",
                        "Cache-Control": "no-store",
                    },
                )

        return Response(
            None if request.method == "HEAD" else (
                "<!doctype html><html lang=\"en\"><title>Short link not found</title>"
                "<main><h1>Short link not found</h1><a href=\"/\">Back to Shortwave</a></main>"
            ),
            status=404,
            headers={"Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store"},
        )

    async def probe_snapshot(self, code: str, origin: str) -> Response:
        row = await self.env.DB.prepare(
            """
            SELECT
                (SELECT click_count FROM probe_links WHERE short_code = ?1) AS lifetime_count,
                (SELECT click_count FROM probe_related_counts WHERE short_code = ?1) AS related_count
            """
        ).bind(code).first()
        return Response.from_json({
            "shortUrl": f"{origin}/{FIXTURE_CODE}",
            "clickCount": row.lifetime_count,
            "relatedCount": row.related_count,
            "pythonVersion": sys.version.split()[0],
        })

    async def probe_batch(self, code: str, *, fail: bool) -> Response:
        db = self.env.DB
        try:
            results = await db.batch([
                db.prepare(INCREMENT).bind(code),
                db.prepare(RELATED_UPSERT).bind(-1 if fail else 1, code),
            ])
        except JsException as error:
            if fail and "CHECK constraint failed" in str(error):
                return Response.from_json({"error": "probe_check_constraint"}, status=409)
            raise
        rows = results[0].results
        return Response.from_json({"clickCount": rows[0].click_count if rows else None})
