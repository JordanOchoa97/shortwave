# AI-assisted development notes

Record actual tool use, the decisions it affected, and the checks run. Keep excerpts short and omit personal information, credentials, and authentication codes.

## Roles

- **Human owner** — Supplied requirements and decisions, approved each change before committing and publishing it, and owns reviewer access and submission.
- **ChatGPT** — Supported architecture and task specifications, independently reviewed engineering and design, and inspected hosted CI evidence.
- **Codex** — Implemented the approved scope, reproduced issues, wrote and ran local checks, documented results, and prepared the candidate and handoff. Hosted workflow status reads are identified separately.

## Recorded evidence

### Repository inspection and foundation

- **Tool** — Codex inspected the local environment and authored the foundation documentation from the owner's master specification.
- **Significant request** — “Prioritize an early compatibility spike for Python Workers, D1, static assets, and development routing before full implementation.” The [development plan](docs/plan.md) records the probes and evidence needed to proceed.
- **Actual mistake and correction** — The first scoped npm check pointed both user and global config to the same path. npm rejected the duplicate config path. Codex separated the two paths, reran `npm --version --global`, and observed `11.21.3`. The retry did not create a config file.
- **Evidence boundary** — The foundation session produced documentation checks. Upstream documentation informed the spike proposal.
- **Foundation verification** — Git inspection confirmed `main` at `13944d5` with 12 untracked foundation files. A read-only documentation check resolved 34 relative links and anchors and found all 31 implementation requirements marked Pending. `git check-ignore` passed for 31 ignored paths and 24 paths that must stay visible to Git.

### ChatGPT architecture planning and independent review

- **Architecture** — The owner identified ChatGPT as a collaborator for architecture and planning. The approved foundation records the resulting design around one repository, a Python Worker, a Vite proxy, and local D1. The attribution is at the project level. The architecture discussion interval is unmeasured.
- **Independent GitHub review** — The owner confirmed that ChatGPT reviewed PR #1 before owner approval and merge. The owner supplied findings S-001 through S-004, which called for recording ChatGPT's contribution, introducing CI progressively, time-boxing P0, and distinguishing measured from unmeasured work. The merge was verified locally. This entry uses the owner's supplied findings because the public fetch did not expose the review thread. The independent review interval is unmeasured. [Pull Request #1](https://github.com/JordanOchoa97/shortwave/pull/1)

### P0 compatibility spike

- **Tool and request** — Codex implemented and verified the owner's request to prove the Python Worker, D1, Static Assets, and Vite topology on the actual local Cloudflare runtime before product development.
- **Actual mistakes and corrections** — Codex initially relied on the forwarded request URL for the browser-visible development origin. The suite received Wrangler's port instead of Vite's. An explicit Worker public origin fixed it. The initial test state path was already absolute, and the Make command prefixed it a second time. Migration output exposed the duplicate path. The generated state was moved into an ignored local directory, and the corrected runner used one resolved state path in each command.
- **Verification** — Locked setup and the real Worker compatibility suite passed. The [P0 report](docs/compatibility.md) records the commands, versions, HTTP outcomes, storage checks, and remaining verification.

### P0 pre-commit self-review

- **Finding and correction** — The original verifier waited for the Make process, which could exit before its Worker. Codex added process-group cleanup, confirmed the previous listener closes before restart, and made the verifier exit on SIGTERM through its cleanup path. The verifier also rejects startup with assertions disabled.
- **Verification** — Locked setup and the full compatibility suite passed again. Deliberate startup and readiness failures, an occupied port, and SIGTERM during real Worker startup all behaved as expected. The candidate-file scan found no known credential patterns, host home paths, or generated artifacts.

### P1 core backend and CI

- **Tool and request** — Codex implemented the core Worker, product migration, reusable integration runner, and initial CI. The owner supplied S-005–S-008 and the Issue #3 gate. The linked GitHub records were inaccessible through the public fetch, so the supplied criteria guided implementation. [Issue #3](https://github.com/JordanOchoa97/shortwave/issues/3)
- **Actual mistakes and corrections** — The first JSON validator inherited Python's permissive `NaN` parsing and the origin validator retained zero-padded default ports. New tests failed on both cases. The corrected decoder and canonical origin handling passed. A back-to-back test command exposed a false port collision in the inherited preflight after shutdown. The runner now checks for a live listener on fixed ports, so TCP `TIME_WAIT` does not block the following suite.
- **Security finding** — The first Gitleaks run flagged the public RFC 6455 WebSocket handshake example in both P0 history and the reused verifier. The new runner uses a random nonce and the scan ignores only that exact historical fingerprint. The corrected history and candidate scans passed.
- **Verification** — The [P1 report](docs/p1-verification.md) records the local test results and hosted acceptance gate. The P0 independent review and preparation time before the recorded P1 interval were unmeasured.

