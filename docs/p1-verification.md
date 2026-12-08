# P1 backend verification

P1 passed local verification on macOS arm64 and completed its hosted Linux acceptance gate before merge. [Issue #3](https://github.com/JordanOchoa97/shortwave/issues/3) · [P1 pull request](https://github.com/JordanOchoa97/shortwave/pull/4)

## Hosted evidence provided by the owner

The owner reported successful push, pull request, and post-merge main runs. ChatGPT independently inspected the PR logs through GitHub. They showed 99 backend tests passing in 0.43 seconds, 100 of 100 concurrent redirects, the count moving from 1 to 101, and restart persistence from 101 to 102. The review also confirmed Vite routing and HMR, sanitized database errors, listener shutdown, and zero Gitleaks findings. [Push CI](https://github.com/JordanOchoa97/shortwave/actions/runs/47958432245) · [PR CI](https://github.com/JordanOchoa97/shortwave/actions/runs/47958862581) · [Main CI](https://github.com/JordanOchoa97/shortwave/actions/runs/47959100506) · [Engineering Review #003](https://github.com/JordanOchoa97/shortwave/pull/4#pullrequestreview-6232381086)

During P2, Codex read Issue #3 and checked the job conclusions using the GitHub connector. The issue was closed and both jobs succeeded on all three runs. The log details above come from the earlier independent review.

## Environment and commands

The local checks used Node.js 24.23.0, Python 3.13.5, uv 0.13.13, Wrangler 4.171.1, pytest 9.2.0, Ruff 0.17.6, mypy 2.4.1, Gitleaks 8.30.1, and actionlint 1.7.12. The Worker compatibility version and both frontend package manifests retain the P0 pins.

```sh
make setup
sh scripts/local-env.sh uv lock --project backend --check
make lint typecheck test-backend build
make integration
make concurrency
make persistence
make integration WORKER_PORT=8877 VITE_PORT=5253
PATH="$PWD/.cache/p1-tools:$PATH" make verify
.cache/p1-tools/actionlint .github/workflows/ci.yml
git diff --check
```

Gitleaks and actionlint were downloaded from their official releases into the ignored workspace cache and verified against the published SHA-256 digests. A fresh setup needs package registry access. This environment required scoped approvals for registry access and loopback listeners.

## Observed results

| Gate | Evidence |
| --- | --- |
| Unit tests | 99 passed. Tests cover URL and JSON validation, origin validation, random code format, deterministic collision recovery and five-attempt exhaustion, unrelated insert errors, and totals. The initial tests failed before the code under test existed. Additional tests exposed permissive JSON constants and origin serialization before those cases were corrected. |
| Static checks and build | Ruff, strict mypy, strict TypeScript, Vite build, and actionlint passed. An offline Node WHATWG URL comparison checked eight accepted inputs and six ambiguous spellings that Shortwave rejects even though a browser can normalize them. |
| Migrations and isolation | The product migration produced an empty links table. In a separate scratch check, the archived P0 migration and product migration applied under the same persistence root to their distinct D1 identities. The archived fixture remained intact and the product database contained only its product schema and zero links. |
| HTTP API | Creation returned 201 with the actual stored fields. Listing returned 200 with stable ordering and accurate totals. Duplicate destinations had distinct codes. Invalid JSON and URLs returned 400, fixed-length and streamed oversized bodies returned 413, and unsupported methods returned 405 with `Allow`. An unmigrated D1 state produced sanitized 503 responses without a redirect. |
| Redirects and routing | Known links returned 302 with the stored destination and `Cache-Control: no-store`. HEAD changed no counts. Unknown and malformed code paths returned HTML 404 in both modes, including encoded paths and browser-style requests with query strings. Unknown API endpoints and retired fixture endpoints returned JSON 404. Compiled assets loaded, the Vite HMR handshake returned 101, and forwarding headers did not influence public short URLs. |
| Concurrency | 100 GETs with at most 10 concurrent clients all returned 302 with the expected `Location`. The full suite incremented the link from 1 to 101 and the focused target from 0 to 100. The unrelated link and the dashboard total were checked. |
| Persistence | After the previous listener closed, a fresh Worker opened the same D1 state and returned the same short code, original URL, timestamp, and count. The full suite continued from 101 to 102 and the focused target from 1 to 2. Test listeners stopped after the runs. |
| Secret scan | Gitleaks found no leaks after scoping one historical false positive to the exact P0 fingerprint for the public RFC WebSocket sample. The current HMR test generates its nonce at runtime. The scanner checks available Git history and every tracked or unignored candidate file. [RFC 6455](https://www.rfc-editor.org/rfc/rfc6455#section-1.2) |

The concurrency check establishes counter correctness for the tested scenario. Production abuse prevention, pagination, the dashboard, analytics, and browser verification were outside P1.
