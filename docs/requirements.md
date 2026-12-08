# Requirements traceability

Update a row after its full acceptance check runs and cite the result. [P1 verification](p1-verification.md) records the core backend, [P2 verification](p2-verification.md) records the dashboard and hosted gate, and [P3 verification](p3-verification.md) records analytics. Hosted P3, final release verification, optional deployment, and submission requirements remain pending. The [development plan](plan.md) defines the stages.

| ID | Requirement and acceptance evidence | Stage | Status |
| --- | --- | --- | --- |
| SW-01 | Start a Python Worker with official Cloudflare tools. Record compatible tools and a repeatable local command. | P0 | [Verified in P0](compatibility.md) |
| SW-02 | Apply versioned D1 migrations using the same configuration and persistent state as local Worker modes. Prove the Worker sees the migrated schema. | P0, P1 | [Verified locally](p1-verification.md) |
| SW-03 | Create a link from a valid URL with HTTP 201, a short URL, UTC creation time, and zero clicks. Verify the response and stored record. | P1 | [Verified locally](p1-verification.md) |
| SW-04 | List every stored link with the original URL, short code, short URL, and click count. Verify through the API and the dashboard. | P1, P2 | [Verified locally](p2-verification.md) |
| SW-05 | Enforce cryptographically generated, database-unique codes with bounded collision retries. Verify duplicate destinations receive independent codes. | P1 | [Verified locally](p1-verification.md) |
| SW-06 | Validate URLs on the server and reject invalid, ambiguous, credential-bearing, and unsupported protocol input with useful, structured errors. Verify the backend never fetches destinations to validate them. | P1 | [Verified locally](p1-verification.md) |
| SW-07 | GET a known code and receive HTTP 302, the correct `Location`, and `Cache-Control: no-store`. Verify exactly one lifetime increment per successful GET and no increment from HEAD. | P1 | [Verified locally](p1-verification.md) |
| SW-08 | GET an unknown code and receive a clear HTTP 404 HTML page in both local modes. Verify API failures use JSON with stable error codes and appropriate statuses. | P1, P2 | [Verified locally](p2-verification.md#s-009-and-s-010) |
| SW-09 | Persist links and clicks in D1. Create a link and count clicks, stop the real Worker, restart with the same state, and verify the original record and count. | P1 | [Verified locally](p1-verification.md) |
| SW-10 | Use parameterized SQL and atomic increments. Issue concurrent GETs and verify the exact persisted count delta with no lost increments. | P1 | [Verified locally](p1-verification.md) |
| SW-11 | Serve the dashboard and HMR through Vite. Proxy relative API and short-code paths without intercepting assets or converting redirect and 404 responses to HTML 200. | P0, P2 | [Verified locally](p2-verification.md) |
| SW-12 | Serve the compiled frontend, API, and redirects from one production-like Worker. Use the same D1 mechanism and verify the final product against this mode. | P0, P2, P4 | Pending |
| SW-13 | Support configurable ports and trustworthy origins. Verify generated URLs through Vite and direct Worker requests with default and overridden settings. | P0, P2 | [Verified locally](p1-verification.md) |
| SW-14 | Ship a consistent, responsive dashboard with a header, URL form, every link, and real total links and clicks. Review mobile and desktop views and long URLs. | P2 | [Verified locally](p2-verification.md) |
| SW-15 | Handle loading, empty, success, and error states. Verify invalid URL, request failure, and clipboard failure feedback in the frontend. | P2 | [Verified locally](p2-verification.md) |
| SW-16 | Provide copy and open actions. Invalidate server data after creation and refresh counts on return. Verify the end-to-end flow in a browser. | P2 | [Verified locally](p2-verification.md) |
| SW-17 | Support keyboard navigation, semantic labels, visible focus, and sufficient contrast. Review the dashboard and analytics at desktop and mobile sizes. | P2, P3 | [Verified locally](p3-verification.md#observed-results) |
| SW-18 | Add daily analytics only after mandatory functionality passes. Verify dashboard clicks today and each link's lifetime count, count today, and seven-day average. | P3 | [Verified locally](p3-verification.md#observed-results) |
| SW-19 | Display an accessible analytics dialog or drawer with seven consecutive UTC days ending today, including zero-click days. Check UTC labeling, boundary dates, and chart data access. | P3 | [Verified locally](p3-verification.md#observed-results) |
| SW-20 | Update lifetime and daily counters together through a supported D1 transaction. Verify concurrency, rollback, and no writes for unknown links. | P3 | [Verified locally](p3-verification.md#observed-results) |
| SW-21 | Store only aggregate daily counts without visitor data or individual events. Preserve existing lifetime totals through migration and explain analytics value and limitations in the README. | P3 | [Verified locally](p3-verification.md#api-and-storage) |
| SW-22 | Use the selected frontend stack with strict TypeScript and the selected Python Worker tooling. Pin compatible versions and verify locked setup, lint, type checks, and production build. | P0–P4 | Pending |
| SW-23 | Keep runtime free of AI integrations and remote credentials. Review dependency manifests, Worker bindings, and emitted client assets. | P4 | Pending |
| SW-24 | Sanitize responses and logs, keep configuration and artifacts out of Git, and run Gitleaks. Review built assets and evidence for exposure. | P1–P4 | Pending |
| SW-25 | Provide meaningful pytest and frontend unit tests. Run validation, code generation, collision behavior, business rules, and UI states. | P1–P3 | [Verified locally](p3-verification.md#observed-results) |
| SW-26 | Run real Worker/D1 integration and Playwright checks with deterministic destinations, isolated data, and useful failure artifacts. Verify all required browser flows, analytics, and both layouts. | P1–P4 | Pending |
| SW-27 | Provide a root Make workflow with executable setup, migration, development, build, start, and verification commands. Confirm reproducibility with npm and uv lockfiles. | P4 | Pending |
| SW-28 | Run GitHub Actions on pushes and pull requests from locked installs through secret scanning, lint, type checks, unit tests, build, local migrations, integration, and Playwright. Publish useful verification artifacts. | P4 | Pending |
| SW-29 | Keep optional deployment gated and disabled until approved. If enabled, verify remote isolation, scoped credentials, serialized migrations and deployment, and smoke checks after passing CI. | Optional | Pending |
| SW-30 | Complete the README and submission evidence with runnable setup, actual work time, implemented behavior, limitations, improvements, and real verification. Preserve approved incremental history and sanitized AI evidence. | P4 | Pending |
| SW-31 | Provide a repository link, private GitHub reviewer access if applicable, and the 1–3 minute demo of creation, redirect, updated count, invalid input, 404, and analytics. Verify after approval for external actions. | P4 | Pending |
