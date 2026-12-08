# Architecture and contracts

The [P1 verification report](p1-verification.md) records the core API and schema. The [P3 verification report](p3-verification.md) covers analytics. The [compatibility spike](compatibility.md) records the predecessor fixture and runtime experiments.

## Application structure

Use one repository and one deployable Python Cloudflare Worker. Organize frontend code by feature with React UI, TanStack Query hooks, API calls, and TypeScript types. Organize the backend around native request routing, URL validation, link behavior, and D1 access. SQL migrations live under `backend/migrations/` and browser verification lives in `frontend/e2e/`.

The dashboard uses React, strict TypeScript, and Vite. Tailwind maps shared CSS variables to product tokens, local shadcn/ui-style primitives retain native form and link semantics, and Lucide supplies icons. The links feature owns the API decoders, query hooks, listing, and per-link analytics dialog. The Recharts chart loads on demand alongside a semantic table. TanStack Query caches analytics by code and fetches on open. One focus and visibility handler cancels stale listing and open-dialog reads on return. A one-shot refresh scheduled for each next UTC midnight updates active reads on an open page. The backend uses typed Python and native Worker APIs through Pywrangler and uv. The [engineering guide](engineering.md) covers tooling.

## Request routing

| Mode | Browser entry and requests | Worker and data |
| --- | --- | --- |
| Development | Vite serves the dashboard and HMR. Its dev proxy forwards API requests and short-link navigations to the Worker. | Pywrangler runs the Python Worker with persistent local D1. Default loopback ports are 5173 for Vite and 8787 for the Worker. |
| Production-like local | The Worker serves the compiled dashboard and assets, API, and redirects on one origin. | Cloudflare Static Assets and the same local D1 binding and persistence mechanism. Use this mode for final integration and browser verification. |
| Optional deployment | A single public Worker origin serves the compiled frontend, API, and redirects. | A distinct remote D1 database. Deployment requires owner approval. |

The dashboard lives at `/` and compiled assets live under `/assets/`. The Vite proxy forwards API and other non-asset navigation paths, including malformed short codes, while leaving root, application modules, and HMR with Vite. Vite uses MPA mode so an unmatched request cannot trigger SPA fallback. The Worker serves known assets through its binding and owns redirect and API responses.

Browser API calls use relative paths. Development configures the Vite origin explicitly with `PUBLIC_ORIGIN`. The direct Worker uses its request origin by default. Configure an explicit origin for a future public deployment. Configured origins require HTTP or HTTPS, an approved hostname form or IP literal, and an optional valid port. A single trailing slash is accepted. User information, additional path segments, queries, fragments, and ambiguous authority encodings are rejected. Origins use canonical host and port serialization. The Worker ignores forwarding headers.

## REST API

| Method and path | Success | Behavior |
| --- | --- | --- |
| `POST /api/links` | `201` JSON | Require `application/json` and a string `url`. An explicit browser origin must equal the configured or direct public origin. Return the created link with count zero. |
| `GET /api/links` | `200` JSON | Return `links` and `summary` with `totalLinks`, `totalClicks`, and `clicksToday`. Today's total is UTC. |
| `GET /:shortCode` | `302` | Set `Location` and `Cache-Control: no-store` after a successful counter update. Unknown codes produce an HTTP 404 HTML page. |
| `HEAD /:shortCode` | `302` | Return redirect headers without a body or counter update. Unknown codes return HTTP 404 without a body. |
| `GET /api/links/:shortCode/analytics` | `200` JSON | Return the link's lifetime total, today's count, UTC dates and counts, and the seven-day average. Unknown or malformed codes return JSON `404` with `NOT_FOUND`. Unsupported methods on a well-formed analytics path return `405` and `Allow: GET`. |

Each link record contains `shortCode`, `originalUrl`, `shortUrl`, `clickCount`, and an RFC 3339 UTC `createdAt`. Listings sort by creation time descending and code ascending. A single SQL snapshot joins links to today's daily rows on `(short_code, date)`, then the response derives all three totals from that snapshot. Returning every link meets the challenge requirement. Response size and memory use grow linearly with link count. A larger installation would need a paginated contract.

The read-only analytics response contains `shortCode`, `totalClicks`, `clicksToday`, `dailyAverage`, `timezone: "UTC"`, and `dailyClicks`. The last field contains exactly seven `{ "date": "YYYY-MM-DD", "clickCount": 0 }` entries in ascending order, ending on the request's UTC date. The Worker zero-fills missing buckets. `dailyAverage` is the sum of the seven counts divided by seven with no application rounding. The dialog formats it to one decimal place. A bounded left join reads the lifetime total and daily rows in one snapshot and distinguishes a missing link from a known link with zero activity. The endpoint sends `Cache-Control: no-store`.

API errors use `{"error":{"code":"INVALID_URL","message":"Please enter a valid HTTP or HTTPS URL."}}` with an appropriate status. HTTP 400 covers invalid requests, 403 explicitly untrusted origins, 404 unknown API endpoints, 405 unsupported methods with `Allow`, 413 bodies over 8 KiB, and 415 unsupported media types. Server errors use sanitized 500 or 503 responses. The branded short-link 404 offers a route back to the dashboard, keeps `Cache-Control: no-store`, and omits untrusted input.

## D1 schema and write paths

| Table | Columns and constraints |
| --- | --- |
| `links` | Case-sensitive `short_code` text primary key, required `original_url`, non-negative integer `click_count` defaulting to zero, and required UTC `created_at`. |
| `daily_clicks` | `short_code` foreign key to `links`, validated ISO UTC `date`, and non-negative integer `click_count`. Primary key on `(short_code, date)`. |

The Worker generates six case-sensitive alphanumeric characters with Python's `secrets` module. D1 enforces uniqueness. `INSERT … ON CONFLICT (short_code) DO NOTHING RETURNING` retries only a missing insert result, up to five attempts. Unrelated D1 errors fail directly. The redirect uses the destination returned by `UPDATE … RETURNING`. HEAD reads without writing. See [ADR 0002](adr/0002-d1-atomic-counters.md) for the migration boundary.

Each redirect captures one UTC date and batches the lifetime `UPDATE … RETURNING` with a daily upsert guarded by link existence. An unknown code writes neither counter. D1 rolls back both statements on a statement failure. An ambiguous failed response is surfaced without retrying the batch. Migration `0002_daily_clicks.sql` adds the table and leaves existing links and counts intact. Earlier daily counts cannot be reconstructed. The composite key covers both joins, and the dashboard already returns all links, so it uses no additional date-first index. See [ADR 0002](adr/0002-d1-atomic-counters.md).
