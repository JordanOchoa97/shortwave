import errno
import json
import os
import re
import shlex
import signal
import socket
import subprocess
import sys
import tempfile
import time
from base64 import b64encode
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, suppress
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from html.parser import HTMLParser
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import copyfile
from threading import Thread
from urllib.parse import quote

LOOPBACK = "127.0.0.1"
API = "/api/links"
DESTINATION = "https://example.com/a%20b?next=safe#details"
NAVIGATION = {"Accept": "text/html", "Sec-Fetch-Mode": "navigate"}
CONCURRENT_REDIRECTS = 100


@dataclass
class Result:
    status: int
    headers: dict[str, str]
    body: bytes

    def expect(self, status: int, content_type: str = "") -> "Result":
        assert self.status == status, (status, self.status, self.body[:400])
        assert content_type in self.headers.get("content-type", ""), self.headers
        return self

    def json(self, status: int = 200) -> dict:
        self.expect(status, "application/json")
        return json.loads(self.body)


def request(
    port: int,
    path: str,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    body: bytes | Iterable[bytes] | None = None,
) -> Result:
    connection = HTTPConnection(LOOPBACK, port, timeout=4)
    try:
        connection.request(
            method,
            path,
            headers=headers or {},
            body=body,
            encode_chunked=body is not None,
        )
        response = connection.getresponse()
        return Result(
            response.status,
            {k.lower(): v for k, v in response.getheaders()},
            response.read(),
        )
    finally:
        connection.close()


def origin(port: int) -> str:
    return f"http://{LOOPBACK}:{port}"


def make_command(target: str, **settings: str | int) -> list[str]:
    command = ["make", target, *(f"{name}={value}" for name, value in settings.items())]
    print(f"$ {shlex.join(command)}", flush=True)
    return command


@contextmanager
def process_group(command: list[str], *, log=None):
    process = subprocess.Popen(
        command,
        stdout=log,
        stderr=subprocess.STDOUT if log is not None else None,
        start_new_session=True,
    )
    try:
        yield process
    finally:
        with suppress(ProcessLookupError):
            os.killpg(process.pid, signal.SIGTERM)
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            pass
        finally:
            # The Make process may exit before a local runtime it launched.
            with suppress(ProcessLookupError):
                os.killpg(process.pid, signal.SIGKILL)
        process.wait(timeout=5)


def is_listening(port: int) -> bool:
    with socket.socket() as connection:
        connection.settimeout(1)
        result = connection.connect_ex((LOOPBACK, port))
    if result not in {0, errno.ECONNREFUSED}:
        raise OSError(result, f"Could not verify loopback port {port}")
    return result == 0


@contextmanager
def server(log_path: Path, port: int, target: str, **settings: str | int):
    if is_listening(port):
        raise RuntimeError(f"Loopback port {port} already has a listener")
    try:
        with (
            log_path.open("w") as log,
            process_group(make_command(target, **settings), log=log) as process,
        ):
            yield process
    finally:
        deadline = time.monotonic() + 5
        while is_listening(port):
            if time.monotonic() >= deadline:
                raise RuntimeError(
                    f"Service still listening on port {port} after shutdown"
                )
            time.sleep(0.1)


def wait_for(process: subprocess.Popen, port: int, path: str) -> None:
    deadline = time.monotonic() + 60
    last_response = None
    while process.poll() is None and time.monotonic() < deadline:
        try:
            last_response = request(port, path)
            if last_response.status == 200 and process.poll() is None:
                return
            if last_response.status not in {500, 502, 503}:
                break
        except (OSError, TimeoutError):
            pass
        time.sleep(0.2)
    raise RuntimeError(
        f"Server on port {port} did not become ready, exit={process.poll()}, response={last_response}"
    )


def available_port(port: int = 0) -> int:
    if port:
        # A closed server can leave TCP connections in TIME_WAIT on this port.
        if is_listening(port):
            raise RuntimeError(f"Loopback port {port} already has a listener")
        return port
    with socket.socket() as listener:
        listener.bind((LOOPBACK, 0))
        return listener.getsockname()[1]


