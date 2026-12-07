# ADR 0002 — D1 with atomic click counters

**Status** — Proposed. Verify the D1 binding and transactional write behavior before relying on them.

## Context and decision

The challenge requires durable links, exact GET counts under concurrency, and privacy-friendly daily analytics. Use Cloudflare D1 and versioned migrations. Enforce code uniqueness in D1 and increment the lifetime count with a single SQL update. Add a daily counter table only after the core feature passes verification.

## Rationale and trade-offs

D1 provides relational constraints and SQL updates within the Worker environment. A database-level increment avoids lost updates when redirects arrive concurrently. When adding analytics, test a D1 batch that updates the lifetime count and conditionally upserts the daily row. D1 documents transactional batch behavior. Verify Python argument conversion, returned destination handling, rollback, and the no-match case in the local runtime. [D1 Database API](https://developers.cloudflare.com/d1/worker-api/d1-database/)

Aggregates reduce retained data and keep queries simple. They cannot identify visitors or reconstruct earlier daily activity. A redirect write adds latency and depends on D1 availability. On write failure, return a sanitized service error rather than report a tracked redirect. Verify behavior with the real binding.

## Alternatives considered

| Alternative | Fit for Shortwave |
| --- | --- |
| Cloudflare KV | Good for read-heavy, eventually consistent lookups. Exact concurrent read-modify-write counters would require an additional coordination mechanism. |
| PostgreSQL | Provides strong SQL capabilities and broader operational options. D1 satisfies the required persistence and consistency without a separate database service. |
| Redis | Can support fast caching and atomic counters. D1 already covers the stored data and counter updates, and a separate cache would add synchronization and operations work. |
