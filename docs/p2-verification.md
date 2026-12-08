# P2 dashboard and browser verification

The local P2 gate passed on Apple Silicon and macOS 27.2.1. The baseline was `feat/frontend-dashboard` at approved commit `402df728c62b56d004668843882d0d0ce57c37ea`, with a clean working tree and the expected repository-local Git identity.

## Toolchain

| Area | Versions used |
| --- | --- |
| Host and Worker | Node.js 24.23.0, npm 11.21.3, Python 3.13.5, uv 0.13.13, Wrangler 4.171.1, `workerd` 1.20261203.1, Pywrangler from `workers-py` 1.17.9, `workers-runtime-sdk` 1.9.7. The inherited Worker pins use the `2026-09-07` compatibility date. |
| Frontend | React and React DOM 19.3.1, TypeScript 7.0.2, Vite 8.4.1 with React plugin 6.3.1, React types 19.3.3 and React DOM types 19.3.0, Tailwind CSS and its Vite plugin 4.3.5, TanStack Query 5.108.6, Lucide React 1.88.0. |
| UI primitives | Local shadcn/ui-style Button, Input, and Card primitives with class-variance-authority 0.7.1, clsx 2.1.1, and tailwind-merge 3.7.3. |
| Frontend checks | ESLint 10.16.0, `@eslint/js` 10.0.1, React Hooks plugin 7.1.1, Babel core and ESLint parser 8.1.5, Vitest 5.1.2, jsdom 31.0.1, React Testing Library 16.3.3, DOM Testing Library 10.4.2, user-event 14.6.14, jest-dom 8.0.0. |
| Browser checks | Playwright 1.65.2, Chromium for Testing 159.0.8154.6 (revision 1255), `@axe-core/playwright` 4.14.1. |
| Backend and release checks | pytest 9.2.0, Ruff 0.17.6, mypy 2.4.1, Gitleaks 8.30.1, actionlint 1.7.12. |

Tailwind uses its official Vite plugin. The inherited TypeScript 7.0.2 is outside typescript-eslint's supported range for the selected tooling, so ESLint uses Babel to parse TS and JSX and the strict TypeScript check runs separately. The browser runner uses full Chromium in headless mode to exercise tab focus. [Tailwind setup](https://tailwindcss.com/docs/installation/using-vite) · [shadcn/ui manual setup](https://ui.shadcn.com/docs/installation/manual) · [typescript-eslint dependency support](https://typescript-eslint.io/users/dependency-versions/) · [Playwright Chromium docs](https://playwright.dev/docs/browsers#chromium-new-headless-mode)

## Reproduce

The locked install and browser download use workspace-local caches. Put the official Gitleaks CLI on `PATH` for the complete gate. On Linux, install Chromium's system dependencies as needed. [Browser dependencies](https://playwright.dev/docs/browsers#install-system-dependencies)

```sh
make setup
make install-browsers
make verify
```

The local run used the workspace-cached Gitleaks CLI. Additional verification ran these commands.

```sh
PATH="$PWD/.cache/p1-tools:$PATH" make verify
make build
make concurrency
make persistence
sh scripts/local-env.sh uv lock --project backend --check
.cache/p1-tools/actionlint .github/workflows/ci.yml
git diff --check
```

## Observed results

| Gate | Local result |
| --- | --- |
| Static checks and build | Ruff, strict mypy, ESLint, strict TypeScript, and the production Vite build passed. actionlint accepted the workflow. `npm ci` and the uv lock check passed. |
| Frontend unit tests | 23 passed. Coverage included loading and empty states, persisted summary values, input and response errors, retry, creation pending and duplicate submission, refresh after creation, clipboard success and failure, copy and open names, and URL validation. |
| Backend unit tests | 114 passed. New cases covered JSON parameters, unsuitable and missing media types, trusted and untrusted origins, opaque origins, and CLI requests without `Origin`. |
| Real Worker and D1 | The migration, product API, Vite proxy and HMR (HTTP 101), compiled assets, and sanitized unavailable-D1 responses passed. All 100 concurrent GETs returned 302, the count increased from 1 to 101, and a different link stayed unchanged. Restart with the same D1 state preserved the complete record and the next redirect moved the count to 102. The standalone checks also passed with a count of 0 to 100 for concurrency and 1 to 2 for restart persistence. |
| Browser checks | 3 passed in 6.5 seconds. The real production-like flow ran against the Worker and D1, with a loopback destination reached through the actual 302. Chromium copied the full URL with keyboard input. HEAD left counts unchanged. Regaining focus after the destination tab closed triggered a GET and updated the total to one click. Invalid input preserved the previous data and the created link remained after reload. The real Vite test submitted from its own origin, forced clipboard failure to verify manual-copy feedback, and navigated back from a malformed short-link 404. |
| Responsive checks | Browser stress checks passed at 1440 × 900, 1024 × 768, 390 × 844, and 320 × 740 with loading, 32 long-URL rows, and large counters. Document width stayed within each viewport. A separate real mobile context displayed the persisted link and verified a copy target at least 44 pixels tall. |
| Accessibility | Axe reported zero violations on the empty dashboard, the validation error state, the branded 404, and the populated mobile dashboard for the configured WCAG 2A, 2AA, 2.1A, and 2.1AA rules. Keyboard checks covered the form, copy action, and 404 return link with visible focus. Computed contrast against white was 6.29:1 for indigo, 7.58:1 for slate body text, and 3.35:1 for the input border. |
| Cleanup and security | The suites removed their temporary D1 state and confirmed listener shutdown. Gitleaks reported zero findings in history and in the candidate files. |

