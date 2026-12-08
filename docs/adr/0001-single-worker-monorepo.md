# ADR 0001 — One repository and one Worker

**Status** — Accepted for the local architecture after [P0 verification](../compatibility.md). The product builds on the verified routing.

## Context and decision

Shortwave needs one dashboard, a small REST API, and predictable redirect behavior in local development. Keep the frontend and backend in one Git repository with separate package boundaries. Ship one Python Worker with the Vite build served through Static Assets. Use Vite's proxy for fast local UI iteration. Keep browser API calls same-origin in both modes.

## Rationale and trade-offs

One deployable unit keeps routing, migrations, and UI changes reviewable together. Native Worker APIs keep the backend small. The Python-to-Worker bridge and asset routing introduce integration work, so verify them on the actual runtime first. Splitting Vite and the Worker during development improves HMR and requires explicit proxy and origin checks. Use the single-origin production-like mode for final acceptance.

## Alternatives considered

| Alternative | Fit for Shortwave |
| --- | --- |
| Docker and Docker Compose | Useful when reproducing an external service stack. Cloudflare's local runtime already supplies Workers and D1 emulation. Containers would add setup and maintenance. |
| Kubernetes | Useful for orchestrating container workloads. A single Worker has no such requirement. |
| Microservices | Independent deployment and scaling can help larger systems. The small API and shared data model would gain distributed failure modes and coordination work. |
| Multiple repositories | Appropriate for independently managed products. Here, feature changes span UI and API and benefit from shared history and verification. |
| Redux | Useful for extensive shared client state. TanStack Query handles server state, and component state covers local UI interactions. |
| GraphQL | Helps when clients need flexible queries across a broader graph. Fixed REST resources cover this API with fewer moving parts. |
| FastAPI | Useful when framework routing, schemas, and middleware pay off. The native Python Worker APIs cover the small routing surface with fewer runtime dependencies. |
| Next.js | Useful when SSR or SEO matters. Vite can build the dashboard as static assets for this scope. |
| WebSockets | Useful for continuous server push. Invalidation and refetch on return cover dashboard freshness. |
| Terraform | Helps manage larger, repeatable infrastructure estates. Local execution and one optional Worker with one database fit the official CLI and versioned configuration. |
| Authentication and authorization | Valuable for private link ownership and administrative tools. The challenge leaves these capabilities outside scope. Any public deployment needs a separate review of that limitation. |
| Runtime AI integrations | The challenge prohibits them, and the product has no need for inference or model calls. AI tools support development only. |
