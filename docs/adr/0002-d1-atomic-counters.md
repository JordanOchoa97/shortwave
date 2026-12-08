# ADR 0002 — D1 with atomic click counters

**Status** — Accepted after [P0 verification](../compatibility.md) of the Python binding, concurrent increments, transactional batches, and rollback.

## Context and decision

The challenge requires durable links, exact GET counts under concurrency, and privacy-friendly daily analytics. Use Cloudflare D1 and versioned migrations. Enforce code uniqueness in D1 and increment the lifetime count with a single SQL update. Add a daily counter table only after the core feature passes verification.

The product starts with `backend/migrations/product/0001_links.sql`, a separate local D1 identity, and default state at `.wrangler/shortwave`. The old migration stays at `backend/migrations/0001_compatibility_probe.sql`. Existing P0 databases remain available for historical verification. Even when both identities share a persistence root, the product uses its own database, begins empty, and leaves the fixture and its counters in the archived identity.

## Rationale and trade-offs

D1 provides relational constraints and SQL updates within the Worker environment. A database-level increment avoids lost updates when redirects arrive concurrently. P0 verified a D1 batch that updated the lifetime count and conditionally upserted a related row. It also verified Python argument and result conversion, rollback, and the no-match case. Reapply the checks against the product schema when adding analytics. [D1 Database API](https://developers.cloudflare.com/d1/worker-api/d1-database/)

Aggregates reduce retained data and keep queries simple. They cannot identify visitors or reconstruct earlier daily activity. A redirect write adds latency and depends on D1 availability. On write failure, return a sanitized service error rather than report a tracked redirect. Verify behavior with the real binding.

## Alternatives considered

| Alternative | Fit for Shortwave |
| --- | --- |
| Cloudflare KV | Good for read-heavy, eventually consistent lookups. Exact concurrent read-modify-write counters would require an additional coordination mechanism. |
| PostgreSQL | Provides strong SQL capabilities and broader operational options. D1 satisfies the required persistence and consistency without a separate database service. |
| Redis | Can support fast caching and atomic counters. D1 already covers the stored data and counter updates, and a separate cache would add synchronization and operations work. |
