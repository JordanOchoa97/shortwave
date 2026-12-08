# Architecture and contracts

The [compatibility spike](compatibility.md) verified the runtime topology on macOS arm64. The product API and schema below are proposed for implementation.

## Application structure

Use one repository and one deployable Python Cloudflare Worker. Organize frontend code by feature with React UI, TanStack Query hooks, API calls, and TypeScript types. Organize the backend around native request routing, URL validation, link behavior, and D1 access. Keep SQL migrations with the backend and browser verification at the repository root in `e2e/` once needed.

The compatibility frontend uses React, strict TypeScript, and Vite. The product frontend will add Tailwind CSS, shadcn/ui where appropriate, Lucide icons, and TanStack Query. Recharts is planned for analytics. The compatibility backend uses typed Python and native Worker APIs through Pywrangler and uv. The [engineering guide](engineering.md) covers tooling, and [ADR 0001](adr/0001-single-worker-monorepo.md) explains the scope choices.

## Request routing

| Mode | Browser entry and requests | Worker and data |
| --- | --- | --- |
| Development | Vite serves the dashboard and HMR. Its dev proxy forwards API requests and short-link navigations to the Worker. | Pywrangler runs the Python Worker with persistent local D1. Default loopback ports are 5173 for Vite and 8787 for the Worker. |
| Production-like local | The Worker serves the compiled dashboard and assets, API, and redirects on one origin. | Cloudflare Static Assets and the same local D1 binding and persistence mechanism. Use this mode for final integration and browser verification. |
| Optional deployment | A single public Worker origin serves the compiled frontend, API, and redirects. | A distinct remote D1 database. Deployment requires owner approval. |

The dashboard lives at `/`. Reserve the API namespace and handle single-segment code paths in the Worker. Serve only intended paths from the asset binding. Use Worker-first routing for backend-owned paths and keep SPA fallback from turning an unknown code into an HTML 200. In development, configure the Vite proxy to match API and short-code requests before its HTML fallback. Verify that it leaves root, HMR, and assets available.

Browser API calls use relative paths. The local probe uses the validated `PUBLIC_ORIGIN` configured for Vite development and the direct Worker request URL in production-like mode. Wrangler exposed its own listener origin on proxied requests during P0, so the Vite port is part of the dev Worker's configuration. The Worker ignores arbitrary forwarding headers. P0 verified both defaults and overrides.

## REST API

| Method and path | Success | Behavior |
| --- | --- | --- |
| `POST /api/links` | `201` JSON | Accept a JSON string field `url`. Return the created link with count zero. |
| `GET /api/links` | `200` JSON | Return all link records and dashboard totals, including today's clicks when analytics is enabled. |
| `GET /:shortCode` | `302` | Set `Location` and `Cache-Control: no-store` after a successful counter update. Unknown codes produce an HTTP 404 HTML page. |
| `HEAD /:shortCode` | `302` | Return redirect headers without a body or counter update. Unknown codes return HTTP 404 without a body. |
| `GET /api/links/:shortCode/analytics` | `200` JSON | Return the link's lifetime total, today's count, UTC dates and counts in chronological order, and the seven-day average. Unknown links return JSON 404. |

The proposed link record contains `shortCode`, `originalUrl`, `shortUrl`, `clickCount`, and an RFC 3339 UTC `createdAt`. List responses use a `links` array and a `summary` object with `totalLinks` and `totalClicks`, adding `clicksToday` with analytics. The proposed analytics response contains `shortCode`, `clickCount`, `clicksToday`, `timezone` set to `UTC`, `dailyClicks` entries with `date` and `clickCount`, and `averageDailyClicks`.

API errors use `{"error":{"code":"INVALID_URL","message":"Please enter a valid HTTP or HTTPS URL."}}` with an appropriate status. Use HTTP 400 for invalid input, 404 for missing resources, 405 for unsupported methods on known routes, and sanitized 5xx errors for server failures. Render the redirect 404 page without echoing untrusted input. Browser clients should use the response status and error code when deciding how to report a failure.

## D1 schema and write paths

| Table | Columns and constraints |
| --- | --- |
| `links` | Case-sensitive `short_code` text primary key, required `original_url`, non-negative integer `click_count` defaulting to zero, and required UTC `created_at`. |
| `daily_clicks` | `short_code` foreign key to `links`, UTC `date`, and non-negative integer `click_count`. Primary key on `(short_code, date)`. Add this table in the analytics migration. |

Generate short codes using cryptographically secure randomness. Six case-sensitive alphanumeric characters are the starting format. Let D1 enforce uniqueness, retry only collisions, and bound retries. Use bound parameters for all application SQL. Increment counters atomically in SQL. Treat the successful update result as the source of the redirect destination.

With analytics, use one UTC date per request and a D1 transaction to update the lifetime and daily counts. Guard the daily upsert with a matching link, so an unknown code writes neither counter. Use UTC dates from today minus six days through today and divide their sum by seven. A migration cannot reconstruct daily counts for clicks before aggregation starts. Preserve lifetime counts and disclose the start of daily counting for upgraded data. See [ADR 0002](adr/0002-d1-atomic-counters.md).
