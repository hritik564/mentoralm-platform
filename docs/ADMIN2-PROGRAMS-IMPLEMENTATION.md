# MentoraLM Admin 2.0 — Sidebar and Programs

## Scope delivered

- Reorganized Admin navigation into the approved Dashboard, Academics, People, Operations, and System groups. Individual entries continue to be filtered by persisted permissions; mobile drawer keyboard and focus behavior remains in the existing shell.
- Replaced the Programs selector with a searchable, paginated card directory. Course counts come from the Program/Course relation. Cards show optional metadata, Manage Program, View Courses, Edit Program, and Add First Course for an empty Program.
- Added a three-step Program creation wizard: required name and optional metadata, optional eligible Course selection, and explicit review/confirmation. Empty Programs remain valid. Course attachment is transactional and only accepts currently unassigned Courses; it does not publish, enroll, charge, or grant access.
- Added a Program workspace that uses the existing Course Builder for creating a new Course and shows existing Courses with their independent draft/published state.

## Data and authorization

Migration `20261207120000_admin2_program_metadata` adds nullable `Program.description` and `Program.thumbnailPath` columns with length and allowlist constraints. It performs no backfill. The migration was applied only inside isolated temporary schemas created by the Development/Test domain tests; it was not applied to a shared Development or Production database.

Reads and writes continue through the existing Admin academic API and persisted permission checks. Course references are resolved server-side, ownership is checked in the same transaction, reassignment is rejected, and Program mutations use the existing academic audit path.

## Validation

- Production build: passed with local Development-only configuration.
- TypeScript typecheck: passed.
- ESLint: passed.
- Prisma validation: passed.
- Focused navigation/Programs domain tests: 15 passed, 0 failed.
- Admin A2 domain regression: 21 passed, 0 failed.
- Focused Admin UI fixture tests: 5 passed, 0 failed. These use the repository's offline synthetic UI harness and are test evidence only, not genuine application screenshots.
- Prisma formatting, changed-file Prettier, and `git diff --check`: passed.

## Screenshot review blocker

The requested genuine screenshots from an authenticated running Development application could not be captured safely in this environment. This checkout has no Clerk Development keys, no local `.env.local`, and no authenticated synthetic Admin session. The offline fixture screenshots were written only to `/tmp` by the existing UI test harness and are not included or represented as application captures.

To complete visual review, provide the authorized Clerk Development configuration and a synthetic Development Admin identity/session for this isolated checkout. Then capture the desktop Programs directory, each of the three wizard steps, and the mobile Programs/sidebar view under `docs/screenshots/admin2/`. No Production credentials, data, migrations, or services are involved in this branch.

## Release boundaries

This branch is for review only. No Production database, credentials, deployment, payment, Replit workspace, or DNS was accessed or modified. The additive migration has not been run against any shared or Production database.
