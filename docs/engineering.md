# Engineering guide

## Security and privacy

- Validate destinations on the server. Accept only well-formed absolute HTTP and HTTPS URLs with a valid host and port. Reject dangerous schemes, control characters, embedded credentials, and ambiguous authority or separator forms. Check how accepted URLs will parse in the browser. Never fetch a destination to validate it.
- Use parameterized SQL, cryptographically secure codes, relational constraints, and bounded collision retries. Apply [the API and origin rules](architecture.md) to prevent header injection, incorrect redirects, and cache bypass of click tracking.
- Return sanitized errors. Avoid logging full destination URLs, request bodies, credentials, or tokens. The user-supplied destinations remain visible on the shared dashboard by design.
- Keep visitor data out of analytics. Aggregate only by link and UTC date. Inspect generated assets, verification artifacts, and demo evidence for sensitive values before sharing.
- Scan the repository with Gitleaks and keep local configuration, dependencies, generated output, and D1 files out of Git. Ignore rules support that workflow and do not protect already tracked content.
- Public link creation and redirects can be abused for phishing, spam, or malicious destinations. Public use requires explicit approval and a documented review of the absence of rate limiting, abuse detection, ownership controls, and moderation.

## Configuration and development

Use Node.js 24 with npm and Python 3.13 with uv as the host baseline. Pin compatible versions and track `package-lock.json` and `uv.lock` after the spike. Keep ordinary product constants and design tokens in code, and ports, trusted origins, and binding configuration in the appropriate environment. Keep browser API paths relative. Version SQL migrations, use Cloudflare bindings for database access, and ensure migrations, development, restart verification, and production-like startup target the intended D1 state. Isolate test and CI state from personal development state and remote D1.

Local execution needs no Cloudflare credentials. Keep tool caches inside the workspace where supported and generated data in ignored paths. Add an example environment file only when real environment settings require one. Use placeholders and never put secrets into the frontend build.

Use root Make targets as a unified entry point once the underlying commands work. Prioritize setup, migrations, dev, production build and start, lint, type checking, unit, integration, and Playwright tests. Expose concurrency, restart persistence, and secret scanning through executable verification targets or include them in the consolidated verification flow. Document only runnable targets and their required services.

## Testing and verification

| Layer | What to prove |
| --- | --- |
| Python with pytest and Ruff | URL validation edge cases, code generation, bounded collision retries, and date or count rules. Use annotations and check relevant types after selecting compatible tooling. |
| React with Vitest, React Testing Library, strict TypeScript, and ESLint | Form and server-feedback states, counts after refetch, clipboard failure, and accessible analytics interactions. Assert observable behavior. |
| Worker and local D1 integration | Assert API statuses, response fields, initial count, validation and protocol errors, duplicate destinations, list and read persistence, redirect `Location` and `Cache-Control`, 404, no HEAD increments, exact concurrent deltas, rollback, and analytics consistency. Run against the actual Cloudflare runtime with migrations applied. |
| Worker restart | Create a link and increment its count, stop the Worker, restart with the same config and state directory, then verify the same link and count. |
| Playwright | Against the production-like Worker, create and copy a link, navigate through a redirect to a deterministic fixture, return and verify the count, submit invalid input, open an unknown code, and inspect analytics with desktop and mobile viewports. Capture meaningful failure screenshots, traces, and reports. |

Record exact commands, outcomes, and skipped or blocked checks. Require a successful run before claiming verification. Keep test data deterministic, use isolated D1 state, and avoid depending on real third-party destinations. Review keyboard use, focus, labels, contrast, and narrow layouts alongside automated checks.

## CI and optional deployment

Run GitHub Actions on pushes and pull requests. Install locked dependencies, scan with Gitleaks, run lint, type and unit checks, build static assets, apply local D1 migrations, and run integration and Playwright tests. Publish useful sanitized artifacts, especially on failures. Parallelize independent checks where it improves feedback without fragmenting coverage.

Keep deployment disabled until explicitly approved. If enabled, gate it on `main` and successful checks. Use a separately provisioned remote D1 database and scoped GitHub Secrets. Serialize deployments, apply remote migrations explicitly, document migration compatibility and failure handling, and run post-deployment smoke checks.

## AI-assisted development

Use [AGENTS.md](../AGENTS.md) as the shared engineering contract and keep [CLAUDE.md](../CLAUDE.md) as a reference. Optional Copilot guidance should reference these same engineering docs. Codex supports implementation under supervision. ChatGPT can support planning and review. Use Claude Code for independent review if available and authorized. Verify every AI-generated change and conclusion.

Use the documented workflow with or without Superpowers. Assess each agent's supported project and plugin mechanisms before proposing setup. Leave user-level agent configuration alone without explicit approval. Keep notes, real mistakes and corrections, sanitized excerpts, and actual time in [AI_NOTES.md](../AI_NOTES.md).
