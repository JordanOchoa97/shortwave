# Engineering guide

## Security and privacy

- Validate destinations on the server. Accept absolute HTTP and HTTPS URLs up to 2048 ASCII bytes. Reject leading or trailing whitespace and preserve the accepted input verbatim. Accept ordinary ASCII DNS labels, a supported subset of punycode IDN labels, canonical dotted-quad IPv4, and bracketed IPv6. Require raw Unicode and spaces to be encoded where appropriate. Reject malformed escapes, escaped ASCII controls and backslashes, credentials, and browser-ambiguous IPv4 or authority forms. The Worker checks the accepted value with the native WHATWG URL parser. Destination validation uses no network requests. [Workers web standards](https://developers.cloudflare.com/workers/runtime-apis/web-standards/)
- Limit request bodies to 8 KiB, including streamed bodies without a declared length. Require a UTF-8 JSON object with a string `url` field.
- Require `application/json` on link creation, with syntactically valid parameters allowed. Explicit browser `Origin` values must equal the validated public origin, so mismatched and opaque origins receive 403. CLI clients can omit the header. This is a browser defense-in-depth control. Scripts can omit the header and public abuse remains possible.
- Use parameterized SQL, cryptographically secure codes, relational constraints, and bounded collision retries. Apply [the API and origin rules](architecture.md) to prevent header injection, incorrect redirects, and cache bypass of click tracking.
- Return sanitized errors. Avoid logging full destination URLs, request bodies, credentials, or tokens. The user-supplied destinations remain visible on the shared dashboard by design.
- Keep visitor data out of analytics. Aggregate only by link and UTC date. The Worker writes lifetime and daily counts in one D1 batch, and analytics GETs use a single bounded read. Use explicit UTC for displayed timestamps, calendar labels, and the dashboard's midnight refresh. Inspect generated assets, verification artifacts, and demo evidence for sensitive values before sharing.
- Scan the repository with Gitleaks and keep local configuration, dependencies, generated output, and D1 files out of Git. Ignore rules support that workflow and do not protect already tracked content.
- Public link creation and redirects can be abused for phishing, spam, or malicious destinations. Public use requires explicit approval and a documented review of the absence of rate limiting, abuse detection, ownership controls, and moderation.

## Configuration and development

Use Node.js 24 with npm and Python 3.13 with uv as the host baseline. Pin compatible versions and track `package-lock.json` and `uv.lock` after the spike. Keep ordinary product constants and design tokens in code, and ports, trusted origins, and binding configuration in the appropriate environment. Keep browser API paths relative. Version SQL migrations, use Cloudflare bindings for database access, and ensure migrations, development, restart verification, and production-like startup target the intended D1 state. Isolate test and CI state from personal development state and remote D1.

Local execution needs no Cloudflare credentials. Keep tool caches inside the workspace where supported and generated data in ignored paths. Add an example environment file only when real environment settings require one. Use placeholders and never put secrets into the frontend build.

Use the root Make workflow documented in the [README](../README.md). Default product state is `.wrangler/shortwave`. Backend verification uses fresh and P2-upgrade scratch databases and checks listener closure before restarting on the same path. Rollback is induced only in the isolated upgrade database using a temporary trigger, and Wrangler reads the actual daily rows after the Worker stops. Browser verification uses separate Worker and Vite databases, ephemeral ports, isolated Chromium contexts, and a loopback destination for the real redirect. The layout-only stress case supplies controlled API fixtures to exercise long URLs and large counts.

## Testing and verification

| Layer | What to prove |
| --- | --- |
| Python with pytest, Ruff and mypy | URL and request validation, origin policy, code generation, bounded collision retries, and business rules. Strict mypy checks application code and unit tests. |
| React with Vitest, React Testing Library, strict TypeScript, and ESLint | Form and server-feedback states, counts after refetch, clipboard failure, and accessible analytics interactions. Assert observable behavior. |
| Worker and local D1 integration | Assert API statuses, response fields, initial count, validation and protocol errors, duplicate destinations, list and read persistence, redirect `Location` and `Cache-Control`, 404, no HEAD increments, exact concurrent deltas, rollback, and analytics consistency. Run against the actual Cloudflare runtime with migrations applied. |
| Worker restart | Create a link and increment its count, stop the Worker, restart with the same config and state directory, then verify the same link and count. |
| Playwright | Verify real creation, copy and keyboard fallback, redirects, focus refresh, form errors, 404 navigation, and analytics in both local modes. Check native modal focus and background inertness, the seven readable values, desktop and mobile layouts, and axe. Capture failure traces and screenshots. |

Record exact commands, outcomes, and skipped or blocked checks. Require a successful run before claiming verification. Keep test data deterministic, use isolated D1 state, and avoid depending on real third-party destinations. Review keyboard use, focus, labels, contrast, and narrow layouts alongside automated checks.

## CI and optional deployment

GitHub Actions runs on pushes and pull requests. Its Ubuntu job installs locked dependencies once, runs backend and frontend lint, type checks, unit tests, builds the frontend, and verifies local Worker/D1 behavior and Playwright with Chromium. The targets include the upgrade, rollback, analytics and release regressions. Failure artifacts contain test logs, screenshots, traces, and the Playwright report. The independent security job uses the pinned, checksum-verified Gitleaks CLI for Git history and candidate files. Both jobs retain read-only repository permissions. Hosted P3 passed and hosted P4 remains pending. [P3 hosted evidence](p3-verification.md#hosted-evidence) · [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use)

`make security` requires the official Gitleaks CLI on `PATH` and exits with an error when it is unavailable. The repository scopes one historical false positive to the exact fingerprint of the public RFC WebSocket example used in P0. [RFC 6455](https://www.rfc-editor.org/rfc/rfc6455#section-1.2)

Keep deployment disabled until explicitly approved. If enabled, gate it on `main` and successful checks. Use a separately provisioned remote D1 database and scoped GitHub Secrets. Serialize deployments, apply remote migrations explicitly, document migration compatibility and failure handling, and run post-deployment smoke checks.

## AI-assisted development

Use [AGENTS.md](../AGENTS.md) as the shared engineering contract and keep [CLAUDE.md](../CLAUDE.md) as a reference. Optional Copilot guidance should reference these same engineering docs. Codex supports implementation under supervision. ChatGPT can support planning and review. Use Claude Code for independent review if available and authorized. Verify every AI-generated change and conclusion.

Use the documented workflow with or without Superpowers. Assess each agent's supported project and plugin mechanisms before proposing setup. Leave user-level agent configuration alone without explicit approval. Keep notes, real mistakes and corrections, sanitized excerpts, and actual time in [AI_NOTES.md](../AI_NOTES.md).
