import json

import pytest

from validation import (
    RequestError,
    destination_url,
    parse_creation,
    public_origin,
    validate_creation_headers,
)


@pytest.mark.parametrize(
    "media_type",
    [
        "application/json",
        " Application/JSON ",
        "application/json; charset=utf-8",
        'application/json; charset="utf-8"; version=1',
    ],
)
def test_write_headers_accept_json_and_same_origin(media_type: str) -> None:
    validate_creation_headers(
        media_type, "http://127.0.0.1:5173", "http://127.0.0.1:5173"
    )
    validate_creation_headers(media_type, None, "http://127.0.0.1:5173")


@pytest.mark.parametrize(
    "media_type",
    [
        None,
        "",
        "text/plain",
        "application/jsonp",
        "application/json; charset",
        'application/json; charset="utf-8',
    ],
)
def test_write_headers_reject_invalid_media_type(media_type: str | None) -> None:
    with pytest.raises(RequestError) as failure:
        validate_creation_headers(media_type, None, "https://example.com")
    assert failure.value.status == 415


@pytest.mark.parametrize(
    "origin",
    [
        "null",
        "https://other.example",
        "http://example.com",
        "https://example.com:444",
        "https://example.com/",
    ],
)
def test_write_headers_reject_untrusted_origin(origin: str) -> None:
    with pytest.raises(RequestError) as failure:
        validate_creation_headers("application/json", origin, "https://example.com")
    assert failure.value.status == 403


@pytest.mark.parametrize(
    "url",
    [
        "https://example.com",
        "HTTP://localhost:8080/a",
        "https://example.com/a%20b?q=a%2Fb&next=1#section",
        "https://xn--bcher-kva.example/",
        "http://192.0.2.1:65535/",
        "http://[2001:db8::1]:8080/",
        "https://example.com/a//b",
    ],
)
def test_valid_destination_preserves_input(url: str) -> None:
    assert destination_url(url) == url


@pytest.mark.parametrize(
    "url",
    [
        "",
        " ",
        " https://example.com",
        "https://example.com ",
        "https://example.com\r\nLocation: https://example.test",
        "https://example.com/a\tb",
        "https://example.com/\x7f",
        "https://example.com/%0a",
        "https://example.com/%5C",
        "https://example.com/%z0",
        "https://example.com/%123%",
        "https://example.com/a b",
        "https://example.com\\@example.test",
        "https://example.com/a\\b",
        "javascript:alert(1)",
        "ftp://example.com",
        "//example.com",
        "/local",
        "https:/example.com",
        "https:example.com",
        "https:////example.com",
        "https://",
        "https://?x=y",
        "https://#x",
        "https://:80",
        "https://user@example.com",
        "https://user:password@example.com",
        "https://@example.com",
        "https://example.com%40example.test",
        "https://%65xample.com",
        "https://example.com:/",
        "https://example.com:0/",
        "https://example.com:65536",
        "https://example.com:+443",
        "https://example.com:abc",
        "https://example.com:٨٠",
        "https://[::1",
        "https://[::1]extra",
        "https://[fe80::1%25eth0]",
        "https://::1",
        "https://[2001:db8::invalid]",
        "http://999.0.0.1",
        "http://127.1",
        "http://0177.0.0.1",
        "http://0x7f000001",
        "http://2130706433",
        "http://example.123",
        "http://example.0x",
        "https://-example.com",
        "https://example-.com",
        "https://example..com",
        "https://example_.com",
        "https://xn--.example",
        "https://bücher.example",
        "https://example.com/" + "x" * 2049,
    ],
)
def test_invalid_destination(url: str) -> None:
    with pytest.raises(RequestError, match="valid HTTP or HTTPS"):
        destination_url(url)


@pytest.mark.parametrize(
    "body",
    [
        b"",
        b"{",
        b"\xff",
        b"[]",
        b"null",
        b"1",
        b"{}",
        b'{"url":null}',
        b'{"url":9}',
        b'{"url":false}',
        b'{"url":"https://example.com", "invalid":NaN}',
    ],
)
def test_invalid_creation_request(body: bytes) -> None:
    with pytest.raises(RequestError) as failure:
        parse_creation(body)
    assert failure.value.status == 400


def test_creation_request_and_limits() -> None:
    url = "https://example.com/" + "x" * (2048 - len("https://example.com/"))
    assert parse_creation(json.dumps({"url": url}).encode()) == url
    with pytest.raises(RequestError) as failure:
        parse_creation(b" " * 8193)
    assert (failure.value.status, failure.value.code) == (413, "REQUEST_TOO_LARGE")


@pytest.mark.parametrize(
    "value",
    [
        "ftp://example.com",
        "https://",
        "https://example.com:",
        "https://example.com:99999",
        "https://example.com:0",
        "https://example.com/path",
        "https://example.com//",
        "https://example.com?",
        "https://example.com#",
        "https://user@example.com",
        "https://example.com\\path",
        "\nhttps://example.com",
        "https://example.com\t",
        "https://%65xample.com",
        "http://127.1",
        "https://[::1]extra",
        "https://example.com/.",
        "",
    ],
)
def test_invalid_public_origin(value: str) -> None:
    with pytest.raises(ValueError):
        public_origin(value, "http://127.0.0.1:8787/api/links")


def test_origin_prefers_override_and_uses_direct_request_origin_by_default() -> None:
    request = "http://127.0.0.1:8787/api/links?filter=x"
    assert (
        public_origin("HTTPS://example.net:8443/", request)
        == "https://example.net:8443"
    )
    assert public_origin(None, request) == "http://127.0.0.1:8787"


def test_public_origin_uses_canonical_host_and_port() -> None:
    assert public_origin("HTTPS://EXAMPLE.COM:00443/", "") == "https://example.com"
    assert (
        public_origin("http://[2001:0db8::1]:08080", "") == "http://[2001:db8::1]:8080"
    )
