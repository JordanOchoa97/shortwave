# Shortwave

Shortwave is a URL shortener project for the Senior Fullstack Engineer AI-Assisted Development Challenge. The current implementation is a [verified compatibility probe](docs/compatibility.md) for the frontend, Worker, and D1. Link creation, the product dashboard, and analytics are planned.

## What Shortwave will do

Create short links, redirect visitors to their destinations, and show link and click totals on a responsive dashboard. Cloudflare D1 will persist links and counters through local Worker restarts.

The single additional feature is seven-day link analytics. Daily totals will help users see how activity changes over the week while storing only an aggregate count for each link and UTC date. Shortwave will store no visitor identifiers or individual analytics events.

## Run the compatibility probe

Use Node.js 24 with npm, Python 3.13 with uv, Git, and Make. Install the locked project dependencies, then run the verifier.

```sh
make setup
make compatibility
```

The verifier builds React, applies a migration to fresh local D1 state, starts the local services, runs the checks, and stops the services.

For interactive development, run `make migrate`, then run `make dev-worker` and `make dev-frontend` in separate terminals. Open `http://127.0.0.1:5173/`. For the production-like mode, stop the development services, run `make start`, and open `http://127.0.0.1:8787/`. Both Worker commands build the assets and share the same D1 state by default. `WORKER_PORT`, `VITE_PORT`, `STATE_DIR`, and `PUBLIC_ORIGIN` are Make overrides. Use matching values across the relevant commands.

## Project documentation

- [Product specification](docs/product.md) and [requirements traceability](docs/requirements.md)
- [Architecture and API contract](docs/architecture.md) and [decision records](docs/adr/)
- [Prioritized plan and compatibility checks](docs/plan.md)
- [Engineering guide](docs/engineering.md) and [agent instructions](AGENTS.md)
- [Actual work log and AI evidence](AI_NOTES.md)

## Verification and limitations

The local probe verified strict TypeScript and React builds, Python Worker startup, D1 migrations and restart persistence, atomic counters, transactional rollback, Vite HMR and proxy routing, and compiled assets. Linux CI, browser end-to-end checks, and the product implementation remain pending. See the [commands and observed results](docs/compatibility.md).

Public URL shorteners can be abused for phishing, spam, or malicious redirects. Local submission is the priority. Consider rate limiting and abuse detection or moderation before general public operation. See the [engineering guide](docs/engineering.md) for the planned safeguards and deployment boundaries.
