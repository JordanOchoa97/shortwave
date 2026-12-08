# P4 release verification

The release verification uses approved base `8896ba55e5c4c87cad00be582d0c0cd6e8199e33` on `chore/release-verification`. The baseline working tree and index were clean and the repository-local identity matched the owner-approved configuration. [P3 hosted evidence](p3-verification.md#hosted-evidence)

## Review findings

| Finding | Correction and verification |
| --- | --- |
| S-014 | A static review identified assertions that placed all clicks in the final daily bucket. Browser checks now bracket the real redirect and read by UTC date and compare the API and UI to the actual bucket. Integration verifies exact per-day deltas within the redirect interval, compares the dashboard to dated analytics, and checks historical fixtures against physical rows. The controlled New Year regressions moved a click from today's count to yesterday's bucket while preserving lifetime clicks, the seven dates, zero filling, and the appropriate average. The host clock remained unchanged. |
| S-015 | A controlled chart-render failure escaped Suspense and failed before the fix. A chart-scoped error boundary now renders a status message and keeps the analytics totals, daily table, and modal controls available. The browser blocked the production chart module and verified real D1 metrics, a usable dashboard, and Escape with restored focus. A page reload restarts the lazy import. [React error boundaries](https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary) · [React lazy imports](https://react.dev/reference/react/lazy) |
| D-005 | Desktop copy confirmation occupies reserved space beneath the actions inside the same row. Playwright checked the copy button and neighboring row geometry and verified the confirmation stayed below the header and within the row. |
| D-006 | Manual copying uses a wider panel beneath the link row. The failure message describes a read-only field that selects the entire URL on keyboard focus. Playwright verified the width, selection, narrow viewport, and a controlled long-public-origin fixture. |

The candidate changes are limited to these fixes, their tests, and release documentation. Existing dependency pins, migrations, Worker configuration, Makefile, and workflow are byte-for-byte identical to the approved base.

## Clean candidate reproduction

1. Create an ignored directory under `.local/`. Use `git clone --local --no-hardlinks --no-tags --no-checkout -- . <candidate>` and detach its HEAD at the approved base. Confirm no dependencies, build output, browser binaries, local configuration, or D1 state exist in the checkout.
2. Compare the changed and unignored files with the reviewed P4 allowlist. Copy those files individually into the clone, including new tests and documents. Compare the bytes of all tracked files and new candidate paths. The release check matched **71 source files**. The runnable source manifest SHA-256 is `ae4e3b6b8dc5172147eb98988421220da29ec3333d12249f89ec0d521b87815f`. Evidence-only edits were synchronized and checked after runtime verification.
3. Run `make setup`, `make migrate`, and `make start` from the clone. Use `make install-browsers` to install Chromium before browser verification. P4 downloaded the locked npm and uv dependencies, Python Worker runtime, and Chromium in the fresh checkout. The existing verified Gitleaks 8.30.1 and actionlint 1.7.12 binaries were reused from the ignored workspace cache as external verification tools.
4. With the documented Worker on `http://127.0.0.1:8787/`, run the real production-mode Playwright journey using an isolated loopback destination. Stop the Worker, confirm port closure, and start it again with the same D1 path. Then run the full `make verify` gate, the standalone `make concurrency` and `make persistence` targets, and `sh scripts/local-env.sh uv lock --project backend --check`.

The documented startup served compiled HTML, CSS, JavaScript, and API responses at its default URL. The clone's D1 database began empty. The startup browser run passed in 10.5 seconds. Restart preserved both created records, timestamps, and the single physical daily aggregate. The full integration and browser harnesses also started Vite and verified its proxy and HMR. All database work used the clone's default D1 directory or temporary test state, separate from the ordinary workspace state.

## Toolchain

macOS 27.2.1 arm64, Node.js 24.23.0, npm 11.21.3, Python 3.13.5, uv 0.13.13, Git 2.54.0, GNU Make 3.81, Wrangler 4.171.1, workerd 1.20261203.1, workers-py 1.17.9, and Pyodide CPython 3.13.2. The frontend uses React 19.3.1, TypeScript 7.0.2, Vite 8.4.1, and Recharts 3.11.3. Verification used pytest 9.2.0, Vitest 5.1.2, Playwright 1.65.2, Chromium 159.0.8154.6, axe 4.14.1, Gitleaks 8.30.1, and actionlint 1.7.12.

## Local results

| Check | Observed result |
| --- | --- |
| Quality gates | Locked setup, Ruff, ESLint, strict mypy and TypeScript, Vite build, **128 pytest tests** and **47 Vitest tests** passed. The S-011 focus and visibility regressions still passed. |
| Real Worker and D1 | Fresh migrations, historical P2 upgrade, duplicate destinations, URL validation, origin and media-type checks, structured errors, genuine 302 and 404, HEAD, and compiled assets passed. The upgrade preserved lifetime totals of 20 and 5, and the real trigger failure returned sanitized 503 while preserving both writes' pre-failure values. Removing the trigger restored redirects and incremented both counters. |
| Concurrency and persistence | **100/100** concurrent redirects returned 302 with the correct destination. The selected lifetime count rose from 1 to 101 and daily aggregates gained exactly 100. Concurrent reads were coherent and the unrelated link stayed unchanged. A real restart preserved the record and the next redirect advanced both counters to 102. Standalone scenarios also passed. |
| Chromium | **4 Playwright tests passed in 12.4 seconds**, including both serving modes, real analytics with and without the chart chunk, keyboard copy and fallback, validation, 404, responsive stress, and real focus refresh. Axe reported zero violations against the configured WCAG 2 and 2.1 A/AA rules on the tested states, including a failed chart import. |
| Workflow | actionlint accepted the existing workflow. It retains push and pull-request triggers, SHA-pinned actions, read-only contents permission, locked setup, the quality gates and separate Gitleaks job, and failure-only diagnostic artifacts with seven-day retention. A local check with the workflow's explicit Bash shell options demonstrated that a failing command piped through `tee` returned exit 17. Hosted failure artifact delivery was not exercised. [GitHub Actions shell semantics](https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions#jobsjob_idstepsshell) |

## Runtime and security audit

The audit checked the runtime source, manifests, lockfiles, local environment script, Worker bindings, compiled assets, tracked and candidate files, and shareable evidence. The runtime uses the local D1 and static assets bindings. It includes no AI provider client, endpoint, or SDK, remote credentials, source maps, or host-specific paths in emitted assets. Worker preview and `workers.dev` settings are disabled. Project caches, browser data, and D1 files are ignored. The npm lock audit checked **500 registry entries** and integrity digests. The uv lock audit checked **155 PyPI distributions** and SHA-256 digests. The lockfiles and manifests matched the approved base and locked install passed.

Gitleaks reported zero findings in Git history and candidate files. The whitelist contains a single exact historical fingerprint, `f0b2210b13224aaa19d383fdc76e80d9ae078dd6:scripts/verify_compatibility.py:generic-api-key:189`, for the public RFC 6455 handshake example. It grants no path-wide or rule-wide exception. Secret scanning covers credential patterns. An advisory-based dependency vulnerability audit was outside this release check. [RFC 6455 example](https://www.rfc-editor.org/rfc/rfc6455#section-1.2)

## Visual evidence and cleanup

The captures in `.local/p4-evidence/screenshots/` were visually inspected. The responsive run covered 1440 × 900, 1024 × 768, 390 × 844, and 320 × 740, including long links and wide counts. The laptop and narrow-mobile modal captures came from a separate viewport check against the same production assets. The clipboard confirmation sits inside its desktop row, the fallback selects the entire URL in a wider field, and the chart-failure state retains readable daily data.

- `desktop-empty.png`, `desktop-populated.png`, `desktop-copy-feedback.png`
- `clipboard-fallback.png`, `validation-error.png`, `styled-404.png`
- `desktop-analytics-empty.png`, `desktop-analytics-populated.png`, `chart-unavailable.png`
- `laptop-dashboard.png`, `laptop-analytics.png`, `mobile-populated.png`, `mobile-analytics.png`, `narrow-mobile-analytics.png`

The retained evidence contains sanitized text logs and screenshots with synthetic local or reserved destinations. Test processes verified listener shutdown, and the temporary verification checkouts and their runtime state were removed. The original workspace had no ordinary development D1 files before or after the checks.

## Work interval

P4 measured **24 min 39 sec**, from 20:44:27 to 21:09:06 Mexico City time on December 7, 2026, with no substantial breaks observed. Adding the preceding 1 h 52 min 8 sec gives **2 h 16 min 47 sec** of recorded Codex-assisted work. The Git initialization through this measurement cutoff spanned 4 h 12 min including intervals of unknown activity. The owner can confirm unmeasured work, timing from the challenge email, and eventual submission time separately. [Work log](../AI_NOTES.md#work-log)

## Release gates

The candidate is ready for independent review. Hosted P4 CI, review approval, owner timing and AI export confirmation, the demo recording, `lougeo` reviewer access, and submission remain pending. Browser checks covered Chromium and automated axe rules. Manual assistive-technology checks, other browser engines, production abuse controls, and public deployment remain outside the verified scope. [Requirements](requirements.md) · [Demo](demo.md) · [Owner checklist](submission.md)
