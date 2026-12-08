from typing import Any

from workers import Response

NO_STORE = {"Cache-Control": "no-store"}
NOT_FOUND_PAGE = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Short link not found · Shortwave</title>
</head>
<body>
  <main>
    <h1>Short link not found</h1>
    <p>Check the short link and try again.</p>
    <a href="/">Back to Shortwave</a>
  </main>
</body>
</html>
"""


def json_response(data: Any, status: int = 200, **headers: str) -> Response:
    return Response.from_json(data, status=status, headers=NO_STORE | headers)


def api_error(status: int, code: str, message: str, **headers: str) -> Response:
    return json_response(
        {"error": {"code": code, "message": message}}, status, **headers
    )


def redirect(destination: str) -> Response:
    return Response(status=302, headers=NO_STORE | {"Location": destination})


def not_found(*, head: bool) -> Response:
    return Response(
        None if head else NOT_FOUND_PAGE,
        status=404,
        headers=NO_STORE | {"Content-Type": "text/html; charset=utf-8"},
    )