class BuildAssets(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.scripts: list[str] = []
        self.styles: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        properties = dict(attrs)
        if tag == "script" and properties.get("src"):
            self.scripts.append(properties["src"])
        if (
            tag == "link"
            and properties.get("rel") == "stylesheet"
            and properties.get("href")
        ):
            self.styles.append(properties["href"])


def check_hmr(port: int, client: bytes) -> None:
    # Vite injects a per-process WebSocket token into its client module.
    token = re.search(rb'const wsToken = "([^"]+)"', client)
    assert token, "Vite's HMR client did not include a connection token"
    result = request(
        port,
        f"/?token={quote(token[1].decode())}",
        headers={
            "Connection": "Upgrade",
            "Upgrade": "websocket",
            "Origin": origin(port),
            "Sec-WebSocket-Key": b64encode(os.urandom(16)).decode("ascii"),
            "Sec-WebSocket-Version": "13",
            "Sec-WebSocket-Protocol": "vite-hmr",
        },
    ).expect(101)
    assert result.headers.get("sec-websocket-protocol") == "vite-hmr", result.headers
    print("Vite HMR WebSocket accepted the browser-style upgrade (101).")


def assert_error(response: Result, status: int, code: str) -> None:
    error = response.json(status)["error"]
    assert error["code"] == code and error["message"], error
    assert set(error) == {"code", "message"}, error


def create(
    port: int,
    public_origin: str,
    destination: str = DESTINATION,
    *,
    headers: dict[str, str] | None = None,
) -> dict:
    link = request(
        port,
        API,
        "POST",
        {"Content-Type": "application/json"} | (headers or {}),
        json.dumps({"url": destination}).encode(),
    ).json(201)
    assert set(link) == {
        "shortCode",
        "shortUrl",
        "originalUrl",
        "clickCount",
        "createdAt",
    }, link
    assert re.fullmatch(r"[A-Za-z0-9]{6}", link["shortCode"]), link
    assert link["originalUrl"] == destination and link["clickCount"] == 0, link
    assert link["shortUrl"] == f"{public_origin}/{link['shortCode']}", link
    assert link["createdAt"].endswith("Z"), link
    assert datetime.fromisoformat(link["createdAt"]).utcoffset() == timedelta(0), link
    return link


def listing(port: int) -> dict:
    result = request(
        port,
        API,
        headers={
            "X-Forwarded-Host": "untrusted.invalid",
            "X-Forwarded-Proto": "https",
            "Forwarded": "host=untrusted.invalid;proto=https",
        },
    ).json()
    links = result["links"]
    ordered = sorted(
        sorted(links, key=lambda link: link["shortCode"]),
        key=lambda link: link["createdAt"],
        reverse=True,
    )
    assert links == ordered, links
    summary = result["summary"]
    assert summary.keys() == {"totalLinks", "totalClicks", "clicksToday"}, result
    assert summary["totalLinks"] == len(links), result
    assert summary["totalClicks"] == sum(link["clickCount"] for link in links), result
    assert (
        type(summary["clicksToday"]) is int
        and 0 <= summary["clicksToday"] <= summary["totalClicks"]
    ), result
    return result


def today_utc() -> date:
    return datetime.now(UTC).date()


def analytics(port: int, code: str) -> dict:
    day_before = today_utc()
    response = request(port, f"{API}/{code}/analytics")
    result = response.json()
    assert response.headers["cache-control"] == "no-store"
    assert result.keys() == {
        "shortCode",
        "totalClicks",
        "clicksToday",
        "dailyAverage",
        "timezone",
        "dailyClicks",
    }
    assert result["shortCode"] == code and result["timezone"] == "UTC"
    assert len(result["dailyClicks"]) == 7
    days = [date.fromisoformat(row["date"]) for row in result["dailyClicks"]]
    assert days[-1] in {day_before, today_utc()}, days
    assert days == [days[-1] - timedelta(days=offset) for offset in range(6, -1, -1)]
    counts = [row["clickCount"] for row in result["dailyClicks"]]
    assert all(type(value) is int and value >= 0 for value in counts), counts
    assert (
        result["clicksToday"] == counts[-1]
        and result["dailyAverage"] == sum(counts) / 7
    )
    assert type(result["totalClicks"]) is int and result["totalClicks"] >= sum(counts)
    return result


def analytics_counts(result: dict) -> dict[str, int]:
    return {row["date"]: row["clickCount"] for row in result["dailyClicks"]}


def check_summary(port: int) -> None:
    earliest = today_utc()
    result = listing(port)
    latest = today_utc()
    per_link = [
        analytics_counts(analytics(port, row["shortCode"])) for row in result["links"]
    ]
    # The listing has no date field. Compare to the actual buckets on either side
    # of its read if it spans midnight, even if the later analytics reads use a new window.
    assert result["summary"]["clicksToday"] in {
        sum(counts[day.isoformat()] for counts in per_link)
        for day in (earliest, latest)
    }, result


def assert_daily_increment(
    before: dict[str, int],
    after: dict[str, int],
    earliest: date,
    latest: date,
    amount: int,
) -> None:
    delta = {
        day: after.get(day, 0) - before.get(day, 0)
        for day in before.keys() | after.keys()
    }
    assert sum(delta.values()) == amount, delta
    assert all(
        count == 0 or (count > 0 and earliest <= date.fromisoformat(day) <= latest)
        for day, count in delta.items()
    ), delta


def redirect(port: int, link: dict, method: str = "GET") -> None:
    response = request(
        port, f"/{link['shortCode']}?navigation=1", method, NAVIGATION
    ).expect(302)
    assert response.headers["location"] == link["originalUrl"], response.headers
    assert response.headers["cache-control"] == "no-store", response.headers
    if method == "HEAD":
        assert not response.body


def check_missing(port: int, links: list[dict]) -> None:
    codes = {link["shortCode"] for link in links}
    unknown = next(
        f"miss{i:02}" for i in range(len(codes) + 1) if f"miss{i:02}" not in codes
    )
    path = links[0]["shortCode"]
    encoded = f"%{ord(path[0]):02X}{path[1:]}"
    missing_paths = [
        f"/{unknown}",
        "/x",
        "/way-too-long",
        "/bad--",
        "/with.dot",
        f"/{path}/",
        f"/{encoded}",
        "/abc%2F12",
        "/a/b",
        "/probe-destination",
    ]
    if path.swapcase() not in codes:
        missing_paths.append(f"/{path.swapcase()}")
    for missing in missing_paths:
        result = request(port, missing + "?navigation=1", headers=NAVIGATION).expect(
            404, "text/html"
        )
        assert b"Short link not found" in result.body and b"<main>" in result.body
        assert b"Back to Shortwave" in result.body and b">404<" in result.body
        assert result.headers["cache-control"] == "no-store"
        head = request(port, missing, "HEAD", NAVIGATION).expect(404, "text/html")
        assert not head.body and head.headers["cache-control"] == "no-store"
    for endpoint in (
        "/api",
        "/api/missing",
        "/api/probe",
        "/api/probe/batch",
        "/api/probe/rollback",
    ):
        assert_error(request(port, endpoint, headers=NAVIGATION), 404, "NOT_FOUND")
    for endpoint in ("/api/probe/batch", "/api/probe/rollback"):
        assert_error(request(port, endpoint, "POST"), 404, "NOT_FOUND")
    for code in (unknown, "invalid-length", encoded, "abc%2F12"):
        assert_error(request(port, f"{API}/{code}/analytics"), 404, "NOT_FOUND")
    denied = request(port, f"{API}/{path}/analytics", "POST")
    assert_error(denied, 405, "METHOD_NOT_ALLOWED")
    assert denied.headers["allow"] == "GET"


def check_assets(port: int, *, dev: bool) -> None:
    root = request(port, "/?navigation=1", headers=NAVIGATION).expect(200, "text/html")
    assert b"<title>Shortwave</title>" in root.body
    if dev:
        request(port, "/src/main.tsx", headers=NAVIGATION).expect(200, "javascript")
        request(port, "/src/styles.css?direct").expect(200, "text/css")
        client = request(port, "/@vite/client").expect(200, "javascript")
        request(port, "/@react-refresh").expect(200, "javascript")
        check_hmr(port, client.body)
        return
    assets = BuildAssets()
    assets.feed(root.body.decode())
    assert assets.scripts and assets.styles, "Expected compiled JavaScript and CSS"
    for sources, content_type in (
        (assets.scripts, "javascript"),
        (assets.styles, "text/css"),
    ):
        for source in sources:
            assert source.startswith("/assets/"), source
            request(port, source).expect(200, content_type)
    request(port, "/assets/missing.js", headers=NAVIGATION).expect(404)


def check_core(port: int) -> tuple[dict, dict]:
    assert listing(port) == {
        "links": [],
        "summary": {"totalLinks": 0, "totalClicks": 0, "clicksToday": 0},
    }
    json_headers = {"Content-Type": "application/json"}
    valid_body = json.dumps({"url": DESTINATION}).encode()
    for headers, status, code in (
        ({}, 415, "UNSUPPORTED_MEDIA_TYPE"),
        ({"Content-Type": "text/plain"}, 415, "UNSUPPORTED_MEDIA_TYPE"),
        (json_headers | {"Origin": "null"}, 403, "ORIGIN_NOT_ALLOWED"),
        (
            json_headers
            | {
                "Origin": "https://other.example",
                "X-Forwarded-Host": f"127.0.0.1:{port}",
            },
            403,
            "ORIGIN_NOT_ALLOWED",
        ),
    ):
        assert_error(request(port, API, "POST", headers, valid_body), status, code)
    for body, code in (
        (b"{", "INVALID_JSON"),
        (b"null", "INVALID_REQUEST"),
        (b'{"url":null}', "INVALID_REQUEST"),
        (b'{"url":"ftp://example.com"}', "INVALID_URL"),
        (b'{"url":"https://example.com/%0d%0a"}', "INVALID_URL"),
    ):
        assert_error(request(port, API, "POST", json_headers, body), 400, code)
    assert_error(
        request(port, API, "POST", json_headers, b" " * 8193), 413, "REQUEST_TOO_LARGE"
    )
    assert_error(
        request(port, API, "POST", json_headers, iter([b" " * 4096] * 3)),
        413,
        "REQUEST_TOO_LARGE",
    )
    denied = request(port, API, "PUT")
    assert_error(denied, 405, "METHOD_NOT_ALLOWED")
    assert denied.headers["allow"] == "GET, POST"
    assert listing(port)["summary"] == {
        "totalLinks": 0,
        "totalClicks": 0,
        "clicksToday": 0,
    }

    first = create(port, origin(port))
    other = create(
        port,
        origin(port),
        headers={
            "Content-Type": 'application/json; charset="utf-8"',
            "Origin": origin(port),
        },
    )
    assert first["shortCode"] != other["shortCode"]
    before = listing(port)
    assert listing(port) == before
    assert {link["shortCode"]: link for link in before["links"]} == {
        first["shortCode"]: first,
        other["shortCode"]: other,
    }
    denied = request(port, f"/{first['shortCode']}", "POST")
    assert denied.status == 405 and denied.headers["allow"] == "GET, HEAD"
    for row in (first, other):
        initial = analytics(port, row["shortCode"])
        assert initial["totalClicks"] == 0 and not any(
            analytics_counts(initial).values()
        )
    first_before = analytics(port, first["shortCode"])
    redirect(port, first, "HEAD")
    assert listing(port) == before
    assert analytics(port, first["shortCode"])["totalClicks"] == 0
    earliest = today_utc()
    redirect(port, first)
    latest = today_utc()
    first["clickCount"] = 1
    assert (
        next(
            link
            for link in listing(port)["links"]
            if link["shortCode"] == first["shortCode"]
        )
        == first
    )
    check_assets(port, dev=False)
    check_missing(port, [first, other])
    counted = analytics(port, first["shortCode"])
    assert counted["totalClicks"] == sum(analytics_counts(counted).values()) == 1
    assert_daily_increment(
        analytics_counts(first_before), analytics_counts(counted), earliest, latest, 1
    )
    assert analytics(port, other["shortCode"])["totalClicks"] == 0
    check_summary(port)
    print(
        "Core API passed: validation, body limits, 201/200 responses, listing, 405, GET/HEAD, and 404 routes."
    )
    return first, other


def check_concurrency(port: int, link: dict, other: dict) -> None:
    before = listing(port)
    count = link["clickCount"]
    previous = analytics(port, link["shortCode"])

    def visit(_: int) -> None:
        redirect(port, link)

    def read_snapshots() -> None:
        for _ in range(12):
            snapshot = analytics(port, link["shortCode"])
            assert snapshot["totalClicks"] == sum(
                analytics_counts(snapshot).values()
            ), snapshot

    earliest = today_utc()
    with ThreadPoolExecutor(max_workers=10) as executor:
        reader = executor.submit(read_snapshots)
        list(executor.map(visit, range(CONCURRENT_REDIRECTS)))
        reader.result()
    latest = today_utc()
    link["clickCount"] += CONCURRENT_REDIRECTS
    after = listing(port)
    assert {item["shortCode"]: item for item in after["links"]} == {
        link["shortCode"]: link,
        other["shortCode"]: other,
    }, after
    assert (
        after["summary"]["totalClicks"]
        == before["summary"]["totalClicks"] + CONCURRENT_REDIRECTS
    )
    current = analytics(port, link["shortCode"])
    assert current["totalClicks"] == link["clickCount"]
    assert_daily_increment(
        analytics_counts(previous),
        analytics_counts(current),
        earliest,
        latest,
        CONCURRENT_REDIRECTS,
    )
    assert not any(analytics_counts(analytics(port, other["shortCode"])).values())
    check_summary(port)
    print(
        f"Concurrency: 100/100 HTTP 302 responses; lifetime {count} -> {link['clickCount']}; daily +100; coherent concurrent reads; unrelated link unchanged."
    )


def check_persistence(
    port: int, link: dict, public_origin: str, previous: dict
) -> None:
    code = link["shortCode"]
    expected = link | {"shortUrl": f"{public_origin}/{code}"}
    assert (
        next(item for item in listing(port)["links"] if item["shortCode"] == code)
        == expected
    )
    current = analytics(port, code)
    assert current["totalClicks"] == previous["totalClicks"]
    previous_counts, current_counts = (
        analytics_counts(previous),
        analytics_counts(current),
    )
    assert all(
        current_counts[day] == previous_counts.get(day, 0) for day in current_counts
    )
    earliest = today_utc()
    redirect(port, link)
    latest = today_utc()
    expected["clickCount"] += 1
    assert (
        next(item for item in listing(port)["links"] if item["shortCode"] == code)
        == expected
    )
    after = analytics(port, code)
    assert after["totalClicks"] == expected["clickCount"]
    assert sum(analytics_counts(after).values()) == expected["clickCount"]
    assert_daily_increment(current_counts, analytics_counts(after), earliest, latest, 1)
    print(
        f"Persistence: fresh Worker read the link and daily counts; both counters {link['clickCount']} -> {expected['clickCount']}."
    )


def migrate(state: str) -> None:
    command = make_command("migrate", STATE_DIR=state)
    with process_group(command) as process:
        status = process.wait(timeout=60)
        if status:
            raise subprocess.CalledProcessError(status, command)


def local_d1(
    state: str, *options: str, config: str = "backend/wrangler.jsonc"
) -> list[dict]:
    command = [
        "wrangler",
        "d1",
        *options,
        "--config",
        config,
        "--local",
        "--persist-to",
        str(Path(state).resolve()),
    ]
    with tempfile.TemporaryFile(mode="w+") as log:
        with process_group(command, log=log) as process:
            result = process.wait(timeout=60)
        log.seek(0)
        output = log.read()
    if result:
        print(output)
        raise subprocess.CalledProcessError(result, command)
    return json.loads(output) if "--json" in options else []


def daily_rows(state: str) -> list[dict]:
    (result,) = local_d1(
        state,
        "execute",
        "DB",
        "--json",
        "--command",
        "SELECT short_code, date, click_count FROM daily_clicks ORDER BY short_code, date",
    )
    assert result["success"]
    return result["results"]


def assert_fixture_window(result: dict, physical: list[dict]) -> None:
    counts = analytics_counts(result)
    persisted = {
        row["date"]: row["click_count"]
        for row in physical
        if row["short_code"] == result["shortCode"]
    }
    assert counts == {day: persisted.get(day, 0) for day in counts}, result


def verify_upgrade(directory: Path, port: int) -> None:
    legacy_state = str(directory / "upgrade")
    migration_dir = directory / "legacy-migrations"
    migration_dir.mkdir()
    copyfile(
        "backend/migrations/product/0001_links.sql", migration_dir / "0001_links.sql"
    )
    config = json.loads(
        "\n".join(
            line
            for line in Path("backend/wrangler.jsonc").read_text().splitlines()
            if not line.lstrip().startswith("//")
        )
    )
    (binding,) = config["d1_databases"]
    legacy_config = directory / "legacy.json"
    legacy_config.write_text(
        json.dumps(
            {
                "name": config["name"],
                "d1_databases": [binding | {"migrations_dir": migration_dir.name}],
            }
        )
    )
    local_d1(legacy_state, "migrations", "apply", "DB", config=str(legacy_config))
    local_d1(
        legacy_state,
        "execute",
        "DB",
        "--command",
        """
        INSERT INTO links (short_code, original_url, click_count, created_at)
        VALUES ('legacy', 'https://example.com/legacy', 20, '2026-01-01T00:00:00Z'),
               ('second', 'https://example.com/second', 5, '2026-01-01T00:00:00Z')
    """,
    )
    migrate(legacy_state)
    assert not daily_rows(legacy_state), "Migration fabricated daily activity"
    with server(
        directory / "upgrade.log",
        port,
        "start",
        STATE_DIR=legacy_state,
        WORKER_PORT=port,
    ) as worker:
        wait_for(worker, port, API)
        snapshot = listing(port)
        assert snapshot["summary"] == {
            "totalLinks": 2,
            "totalClicks": 25,
            "clicksToday": 0,
        }
        assert {
            row["shortCode"]: (row["originalUrl"], row["clickCount"], row["createdAt"])
            for row in snapshot["links"]
        } == {
            "legacy": ("https://example.com/legacy", 20, "2026-01-01T00:00:00Z"),
            "second": ("https://example.com/second", 5, "2026-01-01T00:00:00Z"),
        }
        assert not any(analytics_counts(analytics(port, "legacy")).values())
    print(
        "Migration upgrade: preserved P2 records and lifetime totals, with no fabricated daily buckets."
    )

    day = today_utc()
    yesterday = day - timedelta(days=1)
    old = day - timedelta(days=8)
    local_d1(
        legacy_state,
        "execute",
        "DB",
        "--command",
        f"""
        INSERT INTO daily_clicks (short_code, date, click_count)
        VALUES ('legacy', '{yesterday}', 3), ('legacy', '{old}', 9), ('second', '{day}', 2);
        CREATE TRIGGER fail_daily BEFORE INSERT ON daily_clicks WHEN NEW.short_code = 'legacy'
        BEGIN SELECT RAISE(ABORT, 'analytics rollback fixture'); END;
    """,
    )
    before_rows = daily_rows(legacy_state)
    with server(
        directory / "rollback.log",
        port,
        "start",
        STATE_DIR=legacy_state,
        WORKER_PORT=port,
    ) as worker:
        wait_for(worker, port, API)
        prior = listing(port)
        result = analytics(port, "legacy")
        assert result["totalClicks"] == 20
        assert_fixture_window(result, before_rows)
        assert_fixture_window(analytics(port, "second"), before_rows)
        assert analytics_counts(result)[str(yesterday)] == 3 and str(
            old
        ) not in analytics_counts(result)
        check_summary(port)
        failed = request(port, "/legacy", headers=NAVIGATION).expect(503)
        assert (
            failed.body == b"Shortwave is temporarily unavailable."
            and "location" not in failed.headers
        )
        after = listing(port)
        assert prior["links"] == after["links"] == snapshot["links"]
        assert_fixture_window(analytics(port, "legacy"), before_rows)
    assert daily_rows(legacy_state) == before_rows
    local_d1(legacy_state, "execute", "DB", "--command", "DROP TRIGGER fail_daily")
    with server(
        directory / "rollback-recovery.log",
        port,
        "start",
        STATE_DIR=legacy_state,
        WORKER_PORT=port,
    ) as worker:
        wait_for(worker, port, API)
        earliest = today_utc()
        redirect(
            port, next(row for row in snapshot["links"] if row["shortCode"] == "legacy")
        )
        latest = today_utc()
        recovered = analytics(port, "legacy")
        assert recovered["totalClicks"] == 21
        check_summary(port)
    after_rows = daily_rows(legacy_state)
    assert_fixture_window(recovered, after_rows)
    assert_daily_increment(
        {
            row["date"]: row["click_count"]
            for row in before_rows
            if row["short_code"] == "legacy"
        },
        {
            row["date"]: row["click_count"]
            for row in after_rows
            if row["short_code"] == "legacy"
        },
        earliest,
        latest,
        1,
    )
    assert [row for row in before_rows if row["short_code"] == "second"] == [
        row for row in after_rows if row["short_code"] == "second"
    ]
    print(
        "Rollback: failing daily write returned sanitized 503; physical daily rows and both links were unchanged; removing the trigger restored both increments."
    )


def verify(directory: Path, suite: str) -> None:
    state = str(directory / "state")
    worker_port = available_port(int(os.environ["WORKER_PORT"]))
    migrate(state)

    with server(
        directory / "worker.log",
        worker_port,
        "start",
        STATE_DIR=state,
        WORKER_PORT=worker_port,
    ) as worker:
        wait_for(worker, worker_port, API)
        if suite == "integration":
            link, other = check_core(worker_port)
        else:
            link = create(worker_port, origin(worker_port))
            other = create(worker_port, origin(worker_port))
            if suite == "persistence":
                redirect(worker_port, link)
                link["clickCount"] = 1
        if suite != "persistence":
            check_concurrency(worker_port, link, other)
        if suite != "concurrency":
            recorded = next(
                row
                for row in listing(worker_port)["links"]
                if row["shortCode"] == link["shortCode"]
            )
            assert recorded == link
            link = recorded
            recorded_analytics = analytics(worker_port, link["shortCode"])
    persisted = daily_rows(state)
    assert {row["short_code"] for row in persisted} == {link["shortCode"]}
    assert sum(row["click_count"] for row in persisted) == link["clickCount"]
    if suite == "concurrency":
        return

    assert not is_listening(worker_port), "Previous Worker is still listening"
    override = f"http://localhost:{worker_port}"
    with server(
        directory / "worker-restart.log",
        worker_port,
        "start",
        STATE_DIR=state,
        WORKER_PORT=worker_port,
        PUBLIC_ORIGIN=override,
    ) as worker:
        wait_for(worker, worker_port, API)
        check_persistence(worker_port, link, override, recorded_analytics)
    restarted = daily_rows(state)
    assert sum(row["click_count"] for row in restarted) == link["clickCount"] + 1
    assert {row["short_code"] for row in restarted} == {link["shortCode"]}
    old_days = {row["date"]: row["click_count"] for row in persisted}
    new_days = {row["date"]: row["click_count"] for row in restarted}
    assert old_days.keys() <= new_days.keys()
    assert sorted(count - old_days.get(day, 0) for day, count in new_days.items()) == [
        0
    ] * (len(new_days) - 1) + [1]
    if suite == "persistence":
        return

    vite_port = available_port(int(os.environ["VITE_PORT"]))
    alternate_worker = available_port()
    while alternate_worker == vite_port:
        alternate_worker = available_port()
    with server(
        directory / "worker-vite.log",
        alternate_worker,
        "dev-worker",
        STATE_DIR=state,
        WORKER_PORT=alternate_worker,
        VITE_PORT=vite_port,
    ) as worker:
        wait_for(worker, alternate_worker, API)
        with server(
            directory / "vite.log",
            vite_port,
            "dev-frontend",
            VITE_PORT=vite_port,
            WORKER_PORT=alternate_worker,
        ) as vite:
            wait_for(vite, vite_port, "/")
            check_assets(vite_port, dev=True)
            links = listing(vite_port)["links"]
            assert all(
                row["shortUrl"] == f"{origin(vite_port)}/{row['shortCode']}"
                for row in links
            ), links
            check_missing(vite_port, links)
            redirect(vite_port, other, "HEAD")
            assert_error(
                request(
                    vite_port,
                    API,
                    "POST",
                    {
                        "Content-Type": "application/json",
                        "Origin": origin(alternate_worker),
                    },
                    json.dumps({"url": DESTINATION}).encode(),
                ),
                403,
                "ORIGIN_NOT_ALLOWED",
            )
            assert listing(vite_port)["links"] == links
            idn = create(
                vite_port,
                origin(vite_port),
                "https://xn--bcher-kva.example/search?q=na%C3%AFve#caf%C3%A9",
                headers={"Origin": origin(vite_port)},
            )
            redirect(vite_port, idn, "HEAD")
            assert listing(vite_port)["summary"]["totalLinks"] == 3
            assert analytics(vite_port, idn["shortCode"])["totalClicks"] == 0
            check_summary(vite_port)
    print(
        "Vite proxy passed: HMR, navigation and API 404s, relative API creation, and configured public origin."
    )

    # Start the real Worker without product migrations to exercise its sanitized failure path.
    with server(
        directory / "worker-unavailable.log",
        worker_port,
        "start",
        STATE_DIR=str(directory / "unmigrated"),
        WORKER_PORT=worker_port,
    ) as worker:
        wait_for(worker, worker_port, "/")
        assert_error(request(worker_port, API), 503, "SERVICE_UNAVAILABLE")
        assert_error(
            request(worker_port, f"{API}/absent/analytics"), 503, "SERVICE_UNAVAILABLE"
        )
        assert_error(
            request(
                worker_port,
                API,
                "POST",
                {"Content-Type": "application/json"},
                body=b'{"url":"https://example.com"}',
            ),
            503,
            "SERVICE_UNAVAILABLE",
        )
        unavailable = request(worker_port, "/absent", headers=NAVIGATION).expect(503)
        assert "location" not in unavailable.headers and b"SQL" not in unavailable.body
    print("Unavailable D1: sanitized HTTP 503 responses; no successful redirect.")
    verify_upgrade(directory, worker_port)


class BrowserDestination(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path != "/shortwave-demo?from=browser":
            self.send_error(404)
            return
        body = b"<title>Fixture destination</title><h1>Fixture destination</h1>"
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, _format: str, *_args: object) -> None:
        pass


@contextmanager
def browser_destination():
    with ThreadingHTTPServer((LOOPBACK, 0), BrowserDestination) as fixture:
        thread = Thread(target=fixture.serve_forever)
        thread.start()
        try:
            yield origin(fixture.server_port)
        finally:
            fixture.shutdown()
            thread.join(timeout=5)
            assert not thread.is_alive()


def verify_browser(directory: Path) -> None:
    ports: set[int] = set()
    while len(ports) < 3:
        ports.add(available_port())
    worker_port, dev_port, vite_port = sorted(ports)
    state = str(directory / "browser-state")
    dev_state = str(directory / "vite-state")
    migrate(state)
    migrate(dev_state)

    with server(
        directory / "browser-worker.log",
        worker_port,
        "start",
        STATE_DIR=state,
        WORKER_PORT=worker_port,
    ) as worker:
        wait_for(worker, worker_port, API)
        with server(
            directory / "browser-dev.log",
            dev_port,
            "dev-worker",
            STATE_DIR=dev_state,
            WORKER_PORT=dev_port,
            VITE_PORT=vite_port,
        ) as dev_worker:
            wait_for(dev_worker, dev_port, API)
            with server(
                directory / "browser-vite.log",
                vite_port,
                "dev-frontend",
                WORKER_PORT=dev_port,
                VITE_PORT=vite_port,
            ) as vite:
                wait_for(vite, vite_port, "/")
                with browser_destination() as destination:
                    command = [
                        "env",
                        f"SHORTWAVE_E2E_ORIGIN={origin(worker_port)}",
                        f"SHORTWAVE_VITE_ORIGIN={origin(vite_port)}",
                        f"SHORTWAVE_DESTINATION_ORIGIN={destination}",
                        "npm",
                        "run",
                        "e2e",
                        "--workspace",
                        "@shortwave/frontend",
                    ]
                    print(f"$ {shlex.join(command)}", flush=True)
                    with process_group(command) as browser:
                        status = browser.wait(timeout=180)
                        if status:
                            raise subprocess.CalledProcessError(status, command)
                assert not is_listening(int(destination.rsplit(":", 1)[1]))
    assert all(not is_listening(port) for port in ports), (
        "Browser test services must stop"
    )


def exit_on_sigterm(signum: int, _frame: object) -> None:
    raise SystemExit(128 + signum)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run the backend verifier with Python assertions enabled.")
    if len(sys.argv) != 2 or sys.argv[1] not in {
        "integration",
        "concurrency",
        "persistence",
        "e2e",
    }:
        raise SystemExit(
            "Use make integration, make concurrency, make persistence, or make e2e."
        )
    signal.signal(signal.SIGTERM, exit_on_sigterm)
    Path(".local").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="backend-test-", dir=".local") as temporary:
        directory = Path(temporary).relative_to(Path.cwd())
        try:
            if sys.argv[1] == "e2e":
                verify_browser(directory)
            else:
                verify(directory, sys.argv[1])
        except Exception:
            for log in sorted(directory.glob("*.log")):
                print(f"--- {log.name} ---")
                print(log.read_text(errors="replace")[-6000:])
            raise
    print(f"Backend {sys.argv[1]} verification passed. Test listeners stopped.")
