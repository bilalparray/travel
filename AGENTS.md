# TukTuk development instructions

## Work within the approved phase

- Work autonomously within the approved phase. Make routine implementation decisions without asking for confirmation and avoid repeated yes/no questions.
- Inspect, create, and modify project files as needed. Install necessary development dependencies.
- Make reasonable technical decisions consistent with the existing architecture and preserve existing functionality.
- Run lint, tests, TypeScript checks, and production builds. Diagnose and fix compilation errors and test failures, then rerun the affected checks.
- Continue until all achievable requirements for the phase are complete. If a non-critical blocker arises, continue with independent work.
- Document assumptions, technical decisions, verification results, and outstanding blockers in the completion report.

## When to request confirmation

Request user confirmation only when:

- The approved database schema or migrations require modification.
- Production resources require modification.
- Existing data may be permanently lost.
- A paid service or subscription is required.
- Missing credentials prevent live verification.
- A major architectural change is necessary.

## Safety and tool permissions

- Never expose credentials.
- Obtain explicit authorization before resetting the database, modifying production Neon, or performing any destructive operation.
- Follow the configured tool permission policies, including any approvals they require.
