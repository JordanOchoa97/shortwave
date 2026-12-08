from typing import Any

from workers import Response

NO_STORE = {"Cache-Control": "no-store"}
NOT_FOUND_PAGE = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Short link not found · Shortwave</title>
  <style>
    :root { color-scheme: light; font: 16px system-ui, sans-serif; color: #111827; background: #f8f9fc; }
    * { box-sizing: border-box; }
    body { margin: 0; }
    header { background: #fff; border-bottom: 1px solid #e2e8f0; }
    .brand { display: flex; align-items: center; gap: 10px; width: min(1120px, calc(100% - 48px));
      min-height: 65px; margin: auto; font-size: 21px; font-weight: 750; letter-spacing: -.045em; }
    .mark { display: grid; place-items: center; width: 34px; height: 34px;
      color: #fff; background: #4f46e5; border-radius: 9px; }
    main { width: min(calc(100% - 32px), 500px); margin: clamp(48px, 12vh, 112px) auto;
      padding: clamp(24px, 6vw, 44px); background: #fff; border: 1px solid #e2e8f0;
      border-radius: 16px; }
    .code { display: inline-block; margin: 0 0 16px; padding: 5px 10px; border-radius: 7px;
      background: #eef2ff; color: #4338ca; font: 700 14px ui-monospace, monospace; }
    h1 { margin: 0 0 10px; font-size: clamp(25px, 6vw, 33px); line-height: 1.2; letter-spacing: -.04em; }
    p { margin: 0; color: #475569; line-height: 1.6; }
    a { display: inline-flex; align-items: center; min-height: 44px; gap: 8px; margin-top: 26px;
      padding: 0 15px; border-radius: 8px; background: #4f46e5; color: #fff;
      font-size: 14px; font-weight: 650; text-decoration: none; }
    a:hover { background: #4338ca; }
    a:focus-visible { outline: 2px solid #4f46e5; outline-offset: 3px; }
    @media (max-width: 560px) { .brand { width: calc(100% - 32px); min-height: 58px; font-size: 20px; } }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <span class="mark" aria-hidden="true">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 17H7A5 5 0 0 1 7 7h2"/>
          <path d="M15 7h2a5 5 0 1 1 0 10h-2"/>
          <path d="M8 12h8"/>
        </svg>
      </span>
      shortwave
    </div>
  </header>
  <main>
    <p class="code">404</p>
    <h1>Short link not found</h1>
    <p>This link may be incomplete or may no longer exist. Check the address and try again.</p>
    <a href="/"><span aria-hidden="true">←</span> Back to Shortwave</a>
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
