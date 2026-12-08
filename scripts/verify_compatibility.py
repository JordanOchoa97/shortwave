from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, suppress
from dataclasses import dataclass
import errno
from html.parser import HTMLParser
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import re
import shlex
import signal
import socket
import subprocess
import tempfile
import time
from urllib.parse import quote

LOOPBACK = "127.0.0.1"
FIXTURE = "/probe1"
DESTINATION = "/probe-destination"
MISSING = "/absent"
NAVIGATION = {"Accept": "text/html", "Sec-Fetch-Mode": "navigate"}
CONCURRENT_REDIRECTS = 24


@dataclass
class Result:
    status: int
    headers: dict[str, str]
    body: bytes

    def expect(self, status: int, content_type: str = "") -> "Result":
        assert self.status == status, (status, self.status, self.body[:400])
        assert content_type in self.headers.get("content-type", ""), self.headers
        return self

    def json(self) -> dict:
        self.expect(200, "application/json")
        return json.loads(self.body)


def request(port: int, path: str, method: str = "GET", headers: dict | None = None) -> Result:
    connection = HTTPConnection(LOOPBACK, port, timeout=4)
    try:
        connection.request(method, path, headers=headers or {})
        response = connection.getresponse()
        return Result(response.status, {k.lower(): v for k, v in response.getheaders()}, response.read())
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
        command, stdout=log, stderr=subprocess.STDOUT if log is not None else None,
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
        with log_path.open("w") as log, process_group(make_command(target, **settings), log=log) as process:
            yield process
    finally:
        deadline = time.monotonic() + 5
        while is_listening(port):
            if time.monotonic() >= deadline:
                raise RuntimeError(f"Service still listening on port {port} after shutdown")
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
    raise RuntimeError(f"Server on port {port} did not become ready, exit={process.poll()}, response={last_response}")


def available_port(port: int = 0) -> int:
    with socket.socket() as listener:
        listener.bind((LOOPBACK, port))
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
        if tag == "link" and properties.get("rel") == "stylesheet" and properties.get("href"):
            self.styles.append(properties["href"])


def check_routing(port: int, *, dev: bool) -> None:
    root = request(port, "/", headers=NAVIGATION).expect(200, "text/html")
    assert b"Shortwave compatibility probe" in root.body
    if dev:
        entry = request(port, "/src/main.tsx", headers=NAVIGATION).expect(200, "javascript")
        assert b"/api/probe" in entry.body
        request(port, "/src/styles.css?direct").expect(200, "text/css")
        client = request(port, "/@vite/client").expect(200, "javascript")
        request(port, "/@react-refresh").expect(200, "javascript")
        check_hmr(port, client.body)
    else:
        assets = BuildAssets()
        assets.feed(root.body.decode())
        assert assets.scripts and assets.styles, "Expected compiled JavaScript and CSS"
        for source in assets.scripts:
            assert source.startswith("/assets/")
            request(port, source).expect(200, "javascript")
        for href in assets.styles:
            assert href.startswith("/assets/")
            request(port, href).expect(200, "text/css")

    api = request(
        port, "/api/probe?code=probe1",
        headers={"X-Forwarded-Host": "untrusted.invalid", "X-Forwarded-Proto": "https"},
    ).json()
    assert api["shortUrl"] == f"{origin(port)}{FIXTURE}", api
    check_redirect(port)
    missing = request(port, f"{MISSING}?from=navigation", headers=NAVIGATION).expect(404, "text/html")
    assert b"Short link not found" in missing.body
    assert b"Shortwave compatibility probe" not in missing.body
    destination = request(port, DESTINATION, headers=NAVIGATION).expect(200, "text/plain")
    assert destination.body == b"Shortwave fixture destination"
    mode = "Vite development" if dev else "production-like Worker"
    print(f"{mode}: root/assets/API/destination 200, known code 302/no-store, unknown code 404, origin {origin(port)}")


def check_hmr(port: int, client: bytes) -> None:
    # Vite injects a per-process WebSocket token into its client module.
    token = re.search(rb'const wsToken = "([^"]+)"', client)
    assert token, "Vite's HMR client did not include a connection token"
    result = request(port, f"/?token={quote(token[1].decode())}", headers={
        "Connection": "Upgrade",
        "Upgrade": "websocket",
        "Origin": origin(port),
        "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Protocol": "vite-hmr",
    }).expect(101)
    assert result.headers.get("sec-websocket-protocol") == "vite-hmr", result.headers
    print("Vite HMR WebSocket accepted the browser-style upgrade (101).")


def check_redirect(port: int, method: str = "GET", *, public_port: int | None = None) -> None:
    response = request(port, f"{FIXTURE}?from=navigation", method, NAVIGATION).expect(302)
    destination = f"{origin(public_port if public_port is not None else port)}{DESTINATION}"
    assert response.headers["location"] == destination, response.headers
    assert response.headers["cache-control"] == "no-store", response.headers
    if method == "HEAD":
        assert not response.body


def counts(port: int, path: str = "/api/probe") -> tuple[int | None, int | None]:
    snapshot = request(port, path).json()
    return snapshot["clickCount"], snapshot["relatedCount"]


