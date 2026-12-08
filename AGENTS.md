# Shortwave engineering contract

Shortwave is a URL shortener built for the Senior Fullstack Engineer AI-Assisted Development Challenge. Work under the project owner's supervision. Use English in source, tests, documentation, commits, user-facing text, and agent communication. Keep the solution small. AI is used exclusively during development. The application must contain no runtime AI integrations, API calls, or dependencies.

## Project context

- Read the [product specification](docs/product.md) and [requirements matrix](docs/requirements.md) for the product scope and evidence required to close each requirement.
- Use the [architecture](docs/architecture.md) and [ADRs](docs/adr/) for the proposed API, storage, routing, and trade-offs. Check upstream documentation and verify locally before pinning versions or relying on a configuration option.
- Use the [development plan](docs/plan.md) for project status. The feature-complete product merged through PR #7 at `b1f03ecab0f54882ed5108895e853dd9122bd10d`. The [P4 report](docs/p4-verification.md#hosted-verification) records the completed hosted release gate. The [owner checklist](docs/submission.md) tracks the remaining submission actions.
- Follow the [engineering guide](docs/engineering.md) for configuration, security, testing, CI, and evidence. The [README](README.md) describes the current runnable state.

## Working agreement

1. Review the requirements and repository state. Propose a focused task with acceptance criteria and work within the owner's authorization.
2. Write meaningful tests for critical behavior and implement the smallest complete solution. Keep frontend features organized around UI, server state, API calls, and types. Keep backend routing, validation, business rules, and D1 access easy to locate.
3. Run relevant checks and review correctness, security, accessibility, and failure behavior. Use independent review where practical. Verify all AI-generated conclusions and code.
4. Update documentation with implemented behavior, executed commands and results, remaining limitations, and traceability status. Record actual work and substantial breaks in [AI_NOTES.md](AI_NOTES.md). Preserve useful, sanitized evidence.
5. Preserve the initial commit and user changes. Request explicit approval before each commit. Use small Conventional Commits. Pushes and deployment require separate explicit authorization. Preserve history and avoid squashing, rewriting, or force-pushing.

## Borrowed computer

- Keep project file access and changes within this repository. Do not inspect personal files, credentials, user-level agent configuration, or unrelated repositories.
- Leave global Git settings, shell configuration, user-level settings, and security protections alone. Get explicit approval for global installs, agent-tool installation, and destructive actions. Keep project-specific caches in the workspace where supported.
- Keep credentials and local artifacts out of Git and frontend builds. Use relative project paths in documentation. Omit host usernames, home directories, and personal data from versioned evidence.
- Follow the execution environment's sandbox and approval rules. Keep local development independent of remote Cloudflare credentials.

## Definition of done

A feature is complete when its acceptance criteria are satisfied, relevant checks have run successfully, its code is maintainable and reviewed, and the documentation reflects actual behavior and known limitations. A documented plan or upstream capability alone does not verify a feature.