### P2 dashboard and browser verification

- **Tool and request** — Codex implemented the owner's request to test a real browser journey from an empty dashboard through creation, copying, redirecting, and returning to see persisted counts. The two review findings added media-type and origin checks and a branded 404. The GitHub connector confirmed Issue #3 was closed and the jobs in all three P1 runs succeeded. The P1 log details came from ChatGPT's earlier independent review. [P1 hosted evidence](docs/p1-verification.md#hosted-evidence-provided-by-the-owner)
- **Actual mistakes and corrections** — A creation test exposed a stale read when the initial listing was still in flight. The creation flow now cancels the previous read before invalidating. Axe caught invalid grouping in the metrics definition list. Moving the label and value into direct pairs resolved it. The initial browser test tried to intercept the final external destination, but the redirect chain escaped the route handler. The suite now follows a real redirect to a test-only loopback destination. Chromium Headless Shell did not reproduce a real tab focus transition, so the suite uses full headless Chromium and asserts blur and focus with Playwright focus emulation disabled. A later focus check used programmatic focus after a mouse click and failed to demonstrate keyboard behavior. It now reaches the control with keyboard navigation before checking the ring and pressing Enter.
- **Lint configuration correction** — The first Babel configuration used a syntax plugin that was bypassed when linting without a Babel config file. ESLint rejected the TSX. Direct TS and JSX parser options fixed the failure and removed the unused dependency.
- **Verification** — The [P2 report](docs/p2-verification.md) records the local executions, screenshots, and pending P2 hosted checks and review.

### Engineering Review #004 follow-up

- **Actual omission and correction** — Codex's original P2 focus handler let a pending listing suppress the return refresh. ChatGPT flagged the possible race during review. Codex reproduced the stale zero count after the simulated server counted one click, then cancelled the old read and coordinated the focus and visibility events. Deterministic tests passed in both event orders, including a late response from the cancelled request. Independent review and the corrected hosted PR run confirmed the fix. [P2 regression](docs/p2-verification.md#engineering-review-004-follow-up) · [Hosted P2 evidence](docs/p2-verification.md#hosted-evidence)
- **Scope** — The remaining S-012, S-013, and D-001 through D-004 follow-ups were implemented and verified in [P3](docs/p3-verification.md#review-follow-ups-and-visual-evidence).

### P3 click analytics

- **Tool and request** — Codex implemented the owner's request to preserve earlier lifetime counts while recording one aggregate per link and UTC day. It verified fresh and upgraded D1 state, actual batch rollback, concurrency, restart, accessibility, and the chart and readable table in Chromium. The GitHub connector confirmed the post-merge P2 jobs succeeded. The earlier P2 log details are attributed to ChatGPT's independent GitHub review. [Hosted P2 evidence](docs/p2-verification.md#hosted-evidence)
- **Actual mistakes and corrections** — The first static check caught an existing fixture missing the new `clicksToday` field. The fixtures and exact summary assertions now include all three metrics. After the first browser passes, dependency inspection showed that npm had hoisted Recharts beside `react-is` 17.0.2 even though the frontend declared 19.3.1. A scoped override did not change the resolved peer. Pinning the matching peer at the root corrected the installed graph, and a new test checks resolution from Recharts itself. The first visual capture also showed a wrapped mobile metric and chart ticks with day numbers alone. The revised layout aligns the metrics, and the chart now uses UTC month/day ticks.
- **Test setup correction** — The initial peer-resolution test used Vitest's Node environment and failed when the shared setup tried to install its dialog shim. The test now uses the shared environment and calls Node's own module resolver directly.
- **Verification** — The [P3 report](docs/p3-verification.md) records the backend and frontend commands, native D1 fixture results, screenshots, and the completed hosted gate.

### P4 release verification

- **Significant request** — “Use a clean local clone or equivalent reproducible source snapshot based on the approved Git history, then apply only the explicitly reviewed P4 candidate changes.” [Release verification](docs/p4-verification.md)
- **Actual regression and correction** — The chart render-error test initially escaped Suspense and failed. A chart-scoped error boundary preserved the real metrics and table. During the rollover work, a browser assertion began polling while the 404 return navigation was still replacing the page. Waiting for the dashboard URL before asserting the refreshed counts corrected the test. The midnight issue was identified by static review and exercised with a controlled boundary case. No hosted midnight failure was reported.
- **Verification setup corrections** — The initial clean-clone check incorrectly treated the tracked Python runtime lock `backend/pylock.toml` as a generated artifact. The corrected check preserves it and excludes the virtual environments and generated modules. A source audit initially included Python cache bytecode, so the corrected audit limits its source scan to tracked files and reviewed candidates and inspects built assets separately.
- **Hosted evidence** — Codex read the P3 job conclusions and confirmed post-merge completion. ChatGPT independently inspected the P3 push and pull request logs. [P3 hosted evidence](docs/p3-verification.md#hosted-evidence)

## Work log

Use observed start and end times for planning, implementation, and verification. Record substantial breaks separately and exclude them from active totals. Disclose unmeasured intervals. The repository initialization at 16:57:06 Mexico City time on December 7, 2026 establishes the start of Git history. The prior environment inspection and any earlier planning have no recorded duration.

| Date and timezone | Work interval | Activity | Breaks | Measured time |
| --- | --- | --- | --- | --- |
| 2026-12-07, Mexico City | 17:32:09–17:38:38 | Baseline inspection, source review, foundation drafting, and document checks | None observed | 6 min 29 sec |
| 2026-12-07, Mexico City | 17:53:45–18:09:25 | P0 baseline, upstream review, implementation, runtime verification, and documentation checks | None observed | 15 min 40 sec |
| 2026-12-07, Mexico City | 18:12:55–18:18:08 | P0 pre-commit review, verifier correction, and failure-path verification | None observed | 5 min 13 sec |
| 2026-12-07, Mexico City | 18:30:46–18:55:46 | P1 baseline, tests, implementation, CI, local verification, and self-review | None observed | 25 min 0 sec |
| 2026-12-07, Mexico City | 19:06:38–19:39:35 | P2 baseline, upstream review, implementation, tests, CI, screenshot inspection, and self-review | None observed | 32 min 57 sec |
| 2026-12-07, Mexico City | 19:45:52–19:49:39 | S-011 reproduction, fix, test review, local gates, and review follow-up documentation | None observed | 3 min 47 sec |
| 2026-12-07, Mexico City | 20:02:41–20:25:43 | P3 baseline, upstream and hosted review, implementation, migration and rollback verification, browser tests, and screenshot inspection | None observed | 23 min 2 sec |
| 2026-12-07, Mexico City | 20:44:27–21:09:06 | P4 baseline, four corrections, clean installs, local gates, screenshot inspection, and release evidence audit | None observed | 24 min 39 sec |

Each interval starts at the first recorded check for that task. Lead-in, final handoff, and any architecture discussions or reviews without timestamps are outside the measured intervals.

### Timing confirmation

- The measured intervals total **2 h 16 min 47 sec**, including **24 min 39 sec** for P4. Elapsed time from Git initialization to the P4 measurement cutoff was **4 h 12 min**. That span includes the intervals with unknown activity.
- Recorded intervals measure Codex-assisted activity, including the checks that ran during those sessions. Earlier planning, environment preparation, some reviews, human decisions, publication, and time between recorded intervals are incompletely measured.
- No substantial breaks were observed within the recorded intervals. Gaps between them have unknown activity and are excluded from the measured total.
- The owner should confirm the challenge email receipt and deadline, add any reliable unmeasured human or AI work they can substantiate, and record the actual completion and submission times when known.

## Owner checklist for AI evidence

1. Check the original challenge instructions for the required transcript or export format and where to share it.
2. Select the architecture or task specification prompt, the S-011 review and red/green regression, and representative implementation and verification exchanges from the actual sessions. Keep the dated source links and observed results with each excerpt.
3. Review the export for credentials, private links, personal information, host paths, unrelated tabs, and debug output. Keep a separate sanitized copy for submission and retain raw sessions privately.
4. Confirm the final export and any reviewer-access requirements before sending the challenge. [Submission checklist](docs/submission.md)

## Future entry template

- **Date and task**
- **AI tool, role, and reason for use**
- **Significant prompt or short sanitized excerpt**
- **Decision, suggestion, or resulting change**
- **Mistake or omission observed, detection, and correction**
- **Verification commands and observed outcomes**
- **Independent review and follow-up, if applicable**
- **Work log interval and substantial breaks**
