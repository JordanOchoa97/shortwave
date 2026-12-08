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
from datetime import datetime, timedelta
from html.parser import HTMLParser
from http.client import HTTPConnection
from pathlib import Path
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


def create(port: int, public_origin: str, destination: str = DESTINATION) -> dict:
    link = request(
        port,
        API,
        "POST",
        {"Content-Type": "application/json"},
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
    assert result["summary"] == {
        "totalLinks": len(links),
        "totalClicks": sum(link["clickCount"] for link in links),
    }, result
    return result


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
        "summary": {"totalLinks": 0, "totalClicks": 0},
    }
    for body, code in (
        (b"{", "INVALID_JSON"),
        (b"null", "INVALID_REQUEST"),
        (b'{"url":null}', "INVALID_REQUEST"),
        (b'{"url":"ftp://example.com"}', "INVALID_URL"),
        (b'{"url":"https://example.com/%0d%0a"}', "INVALID_URL"),
    ):
        assert_error(request(port, API, "POST", body=body), 400, code)
    assert_error(request(port, API, "POST", body=b" " * 8193), 413, "REQUEST_TOO_LARGE")
    assert_error(
        request(port, API, "POST", body=iter([b" " * 4096] * 3)),
        413,
        "REQUEST_TOO_LARGE",
    )
    denied = request(port, API, "PUT")
    assert_error(denied, 405, "METHOD_NOT_ALLOWED")
    assert denied.headers["allow"] == "GET, POST"
    assert listing(port)["summary"] == {"totalLinks": 0, "totalClicks": 0}

    first = create(port, origin(port))
    other = create(port, origin(port))
    assert first["shortCode"] != other["shortCode"]
    before = listing(port)
    assert listing(port) == before
    assert {link["shortCode"]: link for link in before["links"]} == {
        first["shortCode"]: first,
        other["shortCode"]: other,
    }
    denied = request(port, f"/{first['shortCode']}", "POST")
    assert denied.status == 405 and denied.headers["allow"] == "GET, HEAD"
    redirect(port, first, "HEAD")
    assert listing(port) == before
    redirect(port, first)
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
    print(
        "Core API passed: validation, body limits, 201/200 responses, listing, 405, GET/HEAD, and 404 routes."
    )
    return first, other


def check_concurrency(port: int, link: dict, other: dict) -> None:
    before = listing(port)
    count = link["clickCount"]

    def visit(_: int) -> None:
        redirect(port, link)

    with ThreadPoolExecutor(max_workers=10) as executor:
        list(executor.map(visit, range(CONCURRENT_REDIRECTS)))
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
    print(
        f"Concurrency: 100/100 HTTP 302 responses, count {count} -> {link['clickCount']}, unrelated link unchanged."
    )


def check_persistence(port: int, link: dict, public_origin: str) -> None:
    code = link["shortCode"]
    expected = link | {"shortUrl": f"{public_origin}/{code}"}
    assert (
        next(item for item in listing(port)["links"] if item["shortCode"] == code)
        == expected
    )
    redirect(port, link)
    expected["clickCount"] += 1
    assert (
        next(item for item in listing(port)["links"] if item["shortCode"] == code)
        == expected
    )
    print(
        f"Persistence: fresh Worker read all stored fields; count {link['clickCount']} -> {expected['clickCount']}."
    )


def migrate(state: str) -> None:
    command = make_command("migrate", STATE_DIR=state)
    with process_group(command) as process:
        status = process.wait(timeout=60)
        if status:
            raise subprocess.CalledProcessError(status, command)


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
        check_persistence(worker_port, link, override)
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
            idn = create(
                vite_port,
                origin(vite_port),
                "https://xn--bcher-kva.example/search?q=na%C3%AFve#caf%C3%A9",
            )
            redirect(vite_port, idn, "HEAD")
            assert listing(vite_port)["summary"]["totalLinks"] == 3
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
            request(worker_port, API, "POST", body=b'{"url":"https://example.com"}'),
            503,
            "SERVICE_UNAVAILABLE",
        )
        unavailable = request(worker_port, "/absent", headers=NAVIGATION).expect(503)
        assert "location" not in unavailable.headers and b"SQL" not in unavailable.body
    print("Unavailable D1: sanitized HTTP 503 responses; no successful redirect.")


def exit_on_sigterm(signum: int, _frame: object) -> None:
    raise SystemExit(128 + signum)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run the backend verifier with Python assertions enabled.")
    if len(sys.argv) != 2 or sys.argv[1] not in {
        "integration",
        "concurrency",
        "persistence",
    }:
        raise SystemExit("Use make integration, make concurrency, or make persistence.")
    signal.signal(signal.SIGTERM, exit_on_sigterm)
    Path(".local").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="backend-test-", dir=".local") as temporary:
        directory = Path(temporary).relative_to(Path.cwd())
        try:
            verify(directory, sys.argv[1])
        except Exception:
            for log in sorted(directory.glob("*.log")):
                print(f"--- {log.name} ---")
                print(log.read_text(errors="replace")[-6000:])
            raise
    print(f"Backend {sys.argv[1]} verification passed. Test listeners stopped.")
