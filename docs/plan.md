# Development plan

## Current state

The foundation merged in PR #1 at `3f01411`, P0 in PR #2 at `48fca20`, P1 in PR #4 at `402df728`, P2 in PR #5 at `875bd27`, P3 in PR #6 at `8896ba55`, and P4 in PR #7 at `b1f03eca`. The product is feature-complete and the P4 post-merge workflow succeeded. [P4 hosted evidence](p4-verification.md#hosted-verification) · [Requirements matrix](requirements.md)

## P0 — Prove the local runtime and routing

The P0 scope targets 20–30 minutes of active work. Use a small project-local probe. Record any significant blocker and stop before full implementation if a scoped retry cannot resolve it. Keep the proven tooling and retire fixture-specific endpoints and schema as part of the core implementation.

Acceptance criteria

1. Run a native Python Worker on the available Node.js 24 and Python 3.13 host. Record the exact Python Worker runtime, compatibility date and flags, Pywrangler, Wrangler, and uv versions, plus how the tools are resolved. Verify supported CLI options and workspace-contained caches before installing project dependencies.
2. Apply a versioned migration using the local Wrangler D1 CLI, then read and update a bound row from Python. Record the exact commands, config path, binding, and persistent state path. Restart the Worker and read the updated value from the same database. Confirm the compiled-asset mode uses that state as well.
3. From Python, exercise a parameterized atomic update, its result, and a small D1 batch. Verify an induced batch failure rolls back the first write and a missing key writes neither counter. Use this to validate the future analytics mechanism without building analytics.
4. Use fixture paths to confirm that the Worker serves HTML and a compiled asset, an API route returns JSON, a known code returns 302 and the expected headers, and an unknown code returns HTML with status 404. Test navigation requests with an HTML accept header. Confirm Vite HMR remains available and the same API and redirect checks pass through its proxy.
5. Verify short URLs use the browser-visible development origin through the proxy and the Worker origin when directly served, with a configurable origin and port override. Record actual results, unresolved behavior, and the compatible versions before scaffolding the application.

### Upstream references and spike questions

