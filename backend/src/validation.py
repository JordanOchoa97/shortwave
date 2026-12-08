import json
import re
from ipaddress import IPv4Address, IPv6Address
from urllib.parse import SplitResult, urlsplit

MAX_URL_LENGTH = 2048
MAX_BODY_BYTES = 8192
INVALID_URL_MESSAGE = "Please enter a valid HTTP or HTTPS URL."
URL_CHARACTERS = re.compile(r"[A-Za-z0-9:/?#\[\]@!$&'()*+,;=._~%-]+")
INVALID_ESCAPE = re.compile(
    r"%(?![0-9a-fA-F]{2})|%(?:[01][0-9a-f]|7f|5c)", re.IGNORECASE
)
AUTHORITY = re.compile(r"(\[[0-9a-fA-F:.]+\]|[A-Za-z0-9.-]+)(?::([0-9]{1,5}))?")
DNS_LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
IPV4_SUFFIX = re.compile(r"(?:[0-9]+|0x[0-9a-f]*)")
HTTP_TOKEN = r"[!#$%&'*+.^_`|~0-9A-Za-z-]+"
QUOTED_PARAMETER = r'"(?:[\t !#-\[\]-~]|\\[\t -~])*"'
JSON_MEDIA_TYPE = re.compile(
    rf"[ \t]*application/json(?:[ \t]*;[ \t]*{HTTP_TOKEN}="
    rf"(?:{HTTP_TOKEN}|{QUOTED_PARAMETER}))*[ \t]*",
    re.IGNORECASE,
)


class RequestError(ValueError):
    def __init__(self, code: str, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.status = status


def body_too_large() -> RequestError:
    return RequestError(
        "REQUEST_TOO_LARGE",
        f"The request body must be at most {MAX_BODY_BYTES} bytes.",
        413,
    )


def validate_creation_headers(
    content_type: str | None, origin: str | None, trusted_origin: str
) -> None:
    if content_type is None or not JSON_MEDIA_TYPE.fullmatch(content_type):
        raise RequestError(
            "UNSUPPORTED_MEDIA_TYPE", "Send an application/json request.", 415
        )
    if origin is not None and origin != trusted_origin:
        raise RequestError(
            "ORIGIN_NOT_ALLOWED", "This request origin is not allowed.", 403
        )


def _validate_host(host: str) -> None:
    if host.startswith("["):
        IPv6Address(host[1:-1])
        return

    labels = host.lower().split(".")
    if len(host) > 253 or any(not DNS_LABEL.fullmatch(label) for label in labels):
        raise ValueError("Invalid DNS hostname")
    if IPV4_SUFFIX.fullmatch(labels[-1]):
        # Browsers interpret a host ending in a number as IPv4, including shorthand.
        IPv4Address(host)
        return
    for label in labels:
        if label.startswith("xn--"):
            label.encode("ascii").decode("idna")


def _split_web_url(value: str) -> SplitResult:
    if (
        len(value) > MAX_URL_LENGTH
        or not URL_CHARACTERS.fullmatch(value)
        or INVALID_ESCAPE.search(value)
    ):
        raise ValueError("Invalid URL characters or length")
    scheme, separator, _ = value.partition("://")
    if not separator or scheme.lower() not in {"http", "https"}:
        raise ValueError("Expected an absolute HTTP or HTTPS URL")

    url = urlsplit(value)
    authority = AUTHORITY.fullmatch(url.netloc)
    if not authority:
        raise ValueError("Invalid URL authority")
    host, port = authority.groups()
    _validate_host(host)
    if port is not None and not 1 <= int(port) <= 65535:
        raise ValueError("Invalid URL port")
    return url


def destination_url(value: str) -> str:
    try:
        _split_web_url(value)
    except ValueError:
        raise RequestError("INVALID_URL", INVALID_URL_MESSAGE) from None
    return value


def _reject_json_constant(_: str) -> None:
    raise ValueError("JSON constants must use standard JSON syntax")


def parse_creation(body: bytes) -> str:
    if len(body) > MAX_BODY_BYTES:
        raise body_too_large()
    try:
        data = json.loads(body.decode("utf-8"), parse_constant=_reject_json_constant)
    except (ValueError, RecursionError):
        raise RequestError(
            "INVALID_JSON", "Send a valid UTF-8 JSON request body."
        ) from None
    if not isinstance(data, dict) or not isinstance(data.get("url"), str):
        raise RequestError(
            "INVALID_REQUEST", "Send a JSON object with a string url field."
        )
    return destination_url(data["url"])


def public_origin(configured: str | None, request_url: str) -> str:
    if configured is None:
        incoming = urlsplit(request_url)
        configured = f"{incoming.scheme}://{incoming.netloc}"
    parsed = _split_web_url(configured)
    if parsed.path not in {"", "/"} or "?" in configured or "#" in configured:
        raise ValueError(
            "PUBLIC_ORIGIN must contain only a scheme, host, and optional port"
        )
    host = parsed.hostname
    assert host is not None
    if ":" in host:
        host = f"[{IPv6Address(host).compressed}]"
    port = parsed.port
    default_port = 443 if parsed.scheme == "https" else 80
    authority = f"{host}:{port}" if port is not None and port != default_port else host
    return f"{parsed.scheme}://{authority}"
