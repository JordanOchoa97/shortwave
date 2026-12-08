# Shortwave

Shortwave turns HTTP and HTTPS URLs into short links, tracks redirects, and shows seven days of privacy-friendly click analytics. It runs locally with a single Cloudflare Worker and a persistent D1 database.

## Working time

The recorded milestones are from **December 7, 2026 (Mexico City time)**.

- **Recorded start** — The repository was initialized at **16:57:06**. Earlier preparation and planning were not precisely timed.
- **Last measured documentation milestone** — Evidence integration completed at **21:54:27**.
- **Approximate total active project effort** — The owner confirmed an estimate of **five hours**, including architecture planning, implementation, AI-assisted development, independent reviews, verification, and documentation.
- **Measured Codex-assisted activity** — **2 h 33 min 12 sec** through evidence integration.
- **Breaks** — No substantial breaks were observed during measured sessions. Intervals between sessions were not fully tracked.

The exact overall project start and end times were not recorded. [Work log](AI_NOTES.md#work-log)

## Quick start

Use Node.js 24 with npm, Python 3.13 with uv, Git, and Make. The release check used Node.js 24.23.0, npm 11.21.3, Python 3.13.5, uv 0.13.13, Git 2.54.0, and Make 3.81 on Apple Silicon. From the repository root, run:

```sh
make setup
make migrate
make start
```

Open `http://127.0.0.1:8787/`. The Worker serves the compiled dashboard, API, and redirects together. Local startup uses the locked dependencies and works without a Cloudflare account or remote credentials. Local execution satisfies the challenge scope. Public deployment remains inactive.

For frontend development, stop `make start` and run `make dev-worker` and `make dev-frontend` in separate terminals, then open `http://127.0.0.1:5173/`. Vite proxies API and short-link requests. Both modes use `.wrangler/shortwave` by default and preserve data across restarts. `WORKER_PORT`, `VITE_PORT`, `STATE_DIR`, and `PUBLIC_ORIGIN` are configurable. Use the same `STATE_DIR` when migrating and starting the Worker.

## What it does

- Create, list, copy, and open short links. The dashboard includes manual keyboard copying when clipboard access fails.
- Record one click for each successful GET redirect. HEAD leaves counts unchanged. Unknown links return a genuine HTTP 404.
- Show lifetime clicks, clicks today, and seven UTC calendar days per link. The chart includes a readable table and zero-count days. The daily average uses all seven days.

Analytics helps people who share links, such as documentation maintainers or campaign owners, see whether a recent announcement drew traffic and which days a link was used. Daily aggregation was chosen to answer those questions with one counter per link and date, without collecting visitor identifiers. Counts include repeat redirects and cannot establish unique visitors or confirm destination page loads. Daily aggregation starts with the analytics-enabled Worker. Earlier lifetime counts are preserved, and their daily breakdown is unavailable. The dashboard displays creation dates and activity in UTC.

## Architecture

React, TypeScript, Vite, Tailwind CSS, shadcn/ui-style primitives, Lucide, TanStack Query, and Recharts power the interface. A Python Cloudflare Worker uses Wrangler, Pywrangler, uv, and a D1 binding for the API and persistence. One repository and one Worker keep routing, migrations, and the frontend deployable together. D1 provides unique code constraints, atomic SQL increments, transactional lifetime and daily writes, durable state, and bounded aggregate reads. KV's eventual consistency would have required separate coordination for these guarantees. [Architecture and API](docs/architecture.md) · [Decision records](docs/adr/) · [Workers KV consistency](https://developers.cloudflare.com/kv/concepts/how-kv-works/#consistency)

## Verify

Browser tests use Playwright Chromium. Install the official Gitleaks CLI on `PATH` for the full gate. Linux Chromium may also require the system libraries in the Playwright guide. These tools are verification prerequisites.

```sh
make install-browsers
make verify
make concurrency
make persistence
```

The clean candidate passed locally, and P4's post-merge Linux run passed **179 automated tests** across pytest, Vitest, and Playwright. The hosted run verified native D1 rollback, 100 concurrent redirects, restart persistence, and Vite routing. Gitleaks found zero leaks. [Post-merge CI](https://github.com/JordanOchoa97/shortwave/actions/runs/47978295335) · [Release report](docs/p4-verification.md) · [Browser prerequisites](https://playwright.dev/docs/browsers#install-system-dependencies) · [Gitleaks releases](https://github.com/gitleaks/gitleaks/releases)

## Delivery and limitations

Browser verification covers Chromium and automated accessibility checks. A public link shortener can be abused for phishing or spam. Rate limiting, ownership controls, moderation, and broader browser and assistive-technology testing are future improvements. [Submission overview](SUBMISSION.md) · [AI notes](AI_NOTES.md) · [Curated AI evidence (PDF)](docs/ai-evidence/Jordan_Ochoa_Shortwave_Submission_and_AI_Evidence.pdf) · [Requirements](docs/requirements.md) · [Demo plan](docs/demo.md)
