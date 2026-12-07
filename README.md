# Shortwave

Shortwave is a planned URL shortener for the Senior Fullstack Engineer AI-Assisted Development Challenge. The application is not yet implemented. This repository currently contains the project foundation and a [development plan](docs/plan.md).

## What Shortwave will do

Create short links, redirect visitors to their destinations, and show link and click totals on a responsive dashboard. Cloudflare D1 will persist links and counters through local Worker restarts.

The single additional feature is seven-day link analytics. Daily totals will help users see how activity changes over the week while storing only an aggregate count for each link and UTC date. Shortwave will store no visitor identifiers or individual analytics events.

## Setup status

The expected development tools are Node.js 24 with npm, Python 3.13 with uv, Git, and Make. The environment inspection verified those prerequisites. Exact project tool and package pins will follow the compatibility spike. There are no dependencies, migrations, Make targets, or servers to set up at this stage.

## Project documentation

- [Product specification](docs/product.md) and [requirements traceability](docs/requirements.md)
- [Architecture and API contract](docs/architecture.md) and [decision records](docs/adr/)
- [Prioritized plan and compatibility checks](docs/plan.md)
- [Engineering guide](docs/engineering.md) and [agent instructions](AGENTS.md)
- [Actual work log and AI evidence](AI_NOTES.md)

## Verification and limitations

Foundation verification covers repository state, documentation consistency, and Git ignore rules. Application behavior, package compatibility, local startup, and deployment remain unverified.

Public URL shorteners can be abused for phishing, spam, or malicious redirects. Local submission is the priority. Consider rate limiting and abuse detection or moderation before general public operation. See the [engineering guide](docs/engineering.md) for the planned safeguards and deployment boundaries.
