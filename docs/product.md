# Product specification

Shortwave is a small URL shortener with a dashboard and per-link click analytics. The challenge prioritizes reliable behavior, a polished interface, and evidence that the application runs locally. See the [requirements matrix](requirements.md) for acceptance and verification.

## Core experience

- Enter a valid HTTP or HTTPS destination and receive a short URL. The server validates new destinations. Creating the same destination again produces an independent code.
- See every link on the dashboard, including its destination, short code, and click count. Show total links and total clicks. Provide copy and open actions and handle clipboard failure.
- Opening a short URL issues a temporary redirect and counts each GET that produces a redirect. HEAD returns headers without incrementing. An unknown code shows a clear error page with HTTP 404.
- Show loading, empty, success, and error states. Surface actionable validation and network errors. Preserve readability for long URLs and use visible focus, semantic labels, and keyboard-operable controls.
- Support mobile and desktop with a consistent, minimalist interface. Take inspiration from the visual hierarchy of Linear and Vercel while keeping Shortwave's styling original. Derive metrics from persisted data and refresh the dashboard after creating or opening a link.
- Run through Cloudflare's local tooling and preserve D1 data across an actual server restart.

## Additional feature

After the core passes verification, add an accessible analytics drawer or dialog for each link and a dashboard total for clicks today. The dialog shows lifetime clicks, today's count, seven calendar days of activity ending today, and the average across those seven days. Label UTC in the interface, include zero-click days, and provide readable values alongside the chart. The chart should allow keyboard and screen-reader users to obtain the same data.

Aggregates help users compare activity across days. Store one counter per link and date. Exclude IP addresses, user agents, fingerprints, geolocation, and individual visitor events from analytics. Counts represent redirects issued, including repeat visits, and cannot confirm that visitors loaded the destination.

## Scope and submission

- Local development and production-like local verification are required. Public deployment is optional and requires explicit approval.
- Authentication, authorization, abuse moderation, production-grade rate limiting, and runtime AI are outside scope. See the [engineering guide](engineering.md) for abuse risks and review boundaries.
- Record actual work and substantial breaks. The challenge estimate is 1.5–3 hours, and the deadline is 48 hours after the challenge email was received. The receipt time must come from the owner.
- Provide a repository link, README with setup, actual time, analytics rationale, verification, limitations, and future improvements, plus authentic incremental history and sanitized AI evidence. If using GitHub, submit a private repository with reviewer `lougeo` invited after authorization.
- Record a 1–3 minute product demo covering creation, redirect, the updated count on return, invalid input, the unknown-code page, and analytics. Narration is optional.
