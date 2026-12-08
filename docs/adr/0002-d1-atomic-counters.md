# ADR 0002 — D1 with atomic click counters

**Status** — Accepted after [P0 verification](../compatibility.md) and adopted by the product in [P3](../p3-verification.md).

## Context and decision

The challenge requires durable links, exact GET counts under concurrency, and privacy-friendly daily analytics. Cloudflare D1 enforces code uniqueness, stores daily aggregates, and atomically updates the daily and lifetime counts with one batch per redirect. The daily upsert requires a matching link.

The product starts with `backend/migrations/product/0001_links.sql`, a separate local D1 identity, and default state at `.wrangler/shortwave`. Migration `0002_daily_clicks.sql` adds a foreign-keyed aggregate table without changing existing links. The old P0 probe stays at `backend/migrations/0001_compatibility_probe.sql` with its original database identity.

## Rationale and trade-offs

D1 provides relational constraints and serializes the batched SQL changes. Native batch rollback keeps totals in sync when a statement fails. P3 verified the product with concurrent writes and reads and a temporary trigger that aborts daily writes. The primary key `(short_code, date)` covers the per-link range and listing's per-link day lookup. A date-first index would add write and storage cost. It would be relevant to a date-only aggregate query if the dashboard later stops listing every link. [D1 batch API](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)

Aggregates reduce retained data and keep queries simple. They cannot identify visitors or reconstruct earlier daily activity. The second write adds work to each redirect and depends on D1 availability. On failure the Worker sends a sanitized service error. It does not retry ambiguous outcomes, since a lost response may follow a committed batch.

## Alternatives considered

| Alternative | Fit for Shortwave |
| --- | --- |
| Cloudflare KV | Good for read-heavy, eventually consistent lookups. Exact concurrent read-modify-write counters would require an additional coordination mechanism. |
| PostgreSQL | Provides strong SQL capabilities and broader operational options. D1 satisfies the required persistence and consistency without a separate database service. |
| Redis | Can support fast caching and atomic counters. D1 already covers the stored data and counter updates, and a separate cache would add synchronization and operations work. |
