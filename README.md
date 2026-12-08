# Shortwave

Shortwave is a URL shortener project for the Senior Fullstack Engineer AI-Assisted Development Challenge. The Python Worker creates and lists links, serves redirects, and persists click counts in Cloudflare D1. The React shell is available locally. The dashboard and analytics UI are planned.

## What Shortwave will do

The dashboard will show the links and totals from the existing REST API.

The single additional feature is seven-day link analytics. Daily totals will help users see how activity changes over the week while storing only an aggregate count for each link and UTC date. Shortwave will store no visitor identifiers or individual analytics events.

## Run locally

Use Node.js 24 with npm, Python 3.13 with uv, Git, and Make. Install the locked dependencies, apply the local migration, and start the Worker.

```sh
make setup
make migrate
make start
```

Open `http://127.0.0.1:8787/` for the application shell. To try the API locally, run:

```sh
curl --fail-with-body -H 'Content-Type: application/json' \
  -d '{"url":"https://example.com"}' http://127.0.0.1:8787/api/links
curl --fail-with-body http://127.0.0.1:8787/api/links
```

For frontend HMR, stop `make start` and run `make dev-worker` and `make dev-frontend` in separate terminals. Open `http://127.0.0.1:5173/`. Both Worker modes share the product D1 state at `.wrangler/shortwave` by default. The historical P0 migration and database are separate. `WORKER_PORT`, `VITE_PORT`, `STATE_DIR`, and `PUBLIC_ORIGIN` are Make overrides. Use matching ports and state paths across the relevant commands.

## Verify

```sh
make lint typecheck test-backend build
make integration
make security
```

`make integration` starts the real Worker, Vite, and fresh D1 state, and covers concurrency and restart persistence in the same run. `make concurrency` and `make persistence` run those scenarios separately. `make verify` runs the full local gate. The security gate requires the official Gitleaks CLI on `PATH` (CI pins 8.30.1). [Gitleaks releases](https://github.com/gitleaks/gitleaks/releases)

## Project documentation

- [Product specification](docs/product.md) and [requirements traceability](docs/requirements.md)
- [Architecture and API contract](docs/architecture.md) and [decision records](docs/adr/)
- [Prioritized plan](docs/plan.md), [P1 verification](docs/p1-verification.md), and [historical P0 compatibility](docs/compatibility.md)
- [Engineering guide](docs/engineering.md) and [agent instructions](AGENTS.md)
- [Actual work log and AI evidence](AI_NOTES.md)

## Verification and limitations

The core API, both routing modes, exact concurrent increments, and D1 restart persistence were verified locally. The Linux GitHub Actions run, final dashboard, and browser end-to-end checks remain pending. See the [commands and observed results](docs/p1-verification.md).

Public URL shorteners can be abused for phishing, spam, or malicious redirects. Local submission is the priority. Consider rate limiting and abuse detection or moderation before general public operation. See the [engineering guide](docs/engineering.md) for the planned safeguards and deployment boundaries.