def check_d1(port: int, public_port: int) -> tuple[int, int]:
    before, related = counts(port)
    assert isinstance(before, int)
    assert related is None
    check_redirect(port, "HEAD", public_port=public_port)
    assert counts(port) == (before, None), "HEAD changed click counts"
    with ThreadPoolExecutor(max_workers=8) as executor:
        def visit(_: int) -> None:
            check_redirect(port, public_port=public_port)

        list(executor.map(visit, range(CONCURRENT_REDIRECTS)))
    expected = before + CONCURRENT_REDIRECTS
    assert counts(port) == (expected, None), "Concurrent increments were lost"
    print(f"HEAD delta 0. Concurrent GET delta {CONCURRENT_REDIRECTS}, lifetime {before} -> {expected}.")

    for related in (1, 2):
        batch = request(port, "/api/probe/batch?code=probe1", "POST").json()
        expected += 1
        assert batch["clickCount"] == expected, batch
        assert counts(port) == (expected, related), "Batch did not update both counters"

    failed = request(port, "/api/probe/rollback?code=probe1", "POST").expect(409, "application/json")
    assert json.loads(failed.body) == {"error": "probe_check_constraint"}, failed.body
    assert counts(port) == (expected, related), "Failed batch changed counters"

    missing = request(port, "/api/probe/batch?code=absent", "POST").json()
    assert missing["clickCount"] is None, missing
    assert counts(port, "/api/probe?code=absent") == (None, None), "Missing code created counter data"
    assert counts(port) == (expected, related), "Missing code changed the fixture"
    print(f"Batch INSERT and UPSERT: 200, counters {expected}/{related}. Rollback: 409, both unchanged. Missing: no rows.")
    return expected, related


def verify(directory: Path) -> None:
    state = str(directory / "state")
    worker_port = available_port(int(os.environ["WORKER_PORT"]))
    vite_port = available_port(int(os.environ["VITE_PORT"]))
    assert worker_port != vite_port, "Choose distinct Worker and Vite ports"
    migration = make_command("migrate", STATE_DIR=state)
    with process_group(migration) as process:
        status = process.wait(timeout=60)
        if status:
            raise subprocess.CalledProcessError(status, migration)

    with server(
        directory / "worker-dev.log", worker_port, "dev-worker",
        STATE_DIR=state, WORKER_PORT=worker_port, VITE_PORT=vite_port,
    ) as worker:
        wait_for(worker, worker_port, "/api/probe")
        initial = request(worker_port, "/api/probe").json()
        assert initial["clickCount"] == 0 and initial["relatedCount"] is None, initial
        assert initial["shortUrl"] == f"{origin(vite_port)}{FIXTURE}", initial
        assert initial["pythonVersion"].startswith("3.13."), initial
        print(f"Clean migration: lifetime 0, no related row, Worker Python {initial['pythonVersion']}.")

        with server(
            directory / "vite-dev.log", vite_port, "dev-frontend",
            VITE_PORT=vite_port, WORKER_PORT=worker_port,
        ) as vite:
            wait_for(vite, vite_port, "/")
            check_routing(vite_port, dev=True)
            assert counts(worker_port) == (1, None), "Proxied GET did not increment exactly once"
            persisted = check_d1(worker_port, vite_port)

    with server(
        directory / "worker-start.log", worker_port, "start", STATE_DIR=state, WORKER_PORT=worker_port,
    ) as worker:
        wait_for(worker, worker_port, "/api/probe")
        assert counts(worker_port) == persisted, "Worker restart did not preserve both counters"
        print(f"Restart with the same state: counters {persisted[0]}/{persisted[1]} preserved.")
        check_routing(worker_port, dev=False)
        assert counts(worker_port) == (persisted[0] + 1, persisted[1])
        alternate_worker_port = available_port()
        alternate_vite_port = available_port()
        while alternate_vite_port == alternate_worker_port:
            alternate_vite_port = available_port()

    with server(
        directory / "worker-override.log", alternate_worker_port, "dev-worker",
        STATE_DIR=state, WORKER_PORT=alternate_worker_port, PUBLIC_ORIGIN=origin(alternate_vite_port),
    ) as worker:
        wait_for(worker, alternate_worker_port, "/api/probe")
        explicit_url = f"{origin(alternate_vite_port)}{FIXTURE}"
        assert request(alternate_worker_port, "/api/probe").json()["shortUrl"] == explicit_url
        with server(
            directory / "vite-override.log", alternate_vite_port, "dev-frontend",
            VITE_PORT=alternate_vite_port, WORKER_PORT=alternate_worker_port,
        ) as vite:
            wait_for(vite, alternate_vite_port, "/")
            assert request(alternate_vite_port, "/api/probe").json()["shortUrl"] == explicit_url
            check_redirect(alternate_vite_port)
        print(f"Port and public origin overrides passed on Worker {alternate_worker_port} and Vite {alternate_vite_port}.")

    for port in (worker_port, vite_port, alternate_worker_port, alternate_vite_port):
        assert not is_listening(port), f"Service still listening on {port}"
    print("All four loopback listeners stopped.")


def exit_on_sigterm(signum, _frame) -> None:
    raise SystemExit(128 + signum)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run the compatibility verifier with Python assertions enabled.")
    signal.signal(signal.SIGTERM, exit_on_sigterm)
    Path(".local").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="compatibility-", dir=".local") as temporary:
        directory = Path(temporary).relative_to(Path.cwd())
        try:
            verify(directory)
        except Exception:
            for log in sorted(directory.glob("*.log")):
                print(f"--- {log.name} ---")
                print(log.read_text(errors="replace")[-6000:])
            raise
    print("Cloudflare compatibility checks passed.")