| Area | Documented starting point | Original spike question |
| --- | --- | --- |
| Python Worker and toolchain | Cloudflare documents Pywrangler with uv, Node, and the Python compatibility flag. [Python Workers](https://developers.cloudflare.com/workers/languages/python/) | Host Python versus the runtime's Python version, Apple Silicon and CI support, package version compatibility, Wrangler invocation, and pass-through options. |
| Local D1 | Wrangler documents explicit local migrations and custom persistence paths. [Local data](https://developers.cloudflare.com/workers/local-development/local-data/) · [D1 CLI](https://developers.cloudflare.com/d1/wrangler-commands/) | Configuration and database identifiers acceptable without account access. Verify that Pywrangler and the migration CLI share the exact config and state across modes and restarts. |
| D1 from Python | The Python FFI exposes D1, and D1 documents transaction behavior for batches. [Python FFI](https://developers.cloudflare.com/workers/languages/python/ffi/) · [D1 Database API](https://developers.cloudflare.com/d1/worker-api/d1-database/) | Prepared statements and result conversion, conditional upsert, rollback, and `RETURNING` results with the selected runtime. |
| Static assets | Cloudflare documents a static assets binding and Worker-first routing. [Static Assets configuration](https://developers.cloudflare.com/workers/static-assets/binding/) | Python access to the binding, asset paths relative to Worker configuration, and real HTML 404s for short-code navigations. |
| Vite | Vite documents dev proxy rules with regular-expression keys. [Vite server options](https://vite.dev/config/server-options.html#server-proxy) | Match API and code paths, including query strings, without matching assets or HMR. Check status and `Location` passthrough, HTML fallback, and origin after proxying. |
| Agents | Official guides describe project instructions. Superpowers documents separate Claude Code, Codex app, and Codex CLI paths. [Codex project instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md) · [Claude Code project memory](https://code.claude.com/docs/en/memory) · [Superpowers upstream](https://github.com/obra/superpowers#getting-started) | Confirm the supported entry point and how instructions load in the actual clients, if available. Confirm plugin scope, permissions, and any user-level changes before proposing installation. Agent plugins are independent of the runtime spike. |

Additional tooling checks include npm and uv lock generation and install modes, repo-local cache support for the chosen tools, and compatible packages for strict TypeScript, Tailwind, shadcn/ui, tests, and browser binaries. Check each tool's upstream requirements before pinning it. [uv environment settings](https://docs.astral.sh/uv/reference/environment/) · [Playwright browsers](https://playwright.dev/docs/browsers)

## P1 — Ship the core Worker and persistence

Implement migrations, validation, creation, listing, GET and HEAD redirects, and the unknown-code response. Add pure-Python unit tests for validation and bounded collision handling. Acceptance is a passing Worker/D1 integration suite that proves exact counts, separate codes for duplicate destinations, a genuine 404, and persistence across restart. Verify concurrent GETs and zero increments from HEAD.

### Mandatory review findings

The owner confirmed that the P1 Linux workflow and secret scan passed and [Issue #3](https://github.com/JordanOchoa97/shortwave/issues/3) is closed.

| Finding | Acceptance | Evidence status |
| --- | --- | --- |
| S-005 — Short-link navigation | Known codes redirect and missing, malformed, or encoded paths return real 404s through Vite and the Worker. Root, assets, API, and HMR remain available. | Locally verified with navigation headers, multiple code lengths, encoded paths, and query strings. |
| S-006 — Public origin | Validate configured origins, reject ambiguous forms, honor trusted overrides, and ignore forwarding headers. | Locally verified by origin unit tests and direct and proxied API checks. |
| S-007 — Compatibility retirement | Remove probe endpoints and seeded fixtures from the product runtime, preserve the legacy migration, serve the shell, and use product integration tests. | Locally verified with distinct database identities and retired endpoint checks. |
| S-008 — Initial CI | Run locked setup, lint, type checks, unit tests, build, real integration with concurrency and persistence, and Gitleaks on pushes and pull requests without deployment or Cloudflare credentials. | The owner confirmed Linux CI and secret scanning passed. [Hosted evidence](p1-verification.md#hosted-evidence-provided-by-the-owner) |

## P2 — Ship and verify the mandatory UI

Implement the dashboard, form, list, copy and open actions, feedback states, and server-state behavior. Acceptance is a responsive, keyboard-usable UI with no fake metrics and useful errors. Verify creation through return-to-dashboard counts in a real browser, including invalid input and the unknown-code page. Prove the dev proxy and production-like mode with the application. Close mandatory product requirements before starting P3.

| Finding | Acceptance and evidence |
| --- | --- |
| S-009 — Browser write protection | Check JSON media types and parameters, trusted and untrusted Origin headers, opaque origins, CLI requests, and unchanged storage after rejected writes. The P2 backend suite and browser suite cover both local modes. |
| S-010 — Branded 404 | Keep the HTML status 404, `no-store`, empty HEAD body, accessible return link, and both local routes. The backend suite checks HTTP behavior and the browser suite checks the page, keyboard action, and styling. |

Independent review and the hosted P2 workflow completed before merge. [Engineering Review #003](https://github.com/JordanOchoa97/shortwave/pull/4#pullrequestreview-6232381086) · [P2 evidence](p2-verification.md#hosted-evidence)

Engineering Review #004 identified S-011, focus refresh consistency, as a P2 merge gate. The regression holds a pre-redirect listing open, returns to the dashboard, then delivers the older response. The fixed implementation issues one new listing request, keeps cached data visible, and renders the newer persisted count. S-011 passed locally and in the corrected hosted workflow. [S-011 evidence](p2-verification.md#engineering-review-004-follow-up) · [Corrected PR CI](https://github.com/JordanOchoa97/shortwave/actions/runs/47966211895)

## P3 — Add privacy-friendly analytics

Add the daily table, transactional dual writes, analytics API, and drawer or dialog. Acceptance is matching lifetime and daily deltas under concurrent requests, rollback safety, correct UTC day boundaries and zero-filled seven-day data, and an accessible chart with a readable data representation. Existing lifetime counts survive the migration. The README explains the feature and when daily aggregation starts.

### Review follow-ups scheduled for P3

| Review | Finding | Follow-up |
| --- | --- | --- |
| Engineering Review #004 | S-012 | Clipboard rejection reveals a keyboard-focusable field that selects the entire URL. |
| Engineering Review #004 | S-013 | Creation timestamps and daily labels use explicit UTC. Tests exercise offsets on both sides of midnight. |
| Design Review #001 | D-001 | Short URLs use 14px type with a lighter weight and retain the whole URL. |
| Design Review #001 | D-002 | Copy confirmation sits outside the row flow. Playwright compares action geometry before and after copying. |
| Design Review #001 | D-003 | The focused invalid field uses a single error color with a visible outline. |
| Design Review #001 | D-004 | Three balanced cards reflow to narrow screens with consistent metric alignment. |

P3 completed hosted push, PR, and post-merge checks. [P3 verification](p3-verification.md#hosted-evidence) · [Engineering Review #005](https://github.com/JordanOchoa97/shortwave/pull/6#pullrequestreview-6233396570) · [Design Review #002](https://github.com/JordanOchoa97/shortwave/pull/6#pullrequestreview-6233398800)

## P4 — Harden verification and prepare submission

P4 verified the product from a clean source checkout, reran native Worker/D1 and browser checks, and audited the build and CI configuration. The owner merged reviewed candidate `6167ee3e7fc5502d6e46bd61450d9acb0e212215` through PR #7, preserving incremental history. [PR #7](https://github.com/JordanOchoa97/shortwave/pull/7)

| Finding | Correction and evidence |
| --- | --- |
| S-014 | Resolved. The UTC date-window regression and hosted integration passed with exact daily and lifetime counts. |
| S-015 | Resolved. Unit and Chromium cases passed with a failed chart, preserving totals, the readable table, and dialog controls. |
| D-005 | Resolved. Copy feedback stays within its own row. Design review and the Playwright geometry assertions confirmed stable placement. |
| D-006 | Resolved. A wider fallback panel supports keyboard selection of the full URL. Design review and the long-origin browser scenario confirmed the correction. |

The P4 push, pull request, and post-merge workflows passed. The owner confirmed the working-time estimate and approved the curated AI evidence for the private repository. The demo, reviewer access, and submission remain pending. Public deployment remains inactive. [P4 verification](p4-verification.md#hosted-verification) · [Engineering Review #006](https://github.com/JordanOchoa97/shortwave/pull/7#pullrequestreview-6233760657) · [Design Review #003](https://github.com/JordanOchoa97/shortwave/pull/7#pullrequestreview-6233762329) · [Owner checklist](submission.md)

## Risks to track

- Pywrangler, Wrangler, and `workerd` can have different version or flag constraints. A config mismatch can silently use another local D1 store. Verify by reading the same durable row after restart and across modes.
- Asset or SPA fallback can change a missing code from 404 to 200. A rewritten proxy host can produce broken short URLs. Test both with browser-like navigation and non-default configuration.
- Python FFI conversion and D1 write semantics can affect redirect correctness or counter consistency. Prove real writes and rollback before relying on them.
- Sandbox and workspace constraints may affect tool caches, listening ports, or browser launches. Keep checks local, disclose anything blocked, and avoid depending on optional plugins or deployment to finish.
