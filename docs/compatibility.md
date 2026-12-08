# P0 Cloudflare compatibility report

**Verdict — PASS on macOS arm64.** The compatibility fixture ran on Cloudflare's local Python Worker and D1 runtime. The product dashboard, link creation, and analytics remain planned.

This historical report records the commands and results at the P0 merge. Use the [current README](../README.md) and [P1 verification report](p1-verification.md) for the product commands.

## Versions observed

| Layer | Installed and exercised |
| --- | --- |
| Host | Node.js 24.23.0, npm 11.21.3, CPython 3.13.5, uv 0.13.13 |
| Worker | Pywrangler from `workers-py` 1.17.9, `workers-runtime-sdk` 1.9.7, Wrangler 4.171.1, workerd 1.20261203.1 |
| Runtime Python | CPython 3.13.2 in the actual Worker, compatibility date `2026-09-07`, flag `python_workers` |
| Frontend | React and React DOM 19.3.1, Vite 8.4.1, React Vite plugin 6.3.1, strict TypeScript 7.0.2 |
| Frontend types | `@types/node` 24.19.4, `@types/react` 19.3.3, `@types/react-dom` 19.3.0 |

Cloudflare documents that selecting a compatibility date on or after September 8, 2026 enables Python 3.14. The pinned date retains Python 3.13. Pywrangler 1.17.9 uses the local npm Wrangler through npx and requires at least Wrangler 4.127.1. The installed SDK accepted a native Python list of bound statements for D1 `batch()` and exposed the returned rows directly. [Python Workers](https://developers.cloudflare.com/workers/languages/python/) · [Compatibility flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/#python-314-for-python-workers) · [Python FFI](https://developers.cloudflare.com/workers/languages/python/ffi/) · [D1 API](https://developers.cloudflare.com/d1/worker-api/d1-database/)

## Commands run

The initial dependency resolution and first build used these commands from the repository root.

```sh
sh scripts/local-env.sh npm install --save-dev --save-exact @types/node@24 --no-audit --no-fund
sh scripts/local-env.sh uv lock --project backend --python 3.13
sh scripts/local-env.sh uv sync --locked --project backend --python 3.13
(cd backend && sh ../scripts/local-env.sh env UV_PYTHON_DOWNLOADS=automatic uv run --locked pywrangler sync)
sh scripts/local-env.sh npm run build --workspace @shortwave/frontend
make migrate STATE_DIR=.local/p0-smoke/state
make setup
make compatibility
make build
```

`make setup` succeeded using the npm, uv, and Pywrangler locks. The initial passing compatibility run with HMR and shutdown checks launched these commands automatically. Its temporary directory and override ports are specific to that run.

```sh
make migrate STATE_DIR=.local/compatibility-73rcl5qa/state
make dev-worker STATE_DIR=.local/compatibility-73rcl5qa/state WORKER_PORT=8787 VITE_PORT=5173
make dev-frontend VITE_PORT=5173 WORKER_PORT=8787
make start STATE_DIR=.local/compatibility-73rcl5qa/state WORKER_PORT=8787
make dev-worker STATE_DIR=.local/compatibility-73rcl5qa/state WORKER_PORT=59295 PUBLIC_ORIGIN=http://127.0.0.1:59296
make dev-frontend VITE_PORT=59296 WORKER_PORT=59295
```

## Observed results

| Check | Result |
| --- | --- |
| Migration and binding | Wrangler applied `0001_compatibility_probe.sql` to local binding `DB` in the test state directory. Python read the migrated row using bound SQL parameters. Initial lifetime count was `0` with no related row. |
| Atomic update and concurrency | The first proxied GET counted once. HEAD returned 302 and changed the count by 0. Twenty-four concurrent GETs returned 302 and moved the lifetime count from `1` to `25`. `UPDATE … RETURNING` supplied the redirect destination and returned the new count to the batch probe. |
| Batch and rollback | Successful batch INSERT and UPSERT returned 200, with final counters `27/2`. A deliberate constraint failure in the second statement returned 409 and left both counts at `27/2`. A batch for the missing code returned no row and created no related counter. |
| Restart and mode switch | The verifier stopped the Worker and started a new Worker process on the same state. It read both counters at `27/2` before sending another redirect. |
| Vite development | Root, application JS and CSS, Vite and React HMR modules, fixture API, and deterministic destination returned 200. The HMR WebSocket returned 101. A short code with a query string returned 302, the local destination in `Location`, and `Cache-Control: no-store`. Unknown code navigation with HTML headers returned an HTML 404. |
| Production-like Worker | The Worker served compiled HTML, JavaScript, and CSS with 200, plus fixture JSON and the destination with 200. Known and unknown code navigation returned 302 and 404 respectively, with the same redirect headers and no SPA fallback. |
| Origins and shutdown | Short URLs used the Vite origin on port 5173 in dev and the direct Worker origin on port 8787 in production-like mode. The explicit origin and both port overrides passed. Spoofed forwarding headers did not influence the URLs. All four loopback listeners stopped. |

The pre-commit rerun passed after tightening process cleanup. The verifier now waits for the previous listener to close before restarting against the same D1 state. Occupied-port and startup failures, a real Worker readiness failure, and SIGTERM during startup all exited as expected. Probe listeners were closed after the runs.

## Decisions and limitations

- Keep one Worker configuration and one resolved D1 state path for migrations and both local modes. Use Worker-first static assets and explicitly serve the root and bundled assets. Keep the root-only frontend and avoid SPA fallback. [Local D1 data](https://developers.cloudflare.com/workers/local-development/local-data/) · [Static Assets](https://developers.cloudflare.com/workers/static-assets/binding/)
- Configure the browser-visible development origin on the Worker. An initial run showed that the proxied request still reached Python with Wrangler's listener origin. The corrected run used `PUBLIC_ORIGIN` for development and the Worker request URL for direct production-like requests. The Vite proxy preserves the routing distinction between app, API, and short codes. [Vite proxy options](https://vite.dev/config/server-options.html#server-proxy)
- Retain the verified `UPDATE … RETURNING` and D1 batch approach for the product. Introduce the product schema and retire the fixture endpoints before considering deployment. The D1 identifier here is a synthetic local fixture ID.
- Setup requires public package downloads on a fresh checkout. The locked reinstall passed from the workspace cache. npm reported deprecation and install-script allowlist warnings for transitive dependencies. The actual Worker and frontend build ran successfully.
- This sandbox denied the local D1 listener with `listen EPERM`. Narrowly scoped loopback execution approval allowed migration and verification. No Cloudflare account or API token was required. Linux CI and browser DOM checks are pending. No blocker remains for beginning the core Worker on this machine.