### S-009 and S-010

- **S-009** — The actual Worker accepted JSON with valid parameters, an allowed browser origin, and a CLI request without `Origin`. Missing or unsupported media types returned JSON 415 with `UNSUPPORTED_MEDIA_TYPE`. Untrusted and opaque origins returned JSON 403 with `ORIGIN_NOT_ALLOWED`. Rejected writes left D1 unchanged. The Vite-origin browser write succeeded and a forged origin did not. These checks restrict cross-origin browser writes. Public API consumers can still create links, and abuse prevention would require separate controls.
- **S-010** — Branded HTML was returned with a genuine 404, `Cache-Control: no-store`, and a bodyless HEAD in both local modes. Tests covered unknown and malformed codes, query strings, encoded paths, and browser-style requests. Keyboard navigation returned to the dashboard. The page uses constant HTML and CSS and does not interpolate the request path.

### Screenshots

All five captures under `.local/playwright/screenshots/` were opened and visually inspected. The dashboard and 404 header now align, the mobile row wraps the destination and keeps its actions on screen, and the validation capture shows the field error and focus outline without stale success feedback.

- `desktop-empty.png`
- `desktop-populated.png`
- `mobile-populated.png`
- `validation-error.png`
- `styled-404.png`

## Engineering Review #004 follow-up

S-011 was reproduced on reviewed commit `9ae7f26094bc86eb3afd883bafaba237574b00a7` with a controlled frontend test. The dashboard loaded an existing link with zero clicks. A background GET was held pending, the simulated server count advanced to one, and the window regained focus. After the old GET returned zero, the displayed total stayed at zero and the test failed. The old focus handler joined the pending request, so there was no fresh read. [TanStack Query refetch options](https://tanstack.com/query/latest/docs/framework/react/reference/interfaces/RefetchOptions)

The dashboard now treats focus and visibility as signals for one transition into a visible, focused state. That transition cancels any stale in-flight listing and fetches fresh data while the cached rows remain visible. The default TanStack focus refetch is disabled for this query, and creation still cancels pending reads before invalidation. The regression now checks both signal orders and requires exactly one replacement GET and a displayed count of one without further user interaction. [TanStack Query cancellation](https://tanstack.com/query/latest/docs/framework/react/reference/classes/QueryClient#cancelqueries)

| Command | Observed follow-up result |
| --- | --- |
| `make lint`, `make typecheck` | Ruff, ESLint, strict mypy, and TypeScript passed. |
| `make test-frontend` | 25 passed, including both S-011 event orders and the prior creation cancellation case. |
| `make test-backend` | 114 passed. |
| `make integration` | The real Worker/D1 and Vite checks passed. 100 of 100 concurrent GETs returned 302, the counter moved from 1 to 101, and after restarting from the same state it moved from 101 to 102. |
| `make e2e` | 3 Chromium tests passed in 6.5 seconds. The actual tab-return flow refreshed the persisted count. The runner confirmed listener shutdown. |
| `make security`, `git diff --check` | Gitleaks found zero issues in history and candidate files. Git found no whitespace issues. |

Measured follow-up work was **3 min 47 sec**, from 19:45:52 to 19:49:39 Mexico City time on December 7, 2026. No substantial breaks were observed. [Work log](../AI_NOTES.md#work-log)

## Hosted evidence

The owner approved the PR #5 merge, preserving `9ae7f26` and `ade8226` in history. ChatGPT independently inspected the corrected PR run and observed 114 Python tests passing in 0.23 seconds, 25 frontend tests, three Playwright scenarios in 6.8 seconds, 100 of 100 concurrent redirects, restart persistence, and zero Gitleaks findings in history and candidate scans. During P3, Codex read the run job conclusions through the GitHub connector. Both jobs succeeded on the original P2, corrected push, corrected PR, and post-merge main runs. The post-merge workflow itself returned `completed` with conclusion `success`. S-011's hosted gate is complete. [PR #5](https://github.com/JordanOchoa97/shortwave/pull/5) · [Engineering Review #004 and Design Review #001](https://github.com/JordanOchoa97/shortwave/pull/5#pullrequestreview-6232910710) · [Original P2 CI](https://github.com/JordanOchoa97/shortwave/actions/runs/47964802421) · [Corrected push CI](https://github.com/JordanOchoa97/shortwave/actions/runs/47966081741) · [Corrected PR CI](https://github.com/JordanOchoa97/shortwave/actions/runs/47966211895) · [Post-merge CI](https://github.com/JordanOchoa97/shortwave/actions/runs/47966821409)

## Scope of verification

Browser coverage uses Chromium. Other engines and manual assistive-technology testing remain unverified. The [requirements matrix](requirements.md) tracks later stages and the [P3 report](p3-verification.md) records analytics verification.
