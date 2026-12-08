import re
from contextlib import suppress
from datetime import UTC, datetime
from typing import cast
from urllib.parse import urlsplit

from js import URL
from pyodide.ffi import JsException
from workers import Request, Response, WorkerEntrypoint

from analytics import utc_date
from links import (
    CODE_PATTERN,
    ShortCodeExhausted,
    create_link,
    link_response,
    summarize,
)
from responses import NO_STORE, api_error, json_response, not_found, redirect
from storage import LinkStore
from validation import (
    INVALID_URL_MESSAGE,
    MAX_BODY_BYTES,
    RequestError,
    body_too_large,
    parse_creation,
    public_origin,
    validate_creation_headers,
)


async def read_body(request: Request) -> bytes:
    length = request.headers.get("Content-Length")
    if length is not None and int(length) > MAX_BODY_BYTES:
        raise body_too_large()

    stream = request.body
    if not stream:
        return b""
    reader = stream.getReader()
    body = bytearray()
    try:
        while True:
            chunk = await reader.read()
            if chunk.done:
                return bytes(body)
            if len(body) + chunk.value.byteLength > MAX_BODY_BYTES:
                with suppress(JsException):
                    await reader.cancel()
                raise body_too_large()
            body.extend(chunk.value.to_bytes())
    finally:
        reader.releaseLock()


class Default(WorkerEntrypoint):
    async def fetch(self, request: Request) -> Response:
        path = urlsplit(request.url).path
        method = cast(str, request.js_object.method)
        is_api = path == "/api" or path.startswith("/api/")
        try:
            if path == "/" or path.startswith("/assets/"):
                return cast(Response, await self.env.ASSETS.fetch(request))
            if is_api:
                return await self.handle_api(request, path, method)
            return await self.handle_short_link(path, method)
        except RequestError as error:
            return api_error(error.status, error.code, str(error))
        except (JsException, ShortCodeExhausted):
            if is_api:
                return api_error(
                    503, "SERVICE_UNAVAILABLE", "Shortwave is temporarily unavailable."
                )
            return Response(
                None if method == "HEAD" else "Shortwave is temporarily unavailable.",
                status=503,
                headers=NO_STORE,
            )
        # Keep unexpected exceptions at the HTTP boundary.
        except Exception:  # noqa: BLE001
            if is_api:
                return api_error(
                    500, "INTERNAL_ERROR", "Shortwave could not complete the request."
                )
            return Response(
                None
                if method == "HEAD"
                else "Shortwave could not complete the request.",
                status=500,
                headers=NO_STORE,
            )

    async def handle_api(self, request: Request, path: str, method: str) -> Response:
        analytics = re.fullmatch(r"/api/links/([^/]*)/analytics", path)
        if analytics:
            code = analytics[1]
            if not CODE_PATTERN.fullmatch(code):
                return api_error(404, "NOT_FOUND", "Short link not found.")
            if method != "GET":
                return api_error(405, "METHOD_NOT_ALLOWED", "Use GET.", Allow="GET")
            result = await LinkStore(self.env.DB).analytics(
                code, utc_date(datetime.now(UTC))
            )
            return (
                json_response(result)
                if result is not None
                else api_error(404, "NOT_FOUND", "Short link not found.")
            )
        if path != "/api/links":
            return api_error(404, "NOT_FOUND", "The API endpoint was not found.")
        if method not in {"GET", "POST"}:
            return api_error(
                405, "METHOD_NOT_ALLOWED", "Use GET or POST.", Allow="GET, POST"
            )

        try:
            origin = public_origin(
                getattr(self.env, "PUBLIC_ORIGIN", None), request.url
            )
            if not URL.canParse(origin):
                raise ValueError("Invalid web origin")
        except ValueError:
            return api_error(
                500, "INVALID_CONFIGURATION", "Shortwave is temporarily unavailable."
            )

        store = LinkStore(self.env.DB)
        if method == "GET":
            links, clicks_today = await store.list(utc_date(datetime.now(UTC)))
            return json_response(summarize(links, origin, clicks_today))
        validate_creation_headers(
            request.headers.get("Content-Type"), request.headers.get("Origin"), origin
        )
        destination = parse_creation(await read_body(request))
        if not URL.canParse(destination):
            return api_error(400, "INVALID_URL", INVALID_URL_MESSAGE)
        link = await create_link(destination, store.insert)
        return json_response(link_response(link, origin), status=201)

    async def handle_short_link(self, path: str, method: str) -> Response:
        if not CODE_PATTERN.fullmatch(path[1:]):
            return not_found(head=method == "HEAD")
        if method not in {"GET", "HEAD"}:
            return Response(
                "Use GET or HEAD.",
                status=405,
                headers=NO_STORE | {"Allow": "GET, HEAD"},
            )
        store = LinkStore(self.env.DB)
        code = path[1:]
        destination = (
            await store.record_redirect(code, utc_date(datetime.now(UTC)))
            if method == "GET"
            else await store.destination(code)
        )
        if destination is None:
            return not_found(head=method == "HEAD")
        return redirect(destination)
