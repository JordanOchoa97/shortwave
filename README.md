# Shortwave

Shortwave is a URL shortener built for the Senior Fullstack Engineer AI-Assisted Development Challenge. Create, copy, and open short links from a responsive dashboard. The Python Worker serves redirects and persists links and click counts in Cloudflare D1.

Seven-day link analytics are planned for P3.

## Run locally

Use Node.js 24 with npm, Python 3.13 with uv, Git, and Make. Install the locked dependencies, apply the local migration, and start the Worker.

```sh
make setup
make migrate
make start
```

Open `http://127.0.0.1:8787/` for the dashboard. To try the API locally, run:

```sh
curl --fail-with-body -H 'Content-Type: application/json' \
  -d '{"url":"https://example.com"}' http://127.0.0.1:8787/api/links
curl --fail-with-body http://127.0.0.1:8787/api/links
```

For frontend HMR, stop `make start` and run `make dev-worker` and `make dev-frontend` in separate terminals. Open `http://127.0.0.1:5173/`. Both Worker modes share the product D1 state at `.wrangler/shortwave` by default. The historical P0 migration and database are separate. `WORKER_PORT`, `VITE_PORT`, `STATE_DIR`, and `PUBLIC_ORIGIN` are Make overrides. Use matching ports and state paths across the relevant commands.

## Verify

```sh
make install-browsers
make verify
```

The full verification requires the official Gitleaks CLI on `PATH` and Playwright Chromium. Browser files live in `.cache/ms-playwright`. Linux systems may also require Playwright's OS dependencies. `make test-frontend`, `make integration`, and `make e2e` run independently. `make concurrency` and `make persistence` isolate the corresponding backend scenarios. Browser outputs live in `.local/playwright`. [Gitleaks releases](https://github.com/gitleaks/gitleaks/releases) · [Playwright browser dependencies](https://playwright.dev/docs/browsers#install-system-dependencies)

## Project documentation

- [Product specification](docs/product.md) and [requirements traceability](docs/requirements.md)
- [Architecture and API contract](docs/architecture.md) and [decision records](docs/adr/)
- [Prioritized plan](docs/plan.md), [P2 verification](docs/p2-verification.md), and [P1 verification](docs/p1-verification.md)
- [Engineering guide](docs/engineering.md) and [agent instructions](AGENTS.md)
- [Actual work log and AI evidence](AI_NOTES.md)

## Verification and limitations

See [P2 verification](docs/p2-verification.md) for the local dashboard, accessibility, and regression results. Hosted CI for this change remains pending.

Public URL shorteners can be abused for phishing, spam, or malicious redirects. Local submission is the priority. Consider rate limiting and abuse detection or moderation before general public operation. See the [engineering guide](docs/engineering.md) for the planned safeguards and deployment boundaries.
